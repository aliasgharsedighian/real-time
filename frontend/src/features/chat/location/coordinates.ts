export type Point = { lat: number; lng: number };
export const tehran: Point = { lat: 35.6892, lng: 51.389 };

export function mapLink(point: Point) {
  return `https://www.openstreetmap.org/?mlat=${point.lat.toFixed(6)}&mlon=${point.lng.toFixed(6)}`;
}

export function locationMessage(point: Point) {
  return "📍 Location\n" + mapLink(point);
}

export function readLocation(content: string): Point | undefined {
  if (!content.startsWith("📍 Location\n")) return;
  const match = /^📍 Location\nhttps:\/\/www\.openstreetmap\.org\/\?mlat=(-?\d{1,2}\.\d{6})&mlon=(-?\d{1,3}\.\d{6})$/.exec(content);
  if (!match) return;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
}
