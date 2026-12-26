import { curatedToBenefits, mergeCuratedIntoLayer, type CuratedImport, type LatLng } from "@mybenefits/core";
import { layerKeyString, type Repository } from "./repo/repository";

export interface CuratedImportReport {
  layers: { layer: string; curated: number; total: number }[];
  geocoded: number;
  notGeocoded: string[];
}

/**
 * Grava na base compartilhada as ofertas lidas pelo Claude Code na página oficial aberta pelo usuário.
 * Troca só os itens do mesmo grupo (ex.: "surpreenda") e mantém os benefícios achados pela IA.
 */
export async function importCurated(
  repo: Repository,
  input: CuratedImport,
  geocode: (address: string) => Promise<LatLng | null>,
  now: Date,
  allowedDomains: readonly string[],
  opts: { dryRun?: boolean } = {},
): Promise<CuratedImportReport> {
  const addresses = [...new Set(input.benefits.flatMap((b) => b.places.map((p) => p.address)))];
  const geo = new Map<string, LatLng>();
  const notGeocoded: string[] = [];
  for (const a of addresses) {
    const p = await geocode(a);
    if (p) geo.set(a, p);
    else notGeocoded.push(a);
  }
  const all = curatedToBenefits(input, geo, now, allowedDomains);
  const report: CuratedImportReport = { layers: [], geocoded: geo.size, notGeocoded };
  for (const layer of input.layers) {
    const key = layerKeyString(layer);
    const incoming = all.filter((b) => layerKeyString(b.layer) === key);
    const merged = mergeCuratedIntoLayer(await repo.listBenefitsByLayer(layer), incoming, input.sourceGroup);
    report.layers.push({ layer: key, curated: incoming.length, total: merged.length });
    if (opts.dryRun) continue;
    const meta = await repo.getLayerMeta(layer);
    await repo.replaceLayerBenefits(layer, merged, meta?.sampleCardId ?? "", now);
  }
  return report;
}
