import type { Socket } from "socket.io-client";
import { setSocketActive } from "./socket";

export const SOCKET_IDLE_TIMEOUT_MS = 60_000;

const activityEvents = [
  "pointerdown",
  "pointermove",
  "keydown",
  "wheel",
  "input",
  "click",
] as const;

const operations = new Set<() => void>();
const operationListeners = new Set<() => void>();

export function holdSocketForOperation() {
  const release = () => {
    if (operations.delete(release) && !operations.size)
      for (const listener of operationListeners) listener();
  };
  operations.add(release);
  if (operations.size === 1)
    for (const listener of operationListeners) listener();
  return release;
}

export function trackSocketActivity(socket: Socket) {
  let active = false;
  let lastActivity = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const setActive = (next: boolean) => {
    if (active === next) return;
    active = next;
    setSocketActive(socket, next);
  };
  const checkIdle = () => {
    clearTimeout(timer);
    timer = undefined;
    if (!active || operations.size) return;
    const remaining = SOCKET_IDLE_TIMEOUT_MS - (Date.now() - lastActivity);
    if (remaining > 0) timer = setTimeout(checkIdle, remaining);
    else setActive(false);
  };
  const wake = () => {
    if (document.visibilityState !== "visible") return;
    lastActivity = Date.now();
    setActive(true);
    if (timer === undefined) checkIdle();
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === "visible") wake();
    else checkIdle();
  };
  const onOperationChange = () => {
    if (!operations.size) lastActivity = Date.now();
    checkIdle();
  };

  operationListeners.add(onOperationChange);
  for (const event of activityEvents)
    window.addEventListener(event, wake, { capture: true, passive: true });
  window.addEventListener("focus", wake);
  window.addEventListener("pageshow", wake);
  document.addEventListener("visibilitychange", onVisibilityChange);
  wake();

  return () => {
    operationListeners.delete(onOperationChange);
    clearTimeout(timer);
    for (const event of activityEvents)
      window.removeEventListener(event, wake, true);
    window.removeEventListener("focus", wake);
    window.removeEventListener("pageshow", wake);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    setActive(false);
  };
}
