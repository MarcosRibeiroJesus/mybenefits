import { issuerById, officialDomainsForLayer, layerKeysForCard, type Network } from "@mybenefits/core";
import { parseArgs } from "node:util";
import { loadConfig, MODEL_PRICES, WEB_SEARCH_USD_PER_1000 } from "../config";
import { MemoryRepository } from "../repo/memory";
import { ClaudeResearchClient, createClaudeClient } from "../research/claude";
import { DocumentFetcher } from "../research/fetcher";

/** Diagnóstico da fase 0: mostra URLs descobertas por camada e o que o fetcher conseguiu ler. */
const { values } = parseArgs({ options: { issuer: { type: "string" }, network: { type: "string" }, tier: { type: "string" } } });
const cfg = loadConfig();
const repo = new MemoryRepository();
const card = await repo.ensureCard(values.issuer!, values.network as Network, values.tier!, new Date());
const fetcher = new DocumentFetcher();
const ccfg = { provider: cfg.researchProvider as "anthropic", researchModel: cfg.researchModel, verifierModel: cfg.verifierModel, prices: MODEL_PRICES, webSearchUsdPer1000: WEB_SEARCH_USD_PER_1000 };
let cents = 0;
const rc = new ClaudeResearchClient(createClaudeClient({ ...ccfg, awsRegion: cfg.claudeAwsRegion, workspaceId: cfg.workspaceId }), ccfg, (u) => fetcher.fetchDocument(u), async (c) => { cents += c; });
console.log("issuer", issuerById(values.issuer!)?.domains);
for (const layer of layerKeysForCard(card)) {
  const domains = officialDomainsForLayer(layer, card);
  const urls = await rc.discover(layer, card, domains);
  console.log(`\n== ${layer.kind}:${layer.key} domínios=${domains.join(",")} urls=${urls.length}`);
  for (const u of urls.slice(0, 6)) {
    const doc = await fetcher.fetchDocument(u).catch((e) => (console.log("  erro", String(e)), null));
    console.log(`  ${doc ? `OK ${doc.text.length} chars` : "VAZIO/BLOQUEADO"}  ${u}`);
  }
}
console.log(`\ncusto ~ US$ ${(cents / 100).toFixed(2)}`);
