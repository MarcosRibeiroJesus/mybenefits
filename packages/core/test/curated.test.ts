import { describe, expect, it } from "vitest";
import { CuratedImportSchema, curatedToBenefits, mergeCuratedIntoLayer, keepCuratedOnResearch } from "../src/curated";
import { makeBenefit } from "./fixtures";

const now = new Date("2026-12-26T12:00:00Z");
const raw = {
  sourceGroup: "surpreenda",
  sourceTitle: "Mastercard Surpreenda",
  retrievedAt: "2026-12-26T11:00:00Z",
  layers: [{ kind: "network_tier", key: "mastercard:platinum" }, { kind: "network_tier", key: "mastercard:black" }],
  benefits: [
    {
      establishment: "Cinemark",
      title: "Compre 1 ingresso e ganhe outro",
      description: "Na compra de um ingresso, o segundo sai grátis.",
      category: "cinema",
      locationType: "chain",
      chains: ["Cinemark"],
      places: [],
      conditions: "Resgate com pontos do Surpreenda.",
      validUntil: null,
      sourceUrl: "https://www.surpreenda.naotempreco.com.br/parceiros/cinemark",
      evidenceQuote: "Compre 1 ingresso e ganhe outro no Cinemark.",
    },
    {
      establishment: "Restaurante Aqui",
      title: "20% de desconto",
      description: "Desconto na conta.",
      category: "restaurante",
      locationType: "chain",
      chains: ["Restaurante Aqui"],
      places: [{ name: "Restaurante Aqui", address: "Rua Augusta, 10, São Paulo" }],
      conditions: "",
      validUntil: "2027-03-31",
      sourceUrl: "https://www.surpreenda.naotempreco.com.br/parceiros/restaurante-aqui",
      evidenceQuote: "20% de desconto no Restaurante Aqui.",
    },
  ],
};

describe("importação de curadoria pelo navegador", () => {
  it("valida o arquivo e rejeita fonte fora dos domínios oficiais", () => {
    expect(CuratedImportSchema.safeParse(raw).success).toBe(true);
    const bad = structuredClone(raw);
    bad.benefits[0]!.sourceUrl = "https://blog-qualquer.com/cinemark";
    expect(() => curatedToBenefits(CuratedImportSchema.parse(bad), new Map(), now, ["naotempreco.com.br", "mastercard.com.br"])).toThrow(/domínio/);
  });

  it("cria um benefício por estabelecimento em cada camada, com endereço geocodificado", () => {
    const geo = new Map([["Rua Augusta, 10, São Paulo", { lat: -23.56, lng: -46.657 }]]);
    const out = curatedToBenefits(CuratedImportSchema.parse(raw), geo, now, ["naotempreco.com.br"]);
    expect(out).toHaveLength(4);
    const rest = out.find((b) => b.layer.key === "mastercard:black" && b.benefitKey === "surpreenda-restaurante-aqui")!;
    expect(rest.places).toEqual([{ name: "Restaurante Aqui", address: "Rua Augusta, 10, São Paulo", position: { lat: -23.56, lng: -46.657 } }]);
    expect(rest.evidenceOrigin).toBe("browser_session");
    expect(rest.sourceGroup).toBe("surpreenda");
    expect(rest.status).toBe("verified_auto");
    expect(rest.title).toBe("Restaurante Aqui: 20% de desconto");
    expect(new Set(out.map((b) => b.id)).size).toBe(4);
  });

  it("endereço que não foi geocodificado fica de fora (a rede ainda é buscada no mapa)", () => {
    const out = curatedToBenefits(CuratedImportSchema.parse(raw), new Map(), now, ["naotempreco.com.br"]);
    expect(out.find((b) => b.benefitKey === "surpreenda-restaurante-aqui")!.places).toEqual([]);
  });

  it("nova importação do grupo troca só os itens do grupo e mantém os da IA", () => {
    const ia = makeBenefit({ id: "ia1", benefitKey: "seguro" });
    const antigo = makeBenefit({ id: "old", benefitKey: "surpreenda-x", evidenceOrigin: "browser_session", sourceGroup: "surpreenda" });
    const outroGrupo = makeBenefit({ id: "g2", benefitKey: "outro-y", evidenceOrigin: "browser_session", sourceGroup: "outro" });
    const novo = makeBenefit({ id: "new", benefitKey: "surpreenda-z", evidenceOrigin: "browser_session", sourceGroup: "surpreenda" });
    expect(mergeCuratedIntoLayer([ia, antigo, outroGrupo], [novo], "surpreenda").map((b) => b.id)).toEqual(["ia1", "g2", "new"]);
  });

  it("a pesquisa automática da IA não apaga os itens da curadoria", () => {
    const cur = makeBenefit({ id: "cur", benefitKey: "surpreenda-x", evidenceOrigin: "browser_session", sourceGroup: "surpreenda" });
    const ia = makeBenefit({ id: "ia2", benefitKey: "seguro" });
    expect(keepCuratedOnResearch([cur, makeBenefit({ id: "ia1" })], [ia]).map((b) => b.id)).toEqual(["ia2", "cur"]);
    // Importação de curadoria (traz itens de curadoria) não reaproveita os antigos.
    const novo = makeBenefit({ id: "n", benefitKey: "surpreenda-n", evidenceOrigin: "browser_session", sourceGroup: "surpreenda" });
    expect(keepCuratedOnResearch([cur], [novo]).map((b) => b.id)).toEqual(["n"]);
  });
});
