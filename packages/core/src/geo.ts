import { AIRPORTS, type Airport } from "./airports";
import type { LatLng } from "./types";

const EARTH_RADIUS_M = 6_371_000;

export function distanceMeters(a: LatLng, b: LatLng): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Aeroportos cujo sítio contém a posição, do mais próximo ao mais distante. */
export function airportsNear(pos: LatLng): Airport[] {
  return AIRPORTS.map((a) => ({ a, d: distanceMeters(pos, a) }))
    .filter(({ a, d }) => d <= a.radiusM)
    .sort((x, y) => x.d - y.d)
    .map(({ a }) => a);
}

export function isValidLatLng(p: unknown): p is LatLng {
  if (!p || typeof p !== "object") return false;
  const { lat, lng } = p as Record<string, unknown>;
  return typeof lat === "number" && typeof lng === "number" && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}
