import { isOfficialUrl } from "./domains";
import { reviewDueAt } from "./freshness";
import { layerId, layerKeysForCard } from "./layers";
import type { Benefit, CardProduct, EvidenceOrigin, ExtractedBenefit, Layer, SourceDocument } from "./types";
import { validateCandidate } from "./validate";

/** Resposta detalhada do verificador. A confiança é declarada pelo próprio modelo (não é uma probabilidade calibrada). */
export interface VerifyResult {
  supported: boolean;
  confidence?: "alta" | "media" | "baixa";
  reason?: string;
}

/** Ferramenta que trouxe o conteúdo de uma página. */
export type PageTool = "leitor_proprio" | "web_fetch" | "web_search_citacao" | "blog_citacao" | "regulamento_manual" | "navegador_do_usuario";

/** Rastro da pesquisa para auditoria (relatório de rodadas): o que foi buscado, lido e decidido. */
export type TraceEvent =
  | { type: "search"; layer: string; tool: "web_search"; found: string[]; used: string[]; ignored: string[] }
  | { type: "page"; layer: string; url: string; tool: PageTool; ok: boolean; note?: string }
  | {
      type: "decision";
      layer: string;
      benefitId?: string;
      title: string;
      sourceUrl: string;
      tool: PageTool;
      /** "ok" ou os motivos da validação por código (domínio, trecho literal, datas). */
      validation: string;
      verifier?: VerifyResult;
      status?: "verified_auto" | "unconfirmed";
    }
  | { type: "saved"; layer: string; benefitIds: string[] };

const toolFor = (origin: EvidenceOrigin | undefined): PageTool =>
  ({ fetched: "leitor_proprio", web_fetch: "web_fetch", search_citation: "web_search_citacao", manual_upload: "regulamento_manual", third_party_blog: "blog_citacao", browser_session: "navegador_do_usuario" } as const)[
    origin ?? "fetched"
  ];

const asVerify = (r: boolean | VerifyResult): VerifyResult => (typeof r === "boolean" ? { supported: r } : r);

/** Dependências injetadas: a lógica não conhece IA, rede nem banco. */
export interface ResearchDeps {
  officialDomainsFor(layer: Layer, card: CardProduct): string[];
  /** Descobre URLs candidatas (já restritas aos domínios oficiais pela ferramenta). */
  discover(layer: Layer, card: CardProduct, officialDomains: string[]): Promise<string[]>;
  fetchDocument(url: string): Promise<SourceDocument | null>;
  /** Leitor declarado (ex.: web_fetch da Anthropic) para páginas que o leitor próprio não conseguiu ler. */
  fetchFallback?(url: string): Promise<SourceDocument | null>;
  /** Sem leitura possível: documentos montados com os trechos citados pelo buscador. */
  searchCitations?(layer: Layer, card: CardProduct, officialDomains: string[]): Promise<SourceDocument[]>;
  /** Regulamentos enviados por pessoa para esta camada. */
  manualDocuments?(layer: Layer): Promise<SourceDocument[]>;
  /** Agrupa benefícios equivalentes (índices). Grupos de 1 podem ser omitidos. */
  consolidate?(items: { title: string; description: string; category: string }[]): Promise<number[][]>;
  /** Blogs especializados (não oficiais): domínios aceitos e busca com citações neles. */
  blogDomains?(): string[];
  searchBlogs?(layer: Layer, card: CardProduct, blogDomains: string[]): Promise<SourceDocument[]>;
  /** Abaixo deste número de benefícios oficiais na camada, consulta os blogs (padrão 3). */
  minOfficialBeforeBlogs?: number;
  extract(layer: Layer, doc: SourceDocument, card: CardProduct): Promise<ExtractedBenefit[]>;
  /** Segundo modelo: o trecho sustenta o benefício? */
  verify(candidate: ExtractedBenefit): Promise<boolean | VerifyResult>;
  /** Rastro para auditoria; opcional. */
  trace?(e: TraceEvent): void;
  existingLayerIsFresh(layer: Layer): Promise<boolean>;
  saveBenefits(benefits: Benefit[], layer: Layer): Promise<void>;
  now(): Date;
  newId(): string;
}

export interface ResearchReport {
  cardId: string;
  saved: number;
  rejected: number;
  layersSkipped: string[];
  skippedUrls: string[];
  errors: string[];
}

const MAX_URLS_PER_LAYER = 6;

export async function researchCard(card: CardProduct, deps: ResearchDeps): Promise<ResearchReport> {
  const report: ResearchReport = { cardId: card.id, saved: 0, rejected: 0, layersSkipped: [], skippedUrls: [], errors: [] };

  for (const layer of layerKeysForCard(card)) {
    try {
      if (await deps.existingLayerIsFresh(layer)) {
        report.layersSkipped.push(layerId(layer));
        continue;
      }
      const domains = deps.officialDomainsFor(layer, card);
      const urls = [...new Set(await deps.discover(layer, card, domains))];
      const official = urls
        .filter((u) => isOfficialUrl(u, domains))
        .sort((a, b) => urlPriority(b) - urlPriority(a))
        .slice(0, MAX_URLS_PER_LAYER);
      report.skippedUrls.push(...urls.filter((u) => !isOfficialUrl(u, domains)));
      const lid = layerId(layer);
      const trace = (e: TraceEvent) => deps.trace?.(e);
      trace({ type: "search", layer: lid, tool: "web_search", found: urls, used: official, ignored: urls.filter((u) => !official.includes(u)) });

      const docs: SourceDocument[] = [...((await deps.manualDocuments?.(layer)) ?? []).map((d) => ({ ...d, origin: d.origin ?? ("manual_upload" as const) }))];
      for (const d of docs) trace({ type: "page", layer: lid, url: d.url, tool: "regulamento_manual", ok: true });
      let blocked = 0;
      for (const url of official) {
        let doc = await deps.fetchDocument(url);
        trace({ type: "page", layer: lid, url, tool: "leitor_proprio", ok: Boolean(doc), note: doc ? undefined : "sem texto ou bloqueado" });
        if (doc) doc = { ...doc, origin: doc.origin ?? "fetched" };
        else if (deps.fetchFallback) {
          doc = await deps.fetchFallback(url);
          trace({ type: "page", layer: lid, url, tool: "web_fetch", ok: Boolean(doc), note: doc ? undefined : "recusado (robots.txt ou erro)" });
        }
        if (!doc) {
          blocked++;
          report.skippedUrls.push(url);
          continue;
        }
        docs.push(doc);
      }
      // Site bloqueou a leitura (ou nada foi lido): usa os trechos que o buscador cita.
      if (deps.searchCitations && (blocked > 0 || docs.length === 0)) {
        for (const d of await deps.searchCitations(layer, card, domains)) {
          if (!isOfficialUrl(d.url, domains)) continue;
          docs.push({ ...d, origin: "search_citation" });
          trace({ type: "page", layer: lid, url: d.url, tool: "web_search_citacao", ok: true, note: "trechos citados pelo buscador" });
        }
      }

      const accepted: Benefit[] = [];
      for (const doc of docs) {
        const candidates = await deps.extract(layer, doc, card);
        for (const c of candidates) {
          const v = validateCandidate(c, doc, domains, deps.now());
          const base = { type: "decision" as const, layer: lid, title: c.title, sourceUrl: c.sourceUrl, tool: toolFor(doc.origin) };
          if (!v.ok) {
            report.rejected++;
            trace({ ...base, validation: v.reasons.join(", ") });
            continue;
          }
          const ver = asVerify(await deps.verify(c));
          const b = toBenefit(c, layer, doc, ver.supported, deps);
          accepted.push(b);
          trace({ ...base, benefitId: b.id, validation: "ok", verifier: ver, status: b.status as "verified_auto" | "unconfirmed" });
        }
      }
      // Poucos benefícios oficiais: complementa com blogs especializados. Ficam sempre "não confirmado"
      // (regra do produto: sem fonte oficial, mostrar "não confirmado") e só entram se o verificador confirmar o trecho.
      const blogDomains = deps.blogDomains?.() ?? [];
      if (deps.searchBlogs && blogDomains.length && accepted.length < (deps.minOfficialBeforeBlogs ?? 3)) {
        for (const raw of await deps.searchBlogs(layer, card, blogDomains)) {
          if (!isOfficialUrl(raw.url, blogDomains)) continue;
          const doc: SourceDocument = { ...raw, origin: "third_party_blog" };
          trace({ type: "page", layer: lid, url: doc.url, tool: "blog_citacao", ok: true, note: "blog especializado (não oficial)" });
          for (const c of await deps.extract(layer, doc, card)) {
            const base = { type: "decision" as const, layer: lid, title: c.title, sourceUrl: c.sourceUrl, tool: "blog_citacao" as const };
            const v = validateCandidate(c, doc, blogDomains, deps.now());
            if (!v.ok) {
              report.rejected++;
              trace({ ...base, validation: v.reasons.join(", ") });
              continue;
            }
            const ver = asVerify(await deps.verify(c));
            if (!ver.supported) {
              report.rejected++;
              trace({ ...base, validation: "ok", verifier: ver });
              continue;
            }
            const b: Benefit = { ...toBenefit(c, layer, doc, false, deps), status: "unconfirmed" };
            accepted.push(b);
            trace({ ...base, benefitId: b.id, validation: "ok", verifier: ver, status: "unconfirmed" });
          }
        }
      }

      // Mesmo benefitKey: fica a melhor fonte. Depois, benefícios equivalentes com chaves diferentes.
      let unique = dedupe(accepted);
      unique = mergeGroups(unique, obviousDuplicates(unique.map((b) => ({ title: b.title, description: b.description, category: b.category }))));
      if (deps.consolidate && unique.length > 1) unique = await consolidateBenefits(unique, deps.consolidate);
      await deps.saveBenefits(unique, layer);
      trace({ type: "saved", layer: lid, benefitIds: unique.map((b) => b.id) });
      report.saved += unique.length;
    } catch (err) {
      report.errors.push(`${layerId(layer)}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return report;
}

/** Regulamentos e páginas de benefícios antes; blogs por último (marketing, às vezes desatualizados). */
export function urlPriority(url: string): number {
  const u = url.toLowerCase();
  let p = 0;
  if (u.includes(".pdf")) p += 3;
  if (/regulamento|termos|condicoes|condições/.test(u)) p += 2;
  if (/beneficio|benefício|vantage/.test(u)) p += 1;
  try {
    if (new URL(url).hostname.startsWith("blog.")) p -= 3;
  } catch {
    /* ignorada */
  }
  return p;
}

function toBenefit(c: ExtractedBenefit, layer: Layer, doc: SourceDocument, supported: boolean, deps: ResearchDeps): Benefit {
  const now = deps.now();
  return {
    id: deps.newId(),
    benefitKey: c.benefitKey,
    layer,
    title: c.title.slice(0, 80),
    description: c.description,
    category: c.category,
    locationType: c.locationType,
    airports: c.airports.map((a) => a.toUpperCase()).filter((a) => /^[A-Z]{3}$/.test(a)),
    chains: c.chains,
    conditions: c.conditions,
    validUntil: c.validUntil,
    sourceUrl: c.sourceUrl,
    sourceTitle: doc.title,
    evidenceQuote: c.evidenceQuote,
    retrievedAt: doc.retrievedAt,
    reviewDueAt: reviewDueAt(c.locationType, now),
    status: supported ? "verified_auto" : "unconfirmed",
    reportsCount: 0,
    demo: false,
    evidenceOrigin: doc.origin ?? "fetched",
  };
}

/** Quanto maior, melhor a fonte: verificado, regulamento enviado, página lida (não blog), citação do buscador. */
export function sourceRank(b: Benefit): number {
  const origin = { manual_upload: 4, fetched: 3, web_fetch: 3, search_citation: 1, third_party_blog: 0, browser_session: 3 }[b.evidenceOrigin ?? "fetched"];
  let host = "";
  try {
    host = new URL(b.sourceUrl).hostname;
  } catch {
    /* url inválida já foi barrada na validação */
  }
  const blog = host.startsWith("blog.") ? 0 : 1;
  const pdf = b.sourceUrl.toLowerCase().includes(".pdf") ? 1 : 0;
  return (b.status === "verified_auto" ? 10 : 0) + origin * 2 + blog + pdf;
}

function dedupe(bs: Benefit[]): Benefit[] {
  const m = new Map<string, Benefit>();
  for (const b of bs) {
    const cur = m.get(b.benefitKey);
    if (!cur || sourceRank(b) > sourceRank(cur)) m.set(b.benefitKey, b);
  }
  return [...m.values()];
}

const STOP = new Set(["de", "da", "do", "das", "dos", "em", "no", "na", "nas", "nos", "e", "o", "a", "os", "as", "com", "para", "por"]);
const words = (s: string) => new Set(s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9%,]+/).filter((w) => w && !STOP.has(w)));
const numbers = (s: string) => [...new Set(s.match(/\d+(?:[.,]\d+)?%?/g) ?? [])].sort().join("|");

/**
 * Duplicatas óbvias, sem gastar IA: mesma categoria, mesmos números no título e títulos com pelo menos
 * metade das palavras em comum (ex.: "Cashback de 0,8% nas compras" e "Cashback de 0,8% em compras no crédito").
 */
export function obviousDuplicates(items: { title: string; description: string; category: string }[]): number[][] {
  const groups: number[][] = [];
  const used = new Set<number>();
  for (let i = 0; i < items.length; i++) {
    if (used.has(i)) continue;
    const a = items[i]!;
    const group = [i];
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j]!;
      if (used.has(j) || a.category !== b.category) continue;
      const na = numbers(a.title);
      if (!na || na !== numbers(b.title)) continue;
      const wa = words(a.title), wb = words(b.title);
      const inter = [...wa].filter((w) => wb.has(w)).length;
      if (inter / Math.min(wa.size, wb.size) >= 0.5) group.push(j);
    }
    if (group.length > 1) {
      group.forEach((k) => used.add(k));
      groups.push(group);
    }
  }
  return groups;
}

function mergeGroups(bs: Benefit[], groups: number[][]): Benefit[] {
  const used = new Set<number>();
  const out: Benefit[] = [];
  for (const g of groups) {
    const members = [...new Set(g)].filter((i) => Number.isInteger(i) && i >= 0 && i < bs.length && !used.has(i));
    if (members.length === 0) continue;
    members.forEach((i) => used.add(i));
    out.push(members.map((i) => bs[i]!).reduce((best, b) => (sourceRank(b) > sourceRank(best) ? b : best)));
  }
  bs.forEach((b, i) => {
    if (!used.has(i)) out.push(b);
  });
  return out;
}

async function consolidateBenefits(bs: Benefit[], consolidate: NonNullable<ResearchDeps["consolidate"]>): Promise<Benefit[]> {
  return mergeGroups(bs, await consolidate(bs.map((b) => ({ title: b.title, description: b.description, category: b.category }))));
}
