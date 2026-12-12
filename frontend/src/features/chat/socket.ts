import { api, isConnectionError, refreshSession } from "@/shared/lib/api";
import { io, type Socket } from "socket.io-client";
import { env } from "@/shared/lib/env";
import { useSocketUnavailable } from "@/shared/lib/socket-availability";
import { useSessionStore } from "@/features/auth/session-store";

let socket: Socket | null = null;
let connectionWanted = false;

export function getSocket() {
  if (!socket) {
    socket = io(env.socketUrl, {
      autoConnect: false,
      auth: (callback) =>
        callback({ token: useSessionStore.getState().tokens?.accessToken }),
    });
    const current = socket;
    let recovering = false;
    let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
    const recover = async () => {
      if (
        recovering ||
        !connectionWanted ||
        socket !== current ||
        !useSessionStore.getState().tokens
      )
        return;
      clearTimeout(recoveryTimer);
      recovering = true;
      try {
        // This authenticated request shares the normal access-token refresh flow.
        await api.get("auth/user-info");
        if (connectionWanted && socket === current && useSessionStore.getState().tokens)
          current.connect();
      } catch (error) {
        if (isConnectionError(error) && connectionWanted && socket === current && useSessionStore.getState().tokens)
          recoveryTimer = setTimeout(() => void recover(), 5_000);
      } finally {
        recovering = false;
      }
    };
    current.on("session:expiring", () => {
      const sessionId = useSessionStore.getState().sessionId;
      if (!sessionId || !current.connected || socket !== current) return;
      void refreshSession(sessionId).then((token) => {
        if (socket === current && current.connected && useSessionStore.getState().sessionId === sessionId)
          return current.timeout(5000).emitWithAck("session:renew", { token });
      }).catch(() => {
        // Expiry and reconnection still enforce the session if renewal fails.
      });
    });
    const clearRevokedSession = () => {
      if (socket === current) useSessionStore.getState().clear();
    };
    current.on("session:revoked", clearRevokedSession);
    current.on("account:deleted", clearRevokedSession);
    current.on("connect", () => {
      clearTimeout(recoveryTimer);
      useSocketUnavailable.setState(false);
    });
    current.on("connect_error", (error) => {
      if (connectionWanted && socket === current) useSocketUnavailable.setState(true);
      if (error.message === "Unauthorized") void recover();
    });
    current.on("disconnect", (reason) => {
      if (connectionWanted && socket === current) useSocketUnavailable.setState(true);
      if (reason === "io server disconnect") void recover();
    });
  }
  return socket;
}

export function setSocketActive(current: Socket, active: boolean) {
  if (socket !== current) return;
  connectionWanted = active && !!useSessionStore.getState().tokens;
  if (connectionWanted) {
    if (!current.connected) useSocketUnavailable.setState(true);
    current.connect();
  } else {
    current.disconnect();
    useSocketUnavailable.setState(false);
  }
}

export function disconnectSocket() {
  connectionWanted = false;
  socket?.disconnect();
  socket?.removeAllListeners();
  socket = null;
  useSocketUnavailable.setState(false);
}
