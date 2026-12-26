import { describe, expect, it } from "vitest";
import { CuratedImportSchema, type Benefit } from "@mybenefits/core";
import { importCurated } from "../src/curated-import";
import { MemoryRepository } from "../src/repo/memory";

const layer = { kind: "network_tier" as const, key: "mastercard:platinum" };
const now = new Date("2026-12-26T12:00:00Z");
const iaBenefit = (id: string, key: string): Benefit => ({
  id, benefitKey: key, layer, title: "Seguro", description: "d", category: "seguro", locationType: "anywhere", airports: [], chains: [],
  conditions: "", validUntil: null, sourceUrl: "https://www.mastercard.com.br/x", sourceTitle: "Mastercard", evidenceQuote: "trecho literal suficiente aqui",
  retrievedAt: now.toISOString(), reviewDueAt: "2027-03-01T00:00:00.000Z", status: "verified_auto", reportsCount: 0, demo: false,
});
const file = (titles: string[]) =>
  CuratedImportSchema.parse({
    sourceGroup: "surpreenda",
    sourceTitle: "Mastercard Surpreenda",
    retrievedAt: "2026-12-26T11:00:00Z",
    layers: [layer],
    benefits: titles.map((t) => ({
      establishment: t, title: "10% de desconto", description: "Desconto.", category: "compras", locationType: "chain",
      places: t === "Loja Rua" ? [{ name: "Loja Rua", address: "Rua A, 1, São Paulo" }, { name: "Loja Rua 2", address: "Endereço inexistente 999" }] : [],
      sourceUrl: "https://www.surpreenda.naotempreco.com.br/p", evidenceQuote: `10% de desconto na ${t}.`,
    })),
  });

describe("importação da curadoria na base", () => {
  it("soma à camada, troca a importação anterior do grupo e sobrevive à pesquisa da IA", async () => {
    const repo = new MemoryRepository();
    await repo.replaceLayerBenefits(layer, [iaBenefit("ia1", "seguro")], "santander:mastercard:platinum", now);
    const geocode = async (a: string) => (a.startsWith("Rua A") ? { lat: -23.56, lng: -46.65 } : null);

    const r1 = await importCurated(repo, file(["Loja Rua", "Loja Online"]), geocode, now, ["naotempreco.com.br"]);
    expect(r1.layers).toEqual([{ layer: "network_tier:mastercard:platinum", curated: 2, total: 3 }]);
    expect(r1.notGeocoded).toEqual(["Endereço inexistente 999"]);
    const rua = (await repo.listBenefitsByLayer(layer)).find((b) => b.benefitKey === "surpreenda-loja-rua")!;
    expect(rua.places).toEqual([{ name: "Loja Rua", address: "Rua A, 1, São Paulo", position: { lat: -23.56, lng: -46.65 } }]);

    // Nova leitura do Surpreenda: a "Loja Online" saiu do programa.
    await importCurated(repo, file(["Loja Rua"]), geocode, now, ["naotempreco.com.br"]);
    expect((await repo.listBenefitsByLayer(layer)).map((b) => b.benefitKey).sort()).toEqual(["seguro", "surpreenda-loja-rua"]);

    // Revisão automática da IA regrava a camada: a curadoria continua.
    await repo.replaceLayerBenefits(layer, [iaBenefit("ia2", "seguro")], "santander:mastercard:platinum", now);
    expect((await repo.listBenefitsByLayer(layer)).map((b) => b.benefitKey).sort()).toEqual(["seguro", "surpreenda-loja-rua"]);
    expect((await repo.getLayerMeta(layer))?.sampleCardId).toBe("santander:mastercard:platinum");
  });

  it("simulação não grava nada", async () => {
    const repo = new MemoryRepository();
    const r = await importCurated(repo, file(["Loja Online"]), async () => null, now, ["naotempreco.com.br"], { dryRun: true });
    expect(r.layers[0]!.curated).toBe(1);
    expect(await repo.listBenefitsByLayer(layer)).toEqual([]);
  });
});
