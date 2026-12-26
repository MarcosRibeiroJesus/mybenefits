import type { Benefit, CardProduct, CardResearchStatus, CardStatus, Category, EstablishmentEntry, EstablishmentSummary, Layer, Network, ProgramStatus, SourceDocument } from "@mybenefits/core";

export interface UserProfile {
  userId: string;
  email: string;
  createdAt: string;
}

export interface LayerMeta {
  layer: Layer;
  researchedAt: string;
  nextReviewAt: string;
  sampleCardId: string;
}

/** Persistência. Implementações: memória (local/testes) e DynamoDB (produção). */
export interface Repository {
  getUser(userId: string): Promise<UserProfile | null>;
  upsertUser(profile: UserProfile): Promise<void>;
  /** Apaga perfil, vínculos de cartões e denúncias do usuário. */
  deleteUserData(userId: string): Promise<void>;

  listUserCards(userId: string): Promise<string[]>;
  addUserCard(userId: string, cardId: string): Promise<void>;
  removeUserCard(userId: string, cardId: string): Promise<void>;
  /** Status da conferência no programa da bandeira, por cartão do usuário (padrão: pending). */
  listProgramStatuses(userId: string): Promise<Record<string, ProgramStatus>>;
  setProgramStatus(userId: string, cardId: string, status: ProgramStatus): Promise<void>;

  /** Regulamentos enviados por pessoa (texto extraído), por camada. */
  saveManualDocument(layer: Layer, doc: SourceDocument): Promise<void>;
  listManualDocuments(layer: Layer): Promise<SourceDocument[]>;

  getCard(cardId: string): Promise<CardProduct | null>;
  putCard(card: CardProduct): Promise<void>;
  /** Cria o cartão do catálogo se ainda não existir (pendente de confirmação). */
  ensureCard(issuerId: string, network: Network, tier: string, now: Date): Promise<CardProduct>;
  listPendingCards(limit: number): Promise<CardProduct[]>;
  listCardsByStatus(status: CardStatus, limit: number): Promise<CardProduct[]>;

  getResearchStatus(cardId: string): Promise<CardResearchStatus>;
  setResearchStatus(status: CardResearchStatus): Promise<void>;
  listCardsByResearchState(state: CardResearchStatus["state"], limit: number): Promise<string[]>;

  listBenefitsByLayer(layer: Layer): Promise<Benefit[]>;
  /** Troca os benefícios da camada. Mantém revisão humana de itens idênticos. */
  replaceLayerBenefits(layer: Layer, benefits: Benefit[], sampleCardId: string, now: Date): Promise<void>;
  getBenefit(id: string): Promise<Benefit | null>;
  updateBenefit(benefit: Benefit): Promise<void>;
  getLayerMeta(layer: Layer): Promise<LayerMeta | null>;
  listLayersDue(now: Date, limit: number): Promise<LayerMeta[]>;

  /** Registra denúncia (uma por usuário por benefício) e devolve o total de usuários distintos. */
  addReport(benefitId: string, userId: string, reason: string, now: Date): Promise<number>;

  listReviewQueue(limit: number): Promise<Benefit[]>;
  sampleBenefits(n: number): Promise<Benefit[]>;

  /**
   * Índice pronto de estabelecimentos (aba "Lugares"). Trocar benefícios ou revisar um benefício
   * soma 1 em `version`; a API refaz o índice na próxima leitura quando `builtVersion` ficou para trás.
   */
  getEstablishmentIndexMeta(): Promise<EstablishmentIndexMeta>;
  markEstablishmentsDirty(): Promise<void>;
  /** `version` = a versão lida antes de montar o índice (mudanças durante a montagem pedem outra). */
  saveEstablishmentIndex(entries: EstablishmentEntry[], builtAt: Date, version: number): Promise<void>;
  /** Página por ordem de nome (slug). `cursor` é o slug do último item da página anterior. */
  listEstablishments(category: Category | null, afterSlug: string | null, limit: number): Promise<{ items: EstablishmentSummary[]; lastSlug: string | null }>;
  getEstablishment(slug: string): Promise<EstablishmentEntry | null>;

  incrementCounter(key: string, by: number, ttlSeconds: number): Promise<number>;
  getCounter(key: string): Promise<number>;
}

export interface EstablishmentIndexMeta {
  version: number;
  /** -1 = índice nunca montado. */
  builtVersion: number;
  builtAt: string | null;
  count: number;
}

export function layerKeyString(layer: Layer): string {
  return `${layer.kind}:${layer.key}`;
}
