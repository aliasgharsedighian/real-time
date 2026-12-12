import { useCallback, useEffect, useRef, useState } from "react";
import { LocateFixed, MapPin, Share, X } from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/shared/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/shared/ui/sheet";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { errorMessage } from "@/shared/lib/api";
import { createLocationMap } from "./leaflet-map";
import { mapLink, tehran, type Point } from "./coordinates";

type Props = {
  open: boolean;
  shared?: Point;
  avatarId?: string | null;
  busy: boolean;
  canSend: boolean;
  close: () => void;
  send: (point: Point) => Promise<void>;
};

function LocationPanel({ shared, avatarId, canSend, busy, send }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<ReturnType<typeof createLocationMap> | null>(null);
  const interacted = useRef(false);
  const request = useRef(0);
  const [point, setPoint] = useState(shared ?? tehran);
  const [device, setDevice] = useState<Point>();
  const [status, setStatus] = useState("");
  const [tileError, setTileError] = useState(false);
  const [actions, setActions] = useState(false);
  const [manualLink, setManualLink] = useState("");
  const locate = useCallback(() => {
    if (!navigator.geolocation || !window.isSecureContext) {
      setStatus("Device location unavailable. Move the map to choose a point.");
      return;
    }
    const id = ++request.current;
    interacted.current = false;
    setStatus("Finding your location…");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (id !== request.current || !map.current) return;
      const fix = { lat: coords.latitude, lng: coords.longitude };
      map.current.device(fix);
      setDevice(fix);
      if (!interacted.current) {
        map.current.focus(fix);
        setPoint(fix);
      }
      setStatus("");
    }, error => {
      if (map.current && id === request.current) setStatus(error.code === 1
        ? "Location access is off. Choose a point on the map."
        : "Device location unavailable. Choose a point on the map.");
    }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 10000 });
  }, []);
  useEffect(() => {
    const instance = createLocationMap(element.current!, shared ?? tehran, !!shared, setPoint, () => setTileError(true));
    map.current = instance;
    if (!shared) locate();
    return () => { map.current = null; instance.destroy(); };
  }, [shared, locate]);

  const current = device && Math.abs(device.lat - point.lat) < 0.00001 && Math.abs(device.lng - point.lng) < 0.00001;
  const destination = shared ?? point;
  const coordinates = `${destination.lat.toFixed(5)}, ${destination.lng.toFixed(5)}`;
  const target = encodeURIComponent(`${destination.lat},${destination.lng}`);
  async function share() {
    const url = mapLink(destination);
    try {
      if (navigator.share) await navigator.share({ title: "Location", url });
      else { await navigator.clipboard.writeText(url); setStatus("Location link copied."); setActions(false); }
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setManualLink(url);
    }
  }
  return <>
    <div className="relative min-h-0 flex-1 isolate">
      <div ref={element} aria-label="Location map" className="location-map absolute inset-0 z-0"
        onPointerDownCapture={() => { interacted.current = true; }}
        onWheelCapture={() => { interacted.current = true; }}
        onKeyDownCapture={() => { interacted.current = true; }} />
      {!shared && <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full pb-1">
        {current && avatarId ? <IdentityAvatar name="You" avatarId={avatarId} className="size-14 border-4 border-white bg-blue-600 shadow-md" /> :
          <MapPin className="size-14 fill-blue-600 text-white drop-shadow-lg" />}
      </div>}
      <header className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-background via-background/80 to-transparent p-4 pb-8">
        <DialogClose asChild><Button disabled={busy} className="pointer-events-auto rounded-full" variant="secondary" size="icon" aria-label="Close location"><X /></Button></DialogClose>
        <DialogTitle>Location</DialogTitle>
        {shared ? <Button className="pointer-events-auto rounded-full" variant="secondary" size="icon" aria-label="Share location" onClick={() => setActions(true)}><Share /></Button> : <span className="size-9" />}
      </header>
      <Button variant="secondary" size="icon" className="absolute bottom-8 right-3 rounded-full shadow" aria-label={shared ? "Center shared location" : "Use my location"}
        onClick={() => shared ? map.current?.focus(shared) : locate()}><LocateFixed /></Button>
    </div>
    <footer className="space-y-2 bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      {tileError && <p className="text-sm text-muted-foreground">Some map tiles could not load.</p>}
      {status && <p role="status" className="text-sm">{status}</p>}
      <p className="text-center text-xs tabular-nums text-muted-foreground" dir="ltr">{coordinates}</p>
      <Button className="h-12 w-full rounded-full" disabled={busy || (!shared && !canSend)} onClick={async () => {
        if (shared) setActions(true);
        else if (map.current) {
          try { await send(map.current.center()); } catch (error) { setStatus(errorMessage(error)); }
        }
      }}>{shared ? "Get Directions" : busy ? "Sending…" : current ? "Send My Current Location" : "Send Location"}</Button>
    </footer>
    <Sheet open={actions} onOpenChange={setActions}><SheetContent side="bottom" aria-describedby={undefined} className="mx-auto max-w-lg rounded-t-3xl p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <SheetTitle>Open In</SheetTitle>
      <div className="grid grid-cols-3 gap-2">
        {[
          ["Apple Maps", `https://maps.apple.com/?daddr=${target}`],
          ["Google Maps", `https://www.google.com/maps/dir/?api=1&destination=${target}`],
          ["Waze", `https://www.waze.com/ul?ll=${target}&navigate=yes`],
        ].map(([label, url]) => <Button asChild key={label} variant="secondary"><a href={url} target="_blank" rel="noopener noreferrer">{label}</a></Button>)}
      </div>
      <Button className="rounded-full" onClick={() => void share()}><Share /> Share</Button>
      {manualLink && <Input readOnly aria-label="Location link to copy" value={manualLink} onFocus={e => e.target.select()} />}
    </SheetContent></Sheet>
  </>;
}

export default function LocationSheet(props: Props) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ pointerId: number; startY: number }>(null);
  function cancelDrag(pointerId: number) {
    if (drag.current?.pointerId !== pointerId) return;
    drag.current = null;
    setDragging(false);
    setOffset(0);
  }
  return <Dialog open={props.open} onOpenChange={open => { if (!open && !props.busy) props.close(); }}>
    <DialogContent showCloseButton={false} aria-describedby={undefined}
      style={{ translate: `0 ${offset}px` }}
      onCloseAutoFocus={() => {
        drag.current = null;
        setDragging(false);
        setOffset(0);
      }}
      className={`inset-x-0 top-auto bottom-0 left-0 mx-auto flex h-[85dvh] max-h-[52rem] max-w-2xl translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-t-3xl rounded-b-none bg-card p-0 duration-250 ease-out sm:max-w-2xl data-[state=open]:zoom-in-100 data-[state=closed]:zoom-out-100 data-[state=open]:slide-in-from-bottom data-[state=closed]:slide-out-to-bottom motion-reduce:animate-none! ${!dragging && props.open ? "motion-safe:transition-[translate]" : ""}`}>
      <button type="button" aria-label="Drag down to close location" disabled={props.busy}
        className="grid h-10 shrink-0 cursor-grab touch-none place-items-center rounded-t-3xl hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:cursor-grabbing"
        onPointerDown={(event) => {
          if (event.button !== 0 || drag.current) return;
          drag.current = { pointerId: event.pointerId, startY: event.clientY };
          event.currentTarget.setPointerCapture?.(event.pointerId);
          setDragging(true);
        }}
        onPointerMove={(event) => {
          const gesture = drag.current;
          if (!gesture || gesture.pointerId !== event.pointerId) return;
          setOffset(Math.max(0, event.clientY - gesture.startY));
        }}
        onPointerUp={(event) => {
          const gesture = drag.current;
          if (!gesture || gesture.pointerId !== event.pointerId) return;
          const distance = event.clientY - gesture.startY;
          drag.current = null;
          setDragging(false);
          if (distance >= 100 && !props.busy) {
            setOffset(distance);
            props.close();
          } else {
            setOffset(0);
          }
        }}
        onPointerCancel={(event) => cancelDrag(event.pointerId)}
        onLostPointerCapture={(event) => cancelDrag(event.pointerId)}
        onClick={(event) => { if (event.detail === 0) props.close(); }}>
        <span className="h-1.5 w-11 rounded-full bg-muted-foreground/50" aria-hidden="true" />
      </button>
      <LocationPanel {...props} />
    </DialogContent>
  </Dialog>;
}
