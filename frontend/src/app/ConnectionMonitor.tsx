import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { isConnectionError } from "@/shared/lib/api";
import { HttpConnectionContext, type HttpConnection } from "@/shared/lib/connection";
import { env } from "@/shared/lib/env";

const probeUrl = new URL("health", env.apiUrl);

export function ConnectionMonitor({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<HttpConnection>(
    () => navigator.onLine ? "available" : "internet",
  );
  const cache = useQueryClient();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let request: AbortController | undefined;
    let lastProbe = -Infinity;
    let hadOutage = !navigator.onLine;

    const offline = () => {
      clearTimeout(timer);
      request?.abort();
      request = undefined;
      hadOutage = true;
      setConnection("internet");
    };
    const check = async () => {
      clearTimeout(timer);
      if (!navigator.onLine) { offline(); return; }
      if (request) return;

      const current = new AbortController();
      request = current;
      lastProbe = Date.now();
      const timeout = setTimeout(() => current.abort(), 5_000);
      let reachable = false;
      try {
        const response = await fetch(probeUrl, {
          cache: "no-store",
          credentials: "omit",
          redirect: "error",
          signal: current.signal,
        });
        reachable = response.ok &&
          !!response.headers.get("content-type")?.includes("application/json");
      } catch {
        // A network error or timeout leaves the API unreachable.
      } finally {
        clearTimeout(timeout);
      }

      if (request !== current) return;
      request = undefined;
      if (!navigator.onLine) { offline(); return; }
      const recovered = reachable && hadOutage;
      hadOutage = !reachable;
      setConnection(reachable ? "available" : "server");
      if (reachable)
        void cache.refetchQueries({
          type: "active",
          predicate: ({ state }) => isConnectionError(state.error, recovered),
        }, { cancelRefetch: false });
      if (document.visibilityState === "visible")
        timer = setTimeout(check, reachable ? 30_000 : 5_000);
    };
    const visible = () => {
      if (document.visibilityState === "visible") void check();
      else clearTimeout(timer);
    };
    const checkNow = () => { void check(); };
    const unsubscribe = cache.getQueryCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "error" &&
        isConnectionError(event.action.error) && Date.now() - lastProbe >= 5_000 &&
        document.visibilityState === "visible")
        checkNow();
    });
    window.addEventListener("offline", offline);
    window.addEventListener("online", checkNow);
    window.addEventListener("pageshow", checkNow);
    document.addEventListener("visibilitychange", visible);
    visible();

    return () => {
      unsubscribe();
      clearTimeout(timer);
      request?.abort();
      request = undefined;
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", checkNow);
      window.removeEventListener("pageshow", checkNow);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [cache]);

  return (
    <HttpConnectionContext.Provider value={connection}>
      {children}
    </HttpConnectionContext.Provider>
  );
}
