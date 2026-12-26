import { z } from "zod";

/** Categorias de benefício exibidas no app. */
export const CATEGORIES = [
  "sala_vip",
  "seguro",
  "garantia",
  "assistencia",
  "cinema",
  "estacionamento",
  "restaurante",
  "viagem",
  "compras",
  "entretenimento",
  "outros",
] as const;
export const CategorySchema = z.enum(CATEGORIES);
export type Category = z.infer<typeof CategorySchema>;

export const CATEGORY_LABELS: Record<Category, string> = {
  sala_vip: "Salas VIP",
  seguro: "Seguros",
  garantia: "Garantias",
  assistencia: "Assistências",
  cinema: "Cinema",
  estacionamento: "Estacionamento",
  restaurante: "Restaurantes",
  viagem: "Viagem",
  compras: "Compras",
  entretenimento: "Entretenimento",
  outros: "Outros",
};

/** Onde o benefício vale: aeroporto, rede de lojas física, qualquer lugar ou online. */
export const LocationTypeSchema = z.enum(["airport", "chain", "anywhere", "online"]);
export type LocationType = z.infer<typeof LocationTypeSchema>;

export const NETWORKS = ["visa", "mastercard", "elo", "amex"] as const;
export const NetworkSchema = z.enum(NETWORKS);
export type Network = z.infer<typeof NetworkSchema>;

export const LayerSchema = z.object({
  kind: z.enum(["network_tier", "issuer", "product"]),
  key: z.string().min(1),
});
export type Layer = z.infer<typeof LayerSchema>;

export const BenefitStatusSchema = z.enum(["verified_human", "verified_auto", "unconfirmed", "hidden"]);
export type BenefitStatus = z.infer<typeof BenefitStatusSchema>;

/** O que a IA devolve para cada benefício encontrado numa fonte. */
export const ExtractedBenefitSchema = z.object({
  benefitKey: z
    .string()
    .describe("Identificador curto e estável em kebab-case, ex.: 'sala-vip-loungekey', 'seguro-viagem'. Mesmo benefício = mesma chave."),
  title: z.string().describe("Título curto em português, até 60 caracteres."),
  description: z.string().describe("Uma ou duas frases em português explicando o benefício."),
  category: CategorySchema,
  locationType: LocationTypeSchema.describe(
    "airport = vale em aeroportos/salas VIP; chain = vale em lojas físicas de uma rede parceira; anywhere = vale em qualquer lugar (seguros, garantias); online = só em compras online.",
  ),
  airports: z.array(z.string()).describe("Códigos IATA de aeroportos citados na fonte, ex.: ['GRU','BSB']. Vazio se a fonte não lista aeroportos."),
  chains: z.array(z.string()).describe("Nomes das redes parceiras com lojas físicas, exatamente como na fonte, ex.: ['Cinemark']. Vazio se não houver."),
  conditions: z.string().describe("Condições e limites (quantidade, necessidade de cadastro, gasto mínimo). Vazio se não houver."),
  validUntil: z.string().nullable().describe("Data de fim no formato AAAA-MM-DD se a fonte informar; senão null."),
  sourceUrl: z.string().describe("A URL exata do documento de onde o benefício saiu."),
  evidenceQuote: z
    .string()
    .describe("Trecho COPIADO LITERALMENTE da fonte (20 a 400 caracteres) que comprova o benefício. Não parafraseie."),
});
export type ExtractedBenefit = z.infer<typeof ExtractedBenefitSchema>;

export const ExtractionResultSchema = z.object({
  benefits: z.array(ExtractedBenefitSchema),
});

/** Benefício salvo na base compartilhada. */
export interface Benefit {
  id: string;
  benefitKey: string;
  layer: Layer;
  title: string;
  description: string;
  category: Category;
  locationType: LocationType;
  airports: string[];
  chains: string[];
  conditions: string;
  validUntil: string | null;
  sourceUrl: string;
  sourceTitle: string;
  evidenceQuote: string;
  retrievedAt: string;
  reviewDueAt: string;
  status: BenefitStatus;
  reportsCount: number;
  /** Dados fictícios usados só no modo de demonstração local. */
  demo: boolean;
  evidenceOrigin?: EvidenceOrigin;
  /**
   * Unidades com endereço próprio informadas na fonte (ex.: restaurante parceiro).
   * Com elas a busca por perto usa a coordenada guardada, sem consultar o serviço de mapas.
   */
  places?: BenefitPlace[];
  /** Grupo da curadoria que trouxe o benefício (ex.: "surpreenda"). Uma nova importação do grupo substitui a anterior. */
  sourceGroup?: string;
}

export interface BenefitPlace {
  name: string;
  address: string;
  position: LatLng;
}

/**
 * De onde veio o texto que comprova o benefício:
 * fetched = baixado pelo nosso leitor; web_fetch = leitor declarado da Anthropic;
 * search_citation = trecho citado pelo buscador (site bloqueia leitura); manual_upload = regulamento enviado por pessoa;
 * third_party_blog = blog de terceiros; browser_session = lido pelo Claude Code na página oficial aberta pelo dono do cartão.
 */
export type EvidenceOrigin = "fetched" | "web_fetch" | "search_citation" | "manual_upload" | "third_party_blog" | "browser_session";

export interface SourceDocument {
  url: string;
  title: string;
  text: string;
  retrievedAt: string;
  origin?: EvidenceOrigin;
}

export type CardStatus = "active" | "pending_verification" | "rejected";

export interface CardProduct {
  /** issuerId:network:tier[:produto] */
  id: string;
  issuerId: string;
  network: Network;
  tier: string;
  displayName: string;
  productName: string | null;
  status: CardStatus;
  createdAt: string;
  /** Nome do emissor quando ele não está no catálogo ("não achei meu cartão"). */
  issuerName?: string;
  /** Domínios oficiais do emissor informados na revisão manual. */
  extraIssuerDomains?: string[];
}

export type ResearchState = "not_started" | "queued" | "running" | "done" | "failed" | "waiting_budget" | "waiting_review";

export interface CardResearchStatus {
  cardId: string;
  state: ResearchState;
  updatedAt: string;
  message?: string;
}

export interface LatLng {
  lat: number;
  lng: number;
}
