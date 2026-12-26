import { z } from "zod";
import type { Airport } from "./airports";
import type { DisplayState } from "./freshness";
import type { Place } from "./nearby";
import { CategorySchema, NetworkSchema, type BenefitStatus, type CardResearchStatus, type CardStatus, type Category, type EvidenceOrigin, type LatLng, type Layer, type LocationType } from "./types";
import type { EstablishmentSummary } from "./establishments";

/** Contratos da API compartilhados entre backend e front-end. */

export interface BenefitDTO {
  id: string;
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
  status: BenefitStatus;
  state: DisplayState;
  layer: Layer;
  demo: boolean;
  evidenceOrigin: EvidenceOrigin;
  /** Unidades com endereço informado na fonte (curadoria). */
  places: { name: string; address: string }[];
}

export interface UserCardDTO {
  cardId: string;
  displayName: string;
  status: CardStatus;
  research: CardResearchStatus;
  benefitCount: number;
  /** Programa de benefícios da bandeira (o cliente confere lá, logado, se o cartão está cadastrado). */
  program: { name: string; url: string; offersUrl?: string } | null;
  programStatus: ProgramStatus;
}

export type ProgramStatus = "pending" | "confirmed" | "not_found";
export const ProgramConfirmationSchema = z.object({ status: z.enum(["confirmed", "not_found"]) }).strict();

export interface MeDTO {
  userId: string;
  email: string;
  isAdmin: boolean;
  cards: UserCardDTO[];
}

export interface CatalogDTO {
  issuers: { id: string; name: string }[];
  networks: { id: string; name: string; tiers: { id: string; name: string }[] }[];
  demoMode: boolean;
}

export interface NearbyItemDTO {
  benefit: BenefitDTO;
  cards: string[];
  place?: Place;
}

export interface NearbyResponseDTO {
  origin: { label: string; position: LatLng };
  radiusM: number;
  airport: Pick<Airport, "iata" | "name" | "city"> | null;
  here: NearbyItemDTO[];
  anywhere: NearbyItemDTO[];
  nearestOutside: NearbyItemDTO | null;
}

export const AddCardRequestSchema = z.object({
  issuerId: z.string().min(1).max(40),
  network: NetworkSchema,
  tier: z.string().min(1).max(40),
});
export type AddCardRequest = z.infer<typeof AddCardRequestSchema>;

/** "Não achei meu cartão": campos separados, nunca texto livre único. */
export const CardRequestSchema = z.object({
  issuerName: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[\p{L}\p{N} .&'-]+$/u, "Use só letras, números e espaços."),
  network: NetworkSchema,
  tierName: z
    .string()
    .trim()
    .min(2)
    .max(30)
    .regex(/^[\p{L}\p{N} .+-]+$/u),
  productName: z
    .string()
    .trim()
    .max(50)
    .regex(/^[\p{L}\p{N} .&'+-]*$/u)
    .optional()
    .default(""),
});
export type CardRequestInput = z.infer<typeof CardRequestSchema>;

export const NearbyRequestSchema = z
  .object({
    position: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
    query: z.string().trim().min(2).max(80).optional(),
    radiusM: z.number().int().min(300).max(20_000).optional(),
  })
  .refine((v) => Boolean(v.position) !== Boolean(v.query), { message: "Envie a posição OU uma cidade/bairro." });
export type NearbyRequest = z.infer<typeof NearbyRequestSchema>;

export const REPORT_REASONS = ["expired", "wrong", "not_accepted", "other"] as const;
export const ReportRequestSchema = z.object({
  reason: z.enum(REPORT_REASONS),
  comment: z.string().trim().max(300).optional(),
});
export type ReportRequest = z.infer<typeof ReportRequestSchema>;

export const ReviewRequestSchema = z.object({
  decision: z.enum(["approve", "hide"]),
});

export interface ApiError {
  error: string;
  message: string;
}

/** Regulamento enviado por pessoa: URL oficial de onde foi baixado + texto ou PDF (base64, até ~4 MB). */
export const ManualDocumentSchema = z
  .object({
    sourceUrl: z.string().url().max(500),
    title: z.string().max(120).optional(),
    text: z.string().min(200).max(400_000).optional(),
    contentBase64: z.string().max(5_600_000).optional(),
  })
  .strict()
  .refine((v) => Boolean(v.text) !== Boolean(v.contentBase64), { message: "Envie text ou contentBase64 (um dos dois)." });

/** Aba de estabelecimentos: lista paginada (carregamento sob demanda) e detalhe por cartão. */
export const EstablishmentListQuerySchema = z.object({
  category: CategorySchema.optional(),
  cursor: z.string().max(200).regex(/^[A-Za-z0-9_-]+$/).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type EstablishmentListQuery = z.infer<typeof EstablishmentListQuerySchema>;

export interface EstablishmentListDTO {
  items: EstablishmentSummary[];
  /** Envie de volta em `cursor` para a próxima página; null quando acabou. */
  nextCursor: string | null;
  /** null = a lista ainda está sendo montada pela primeira vez. */
  builtAt: string | null;
  /** true enquanto a primeira montagem não terminou: o app tenta de novo em instantes. */
  building: boolean;
}

export interface EstablishmentDetailDTO {
  establishment: EstablishmentSummary & { addresses: string[] };
  /** Cartões da base com benefício neste estabelecimento. `mine` = está no perfil do usuário. */
  cards: { cardId: string; displayName: string; mine: boolean; benefits: BenefitDTO[] }[];
}
