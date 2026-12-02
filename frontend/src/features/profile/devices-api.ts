import { api } from "@/shared/lib/api";

export interface DeviceSession {
  id: string;
  deviceName: string | null;
  lastActiveAt: string | null;
  expiresAt: string;
  current: boolean;
}

export async function listDeviceSessions(
  sessionId: string | undefined,
  signal: AbortSignal,
) {
  const { data } = await api.get<DeviceSession[]>("auth/sessions", {
    signal,
    _sessionIdentity: sessionId,
  });
  return data;
}

export async function revokeDeviceSession(
  id: string,
  sessionId: string | undefined,
) {
  await api.delete(`auth/sessions/${id}`, { _sessionIdentity: sessionId });
}
