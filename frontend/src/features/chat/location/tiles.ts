import type { Point } from "./coordinates";

export const tileSource = {
  url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  credit: "© OpenStreetMap contributors",
  license: "https://www.openstreetmap.org/copyright",
};

// XYZ Web Mercator tiles intersecting a 256 × 128 px preview.
export function previewTiles(point: Point) {
  const z = 15;
  const count = 2 ** z;
  const radians = Math.max(-85.05112878, Math.min(85.05112878, point.lat)) * Math.PI / 180;
  const x = (point.lng + 180) / 360 * count;
  const y = (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2 * count;
  const tiles = [];
  for (let col = Math.floor(x - 0.5); col <= Math.floor(x + 0.5); col++) {
    for (let row = Math.max(0, Math.floor(y - 0.25)); row <= Math.min(count - 1, Math.floor(y + 0.25)); row++) {
      const wrapped = (col % count + count) % count;
      tiles.push({
        url: tileSource.url.replace("{z}", String(z)).replace("{x}", String(wrapped)).replace("{y}", String(row)),
        left: (col - x) * 256, top: (row - y) * 256,
      });
    }
  }
  return tiles;
}
