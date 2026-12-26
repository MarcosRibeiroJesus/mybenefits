import { issuerById, type Network } from "@mybenefits/core";
import { parseArgs } from "node:util";
import { loadConfig, MODEL_PRICES, WEB_SEARCH_USD_PER_1000 } from "../config";
import { MemoryRepository } from "../repo/memory";
import { ClaudeResearchClient, createClaudeClient } from "../research/claude";
import { DocumentFetcher } from "../research/fetcher";

/** Diagnóstico da checagem "o cartão existe?" (use com RESEARCH_DEBUG=1). */
const { values } = parseArgs({ options: { issuer: { type: "string" }, network: { type: "string" }, tier: { type: "string" } } });
const cfg = loadConfig();
const card = await new MemoryRepository().ensureCard(values.issuer!, values.network as Network, values.tier!, new Date());
const fetcher = new DocumentFetcher();
const c = { provider: cfg.researchProvider as "anthropic", researchModel: cfg.researchModel, verifierModel: cfg.verifierModel, prices: MODEL_PRICES, webSearchUsdPer1000: WEB_SEARCH_USD_PER_1000 };
let usd = 0;
const rc = new ClaudeResearchClient(createClaudeClient({ ...c, awsRegion: cfg.claudeAwsRegion, workspaceId: cfg.workspaceId }), c, (u) => fetcher.fetchDocument(u), async () => {}, (e) => (usd += e.usd));
console.log(JSON.stringify(await rc.verifyCardExists(card, issuerById(values.issuer!)!.domains)), `US$ ${usd.toFixed(3)}`);
