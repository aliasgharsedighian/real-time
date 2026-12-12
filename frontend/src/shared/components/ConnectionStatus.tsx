import { useContext } from "react";
import { LoaderCircle } from "lucide-react";
import { HttpConnectionContext } from "@/shared/lib/connection";
import { useSocketUnavailable } from "@/shared/lib/socket-availability";

export function ConnectionStatus({ className }: { className?: string }) {
  const connection = useContext(HttpConnectionContext);
  const socketUnavailable = useSocketUnavailable();
  const message = connection === "internet" ? "Waiting for internet…"
    : connection === "server" || socketUnavailable ? "Connecting…"
    : "";

  return (
    <div role={message ? "status" : undefined} className={className}>
      {message && (
        <span className="inline-flex max-w-full items-center gap-2 rounded-full border border-sidebar-border bg-sidebar px-3 py-1.5 text-xs text-muted-foreground shadow-sm">
          <LoaderCircle aria-hidden="true" className="size-4 shrink-0 text-brand motion-safe:animate-spin" />
          {message}
        </span>
      )}
    </div>
  );
}
