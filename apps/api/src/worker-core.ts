import { randomUUID } from "node:crypto";
import { rebuildEstablishmentIndex } from "./establishments";
import {
  THIRD_PARTY_BLOGS,
  cardForLayer,
  issuerById,
  officialDomainsForLayer,
  researchCard,
  type CardProduct,
  type ExtractedBenefit,
  type Layer,
  type SourceDocument,
  type TraceEvent,
  type VerifyResult,
} from "@mybenefits/core";
import { dayKey, type Job, type JobQueue } from "./jobs";
import type { Repository } from "./repo/repository";

/** O que o worker precisa da IA. Implementação real: research/claude.ts. */
export interface ResearchClient {
  discover(layer: Layer, card: CardProduct, officialDomains: string[]): Promise<string[]>;
  extract(layer: Layer, doc: SourceDocument, card: CardProduct): Promise<ExtractedBenefit[]>;
  verify(candidate: ExtractedBenefit): Promise<boolean | VerifyResult>;
  verifyCardExists(card: CardProduct, officialDomains: string[]): Promise<{ exists: boolean; evidenceUrl?: string; inconclusive?: boolean }>;
  /** Leitor declarado (web_fetch) para páginas que o leitor próprio não leu. */
  fetchFallback?(url: string, officialDomains: string[]): Promise<SourceDocument | null>;
  /** Documentos montados com trechos citados pelo buscador. */
  searchCitations?(layer: Layer, card: CardProduct, officialDomains: string[]): Promise<SourceDocument[]>;
  searchBlogs?(layer: Layer, card: CardProduct, blogDomains: string[]): Promise<SourceDocument[]>;
  /** Agrupa benefícios equivalentes. */
  consolidate?(items: { title: string; description: string; category: string }[]): Promise<number[][]>;
}

export interface WorkerDeps {
  repo: Repository;
  queue: JobQueue;
  research: ResearchClient;
  fetchDocument(url: string): Promise<SourceDocument | null>;
  now(): Date;
  dailyBudgetUsd: number;
  /** Rastro de auditoria da pesquisa (relatório local de rodadas). */
  trace?(e: TraceEvent): void;
}

export const spendKey = (now: Date) => `spend:${dayKey(now)}`;

export async function runJob(job: Job, deps: WorkerDeps): Promise<void> {
  if (job.type === "research_card") return researchCardJob(job.cardId, deps);
  if (job.type === "rebuild_establishments") {
    const r = await rebuildEstablishmentIndex(deps.repo, deps.now());
    console.log(JSON.stringify({ level: "info", event: "establishments_rebuilt", ...r }));
    return;
  }
  return refreshLayerJob(job.layer, job.sampleCardId, deps);
}

async function overBudget(deps: WorkerDeps): Promise<boolean> {
  const spentCents = await deps.repo.getCounter(spendKey(deps.now()));
  return spentCents >= deps.dailyBudgetUsd * 100;
}

function domainsFor(layer: Layer, card: CardProduct): string[] {
  return officialDomainsForLayer(layer, card, card.extraIssuerDomains ?? []);
}

async function setState(deps: WorkerDeps, cardId: string, state: Parameters<Repository["setResearchStatus"]>[0]["state"], message?: string) {
  await deps.repo.setResearchStatus({ cardId, state, updatedAt: deps.now().toISOString(), message });
}

/** Fontes extras ligadas ao pipeline: leitor declarado, citações do buscador, regulamentos enviados e consolidação. */
function extraSources(deps: WorkerDeps, layerFilter?: Layer) {
  const r = deps.research;
  const match = (l: Layer) => !layerFilter || (l.kind === layerFilter.kind && l.key === layerFilter.key);
  return {
    fetchFallback: r.fetchFallback
      ? (url: string) => {
          const host = new URL(url).hostname;
          return r.fetchFallback!(url, [host]);
        }
      : undefined,
    searchCitations: r.searchCitations
      ? (l: Layer, c: CardProduct, d: string[]) => (match(l) ? r.searchCitations!(l, c, d) : Promise.resolve([]))
      : undefined,
    searchBlogs: r.searchBlogs
      ? (l: Layer, c: CardProduct, d: string[]) => (match(l) ? r.searchBlogs!(l, c, d) : Promise.resolve([]))
      : undefined,
    blogDomains: () => [...THIRD_PARTY_BLOGS],
    manualDocuments: (l: Layer) => (match(l) ? deps.repo.listManualDocuments(l) : Promise.resolve([])),
    consolidate: r.consolidate ? (items: { title: string; description: string; category: string }[]) => r.consolidate!(items) : undefined,
  };
}

async function researchCardJob(cardId: string, deps: WorkerDeps): Promise<void> {
  const card = await deps.repo.getCard(cardId);
  if (!card) return;
  if (await overBudget(deps)) {
    await setState(deps, cardId, "waiting_budget", "Limite diário de pesquisa atingido; continua amanhã.");
    return;
  }
  await setState(deps, cardId, "running");

  try {
    let current = card;
    if (current.status === "pending_verification") {
      const issuerDomains = [...(issuerById(current.issuerId)?.domains ?? []), ...(current.extraIssuerDomains ?? [])];
      if (issuerDomains.length === 0) {
        // Emissor fora do catálogo e sem domínio oficial conhecido: precisa de revisão humana.
        await setState(deps, cardId, "waiting_review", "Emissor novo: aguardando revisão manual das fontes oficiais.");
        return;
      }
      const check = await deps.research.verifyCardExists(current, issuerDomains);
      if (!check.exists && check.inconclusive) {
        await setState(deps, cardId, "waiting_review", "O site do emissor bloqueia leitura automática: um revisor vai confirmar o cartão.");
        return;
      }
      if (!check.exists) {
        await deps.repo.putCard({ ...current, status: "rejected" });
        await setState(deps, cardId, "failed", "Não encontramos esse cartão nas fontes oficiais do emissor.");
        return;
      }
      current = { ...current, status: "active" };
      await deps.repo.putCard(current);
    }

    const report = await researchCard(current, {
      officialDomainsFor: domainsFor,
      discover: (layer, c, domains) => deps.research.discover(layer, c, domains),
      fetchDocument: deps.fetchDocument,
      ...extraSources(deps),
      extract: (layer, doc, c) => deps.research.extract(layer, doc, c),
      verify: (c) => deps.research.verify(c),
      trace: deps.trace,
      existingLayerIsFresh: async (layer) => {
        const meta = await deps.repo.getLayerMeta(layer);
        return Boolean(meta && new Date(meta.nextReviewAt) > deps.now());
      },
      saveBenefits: (benefits, layer) => deps.repo.replaceLayerBenefits(layer, benefits, current.id, deps.now()),
      now: deps.now,
      newId: randomUUID,
    });

    console.log(JSON.stringify({ level: "info", event: "research_done", ...report, skippedUrls: report.skippedUrls.length }));
    if (report.errors.length === 3) {
      await setState(deps, cardId, "failed", "A pesquisa falhou. Tentaremos de novo mais tarde.");
    } else {
      await setState(deps, cardId, "done", report.saved === 0 ? "Nenhum benefício confirmado em fonte oficial." : undefined);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(JSON.stringify({ level: "error", event: "research_failed", cardId, message: msg }));
    // Em ambiente sem IA, mostra o motivo; nos demais, mensagem genérica (sem detalhes internos).
    await setState(deps, cardId, "failed", msg.includes("RESEARCH_PROVIDER=off") ? msg : "A pesquisa falhou. Tentaremos de novo mais tarde.");
  }
}

async function refreshLayerJob(layer: Layer, sampleCardId: string, deps: WorkerDeps): Promise<void> {
  // Sem cartão de exemplo (ex.: regulamento enviado para uma camada que ninguém tem ainda): cartão sintético.
  const card = sampleCardId && !sampleCardId.startsWith("layer:") ? await deps.repo.getCard(sampleCardId) : cardForLayer(layer, deps.now());
  if (!card || card.status !== "active") return;
  if (await overBudget(deps)) return;
  const report = await researchCard(card, {
    officialDomainsFor: domainsFor,
    discover: (l, c, d) => (l.kind === layer.kind && l.key === layer.key ? deps.research.discover(l, c, d) : Promise.resolve([])),
    fetchDocument: deps.fetchDocument,
    ...extraSources(deps, layer),
    extract: (l, doc, c) => deps.research.extract(l, doc, c),
    verify: (c) => deps.research.verify(c),
    trace: deps.trace,
    // Só a camada pedida é pesquisada; as outras ficam como estão.
    existingLayerIsFresh: async (l) => !(l.kind === layer.kind && l.key === layer.key),
    saveBenefits: (benefits, l) => deps.repo.replaceLayerBenefits(l, benefits, card.id, deps.now()),
    now: deps.now,
    newId: randomUUID,
  });
  console.log(JSON.stringify({ level: "info", event: "layer_refreshed", layer: `${layer.kind}:${layer.key}`, saved: report.saved, errors: report.errors.length }));
}

/** Rodado 1x por dia: camadas vencidas e cartões que esperavam orçamento. */
export async function runDailySchedule(deps: Pick<WorkerDeps, "repo" | "queue" | "now">, maxLayers = 50): Promise<{ layers: number; cards: number }> {
  // Índice de estabelecimentos refeito todo dia (benefícios vencidos saem; a geração publicada não expira).
  await deps.queue.enqueue({ type: "rebuild_establishments" });
  const due = await deps.repo.listLayersDue(deps.now(), maxLayers);
  for (const m of due) await deps.queue.enqueue({ type: "refresh_layer", layer: m.layer, sampleCardId: m.sampleCardId });
  const waiting = await deps.repo.listCardsByResearchState("waiting_budget", 100);
  for (const id of waiting) {
    await deps.repo.setResearchStatus({ cardId: id, state: "queued", updatedAt: deps.now().toISOString() });
    await deps.queue.enqueue({ type: "research_card", cardId: id });
  }
  return { layers: due.length, cards: waiting.length };
}
