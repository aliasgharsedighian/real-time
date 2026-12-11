import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Point } from "./coordinates";
import { tileSource } from "./tiles";

export function createLocationMap(element: HTMLElement, start: Point, viewing: boolean,
  onCenter: (point: Point) => void, onTileError: () => void) {
  const map = L.map(element, {
    zoomControl: false, minZoom: 2, maxZoom: 19,
    maxBounds: [[-85.0511, -Infinity], [85.0511, Infinity]],
    maxBoundsViscosity: 1,
  }).setView(start, 15);
  L.control.zoom({ position: "bottomleft" }).addTo(map);
  const tiles = L.tileLayer(tileSource.url, {
    attribution: `<a href="${tileSource.license}" target="_blank" rel="noopener">${tileSource.credit}</a>`,
  }).addTo(map);
  tiles.on("tileerror", onTileError);
  const center = (): Point => {
    const { lat, lng } = map.getCenter().wrap();
    return { lat, lng };
  };
  map.on("moveend", () => onCenter(center()));
  if (viewing) L.marker(start, {
    interactive: false,
    icon: L.divIcon({ className: "", html: '<div class="location-marker"></div>', iconSize: [30, 30], iconAnchor: [15, 35] }),
  }).addTo(map);
  let device: L.CircleMarker | undefined;
  const observer = new ResizeObserver(() => map.invalidateSize());
  observer.observe(element);
  return {
    center,
    focus(point: Point) { map.setView(point, map.getZoom(), { animate: false }); },
    device(point: Point) {
      if (device) device.setLatLng(point);
      else device = L.circleMarker(point, { radius: 7, color: "white", weight: 3, fillColor: "#1688ef", fillOpacity: 1 }).addTo(map);
    },
    destroy() { observer.disconnect(); map.remove(); },
  };
}
