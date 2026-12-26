import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { TraceEvent } from "@mybenefits/core";
import { buildTraceView } from "./trace-view";

/**
 * Relatório das rodadas de pesquisa (fases do plano): custo por rodada, por cartão e por modelo, e o detalhe de cada
 * pesquisa (páginas consultadas, ferramentas usadas e decisões com a confiança declarada pelo verificador).
 * Lê apps/api/.data/runs.jsonl e grava docs/relatorio-fases.md e docs/relatorio-fases.html.
 *   npm run report -w @mybenefits/api
 * O research-cli chama isto ao fim de cada rodada, então o relatório se atualiza sozinho.
 */

export interface ModelUsage {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  webSearches: number;
  webFetches: number;
  usd: number;
}

export interface RunRecord {
  runId: string;
  at: string;
  phase: string;
  label: string;
  cardId: string;
  displayName: string;
  researchModel: string;
  verifierModel: string;
  state: string;
  message?: string;
  seconds: number;
  benefits: number;
  verified: number;
  origins: Record<string, number>;
  costUsd: number;
  /** "medido" = soma do registro de consumo; "estimado" = contador antigo, sem detalhe por modelo. */
  costSource: "medido" | "estimado";
  byModel: Record<string, ModelUsage>;
  notes?: string;
  /** Rastro: páginas, ferramentas e decisões (rodadas a partir da 4). */
  trace?: TraceEvent[];
}

const here = dirname(fileURLToPath(import.meta.url));
const API_ROOT = resolve(here, "../..");
export const RUNS_FILE = resolve(API_ROOT, ".data/runs.jsonl");
const DOCS = resolve(API_ROOT, "../../docs");

export function readRuns(file = RUNS_FILE): RunRecord[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as RunRecord);
}

const usd = (n: number) => `US$ ${n.toFixed(n < 1 ? 3 : 2)}`;
const int = (n: number) => n.toLocaleString("pt-BR");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const day = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

interface Group {
  key: string;
  phase: string;
  label: string;
  at: string;
  runs: RunRecord[];
}

function groupRuns(runs: RunRecord[]): Group[] {
  const map = new Map<string, Group>();
  for (const r of runs) {
    const key = `${r.phase}|${r.label}`;
    const g = map.get(key) ?? { key, phase: r.phase, label: r.label, at: r.at, runs: [] };
    g.runs.push(r);
    if (r.at < g.at) g.at = r.at;
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => a.at.localeCompare(b.at));
}

function sumByModel(runs: RunRecord[]): Record<string, ModelUsage> {
  const out: Record<string, ModelUsage> = {};
  for (const r of runs) {
    for (const [m, u] of Object.entries(r.byModel)) {
      const t = (out[m] ??= { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, webSearches: 0, webFetches: 0, usd: 0 });
      for (const k of Object.keys(t) as (keyof ModelUsage)[]) t[k] += u[k];
    }
  }
  return out;
}

const total = (runs: RunRecord[]) => runs.reduce((s, r) => s + r.costUsd, 0);

export function renderMarkdown(runs: RunRecord[], now = new Date()): string {
  const groups = groupRuns(runs);
  const models = sumByModel(runs.filter((r) => r.costSource === "medido"));
  const lines: string[] = [];
  lines.push("# MyBenefits: relatório das rodadas de pesquisa", "");
  lines.push(`Atualizado em ${day(now.toISOString())} (horário de Brasília). Gerado automaticamente a partir de \`apps/api/.data/runs.jsonl\`.`, "");
  lines.push("## Resumo", "");
  lines.push(`- Rodadas: ${groups.length} · pesquisas de cartão: ${runs.length}`);
  lines.push(`- Crédito de API gasto (Console): **${usd(total(runs))}**`);
  lines.push(`- Benefícios salvos na última rodada: ${groups.at(-1)?.runs.reduce((s, r) => s + r.benefits, 0) ?? 0}`, "");
  lines.push("## Por rodada", "");
  lines.push("| Rodada | Fase | Data | Cartões | Benefícios (verificados) | Custo | Fonte do custo |", "|---|---|---|---:|---:|---:|---|");
  for (const g of groups) {
    const b = g.runs.reduce((s, r) => s + r.benefits, 0);
    const v = g.runs.reduce((s, r) => s + r.verified, 0);
    const src = [...new Set(g.runs.map((r) => r.costSource))].join(", ");
    lines.push(`| ${g.label} | ${g.phase} | ${day(g.at)} | ${g.runs.length} | ${b} (${v}) | ${usd(total(g.runs))} | ${src} |`);
  }
  lines.push("", "## Por cartão em cada rodada", "");
  for (const g of groups) {
    lines.push(`### ${g.label}`, "");
    lines.push("| Cartão | Modelos (pesquisa / verificação) | Estado | Benefícios | Verificados | Origem das fontes | Tempo | Custo |", "|---|---|---|---:|---:|---|---:|---:|");
    for (const r of g.runs) {
      const origins = Object.entries(r.origins).map(([k, n]) => `${k}: ${n}`).join(", ") || "—";
      lines.push(`| ${r.displayName} | ${r.researchModel} / ${r.verifierModel} | ${r.state}${r.message ? ` (${r.message})` : ""} | ${r.benefits} | ${r.verified} | ${origins} | ${r.seconds}s | ${usd(r.costUsd)} |`);
    }
    const notes = g.runs.map((r) => r.notes).filter(Boolean);
    if (notes.length) lines.push("", ...[...new Set(notes)].map((n) => `> ${n}`));
    lines.push("");
  }
  const traced = runs.filter((r) => r.trace?.length);
  if (traced.length) {
    lines.push("## Detalhe das pesquisas: páginas, ferramentas e decisões", "");
    lines.push(
      "A confiança é declarada pelo verificador (Haiku) em cada benefício: **alta** = o trecho afirma o benefício de forma explícita; **média** = sustenta com alguma interpretação; **baixa** = ambíguo. Ela não é uma probabilidade calibrada; o que barra benefício inventado são as checagens por código (domínio oficial e trecho literal presente na página).",
      "",
    );
    for (const r of traced) {
      const v = buildTraceView(r.trace!, Object.values(r.byModel).reduce((s2, u) => s2 + u.webSearches, 0));
      const md = (x: string) => x.replace(/\|/g, "\\|").replace(/\n/g, " ");
      lines.push(`### ${r.label}: ${r.displayName}`, "");
      lines.push("**Ferramentas usadas**", "", "| Ferramenta | Usos | Deu certo | Falhou |", "|---|---:|---:|---:|");
      for (const t of v.tools) lines.push(`| ${t.tool} | ${t.uses} | ${t.ok} | ${t.failed} |`);
      lines.push("", "**Confiança × resultado**", "", "| Confiança | Salvo verificado | Salvo não confirmado | Descartado | Mesclado |", "|---|---:|---:|---:|---:|");
      for (const c of v.confidence) lines.push(`| ${c.confidence} | ${c.savedVerified} | ${c.savedUnconfirmed} | ${c.discarded} | ${c.merged} |`);
      lines.push("", `**Páginas consultadas (${v.pages.length})**`, "", "| Camada | Página | Ferramenta | Resultado |", "|---|---|---|---|");
      for (const p of v.pages) lines.push(`| ${p.layer} | ${md(p.url)} | ${p.tool} | ${p.ok ? "lida" : "falhou"}${p.note ? `: ${md(p.note)}` : ""} |`);
      if (v.ignored.length) {
        lines.push("", `**Encontradas na busca e não usadas (${v.ignored.length})**: fora dos domínios oficiais ou além do limite de páginas por camada.`, "");
        for (const i of v.ignored) lines.push(`- ${i.layer}: ${md(i.url)}`);
      }
      lines.push("", `**Decisões por benefício (${v.decisions.length})**`, "", "| Benefício | Fonte | Ferramenta | Verificador | Confiança | Motivo do modelo | Resultado |", "|---|---|---|---|---|---|---|");
      for (const d of v.decisions) lines.push(`| ${md(d.title)} | ${md(d.sourceUrl)} | ${d.tool} | ${d.verifier} | ${d.confidence} | ${md(d.reason)} | ${d.outcome} |`);
      lines.push("");
    }
  }
  lines.push("## Por modelo (rodadas com consumo medido)", "");
  lines.push("| Modelo | Chamadas | Tokens de entrada | Tokens de saída | Cache (leitura / escrita) | Buscas web | Leituras web_fetch | Custo |", "|---|---:|---:|---:|---:|---:|---:|---:|");
  for (const [m, u] of Object.entries(models)) {
    lines.push(`| ${m} | ${int(u.calls)} | ${int(u.inputTokens)} | ${int(u.outputTokens)} | ${int(u.cacheReadTokens)} / ${int(u.cacheWriteTokens)} | ${int(u.webSearches)} | ${int(u.webFetches)} | ${usd(u.usd)} |`);
  }
  lines.push("", "## Custo de desenvolvimento", "");
  lines.push(
    "- **Claude Code (este desenvolvimento):** roda na assinatura do claude.ai e não consome o crédito do Console. O consumo da assinatura não aparece aqui.",
    "- **Crédito do Console (API):** só as rodadas de pesquisa acima. O valor é estimado pelo app a partir do `usage` de cada resposta e dos preços oficiais; o valor exato está em Billing > Usage no Console.",
    "- **AWS:** nada foi publicado ainda, custo zero.",
    "",
    "Preços usados: https://platform.claude.com/docs/en/about-claude/pricing · busca web US$ 10 por 1.000: https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool#usage-and-pricing",
  );
  return lines.join("\n") + "\n";
}

export function renderHtml(runs: RunRecord[], now = new Date()): string {
  const groups = groupRuns(runs);
  const models = sumByModel(runs.filter((r) => r.costSource === "medido"));
  const th = (cols: string[], num: number[] = []) => `<tr>${cols.map((c, i) => `<th scope="col"${num.includes(i) ? ' class="n"' : ""}>${c}</th>`).join("")}</tr>`;
  const td = (cells: string[], num: number[] = []) => `<tr>${cells.map((c, i) => `<td${num.includes(i) ? ' class="n"' : ""}>${c}</td>`).join("")}</tr>`;

  const roundRows = groups
    .map((g) =>
      td(
        [
          esc(g.label),
          esc(g.phase),
          day(g.at),
          String(g.runs.length),
          `${g.runs.reduce((s, r) => s + r.benefits, 0)} <span class="muted">(${g.runs.reduce((s, r) => s + r.verified, 0)} verif.)</span>`,
          usd(total(g.runs)),
          esc([...new Set(g.runs.map((r) => r.costSource))].join(", ")),
        ],
        [3, 4, 5],
      ),
    )
    .join("");

  const perCard = groups
    .map((g) => {
      const rows = g.runs
        .map((r) =>
          td(
            [
              esc(r.displayName),
              `${esc(r.researchModel)}<br><span class="muted">${esc(r.verifierModel)}</span>`,
              `<span class="state ${r.state === "done" ? "ok" : "bad"}">${esc(r.state)}</span>${r.message ? `<br><span class="muted">${esc(r.message)}</span>` : ""}`,
              String(r.benefits),
              String(r.verified),
              esc(Object.entries(r.origins).map(([k, n]) => `${k}: ${n}`).join(", ") || "—"),
              `${r.seconds}s`,
              usd(r.costUsd),
            ],
            [3, 4, 6, 7],
          ),
        )
        .join("");
      const notes = [...new Set(g.runs.map((r) => r.notes).filter(Boolean))] as string[];
      return `<section><h3>${esc(g.label)} <span class="muted">· ${esc(g.phase)} · ${day(g.at)}</span></h3>
<div class="scroll"><table>${th(["Cartão", "Modelos (pesquisa / verificação)", "Estado", "Benefícios", "Verificados", "Origem das fontes", "Tempo", "Custo"], [3, 4, 6, 7])}${rows}</table></div>
${notes.map((n) => `<p class="note">${esc(n)}</p>`).join("")}</section>`;
    })
    .join("");

  const link = (u: string) => (/^https?:\/\//.test(u) ? `<a href="${esc(u)}" rel="noreferrer">${esc(u.replace(/^https?:\/\/(www\.)?/, ""))}</a>` : esc(u));
  const kindCls = { ok: "ok", warn: "warn", bad: "bad", merged: "muted" } as const;
  const details = runs
    .filter((r) => r.trace?.length)
    .map((r) => {
      const v = buildTraceView(r.trace!, Object.values(r.byModel).reduce((s2, u) => s2 + u.webSearches, 0));
      const tools = v.tools.map((t) => td([esc(t.tool), String(t.uses), String(t.ok), String(t.failed)], [1, 2, 3])).join("");
      const conf = v.confidence.map((c) => td([esc(c.confidence), String(c.savedVerified), String(c.savedUnconfirmed), String(c.discarded), String(c.merged)], [1, 2, 3, 4])).join("");
      const pages = v.pages
        .map((p) => td([esc(p.layer), link(p.url), esc(p.tool), `<span class="${p.ok ? "ok" : "bad"}">${p.ok ? "lida" : "falhou"}</span>${p.note ? `<br><span class="muted">${esc(p.note)}</span>` : ""}`]))
        .join("");
      const ignored = v.ignored.length
        ? `<h4>Encontradas na busca e não usadas (${v.ignored.length})</h4><p class="muted">Fora dos domínios oficiais ou além do limite de páginas por camada.</p><ul class="plain">${v.ignored.map((i) => `<li>${esc(i.layer)}: ${link(i.url)}</li>`).join("")}</ul>`
        : "";
      const decisions = v.decisions
        .map((d) => td([esc(d.title), link(d.sourceUrl), esc(d.tool), esc(d.verifier), esc(d.confidence), esc(d.reason), `<span class="${kindCls[d.kind]}">${esc(d.outcome)}</span>`]))
        .join("");
      return `<details><summary><b>${esc(r.displayName)}</b> <span class="muted">· ${esc(r.label)} · ${v.pages.length} páginas · ${v.decisions.length} decisões</span></summary>
<h4>Ferramentas usadas</h4><div class="scroll"><table>${th(["Ferramenta", "Usos", "Deu certo", "Falhou"], [1, 2, 3])}${tools}</table></div>
<h4>Confiança do verificador × resultado</h4><div class="scroll"><table>${th(["Confiança", "Salvo verificado", "Salvo não confirmado", "Descartado", "Mesclado"], [1, 2, 3, 4])}${conf}</table></div>
<h4>Páginas consultadas (${v.pages.length})</h4><div class="scroll"><table>${th(["Camada", "Página", "Ferramenta", "Resultado"])}${pages}</table></div>
${ignored}
<h4>Decisões por benefício (${v.decisions.length})</h4><div class="scroll"><table>${th(["Benefício", "Fonte", "Ferramenta", "Verificador", "Confiança", "Motivo do modelo", "Resultado"])}${decisions}</table></div>
</details>`;
    })
    .join("");

  const modelRows = Object.entries(models)
    .map(([m, u]) =>
      td([esc(m), int(u.calls), int(u.inputTokens), int(u.outputTokens), `${int(u.cacheReadTokens)} / ${int(u.cacheWriteTokens)}`, int(u.webSearches), int(u.webFetches), usd(u.usd)], [1, 2, 3, 4, 5, 6, 7]),
    )
    .join("");

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MyBenefits: relatório das rodadas de pesquisa</title>
<style>
:root{color-scheme:dark;--bg:#050506;--s:#161618;--s2:#222226;--line:#2e2e33;--ink:#f4f4f5;--muted:#a1a1aa;--acc:#c4b5fd}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1100px;margin:0 auto;padding:40px 20px 64px}h1{font-size:28px;margin:0 0 4px}h2{font-size:20px;margin:40px 0 12px}h3{font-size:16px;margin:28px 0 10px}
.muted{color:var(--muted);font-weight:400}
.scroll{overflow-x:auto;border-radius:16px;background:var(--s)}table{border-collapse:collapse;width:100%;min-width:640px}
th,td{padding:10px 12px;text-align:left;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--muted);font-weight:500;font-size:13px}
.n{text-align:right;font-variant-numeric:tabular-nums}tr:last-child td{border-bottom:0}.state{font-weight:600}.ok{color:#86efac}.bad{color:#fca5a5}
h4{font-size:14px;margin:20px 0 8px;color:#d4d4d8}details{background:var(--s);border-radius:16px;padding:14px 16px;margin:12px 0}details .scroll{background:var(--s2)}summary{cursor:pointer}.warn{color:#fde68a}td a{word-break:break-all}
.note{background:var(--s2);border-radius:12px;padding:10px 14px;color:#d4d4d8;font-size:14px}a{color:var(--acc)}ul.plain{padding-left:20px;color:#d4d4d8}
</style>
</head>
<body>
<main>
<h1>Relatório das rodadas de pesquisa</h1>
<p class="muted">Atualizado em ${day(now.toISOString())} (Brasília) · gerado de <code>apps/api/.data/runs.jsonl</code></p>
<p>${groups.length} rodadas · ${runs.length} pesquisas de cartão · crédito de API gasto: <b>${usd(total(runs))}</b></p>
<h2>Por rodada</h2>
<div class="scroll"><table>${th(["Rodada", "Fase", "Data", "Cartões", "Benefícios", "Custo", "Fonte do custo"], [3, 4, 5])}${roundRows}</table></div>
<h2>Por cartão em cada rodada</h2>
${perCard}
${
  details
    ? `<h2>Detalhe das pesquisas: páginas, ferramentas e decisões</h2>
<p class="note">A confiança é declarada pelo verificador em cada benefício: <b>alta</b> = o trecho afirma o benefício de forma explícita; <b>média</b> = sustenta com alguma interpretação; <b>baixa</b> = ambíguo. Não é uma probabilidade calibrada: o que barra benefício inventado são as checagens por código (domínio oficial e trecho literal presente na página). Clique num cartão para abrir.</p>
${details}`
    : ""
}
<h2>Por modelo <span class="muted">(rodadas com consumo medido)</span></h2>
<div class="scroll"><table>${th(["Modelo", "Chamadas", "Entrada", "Saída", "Cache leitura / escrita", "Buscas web", "web_fetch", "Custo"], [1, 2, 3, 4, 5, 6, 7])}${modelRows || td(["Nenhuma rodada medida ainda", "", "", "", "", "", "", ""])}</table></div>
<h2>Custo de desenvolvimento</h2>
<ul class="plain">
<li><b>Claude Code (este desenvolvimento):</b> usa a assinatura do claude.ai e não consome o crédito do Console. Esse consumo não aparece aqui.</li>
<li><b>Crédito do Console (API):</b> só as rodadas acima, estimado a partir do <code>usage</code> de cada resposta e dos <a href="https://platform.claude.com/docs/en/about-claude/pricing">preços oficiais</a>. O valor exato está em Billing &gt; Usage no Console.</li>
<li><b>AWS:</b> nada publicado ainda, custo zero.</li>
</ul>
</main>
</body>
</html>
`;
}

export function writeReports(runs = readRuns()): { md: string; html: string } {
  mkdirSync(DOCS, { recursive: true });
  const md = resolve(DOCS, "relatorio-fases.md");
  const html = resolve(DOCS, "relatorio-fases.html");
  writeFileSync(md, renderMarkdown(runs));
  writeFileSync(html, renderHtml(runs));
  return { md, html };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = writeReports();
  console.log(`Relatório atualizado:\n  ${out.md}\n  ${out.html}`);
}
