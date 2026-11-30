import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Socket } from "socket.io-client";
import { setSocketActive } from "./socket";
import {
  holdSocketForOperation,
  SOCKET_IDLE_TIMEOUT_MS,
  trackSocketActivity,
} from "./socket-activity";

vi.mock("./socket", () => ({ setSocketActive: vi.fn() }));

const socket = {} as Socket;
let visibility: DocumentVisibilityState;
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
});

afterEach(() => {
  stop?.();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("socket idle lifecycle", () => {
  it("uses the last interaction as the deadline and wakes on keyboard input", () => {
    stop = trackSocketActivity(socket);
    expect(setSocketActive).toHaveBeenCalledExactlyOnceWith(socket, true);

    vi.advanceTimersByTime(SOCKET_IDLE_TIMEOUT_MS - 1);
    window.dispatchEvent(new Event("pointermove"));
    vi.advanceTimersByTime(SOCKET_IDLE_TIMEOUT_MS - 1);
    expect(setSocketActive).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    expect(setSocketActive).toHaveBeenLastCalledWith(socket, false);
    window.dispatchEvent(new Event("keydown"));
    expect(setSocketActive).toHaveBeenLastCalledWith(socket, true);
  });

  it("sleeps in a background tab and wakes only when visible again", () => {
    stop = trackSocketActivity(socket);
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(SOCKET_IDLE_TIMEOUT_MS);
    expect(setSocketActive).toHaveBeenLastCalledWith(socket, false);

    window.dispatchEvent(new Event("focus"));
    expect(setSocketActive).toHaveBeenCalledTimes(2);
    visibility = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    expect(setSocketActive).toHaveBeenLastCalledWith(socket, true);

    stop();
    expect(setSocketActive).toHaveBeenLastCalledWith(socket, false);
    window.dispatchEvent(new Event("pageshow"));
    vi.advanceTimersByTime(SOCKET_IDLE_TIMEOUT_MS);
    expect(setSocketActive).toHaveBeenCalledTimes(4);
  });

  it("keeps the socket open until all live operations finish", () => {
    stop = trackSocketActivity(socket);
    const finishCall = holdSocketForOperation();
    const finishUpload = holdSocketForOperation();
    try {
      vi.advanceTimersByTime(2 * SOCKET_IDLE_TIMEOUT_MS);
      finishCall();
      vi.advanceTimersByTime(SOCKET_IDLE_TIMEOUT_MS);
      expect(setSocketActive).toHaveBeenCalledTimes(1);

      finishUpload();
      vi.advanceTimersByTime(SOCKET_IDLE_TIMEOUT_MS);
      expect(setSocketActive).toHaveBeenLastCalledWith(socket, false);
    } finally {
      finishCall();
      finishUpload();
    }
  });
});
