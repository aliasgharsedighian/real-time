import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw, ServerOff, WifiOff } from "lucide-react";
import { env } from "@/shared/lib/env";
import { useSocketUnavailable } from "@/shared/lib/socket-availability";
import { Button } from "@/shared/ui/button";

type Connection = "internet" | "server" | "available";
const probeUrl = new URL("auth/user-info", env.apiUrl);

export function ConnectionGate({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<Connection>(
    () => navigator.onLine ? "available" : "internet",
  );
  const [checking, setChecking] = useState(false);
  const retry = useRef<() => void>(() => {});
  const screen = useRef<HTMLDialogElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const socketUnavailable = useSocketUnavailable();
  const cache = useQueryClient();
  const unavailable = connection !== "available" || socketUnavailable;
  const hadHttpOutage = useRef(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let request: AbortController | undefined;

    const stop = () => {
      clearTimeout(timer);
      request?.abort();
      request = undefined;
      setChecking(false);
    };
    const offline = () => {
      stop();
      setConnection("internet");
    };
    const check = async () => {
      clearTimeout(timer);
      if (!navigator.onLine) { offline(); return; }
      if (request) return;

      const current = new AbortController();
      request = current;
      setChecking(true);
      const timeout = setTimeout(() => current.abort(), 5_000);
      let reachable = false;
      try {
        // A JSON 401 from the existing endpoint proves the API answered.
        // The probe never sends session credentials or goes through token refresh.
        const response = await fetch(probeUrl, {
          cache: "no-store",
          credentials: "omit",
          redirect: "error",
          signal: current.signal,
        });
        reachable = (response.ok || response.status === 401) &&
          !!response.headers.get("content-type")?.includes("application/json");
      } catch {
        // A network error or timeout leaves the API unreachable.
      } finally {
        clearTimeout(timeout);
      }

      if (request !== current) return;
      request = undefined;
      setChecking(false);
      if (!navigator.onLine) { offline(); return; }
      setConnection(reachable ? "available" : "server");
      if (document.visibilityState === "visible")
        timer = setTimeout(check, reachable ? 30_000 : 5_000);
    };
    const visible = () => {
      if (document.visibilityState === "visible") void check();
      else clearTimeout(timer);
    };
    const checkNow = () => { void check(); };
    retry.current = checkNow;
    window.addEventListener("offline", offline);
    window.addEventListener("online", checkNow);
    window.addEventListener("pageshow", checkNow);
    document.addEventListener("visibilitychange", visible);
    visible();

    return () => {
      clearTimeout(timer);
      request?.abort();
      request = undefined;
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", checkNow);
      window.removeEventListener("pageshow", checkNow);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);

  useEffect(() => {
    if (connection !== "available") hadHttpOutage.current = true;
    else if (hadHttpOutage.current) {
      hadHttpOutage.current = false;
      void cache.refetchQueries({ type: "active", predicate: (query) => query.state.status === "error" });
    }
  }, [cache, connection]);

  useEffect(() => {
    const dialog = screen.current;
    if (!unavailable || !dialog) return;
    dialog.showModal();
    retryButton.current?.focus();
    return () => dialog.close();
  }, [unavailable]);

  const internetOffline = connection === "internet";
  const Icon = internetOffline ? WifiOff : ServerOff;

  return (
    <>
      <div className="contents" inert={unavailable} aria-hidden={unavailable || undefined}>
        {children}
      </div>
      {unavailable && (
        <dialog ref={screen} aria-labelledby="connection-title"
          onCancel={(event) => event.preventDefault()} onKeyDown={(event) => event.stopPropagation()}
          className="pointer-events-auto fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-auto bg-background p-5 text-foreground open:grid sm:p-8">
          <main className="m-auto w-full max-w-sm rounded-3xl border border-border bg-card px-6 py-9 text-center shadow-xl sm:px-9">
            <div className="relative mx-auto mb-7 size-16">
              <img src="/icons/icon-192.png" alt="BatGram" className="size-full rounded-2xl" />
              <span className="absolute -bottom-2 -right-2 grid size-8 place-items-center rounded-full border-2 border-card bg-accent text-accent-foreground">
                <Icon aria-hidden="true" size={16} />
              </span>
            </div>
            <div role="status">
              <h1 id="connection-title" className="text-2xl font-semibold tracking-tight">
                {internetOffline ? "You’re offline" : socketUnavailable && connection === "available" ? "Chat connection unavailable" : "Can’t reach BatGram"}
              </h1>
              <p className="mx-auto mt-3 max-w-xs text-sm leading-6 text-muted-foreground">
                {internetOffline
                  ? "Reconnect to Wi-Fi or mobile data to continue."
                  : "BatGram will reconnect automatically when the server is available."}
              </p>
            </div>
            <Button ref={retryButton} type="button" aria-disabled={checking}
              className="mt-7 h-11 w-full rounded-xl aria-disabled:opacity-70"
              onClick={() => { if (!checking) retry.current(); }}>
              <RefreshCw aria-hidden="true" className={checking ? "motion-safe:animate-spin" : undefined} />
              {checking ? "Checking connection…" : "Try again"}
            </Button>
          </main>
        </dialog>
      )}
    </>
  );
}
