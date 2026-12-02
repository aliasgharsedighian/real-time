import { workerMessage } from "@/features/notifications/browser-push";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getCurrentUser } from "./api";
import { readSessionId, sessionKey, useSessionStore } from "./session-store";
import { SessionContext } from "./session-context";
import { isUnauthorized, refreshSession } from "@/shared/lib/api";
import { disconnectSocket } from "@/features/chat/socket";

function clearChatDrafts() {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith("beam-draft:")) sessionStorage.removeItem(key);
    }
  } catch {
    // The browser may have restricted storage access.
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const sessionId = useSessionStore((state) => state.sessionId);
  const cache = useQueryClient();
  const previousSession = useRef(sessionId);
  const session = useQuery({
    queryKey: ["session", sessionId],
    queryFn: async ({ signal }) => {
      if (!sessionId) throw new Error("Missing session.");
      if (!useSessionStore.getState().tokens) await refreshSession(sessionId);
      return getCurrentUser(signal, sessionId);
    },
    enabled: !!sessionId,
    retry: false,
    staleTime: 60_000,
  });

  useEffect(() => {
    const syncSession = (event: StorageEvent) => {
      if (event.key === sessionKey || event.key === null)
        useSessionStore.getState().useStoredSession(readSessionId());
    };
    window.addEventListener("storage", syncSession);
    return () => window.removeEventListener("storage", syncSession);
  }, []);

  useEffect(() => {
    if (!sessionId) void workerMessage({ type: "notification:bind", userId: null, enabled: false }).catch(() => {});
  }, [sessionId]);

  useEffect(() => {
    if (previousSession.current !== sessionId) {
      cache.removeQueries({
        predicate: (query) =>
          query.queryKey[0] !== "session" || query.queryKey[1] !== sessionId,
      });
      previousSession.current = sessionId;
    }
  }, [sessionId, cache]);

  useEffect(() => {
    if (session.error && isUnauthorized(session.error) && useSessionStore.getState().sessionId === sessionId)
      useSessionStore.getState().clear();
  }, [session.error, sessionId]);

  useEffect(() => {
    if (!useSessionStore.getState().sessionId) clearChatDrafts();
    return useSessionStore.subscribe((state, previous) => {
      if (state.sessionId !== previous.sessionId) {
        disconnectSocket();
        clearChatDrafts();
      }
    });
  }, []);

  return (
    <SessionContext.Provider
      value={{
        user: sessionId ? (session.data ?? null) : null,
        checking: !!sessionId && session.isPending,
        error: sessionId ? session.error : null,
        retry: () => {
          void session.refetch();
        },
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}
