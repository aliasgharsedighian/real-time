import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionProvider } from "./SessionProvider";
import { useSession } from "./session-context";
import { sessionKey, useSessionStore } from "./session-store";
import { getCurrentUser } from "./api";
import { ApiError, publicApi } from "@/shared/lib/api";

vi.mock("./api", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/features/chat/socket", () => ({ disconnectSocket: vi.fn() }));

function State() {
  const session = useSession();
  return (
    <p>
      {session.checking
        ? "Checking"
        : session.user
          ? `User ${session.user.id}`
          : session.error
            ? "Retry available"
            : "Guest"}
    </p>
  );
}
function mount() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <SessionProvider>
        <State />
      </SessionProvider>
    </QueryClientProvider>,
  );
}

const originalAdapter = publicApi.defaults.adapter;
afterEach(() => { publicApi.defaults.adapter = originalAdapter; });

describe("restored sessions", () => {
  beforeEach(() => {
    useSessionStore.getState().clear();
    vi.mocked(getCurrentUser).mockReset();
  });
  it("validates a persisted token before exposing the user", async () => {
    useSessionStore
      .getState()
      .setTokens({ accessToken: "stored", sessionId: "refresh" });
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: 9,
      email: null,
      profile: null,
    });
    mount();
    expect(screen.getByText("Checking")).toBeTruthy();
    expect(await screen.findByText("User 9")).toBeTruthy();
  });
  it("restores a browser session from its cookie before validating the user", async () => {
    localStorage.setItem(sessionKey, "remembered");
    useSessionStore.getState().useStoredSession("remembered");
    publicApi.defaults.adapter = vi.fn(async (config) => {
      expect(config.withCredentials).toBe(true);
      expect(config.headers.get("X-Batgram-Session")).toBe("1");
      expect(config.headers.get("X-Session-Id")).toBe("remembered");
      expect(config.data).toBeUndefined();
      return { data: { accessToken: "in-memory", sessionId: "remembered" }, status: 200, statusText: "OK", headers: {}, config };
    });
    vi.mocked(getCurrentUser).mockResolvedValue({ id: 9, email: null, profile: null });
    mount();
    expect(screen.getByText("Checking")).toBeTruthy();
    expect(await screen.findByText("User 9")).toBeTruthy();
    expect(localStorage.getItem(sessionKey)).toBe("remembered");
    expect(localStorage.getItem("beam-session-v1")).toBeNull();
    expect(useSessionStore.getState().tokens?.accessToken).toBe("in-memory");
  });
  it("clears a rejected session", async () => {
    useSessionStore
      .getState()
      .setTokens({ accessToken: "invalid", sessionId: "refresh" });
    vi.mocked(getCurrentUser).mockRejectedValue(new ApiError("Expired", 401));
    mount();
    await waitFor(() => expect(useSessionStore.getState().tokens).toBeNull());
    expect(await screen.findByText("Guest")).toBeTruthy();
  });
  it("clears another tab's session on browser-wide logout", async () => {
    useSessionStore.getState().setTokens({ accessToken: "stored", sessionId: "refresh" });
    vi.mocked(getCurrentUser).mockResolvedValue({ id: 9, email: null, profile: null });
    mount();
    await screen.findByText("User 9");
    sessionStorage.setItem("beam-draft:9:4", "Private draft");
    act(() => {
      localStorage.removeItem(sessionKey);
      window.dispatchEvent(new StorageEvent("storage", { key: sessionKey }));
    });
    expect(useSessionStore.getState().tokens).toBeNull();
    expect(sessionStorage.getItem("beam-draft:9:4")).toBeNull();
    expect(await screen.findByText("Guest")).toBeTruthy();
  });
  it("preserves credentials when the server is temporarily unreachable", async () => {
    useSessionStore
      .getState()
      .setTokens({ accessToken: "stored", sessionId: "refresh" });
    vi.mocked(getCurrentUser).mockRejectedValue(
      new Error("Network unavailable"),
    );
    mount();
    expect(await screen.findByText("Retry available")).toBeTruthy();
    expect(useSessionStore.getState().tokens?.accessToken).toBe("stored");
  });
});
