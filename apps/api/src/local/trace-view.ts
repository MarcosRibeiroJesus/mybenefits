import type { PageTool, TraceEvent, VerifyResult } from "@mybenefits/core";

/**
 * Detalhamento de uma pesquisa para o relatório: páginas consultadas, ferramentas usadas e cada decisão
 * sobre um benefício, com a confiança declarada pelo verificador.
 */

export const TOOL_LABEL: Record<PageTool | "web_search" | "verificador", string> = {
  web_search: "web_search (busca da Anthropic)",
  leitor_proprio: "Leitor próprio (HTTP do app)",
  web_fetch: "web_fetch (leitor da Anthropic)",
  web_search_citacao: "Citações da busca (web_search)",
  blog_citacao: "Citações em blogs (web_search)",
  regulamento_manual: "Regulamento enviado à mão",
  navegador_do_usuario: "Página aberta pelo usuário (Claude Code)",
  verificador: "Verificador (segundo modelo)",
};

const REASON_LABEL: Record<string, string> = {
  schema: "formato inválido",
  unofficial_domain: "domínio fora da lista",
  source_mismatch: "fonte diferente do documento lido",
  quote_not_found: "trecho não encontrado na página",
  expired: "validade vencida",
  missing_location_target: "sem local (aeroporto ou rede)",
};

export const CONF_LABEL: Record<NonNullable<VerifyResult["confidence"]>, string> = { alta: "alta", media: "média", baixa: "baixa" };

export interface PageRow {
  layer: string;
  url: string;
  tool: string;
  ok: boolean;
  note: string;
}

export interface DecisionRow {
  layer: string;
  title: string;
  sourceUrl: string;
  tool: string;
  verifier: string;
  confidence: string;
  reason: string;
  outcome: string;
  /** Para colorir: salvo verificado, salvo não confirmado, descartado, mesclado. */
  kind: "ok" | "warn" | "bad" | "merged";
}

export interface ToolRow {
  tool: string;
  uses: number;
  ok: number;
  failed: number;
}

export interface TraceView {
  tools: ToolRow[];
  pages: PageRow[];
  ignored: { layer: string; url: string }[];
  decisions: DecisionRow[];
  /** Linhas: confiança; colunas: o que aconteceu com o benefício. */
  confidence: { confidence: string; savedVerified: number; savedUnconfirmed: number; discarded: number; merged: number }[];
}

export function buildTraceView(trace: TraceEvent[], webSearches = 0): TraceView {
  const saved = new Set(trace.flatMap((e) => (e.type === "saved" ? e.benefitIds : [])));

  const pages: PageRow[] = [];
  const seen = new Set<string>();
  for (const e of trace) {
    if (e.type !== "page") continue;
    const k = `${e.layer}|${e.url}|${e.tool}`;
    if (seen.has(k)) continue;
    seen.add(k);
    pages.push({ layer: e.layer, url: e.url, tool: TOOL_LABEL[e.tool], ok: e.ok, note: e.note ?? "" });
  }

  const ignored = trace.flatMap((e) => (e.type === "search" ? e.ignored.map((url) => ({ layer: e.layer, url })) : []));

  const decisions: DecisionRow[] = [];
  for (const e of trace) {
    if (e.type !== "decision") continue;
    const v = e.verifier;
    let outcome: string;
    let kind: DecisionRow["kind"];
    if (e.validation !== "ok") {
      outcome = `descartado: ${e.validation.split(", ").map((r) => REASON_LABEL[r] ?? r).join(", ")}`;
      kind = "bad";
    } else if (!e.status) {
      outcome = "descartado pelo verificador";
      kind = "bad";
    } else if (e.benefitId && !saved.has(e.benefitId)) {
      outcome = "mesclado: duplicata de outro benefício";
      kind = "merged";
    } else if (e.status === "verified_auto") {
      outcome = "salvo: verificado automaticamente";
      kind = "ok";
    } else {
      outcome = "salvo: não confirmado";
      kind = "warn";
    }
    decisions.push({
      layer: e.layer,
      title: e.title,
      sourceUrl: e.sourceUrl,
      tool: TOOL_LABEL[e.tool],
      verifier: v ? (v.supported ? "comprova" : "não comprova") : "não consultado",
      confidence: v?.confidence ? CONF_LABEL[v.confidence] : "—",
      reason: v?.reason ?? "",
      outcome,
      kind,
    });
  }

  const tools = new Map<string, ToolRow>();
  const bump = (tool: string, ok: boolean, n = 1) => {
    const t = tools.get(tool) ?? { tool, uses: 0, ok: 0, failed: 0 };
    t.uses += n;
    if (ok) t.ok += n;
    else t.failed += n;
    tools.set(tool, t);
  };
  if (webSearches) bump(TOOL_LABEL.web_search, true, webSearches);
  for (const p of pages) bump(p.tool, p.ok);
  for (const d of decisions) if (d.verifier !== "não consultado") bump(TOOL_LABEL.verificador, true);

  const order = ["alta", "média", "baixa", "—"];
  const confidence = order
    .map((c) => {
      const ds = decisions.filter((d) => d.confidence === c);
      return {
        confidence: c === "—" ? "sem verificador" : c,
        savedVerified: ds.filter((d) => d.kind === "ok").length,
        savedUnconfirmed: ds.filter((d) => d.kind === "warn").length,
        discarded: ds.filter((d) => d.kind === "bad").length,
        merged: ds.filter((d) => d.kind === "merged").length,
      };
    })
    .filter((r) => r.savedVerified + r.savedUnconfirmed + r.discarded + r.merged > 0);

  return { tools: [...tools.values()], pages, ignored, decisions, confidence };
}
