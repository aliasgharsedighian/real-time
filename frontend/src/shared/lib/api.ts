import axios from "axios";
import { env } from "./env";
import { type Tokens, useSessionStore } from "@/features/auth/session-store";
import type { ApiResponse } from "./types";

declare module "axios" {
  interface AxiosRequestConfig {
    _retried?: boolean;
    _sessionIdentity?: string;
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

export const publicApi = axios.create({
  baseURL: env.apiUrl,
  withCredentials: true,
  headers: { "X-Batgram-Session": "1" },
  timeout: 15000,
});
export const api = axios.create({
  baseURL: env.apiUrl,
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const tokens = useSessionStore.getState().tokens;
  if (config._sessionIdentity && config._sessionIdentity !== tokens?.sessionId)
    throw new axios.CanceledError("Session changed.");
  config._sessionIdentity = tokens?.sessionId;
  if (tokens) config.headers.Authorization = `Bearer ${tokens.accessToken}`;
  return config;
});

let sessionQueue: Promise<unknown> = Promise.resolve();

export function withSessionLock<T>(task: () => Promise<T>): Promise<T> {
  const execute = async (): Promise<T> => navigator.locks
    ? navigator.locks.request("batgram-session-cookie", task)
    : task();
  const result = sessionQueue.then(execute);
  sessionQueue = result.catch(() => {});
  return result;
}

const refreshes = new Map<string, Promise<string>>();

export function refreshSession(sessionId: string): Promise<string> {
  const existing = refreshes.get(sessionId);
  if (existing) return existing;
  const refreshing = withSessionLock(async () => {
    const current = () => useSessionStore.getState().sessionId === sessionId;
    if (!current()) throw new axios.CanceledError("Session changed.");
    try {
      const { data } = await publicApi.post<Tokens>("auth/refresh-token", undefined, {
        headers: { "X-Session-Id": sessionId },
      });
      if (!current()) throw new axios.CanceledError("Session changed.");
      if (typeof data.accessToken !== "string" || data.sessionId !== sessionId)
        throw new ApiError("Please sign in again.", 401);
      useSessionStore.getState().setAccessToken(data);
      return data.accessToken;
    } catch (error) {
      if (current() && isUnauthorized(error)) useSessionStore.getState().clear();
      throw error;
    }
  }).finally(() => refreshes.delete(sessionId));
  refreshes.set(sessionId, refreshing);
  return refreshing;
}

api.interceptors.response.use(undefined, async (error) => {
  const config = error.config;
  const session = useSessionStore.getState().tokens;
  if (error.response?.status !== 401 || !config || config._retried || !session)
    throw error;
  if (config._sessionIdentity !== session.sessionId)
    throw new axios.CanceledError("Session changed.");
  config._retried = true;
  if (config.headers.Authorization === `Bearer ${session.accessToken}`)
    await refreshSession(session.sessionId);
  return api.request(config);
});

export function unwrap<T>(response: ApiResponse<T>): T {
  const status = response.statusCode ?? response.status ?? 200;
  if (status >= 400)
    throw new ApiError(response.message || "Request failed.", status);
  return response.data;
}

export function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const message: unknown = error.response?.data?.message;
    if (Array.isArray(message)) return message.join(" · ");
    if (typeof message === "string") return message;
    return error.response
      ? "The request failed. Please try again."
      : "Cannot reach the server. Check your connection and try again.";
  }
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

export function isUnauthorized(error: unknown) {
  return (
    (axios.isAxiosError(error) && error.response?.status === 401) ||
    (error instanceof ApiError && error.status === 401)
  );
}

export function isResourceUnavailable(error: unknown) {
  const status = axios.isAxiosError(error)
    ? error.response?.status
    : error instanceof ApiError
      ? error.status
      : undefined;
  return status === 403 || status === 404;
}

export function isConnectionError(error: unknown, includeOtherServerErrors = false) {
  const status = axios.isAxiosError(error)
    ? error.response?.status
    : error instanceof ApiError
      ? error.status
      : undefined;
  return (status !== undefined && (
    (status >= 502 && status <= 504) || (includeOtherServerErrors && status >= 500)
  )) ||
    (axios.isAxiosError(error) && !error.response && !axios.isCancel(error));
}
