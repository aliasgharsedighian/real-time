import { api, publicApi, unwrap, withSessionLock } from "@/shared/lib/api";
import type { ApiResponse, User } from "@/shared/lib/types";
import type { PasswordGrant, PhoneChallenge, PhoneIntent } from './phone-flow';
import { type Tokens, useSessionStore } from "./session-store";

export interface Credentials {
  email: string;
  password: string;
}

export function authenticate(
  mode: "signin" | "signup",
  credentials: Credentials,
) {
  return withSessionLock(async () => {
    const tokens = mode === "signup"
      ? unwrap((await publicApi.post<ApiResponse<{ token: Tokens }>>("auth/signup", credentials)).data).token
      : unwrap((await publicApi.post<ApiResponse<Tokens>>("auth/signin", credentials)).data);
    useSessionStore.getState().setTokens(tokens);
    return tokens;
  });
}

export async function requestPhoneCode(mobileNumber: string, intent: PhoneIntent) {
  const response = await publicApi.post<ApiResponse<PhoneChallenge | { step: "password" }>>(
    "auth/request-otp", { mobileNumber, intent },
  );
  return unwrap(response.data);
}

export async function verifyPhoneCode(mobileNumber: string, challengeId: string, code: string) {
  const response = await publicApi.post<ApiResponse<PasswordGrant>>(
    "auth/verify-otp", { mobileNumber, challengeId, code },
  );
  return unwrap(response.data);
}

function startPhoneSession(path: string, body: object) {
  return withSessionLock(async () => {
    const response = await publicApi.post<ApiResponse<Tokens>>(path, body);
    useSessionStore.getState().setTokens(unwrap(response.data));
  });
}

export function signInWithPhonePassword(mobileNumber: string, password: string) {
  return startPhoneSession("auth/phone/password/login", { mobileNumber, password });
}

export function completePhonePassword(grantId: string, password: string, confirmPassword: string) {
  return startPhoneSession("auth/phone/password/complete", { grantId, password, confirmPassword });
}

export async function changePassword(body: { currentPassword: string; password: string; confirmPassword: string }) {
  await api.patch("auth/password", body);
}

export function revokeSession(sessionId: string) {
  return withSessionLock(async () => {
    if (useSessionStore.getState().sessionId !== sessionId) return;
    try {
      await publicApi.post("auth/logout", undefined, { headers: { "X-Session-Id": sessionId } });
    } finally {
      if (useSessionStore.getState().sessionId === sessionId)
        useSessionStore.getState().clear();
    }
  });
}

export async function deleteAccount() {
  await api.delete("auth/account");
}

export async function getCurrentUser(signal?: AbortSignal, sessionId?: string) {
  const { data } = await api.get<ApiResponse<User>>("auth/user-info", { signal, _sessionIdentity: sessionId });
  const user = unwrap(data);
  if (!user?.id) throw new Error("The server returned an invalid session.");
  return user;
}
