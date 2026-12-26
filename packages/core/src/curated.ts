import { z } from "zod";
import { isOfficialUrl } from "./domains";
import { CategorySchema, LayerSchema, LocationTypeSchema, type Benefit, type LatLng } from "./types";

/**
 * Curadoria pelo navegador: o dono do cartão abre a página oficial do programa (ex.: Mastercard Surpreenda),
 * o Claude Code lê a página na sessão dele e grava um arquivo neste formato. Um script importa o arquivo
 * para a base compartilhada. Cada oferta vira um benefício por estabelecimento.
 */
export const CuratedBenefitSchema = z.object({
  establishment: z.string().trim().min(1).max(80),
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().max(400),
  category: CategorySchema,
  locationType: LocationTypeSchema,
  chains: z.array(z.string().trim().min(1)).default([]),
  /** Só quando a página informa o endereço da unidade. */
  places: z.array(z.object({ name: z.string().trim().min(1), address: z.string().trim().min(5) })).default([]),
  conditions: z.string().trim().max(600).default(""),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  sourceUrl: z.string().url(),
  evidenceQuote: z.string().trim().min(10).max(400),
});
export type CuratedBenefit = z.infer<typeof CuratedBenefitSchema>;

export const CuratedImportSchema = z.object({
  sourceGroup: z.string().regex(/^[a-z0-9-]+$/),
  sourceTitle: z.string().min(1),
  retrievedAt: z.string().datetime({ offset: true }),
  /** Camadas que recebem as ofertas (ex.: Mastercard Platinum e Black). */
  layers: z.array(LayerSchema).min(1),
  benefits: z.array(CuratedBenefitSchema).min(1),
});
export type CuratedImport = z.infer<typeof CuratedImportSchema>;

const CURATED_REVIEW_DAYS = 30;

/** Hash estável sem dependências (o pacote também roda no navegador): FNV-1a com duas sementes. */
function stableHash(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

export function slug(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Converte o arquivo da curadoria em benefícios, um por estabelecimento e camada.
 * `geocoded` traz a coordenada de cada endereço; endereço sem coordenada fica de fora
 * (o estabelecimento continua sendo procurado pelo nome da rede no serviço de mapas).
 */
export function curatedToBenefits(input: CuratedImport, geocoded: Map<string, LatLng>, now: Date, allowedDomains: readonly string[]): Benefit[] {
  const out: Benefit[] = [];
  const reviewDueAt = new Date(now.getTime() + CURATED_REVIEW_DAYS * 86_400_000).toISOString();
  for (const c of input.benefits) {
    if (!isOfficialUrl(c.sourceUrl, allowedDomains)) {
      throw new Error(`Fonte fora dos domínios oficiais: ${c.sourceUrl}`);
    }
    const benefitKey = `${input.sourceGroup}-${slug(c.establishment)}`;
    const places = c.places
      .map((p) => ({ name: p.name, address: p.address, position: geocoded.get(p.address) }))
      .filter((p): p is { name: string; address: string; position: LatLng } => Boolean(p.position));
    const chains = c.locationType === "chain" && c.chains.length === 0 ? [c.establishment] : c.chains;
    for (const layer of input.layers) {
      const id = `cur-${stableHash(`${layer.kind}:${layer.key}|${benefitKey}|${c.title}`)}`;
      out.push({
        id,
        benefitKey,
        layer,
        title: c.title.toLowerCase().startsWith(c.establishment.toLowerCase()) ? c.title : `${c.establishment}: ${c.title}`,
        description: c.description,
        category: c.category,
        locationType: c.locationType,
        airports: [],
        chains,
        conditions: c.conditions,
        validUntil: c.validUntil,
        sourceUrl: c.sourceUrl,
        sourceTitle: input.sourceTitle,
        evidenceQuote: c.evidenceQuote,
        retrievedAt: new Date(input.retrievedAt).toISOString(),
        reviewDueAt,
        status: "verified_auto",
        reportsCount: 0,
        demo: false,
        evidenceOrigin: "browser_session",
        places,
        sourceGroup: input.sourceGroup,
      });
    }
  }
  return out;
}

const isCurated = (b: Benefit) => b.evidenceOrigin === "browser_session";

/** Nova importação de um grupo: troca só os itens daquele grupo e mantém o resto da camada. */
export function mergeCuratedIntoLayer(existing: Benefit[], incoming: Benefit[], group: string): Benefit[] {
  return [...existing.filter((b) => !(isCurated(b) && b.sourceGroup === group)), ...incoming];
}

/**
 * Ao gravar uma pesquisa automática (sem itens de curadoria), os itens da curadoria antigos continuam.
 * Quando a gravação já traz itens de curadoria, ela é a lista completa e nada é reaproveitado.
 */
export function keepCuratedOnResearch(old: Benefit[], incoming: Benefit[]): Benefit[] {
  if (incoming.some(isCurated)) return incoming;
  const keys = new Set(incoming.map((b) => b.benefitKey));
  return [...incoming, ...old.filter((b) => isCurated(b) && !keys.has(b.benefitKey))];
}
