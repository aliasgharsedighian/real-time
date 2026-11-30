import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { toast } from "sonner";
import {
  DialogDescription,
  DialogOverlay,
  DialogTitle,
} from "@/shared/ui/dialog";
import { errorMessage } from "@/shared/lib/api";
import { cn } from "@/shared/lib/utils";
import type { DeletionScope } from "../types";

export function DeleteOptions({
  variant,
  title,
  description,
  avatar,
  anchor,
  everyoneLabel,
  onClose,
  onConfirm,
}: {
  variant: "chat" | "single" | "selection";
  title: string;
  description: ReactNode;
  avatar?: ReactNode;
  anchor?: HTMLElement;
  everyoneLabel?: string;
  onClose: () => void;
  onConfirm: (scope: DeletionScope) => Promise<void>;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState<DeletionScope>();
  const [bounds, setBounds] = useState(() => anchor?.getBoundingClientRect());
  useLayoutEffect(() => {
    if (!anchor) return;
    const update = () => setBounds(anchor.getBoundingClientRect());
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    update();
    return () => {
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, [anchor]);

  const single = variant === "single";
  const anchored = single && bounds && bounds.width > 0 && bounds.height > 0;
  const width = Math.min(300, window.innerWidth - 24);
  const viewportBottom = window.visualViewport
    ? window.visualViewport.offsetTop + window.visualViewport.height
    : window.innerHeight;
  const below = bounds ? viewportBottom - bounds.bottom - 12 : 0;
  const above = bounds
    ? bounds.top - (window.visualViewport?.offsetTop ?? 0) - 12
    : 0;
  const panelHeight = everyoneLabel ? 128 : 80;
  const placeBelow = below >= panelHeight || below >= above;
  const available = placeBelow ? below : above;
  const viewportInset = window.innerHeight - viewportBottom;
  const clipPath = anchored
    ? `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${bounds.left}px ${bounds.top}px, ${bounds.right}px ${bounds.top}px, ${bounds.right}px ${bounds.bottom}px, ${bounds.left}px ${bounds.bottom}px, ${bounds.left}px ${bounds.top}px)`
    : undefined;

  function action(scope: DeletionScope, label: string) {
    return (
      <button
        type="button"
        disabled={!!busy}
        className={cn(
          "min-h-12 w-full px-4 py-2 text-sm font-semibold text-destructive hover:bg-muted/80 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:opacity-60",
          variant === "chat" && "rounded-full bg-muted/60",
          single && "text-start",
        )}
        onClick={async () => {
          setBusy(scope);
          try {
            await onConfirm(scope);
            onClose();
          } catch (error) {
            toast.error(errorMessage(error));
          } finally {
            setBusy(undefined);
          }
        }}
      >
        {busy === scope ? "Deleting…" : label}
      </button>
    );
  }

  const forMe = action("me", "Delete for me");
  const forEveryone = everyoneLabel && action("everyone", everyoneLabel);
  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(open) => !open && !busy && onClose()}
    >
      <DialogPrimitive.Portal>
        <DialogOverlay
          className={
            single
              ? "bg-background/45 backdrop-blur-lg"
              : "bg-black/45 backdrop-blur-[2px]"
          }
          style={{ clipPath }}
        />
        <DialogPrimitive.Content
          data-message-menu
          aria-busy={!!busy}
          onOpenAutoFocus={(event) => {
            if (cancel.current) {
              event.preventDefault();
              cancel.current.focus({ preventScroll: true });
            }
          }}
          className={cn(
            "fixed z-50 grid gap-2 outline-none",
            variant === "selection"
              ? "bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 w-[calc(100%-1.5rem)] max-w-sm -translate-x-1/2"
              : !anchored &&
                  "left-1/2 top-1/2 w-[calc(100%-2rem)] max-w-[22rem] -translate-x-1/2 -translate-y-1/2",
          )}
          style={
            anchored
              ? {
                  width,
                  left: Math.max(
                    12,
                    Math.min(
                      bounds.right - width,
                      window.innerWidth - width - 12,
                    ),
                  ),
                  top:
                    placeBelow && available >= 56
                      ? bounds.bottom + 8
                      : undefined,
                  bottom:
                    available < 56
                      ? viewportInset + 12
                      : placeBelow
                        ? undefined
                        : window.innerHeight - bounds.top + 8,
                  maxHeight: available < 56 ? panelHeight : available,
                }
              : undefined
          }
        >
          <div
            className={cn(
              "overflow-auto rounded-2xl border border-border/80 bg-popover/95 shadow-2xl backdrop-blur-xl",
              variant === "chat"
                ? "space-y-2 rounded-3xl p-4"
                : "divide-y divide-border/70",
              anchored && "min-h-0",
            )}
          >
            <div
              className={cn(
                single
                  ? "sr-only"
                  : "grid justify-items-center gap-2 px-4 pb-4 pt-5 text-center",
              )}
            >
              {avatar}
              <DialogTitle className="text-center">{title}</DialogTitle>
              <DialogDescription className="text-center">
                {description}
              </DialogDescription>
            </div>
            {variant === "chat" ? forMe : forEveryone}
            {variant === "chat" ? forEveryone : forMe}
            {variant === "chat" && (
              <DialogPrimitive.Close
                ref={cancel}
                disabled={!!busy}
                className="min-h-12 w-full rounded-full bg-muted/60 text-sm font-semibold hover:bg-muted"
              >
                Cancel
              </DialogPrimitive.Close>
            )}
          </div>
          {variant === "selection" && (
            <DialogPrimitive.Close
              ref={cancel}
              disabled={!!busy}
              className="min-h-12 rounded-2xl border border-border/80 bg-popover text-sm font-semibold text-brand shadow-lg hover:bg-muted"
            >
              Cancel
            </DialogPrimitive.Close>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
