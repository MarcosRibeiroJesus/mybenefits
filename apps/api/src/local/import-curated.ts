/**
 * Importa para o DynamoDB um arquivo de curadoria (ofertas lidas pelo Claude Code na página oficial
 * aberta pelo dono do cartão, ex.: Mastercard Surpreenda).
 * Uso: npm run import-curated -w @mybenefits/api -- --file curadoria/surpreenda-2026-12-26.json --table <nome> [--dry-run]
 * Endereços viram coordenadas pelo Amazon Location (uso "Storage", que permite guardar).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { CuratedImportSchema, NETWORK_INFO } from "@mybenefits/core";
import { importCurated } from "../curated-import";
import { geocodeForStorage } from "../places/amazon";
import { DynamoRepository } from "../repo/dynamo";

const { values } = parseArgs({
  options: {
    file: { type: "string" },
    table: { type: "string" },
    region: { type: "string", default: "sa-east-1" },
    "dry-run": { type: "boolean", default: false },
  },
});
if (!values.file || !values.table) throw new Error("Informe --file e --table");

const input = CuratedImportSchema.parse(JSON.parse(readFileSync(path.resolve(values.file), "utf8")));
// Domínios aceitos: os oficiais das bandeiras e os sites dos programas de benefícios delas.
const domains = NETWORK_INFO.flatMap((n) => [...n.domains, ...(n.program ? [new URL(n.program.url).hostname.replace(/^www\./, "")] : [])]);

const report = await importCurated(
  new DynamoRepository(values.table, values.region),
  input,
  (a) => geocodeForStorage(values.region!, a),
  new Date(),
  domains,
  { dryRun: values["dry-run"] },
);
for (const l of report.layers) console.log(`${l.layer}: ${l.curated} da curadoria, ${l.total} no total`);
console.log(`Endereços com coordenada: ${report.geocoded}. Sem coordenada: ${report.notGeocoded.length ? report.notGeocoded.join(" | ") : "nenhum"}`);
console.log(values["dry-run"] ? "Simulação: nada foi gravado." : "Importação concluída.");
