import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { errorMessage } from "@/shared/lib/api";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/ui/dialog";

type ImageSize = { width: number; height: number };
type Crop = { x: number; y: number; size: number };
type Corner = { label: string; x: -1 | 1; y: -1 | 1; className: string };
const corners: Corner[] = [
  { label: "top left", x: -1, y: -1, className: "cursor-nwse-resize" },
  { label: "top right", x: 1, y: -1, className: "cursor-nesw-resize [&_span]:rotate-90" },
  { label: "bottom right", x: 1, y: 1, className: "cursor-nwse-resize [&_span]:rotate-180" },
  { label: "bottom left", x: -1, y: 1, className: "cursor-nesw-resize [&_span]:-rotate-90" },
];

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function adjustCrop(crop: Crop, image: ImageSize, dx: number, dy: number, corner?: Corner): Crop {
  if (!corner) {
    return {
      ...crop,
      x: clamp(crop.x + dx, 0, image.width - crop.size),
      y: clamp(crop.y + dy, 0, image.height - crop.size),
    };
  }
  // Resizing keeps the opposite corner anchored.
  const anchorX = corner.x === -1 ? crop.x + crop.size : crop.x;
  const anchorY = corner.y === -1 ? crop.y + crop.size : crop.y;
  const maxWidth = corner.x === -1 ? anchorX : image.width - anchorX;
  const maxHeight = corner.y === -1 ? anchorY : image.height - anchorY;
  const size = clamp(
    crop.size + (dx * corner.x + dy * corner.y) / 2,
    Math.max(1, Math.min(image.width, image.height) / 4),
    Math.min(maxWidth, maxHeight),
  );
  return {
    x: corner.x === -1 ? anchorX - size : anchorX,
    y: corner.y === -1 ? anchorY - size : anchorY,
    size,
  };
}

async function cropImage(image: HTMLImageElement, crop: Crop) {
  const size = Math.min(512, Math.max(1, Math.round(crop.size)));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not crop the photo.");
  context.imageSmoothingQuality = "high";
  context.drawImage(image, crop.x, crop.y, crop.size, crop.size, 0, 0, size, size);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.94));
  if (!blob) throw new Error("Could not crop the photo.");
  return new File([blob], blob.type === "image/webp" ? "profile-photo.webp" : "profile-photo.png", {
    type: blob.type,
  });
}

export function AvatarCropDialog({
  file,
  onClose,
  restoreFocus,
  onSave,
}: {
  file: File;
  onClose: () => void;
  restoreFocus: () => void;
  onSave: (crop: File, signal: AbortSignal, reportProgress: (progress: number) => void) => Promise<void>;
}) {
  const image = useRef<HTMLImageElement>(null);
  const upload = useRef<AbortController>(null);
  const [source, setSource] = useState<string>();
  const [dimensions, setDimensions] = useState<ImageSize>();
  const [crop, setCrop] = useState<Crop>();
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState("");
  const pointer = useRef<{
    id: number;
    x: number;
    y: number;
    scale: number;
    crop: Crop;
    corner?: Corner;
  }>(null);
  const pending = progress !== undefined;
  const cropStyle = crop && dimensions && {
    left: `${crop.x / dimensions.width * 100}%`,
    top: `${crop.y / dimensions.height * 100}%`,
    width: `${crop.size / dimensions.width * 100}%`,
    height: `${crop.size / dimensions.height * 100}%`,
  };

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSource(url);
    return () => {
      upload.current?.abort();
      URL.revokeObjectURL(url);
    };
  }, [file]);

  function beginDrag(event: PointerEvent<HTMLButtonElement>, corner?: Corner) {
    if (event.button !== 0 || !dimensions || !crop || !image.current || pointer.current || pending) return;
    const rect = image.current.getBoundingClientRect();
    if (!rect.width) return;
    pointer.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      scale: dimensions.width / rect.width,
      crop,
      corner,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function drag(event: PointerEvent<HTMLButtonElement>) {
    const start = pointer.current;
    if (!start || event.pointerId !== start.id || !dimensions || pending) return;
    setCrop(adjustCrop(
      start.crop,
      dimensions,
      (event.clientX - start.x) * start.scale,
      (event.clientY - start.y) * start.scale,
      start.corner,
    ));
  }

  function stopDrag(event: PointerEvent<HTMLButtonElement>) {
    if (pointer.current?.id === event.pointerId) pointer.current = null;
  }

  function adjustWithKeys(event: KeyboardEvent<HTMLButtonElement>, corner?: Corner) {
    if (!dimensions || !crop || pending) return;
    const step = Math.max(1, Math.min(dimensions.width, dimensions.height) * (event.shiftKey ? 0.05 : 0.01));
    const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
    const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    setCrop(adjustCrop(crop, dimensions, dx, dy, corner));
  }

  function cropControls(corner?: Corner) {
    return {
      disabled: pending,
      onPointerDown: (event: PointerEvent<HTMLButtonElement>) => beginDrag(event, corner),
      onPointerMove: drag,
      onPointerUp: stopDrag,
      onLostPointerCapture: stopDrag,
      onPointerCancel: stopDrag,
      onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => adjustWithKeys(event, corner),
    };
  }

  async function save() {
    if (!crop || !image.current || upload.current) return;
    const request = new AbortController();
    upload.current = request;
    setProgress(0);
    setError("");
    try {
      const file = await cropImage(image.current, crop);
      if (request.signal.aborted) return;
      await onSave(file, request.signal, setProgress);
      if (!request.signal.aborted) onClose();
    } catch (error) {
      if (!request.signal.aborted) setError(errorMessage(error));
    } finally {
      upload.current = null;
      if (!request.signal.aborted) setProgress(undefined);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restoreFocus();
        }}
        onInteractOutside={(event) => event.preventDefault()}
        className="flex h-dvh max-h-dvh max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-slate-950 p-0 text-white sm:h-[min(46rem,calc(100dvh-2rem))] sm:max-w-2xl sm:rounded-2xl"
      >
        <header className="px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-2">
          <DialogTitle>Crop profile photo</DialogTitle>
          <DialogDescription className="mt-1 text-slate-300">
            Drag the crop to move it. Drag a corner to resize it. You can also use the arrow keys.
          </DialogDescription>
        </header>
        <div className="min-h-0 flex-1 p-5">
          <div className="grid size-full place-items-center [container-type:size]">
            {source && (
              <div
                className="relative select-none"
                style={dimensions ? {
                  width: `min(100cqw, ${(dimensions.width / dimensions.height) * 100}cqh)`,
                  aspectRatio: dimensions.width / dimensions.height,
                } : undefined}
              >
                <img
                  ref={image}
                  src={source}
                  alt=""
                  draggable={false}
                  className={cn("block w-full", !dimensions && "invisible size-0")}
                  onLoad={({ currentTarget }) => {
                    const { naturalWidth: width, naturalHeight: height } = currentTarget;
                    if (!width || !height) {
                      setError("Could not open this photo. Choose another image.");
                      return;
                    }
                    const size = Math.min(width, height);
                    setDimensions({ width, height });
                    setCrop({ x: (width - size) / 2, y: (height - size) / 2, size });
                  }}
                  onError={() => setError("Could not open this photo. Choose another image.")}
                />
                {cropStyle && (
                  <>
                    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                      <div className="absolute rounded-full border border-white/75 shadow-[0_0_0_100vmax_rgb(2_6_23_/_62%)]" style={cropStyle} />
                    </div>
                    <div className="absolute" style={cropStyle}>
                      <button
                        type="button"
                        aria-label="Move crop"
                        className="absolute inset-0 touch-none cursor-move rounded-full outline-offset-2 focus-visible:outline-2 focus-visible:outline-white"
                        {...cropControls()}
                      />
                      {corners.map((corner) => (
                        <button
                          key={corner.label}
                          type="button"
                          aria-label={`Resize from ${corner.label}`}
                          className={cn(
                            "absolute size-10 -translate-x-1/2 -translate-y-1/2 touch-none rounded-md focus-visible:outline-2 focus-visible:outline-white",
                            corner.className,
                          )}
                          style={{ left: corner.x === -1 ? 0 : "100%", top: corner.y === -1 ? 0 : "100%" }}
                          {...cropControls(corner)}
                        >
                          <span className="pointer-events-none absolute top-1/2 left-1/2 size-5 origin-top-left border-t-[3px] border-l-[3px] border-white" />
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
        <footer className="border-t border-white/10 bg-black/25 px-4 pt-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
          {!crop && !error && <p role="status" className="mb-2 text-sm text-slate-300">Loading photo…</p>}
          {error && <p role="alert" className="mb-2 text-sm text-red-300">{error}</p>}
          {pending && (
            <p role="status" className="mb-2 text-sm text-slate-300">
              {progress < 100 ? `Uploading… ${progress}%` : "Optimizing and saving photo…"}
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <Button variant="ghost" className="min-h-11 hover:bg-white/10 hover:text-white" disabled={pending} onClick={onClose}>
              Cancel
            </Button>
            <Button className="min-h-11" disabled={pending || !crop} onClick={() => void save()}>
              Set Photo
            </Button>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
