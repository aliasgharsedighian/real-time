import { api, publicApi, unwrap, withSessionLock } from "@/shared/lib/api";
import type { ApiResponse, User } from "@/shared/lib/types";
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

export async function requestPhoneCode(mobileNumber: string) {
  const response = await publicApi.post<ApiResponse<{ challengeId: string; expiresAt: string }>>(
    "auth/request-otp", { mobileNumber },
  );
  return unwrap(response.data);
}

export function verifyPhoneCode(mobileNumber: string, challengeId: string, code: string) {
  return withSessionLock(async () => {
    const response = await publicApi.post<ApiResponse<Tokens>>(
      "auth/verify-otp", { mobileNumber, challengeId, code },
    );
    useSessionStore.getState().setTokens(unwrap(response.data));
  });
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
