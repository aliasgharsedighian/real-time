import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  LogOut,
  Monitor,
  MoreHorizontal,
  Smartphone,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useSessionStore } from "@/features/auth/session-store";
import { errorMessage } from "@/shared/lib/api";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import {
  listDeviceSessions,
  revokeDeviceSession,
  type DeviceSession,
} from "./devices-api";

const activityDate = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function deviceName(device: DeviceSession) {
  return device.deviceName ?? "Browser session";
}

function DeviceRow({
  device,
  onLogout,
}: {
  device: DeviceSession;
  onLogout?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const press = useRef<{
    timer: ReturnType<typeof setTimeout>;
    x: number;
    y: number;
  } | null>(null);
  function cancelPress() {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  }
  useEffect(() => cancelPress, []);
  const Icon =
    device.deviceName && /iOS|Android/.test(device.deviceName)
      ? Smartphone
      : Monitor;
  const name = deviceName(device);

  return (
    <li
      className="flex min-h-20 items-center gap-3 px-4 py-3 [&+li]:border-t sm:gap-4 sm:px-5 select-none [touch-action:pan-y] [-webkit-touch-callout:none]"
      onContextMenu={
        onLogout
          ? (event) => {
              event.preventDefault();
              cancelPress();
              setMenuOpen(true);
            }
          : undefined
      }
      onPointerDown={(event) => {
        if (
          !onLogout ||
          (event.pointerType !== "touch" && event.pointerType !== "pen") ||
          !event.isPrimary ||
          (event.target as HTMLElement).closest("button")
        )
          return;
        cancelPress();
        press.current = {
          x: event.clientX,
          y: event.clientY,
          timer: setTimeout(() => {
            press.current = null;
            setMenuOpen(true);
          }, 550),
        };
      }}
      onPointerMove={(event) => {
        const start = press.current;
        if (
          start &&
          Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10
        )
          cancelPress();
      }}
      onPointerUp={cancelPress}
      onPointerLeave={cancelPress}
      onPointerCancel={cancelPress}
    >
      <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-brand">
        <Icon className="size-5" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-semibold sm:text-base">{name}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {device.current ? (
            "Signed in on this device"
          ) : device.lastActiveAt ? (
            <>
              Last active{" "}
              <time dateTime={device.lastActiveAt}>
                {activityDate.format(new Date(device.lastActiveAt))}
              </time>
            </>
          ) : (
            "Activity unavailable"
          )}
        </p>
      </div>
      {onLogout && (
        <Popover open={menuOpen} onOpenChange={setMenuOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11 shrink-0"
              aria-label={`Actions for ${name}`}
            >
              <MoreHorizontal aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-48 rounded-xl p-1.5">
            <Button
              type="button"
              variant="ghost"
              className="w-full justify-start text-destructive hover:text-destructive"
              onClick={() => {
                setMenuOpen(false);
                onLogout();
              }}
            >
              <LogOut aria-hidden="true" /> Log out device
            </Button>
          </PopoverContent>
        </Popover>
      )}
    </li>
  );
}

export default function DevicesPage() {
  const sessionId = useSessionStore((state) => state.sessionId);
  const cache = useQueryClient();
  const key = ["device-sessions", sessionId] as const;
  const [selected, setSelected] = useState<DeviceSession | null>(null);
  const devices = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => listDeviceSessions(sessionId ?? undefined, signal),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  const revoke = useMutation({
    mutationFn: (id: string) => revokeDeviceSession(id, sessionId ?? undefined),
    onSuccess: (_, id) => {
      cache.setQueryData<DeviceSession[]>(key, (previous) =>
        previous?.filter((device) => device.id !== id),
      );
      void cache.invalidateQueries({ queryKey: key });
      setSelected(null);
      toast.success("Device logged out");
    },
    onError: () => {
      void devices.refetch();
    },
  });
  const current = devices.data?.find((device) => device.current);
  const others = devices.data?.filter((device) => !device.current) ?? [];

  return (
    <div className="brand-scene flex-1 px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-xl space-y-6">
        <Link
          to="/dashboard/profile"
          className="hidden items-center gap-2 text-sm text-muted-foreground hover:text-foreground md:inline-flex"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Back to profile
        </Link>
        {devices.isPending && (
          <p role="status" className="text-sm text-muted-foreground">
            Loading your devices…
          </p>
        )}
        {devices.isError && (
          <div className="brand-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
            <p role="alert" className="text-sm">
              {errorMessage(devices.error)}
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => void devices.refetch()}
            >
              Try again
            </Button>
          </div>
        )}
        {current && (
          <section aria-labelledby="current-device">
            <h2
              id="current-device"
              className="mb-2 px-1 text-sm font-semibold text-muted-foreground"
            >
              This device
            </h2>
            <ul className="brand-panel rounded-2xl">
              <DeviceRow device={current} />
            </ul>
          </section>
        )}
        {devices.data && (
          <section aria-labelledby="other-devices">
            <h2
              id="other-devices"
              className="mb-2 px-1 text-sm font-semibold text-muted-foreground"
            >
              Other devices
            </h2>
            {others.length ? (
              <ul className="brand-panel rounded-2xl">
                {others.map((device) => (
                  <DeviceRow
                    key={device.id}
                    device={device}
                    onLogout={() => {
                      revoke.reset();
                      setSelected(device);
                    }}
                  />
                ))}
              </ul>
            ) : (
              <p className="brand-panel rounded-2xl p-4 text-sm text-muted-foreground">
                No other devices are signed in.
              </p>
            )}
          </section>
        )}
      </div>
      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open && !revoke.isPending) setSelected(null);
        }}
      >
        <DialogContent showCloseButton={!revoke.isPending}>
          <DialogHeader>
            <DialogTitle>Log out this device?</DialogTitle>
            <DialogDescription>
              {selected &&
                `${deviceName(selected)} will need to sign in again to use BatGram.`}
            </DialogDescription>
          </DialogHeader>
          {revoke.isError && (
            <p role="alert" className="break-words text-sm text-destructive">
              {errorMessage(revoke.error)}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={revoke.isPending}
              onClick={() => setSelected(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={revoke.isPending}
              onClick={() => selected && revoke.mutate(selected.id)}
            >
              {revoke.isPending ? "Logging out…" : "Log out device"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
