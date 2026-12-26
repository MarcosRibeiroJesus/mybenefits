import {
  cardId as makeCardId,
  displayNameFor,
  issuerById,
  keepCuratedOnResearch,
  networkById,
  type Benefit,
  type CardProduct,
  type CardResearchStatus,
  type CardStatus,
  type Category,
  type EstablishmentEntry,
  toEstablishmentSummary,
  type Layer,
  type Network,
  type ProgramStatus,
  type SourceDocument,
} from "@mybenefits/core";
import { layerKeyString, type EstablishmentIndexMeta, type LayerMeta, type Repository, type UserProfile } from "./repository";

/** Repositório em memória para testes e desenvolvimento local. */
export class MemoryRepository implements Repository {
  private users = new Map<string, UserProfile>();
  private userCards = new Map<string, Set<string>>();
  private programStatus = new Map<string, ProgramStatus>();
  private manualDocs = new Map<string, SourceDocument[]>();
  private cards = new Map<string, CardProduct>();
  private research = new Map<string, CardResearchStatus>();
  private benefits = new Map<string, Benefit>();
  private layerBenefits = new Map<string, string[]>();
  private layerMeta = new Map<string, LayerMeta>();
  private reports = new Map<string, Map<string, { reason: string; at: string }>>();
  private counters = new Map<string, number>();
  private estab = new Map<string, EstablishmentEntry>();
  private estabMeta: EstablishmentIndexMeta = { version: 0, builtVersion: -1, builtAt: null, generation: null, count: 0, rebuildRequestedAt: null };

  /** Serializa tudo (usado em teste para provar o que NÃO é guardado). */
  dump(): string {
    return JSON.stringify({
      users: [...this.users.values()],
      userCards: [...this.userCards.entries()].map(([k, v]) => [k, [...v]]),
      cards: [...this.cards.values()],
      research: [...this.research.values()],
      benefits: [...this.benefits.values()],
      layerMeta: [...this.layerMeta.values()],
      reports: [...this.reports.entries()].map(([k, v]) => [k, [...v.entries()]]),
      counters: [...this.counters.entries()],
    });
  }

  async getUser(userId: string) {
    return this.users.get(userId) ?? null;
  }
  async upsertUser(p: UserProfile) {
    const cur = this.users.get(p.userId);
    this.users.set(p.userId, cur ? { ...cur, email: p.email } : p);
  }
  async deleteUserData(userId: string) {
    this.users.delete(userId);
    this.userCards.delete(userId);
    for (const k of [...this.programStatus.keys()]) if (k.startsWith(`${userId}|`)) this.programStatus.delete(k);
    for (const r of this.reports.values()) r.delete(userId);
    for (const k of [...this.counters.keys()]) if (k.includes(userId)) this.counters.delete(k);
  }

  async listUserCards(userId: string) {
    return [...(this.userCards.get(userId) ?? [])];
  }
  async addUserCard(userId: string, cardId: string) {
    const s = this.userCards.get(userId) ?? new Set<string>();
    s.add(cardId);
    this.userCards.set(userId, s);
  }
  async listProgramStatuses(userId: string) {
    const out: Record<string, ProgramStatus> = {};
    for (const id of this.userCards.get(userId) ?? []) out[id] = this.programStatus.get(`${userId}|${id}`) ?? "pending";
    return out;
  }
  async setProgramStatus(userId: string, cardId: string, status: ProgramStatus) {
    this.programStatus.set(`${userId}|${cardId}`, status);
  }
  async saveManualDocument(layer: Layer, doc: SourceDocument) {
    const k = layerKeyString(layer);
    const list = (this.manualDocs.get(k) ?? []).filter((d) => d.url !== doc.url);
    this.manualDocs.set(k, [...list, doc]);
  }
  async listManualDocuments(layer: Layer) {
    return [...(this.manualDocs.get(layerKeyString(layer)) ?? [])];
  }
  async removeUserCard(userId: string, cardId: string) {
    this.programStatus.delete(`${userId}|${cardId}`);
    this.userCards.get(userId)?.delete(cardId);
  }

  async getCard(id: string) {
    return this.cards.get(id) ?? null;
  }
  async putCard(card: CardProduct) {
    const before = this.cards.get(card.id);
    this.cards.set(card.id, card);
    if (before?.status !== card.status || before?.displayName !== card.displayName) await this.markEstablishmentsDirty();
  }
  async ensureCard(issuerId: string, network: Network, tier: string, now: Date) {
    const id = makeCardId(issuerId, network, tier);
    const existing = this.cards.get(id);
    if (existing) return existing;
    const card = newCatalogCard(issuerId, network, tier, now);
    this.cards.set(id, card);
    return card;
  }
  async listPendingCards(limit: number) {
    return this.listCardsByStatus("pending_verification", limit);
  }
  async listCardsByStatus(status: CardStatus, limit: number) {
    return [...this.cards.values()].filter((c) => c.status === status).slice(0, limit);
  }

  async getResearchStatus(cardId: string): Promise<CardResearchStatus> {
    return this.research.get(cardId) ?? { cardId, state: "not_started", updatedAt: new Date(0).toISOString() };
  }
  async setResearchStatus(s: CardResearchStatus) {
    this.research.set(s.cardId, s);
  }
  async listCardsByResearchState(state: CardResearchStatus["state"], limit: number) {
    return [...this.research.values()].filter((r) => r.state === state).slice(0, limit).map((r) => r.cardId);
  }

  async listBenefitsByLayer(layer: Layer) {
    return (this.layerBenefits.get(layerKeyString(layer)) ?? []).map((id) => this.benefits.get(id)).filter((b): b is Benefit => Boolean(b));
  }
  async replaceLayerBenefits(layer: Layer, incoming: Benefit[], sampleCardId: string, now: Date) {
    const key = layerKeyString(layer);
    const old = await this.listBenefitsByLayer(layer);
    for (const b of old) this.benefits.delete(b.id);
    const merged = preserveHumanReview(old, keepCuratedOnResearch(old, incoming));
    for (const b of merged) this.benefits.set(b.id, b);
    this.layerBenefits.set(key, merged.map((b) => b.id));
    this.layerMeta.set(key, layerMetaFor(layer, merged, sampleCardId, now));
    await this.markEstablishmentsDirty();
  }
  async getBenefit(id: string) {
    return this.benefits.get(id) ?? null;
  }
  async updateBenefit(b: Benefit) {
    this.benefits.set(b.id, b);
    await this.markEstablishmentsDirty();
  }
  async getLayerMeta(layer: Layer) {
    return this.layerMeta.get(layerKeyString(layer)) ?? null;
  }
  async listLayersDue(now: Date, limit: number) {
    return [...this.layerMeta.values()].filter((m) => new Date(m.nextReviewAt) <= now).slice(0, limit);
  }

  async addReport(benefitId: string, userId: string, reason: string, now: Date) {
    const m = this.reports.get(benefitId) ?? new Map();
    m.set(userId, { reason, at: now.toISOString() });
    this.reports.set(benefitId, m);
    return m.size;
  }

  async listReviewQueue(limit: number) {
    return [...this.benefits.values()].filter((b) => b.status === "unconfirmed" || b.status === "hidden").slice(0, limit);
  }
  async sampleBenefits(n: number) {
    const visible = [...this.benefits.values()].filter((b) => b.status !== "hidden");
    return shuffle(visible).slice(0, n);
  }

  async incrementCounter(key: string, by: number, _ttlSeconds = 0) {
    const v = (this.counters.get(key) ?? 0) + by;
    this.counters.set(key, v);
    return v;
  }
  async getCounter(key: string) {
    return this.counters.get(key) ?? 0;
  }
  async getEstablishmentIndexMeta() {
    return { ...this.estabMeta };
  }
  async markEstablishmentsDirty() {
    this.estabMeta.version += 1;
  }
  async requestEstablishmentRebuild(now: Date, minIntervalMs: number) {
    const last = this.estabMeta.rebuildRequestedAt;
    if (last && now.getTime() - new Date(last).getTime() < minIntervalMs) return false;
    this.estabMeta.rebuildRequestedAt = now.toISOString();
    return true;
  }
  async saveEstablishmentIndex(entries: EstablishmentEntry[], builtAt: Date, version: number) {
    if (version < this.estabMeta.builtVersion) return false;
    this.estab = new Map(entries.map((e) => [e.slug, structuredClone(e)]));
    this.estabMeta = { ...this.estabMeta, builtVersion: version, builtAt: builtAt.toISOString(), generation: `${version}-${builtAt.getTime()}`, count: entries.length, rebuildRequestedAt: null };
    return true;
  }
  async listEstablishments(category: Category | null, afterSlug: string | null, limit: number) {
    const all = [...this.estab.values()]
      .filter((e) => !category || e.categories.includes(category))
      .sort((a, b) => a.slug.localeCompare(b.slug))
      .filter((e) => !afterSlug || e.slug > afterSlug);
    const page = all.slice(0, limit);
    return { items: page.map(toEstablishmentSummary), lastSlug: all.length > limit ? page[page.length - 1]!.slug : null };
  }
  async getEstablishment(slug: string) {
    const e = this.estab.get(slug);
    return e ? structuredClone(e) : null;
  }
}

export function newCatalogCard(issuerId: string, network: Network, tier: string, now: Date): CardProduct {
  const issuer = issuerById(issuerId);
  const net = networkById(network);
  const tierName = net?.tiers.find((t) => t.id === tier)?.name ?? tier;
  return {
    id: makeCardId(issuerId, network, tier),
    issuerId,
    network,
    tier,
    displayName: displayNameFor(issuer?.name ?? issuerId, net?.name ?? network, tierName),
    productName: null,
    status: "pending_verification",
    createdAt: now.toISOString(),
  };
}

/** Benefício idêntico (mesma chave e mesmo trecho) já revisado por pessoa continua revisado. */
export function preserveHumanReview(old: Benefit[], incoming: Benefit[]): Benefit[] {
  const reviewed = new Map(old.filter((b) => b.status === "verified_human").map((b) => [b.benefitKey, b]));
  return incoming.map((b) => {
    const r = reviewed.get(b.benefitKey);
    return r && r.evidenceQuote === b.evidenceQuote ? { ...b, status: "verified_human" as const } : b;
  });
}

export function layerMetaFor(layer: Layer, benefits: Benefit[], sampleCardId: string, now: Date): LayerMeta {
  const DAY = 86_400_000;
  // Revalida no prazo mais curto entre os benefícios; camada vazia tenta de novo em 7 dias.
  const next = benefits.length
    ? Math.min(...benefits.map((b) => new Date(b.reviewDueAt).getTime()))
    : now.getTime() + 7 * DAY;
  return { layer, researchedAt: now.toISOString(), nextReviewAt: new Date(next).toISOString(), sampleCardId };
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
