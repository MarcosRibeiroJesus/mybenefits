import type { Layer } from "@mybenefits/core";

export type Job =
  | { type: "research_card"; cardId: string }
  | { type: "refresh_layer"; layer: Layer; sampleCardId: string }
  | { type: "rebuild_establishments" };

export interface JobQueue {
  enqueue(job: Job): Promise<void>;
}

/** Dia no fuso de Brasília (AAAA-MM-DD), usado em limites diários. */
export function dayKey(now: Date): string {
  return new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
