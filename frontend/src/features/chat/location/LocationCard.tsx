import { MapPin } from "lucide-react";
import type { ReactNode } from "react";
import type { Point } from "./coordinates";
import { previewTiles, tileSource } from "./tiles";
import "./location.css";

export function LocationCard({ point, open, overlay }: { point: Point; open: () => void; overlay: ReactNode }) {
  return (
    <div className="relative h-32 w-64 max-w-full overflow-hidden rounded-xl bg-muted">
      <button type="button" onClick={open} aria-label="Open shared location" className="absolute inset-0 w-full overflow-hidden">
        {previewTiles(point).map(tile => (
          <img key={tile.url} src={tile.url} loading="lazy" decoding="async" alt=""
            className="location-tile pointer-events-none absolute size-64 max-w-none"
            style={{ left: `calc(50% + ${tile.left}px)`, top: `calc(50% + ${tile.top}px)` }} />
        ))}
        <MapPin aria-hidden="true" className="absolute left-1/2 top-1/2 size-10 -translate-x-1/2 -translate-y-full fill-blue-600 text-white drop-shadow-lg" />
      </button>
      <a href={tileSource.license} target="_blank" rel="noreferrer" className="absolute bottom-1 left-1 max-w-[calc(100%-5.5rem)] rounded bg-black/70 px-1 text-[10px] leading-4 text-white">{tileSource.credit}</a>
      <div className="absolute right-2 bottom-2 flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] leading-4 whitespace-nowrap text-white">
        {overlay}
      </div>
    </div>
  );
}
