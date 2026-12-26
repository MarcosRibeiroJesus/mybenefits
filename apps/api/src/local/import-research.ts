/**
 * Importa para o DynamoDB da AWS os resultados de pesquisa gravados em .data/research-*.json
 * (rodadas locais). Uso: npm run import-research -w @mybenefits/api -- --table <nome> [--region sa-east-1] [--dry-run]
 * Não chama a IA: só copia cartões, benefícios (por camada) e o status da pesquisa.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import type { Benefit, CardProduct, CardResearchStatus, Layer } from "@mybenefits/core";
import { DynamoRepository } from "../repo/dynamo";
import { layerKeyString } from "../repo/repository";

const { values } = parseArgs({ options: { table: { type: "string" }, region: { type: "string", default: "sa-east-1" }, "dry-run": { type: "boolean", default: false } } });
if (!values.table) throw new Error("Informe --table");

const dir = path.resolve(import.meta.dirname, "../../.data");
const files = readdirSync(dir).filter((f) => /^research-.*\.json$/.test(f));
const repo = new DynamoRepository(values.table, values.region);
const now = new Date();

for (const f of files) {
  const d = JSON.parse(readFileSync(path.join(dir, f), "utf8")) as { card: CardProduct; status: CardResearchStatus; benefits: Benefit[] };
  const byLayer = new Map<string, { layer: Layer; items: Benefit[] }>();
  for (const b of d.benefits) {
    const k = layerKeyString(b.layer);
    if (!byLayer.has(k)) byLayer.set(k, { layer: b.layer, items: [] });
    byLayer.get(k)!.items.push(b);
  }
  console.log(`${d.card.displayName}: ${d.benefits.length} benefícios em ${byLayer.size} camada(s): ${[...byLayer].map(([k, v]) => `${k}=${v.items.length}`).join(", ")}`);
  if (values["dry-run"]) continue;

  const existing = await repo.getCard(d.card.id);
  await repo.putCard({ ...d.card, status: "active", createdAt: existing?.createdAt ?? d.card.createdAt });
  for (const { layer, items } of byLayer.values()) await repo.replaceLayerBenefits(layer, items, d.card.id, now);
  await repo.setResearchStatus({ cardId: d.card.id, state: "done", updatedAt: now.toISOString() });
}
console.log(values["dry-run"] ? "Simulação: nada foi gravado." : "Importação concluída.");
