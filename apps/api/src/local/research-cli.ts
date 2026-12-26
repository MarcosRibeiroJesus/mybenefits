import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { NETWORKS, issuerById, layerKeysForCard, type Network, type TraceEvent } from "@mybenefits/core";
import { loadConfig } from "../config";
import { MemoryRepository } from "../repo/memory";
import { buildWorkerDeps } from "../wiring";
import { runJob } from "../worker-core";
import type { UsageEntry } from "../research/claude";
import { RUNS_FILE, writeReports, type ModelUsage, type RunRecord } from "./report";

/**
 * Fase 0: pesquisa um cartão real de ponta a ponta e grava o resultado para auditoria manual.
 *   npm run research -- --issuer itau --network visa --tier infinite
 * Precisa de RESEARCH_PROVIDER=aws (Claude Platform on AWS) ou =anthropic (conta do Console).
 */
const { values } = parseArgs({
  options: {
    issuer: { type: "string" },
    network: { type: "string" },
    tier: { type: "string" },
    // Agrupam a rodada no relatório (docs/relatorio-fases.html).
    phase: { type: "string", default: "Fase 0" },
    label: { type: "string", default: `Rodada de ${new Date().toISOString().slice(0, 10)}` },
  },
});
const cfg = loadConfig();
if (cfg.researchProvider === "off") {
  console.error("Defina RESEARCH_PROVIDER=aws (com ANTHROPIC_AWS_WORKSPACE_ID e CLAUDE_AWS_REGION) ou RESEARCH_PROVIDER=anthropic.");
  process.exit(1);
}
if (!values.issuer || !issuerById(values.issuer) || !NETWORKS.includes(values.network as Network) || !values.tier) {
  console.error("Uso: npm run research -- --issuer <itau|bradesco|...> --network <visa|mastercard|elo|amex> --tier <infinite|black|...>");
  process.exit(1);
}

const repo = new MemoryRepository();
const usage: UsageEntry[] = [];
mkdirSync(".data", { recursive: true });
const deps = buildWorkerDeps(cfg, repo, { enqueue: async () => {} }, (e) => {
  usage.push(e);
  appendFileSync(".data/usage-ledger.jsonl", JSON.stringify({ phase: values.phase, label: values.label, cardId: card.id, ...e }) + "\n");
});
const trace: TraceEvent[] = [];
deps.trace = (e) => trace.push(e);
const card = await repo.ensureCard(values.issuer, values.network as Network, values.tier, new Date());
console.log(`Pesquisando ${card.displayName} com ${cfg.researchModel} (verificador ${cfg.verifierModel})...`);

const started = Date.now();
await runJob({ type: "research_card", cardId: card.id }, deps);
const status = await repo.getResearchStatus(card.id);
const finalCard = await repo.getCard(card.id);
const benefits = (await Promise.all(layerKeysForCard(card).map((l) => repo.listBenefitsByLayer(l)))).flat();
const costUsd = usage.reduce((s, e) => s + e.usd, 0);

const out = { card: finalCard, status, seconds: Math.round((Date.now() - started) / 1000), estimatedCostUsd: costUsd, benefits };
const file = `.data/research-${card.id.replace(/:/g, "_")}.json`;
writeFileSync(file, JSON.stringify(out, null, 2));

console.log(`\nEstado: ${status.state}${status.message ? ` — ${status.message}` : ""}`);
console.log(`Benefícios salvos: ${benefits.length} | tempo: ${out.seconds}s | custo estimado: US$ ${out.estimatedCostUsd.toFixed(2)}`);
for (const b of benefits) console.log(`  [${b.status}] ${b.title} — ${b.sourceUrl}`);
console.log(`\nResultado completo para auditoria: apps/api/${file}`);

// Registro da rodada e relatório atualizado.
const byModel: Record<string, ModelUsage> = {};
for (const e of usage) {
  const m = (byModel[e.model] ??= { calls: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, webSearches: 0, webFetches: 0, usd: 0 });
  m.calls += 1;
  m.inputTokens += e.inputTokens;
  m.outputTokens += e.outputTokens;
  m.cacheReadTokens += e.cacheReadTokens;
  m.cacheWriteTokens += e.cacheWriteTokens;
  m.webSearches += e.webSearches;
  m.webFetches += e.webFetches;
  m.usd += e.usd;
}
const origins: Record<string, number> = {};
for (const b of benefits) origins[b.evidenceOrigin ?? "fetched"] = (origins[b.evidenceOrigin ?? "fetched"] ?? 0) + 1;
const run: RunRecord = {
  runId: `${new Date(started).toISOString()}-${card.id}`,
  at: new Date(started).toISOString(),
  phase: values.phase!,
  label: values.label!,
  cardId: card.id,
  displayName: card.displayName,
  researchModel: cfg.researchModel,
  verifierModel: cfg.verifierModel,
  state: status.state,
  message: status.message,
  seconds: out.seconds,
  benefits: benefits.length,
  verified: benefits.filter((b) => b.status === "verified_auto" || b.status === "verified_human").length,
  origins,
  costUsd,
  costSource: "medido",
  byModel,
  trace,
};
appendFileSync(RUNS_FILE, JSON.stringify(run) + "\n");
const rep = writeReports();
console.log(`Relatório atualizado: ${rep.html}`);
