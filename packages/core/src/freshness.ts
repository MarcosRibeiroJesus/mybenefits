import type { Benefit, LocationType } from "./types";
import { endOfDay } from "./validate";

const DAY = 24 * 60 * 60 * 1000;

/** Parcerias (rede física ou online) revalidam em 30 dias; regulamento em 90. */
export function reviewDueAt(locationType: LocationType, from: Date): string {
  const days = locationType === "chain" || locationType === "online" ? 30 : 90;
  return new Date(from.getTime() + days * DAY).toISOString();
}

export type DisplayState = "ok" | "stale" | "expired" | "hidden";

export function displayState(b: Benefit, now: Date): DisplayState {
  if (b.status === "hidden") return "hidden";
  if (b.validUntil) {
    const end = endOfDay(b.validUntil);
    if (!end || end.getTime() < now.getTime()) return "expired";
  }
  if (new Date(b.reviewDueAt).getTime() < now.getTime()) return "stale";
  return "ok";
}

export function isVisible(b: Benefit, now: Date): boolean {
  const s = displayState(b, now);
  return s === "ok" || s === "stale";
}
