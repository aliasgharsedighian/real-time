import { create } from "zustand";

export const sessionKey = "batgram-session-id";

export interface Tokens {
  accessToken: string;
  sessionId: string;
}

interface SessionState {
  sessionId: string | null;
  tokens: Tokens | null;
  setTokens: (tokens: Tokens) => void;
  setAccessToken: (tokens: Tokens) => void;
  useStoredSession: (sessionId: string | null) => void;
  clear: () => void;
}

export function readSessionId() {
  try {
    return localStorage.getItem(sessionKey);
  } catch {
    return null;
  }
}

function persistSessionId(sessionId: string | null) {
  try {
    if (sessionId) localStorage.setItem(sessionKey, sessionId);
    else localStorage.removeItem(sessionKey);
  } catch {
    // The current tab can still use its in-memory session.
  }
}

try {
  localStorage.removeItem("beam-session-v1");
} catch {
  // Storage may be disabled.
}

export const useSessionStore = create<SessionState>((set) => ({
  sessionId: readSessionId(),
  tokens: null,
  setTokens: (tokens) => {
    if (readSessionId() !== tokens.sessionId) persistSessionId(tokens.sessionId);
    set({ tokens, sessionId: tokens.sessionId });
  },
  setAccessToken: (tokens) =>
    set((state) => state.sessionId === tokens.sessionId ? { tokens } : state),
  useStoredSession: (sessionId) =>
    set((state) => state.sessionId === sessionId ? state : { sessionId, tokens: null }),
  clear: () => set((state) => {
    if (readSessionId() === state.sessionId) persistSessionId(null);
    return { tokens: null, sessionId: null };
  }),
}));
