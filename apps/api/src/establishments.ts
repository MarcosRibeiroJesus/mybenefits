import { buildEstablishmentIndex, layerKeysForCard, mergeLayers, type Benefit, type Layer } from "@mybenefits/core";
import type { JobQueue } from "./jobs";
import type { Repository } from "./repo/repository";

/** O índice é refeito ao menos 1x por dia, para tirar benefícios que venceram sem nenhuma mudança na base. */
export const ESTABLISHMENT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Intervalo mínimo entre pedidos de montagem vindos da API (evita uma fila de montagens iguais). */
const REQUEST_INTERVAL_MS = 2 * 60 * 1000;
const MAX_CARDS = 100_000;

/**
 * Monta o índice com todos os cartões ativos da base e publica uma geração nova.
 * Roda no worker (fila) e no agendamento diário; nunca no caminho de uma leitura da API.
 */
export async function rebuildEstablishmentIndex(repo: Repository, now: Date): Promise<{ count: number; published: boolean }> {
  const meta = await repo.getEstablishmentIndexMeta();
  const cards = await repo.listCardsByStatus("active", MAX_CARDS);
  const layerCache = new Map<string, Promise<Benefit[]>>();
  const layerBenefits = (l: Layer) => {
    const k = `${l.kind}:${l.key}`;
    if (!layerCache.has(k)) layerCache.set(k, repo.listBenefitsByLayer(l));
    return layerCache.get(k)!;
  };
  const withBenefits = await Promise.all(
    cards.map(async (c) => ({
      cardId: c.id,
      displayName: c.displayName,
      benefits: mergeLayers((await Promise.all(layerKeysForCard(c).map(layerBenefits))).flat()),
    })),
  );
  const entries = buildEstablishmentIndex(withBenefits, now);
  const published = await repo.saveEstablishmentIndex(entries, now, meta.version);
  return { count: entries.length, published };
}

/** Pede uma montagem à fila quando o índice falta, ficou para trás ou passou de 1 dia. */
export async function requestRebuildIfStale(repo: Repository, queue: JobQueue, now: Date) {
  const meta = await repo.getEstablishmentIndexMeta();
  const old = !meta.builtAt || now.getTime() - new Date(meta.builtAt).getTime() > ESTABLISHMENT_MAX_AGE_MS;
  const stale = !meta.generation || meta.builtVersion < meta.version || old;
  if (stale && (await repo.requestEstablishmentRebuild(now, REQUEST_INTERVAL_MS))) {
    await queue.enqueue({ type: "rebuild_establishments" });
  }
  return meta;
}
