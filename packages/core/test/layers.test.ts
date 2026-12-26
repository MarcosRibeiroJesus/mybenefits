import { describe, expect, it } from "vitest";
import { layerKeysForCard, mergeLayers } from "../src/layers";
import type { Benefit, CardProduct } from "../src/types";
import { makeBenefit } from "./fixtures";

const card: CardProduct = {
  id: "itau:visa:infinite",
  issuerId: "itau",
  network: "visa",
  tier: "infinite",
  displayName: "Itaú Visa Infinite",
  productName: null,
  status: "active",
  createdAt: "2026-12-01T00:00:00.000Z",
};

describe("layerKeysForCard", () => {
  it("gera as 3 camadas do cartão", () => {
    expect(layerKeysForCard(card)).toEqual([
      { kind: "network_tier", key: "visa:infinite" },
      { kind: "issuer", key: "itau" },
      { kind: "product", key: "itau:visa:infinite" },
    ]);
  });
});

describe("mergeLayers", () => {
  it("produto sobrescreve bandeira quando o benefitKey é o mesmo", () => {
    const fromNetwork: Benefit = makeBenefit({ id: "b1", benefitKey: "sala-vip", title: "Ilimitado", layer: { kind: "network_tier", key: "visa:infinite" } });
    const fromProduct: Benefit = makeBenefit({ id: "b2", benefitKey: "sala-vip", title: "4 acessos/ano", layer: { kind: "product", key: "itau:visa:infinite" } });
    const other: Benefit = makeBenefit({ id: "b3", benefitKey: "seguro-viagem", layer: { kind: "network_tier", key: "visa:infinite" } });

    const merged = mergeLayers([fromNetwork, fromProduct, other]);
    expect(merged.map((b) => b.id).sort()).toEqual(["b2", "b3"]);
  });

  it("emissor sobrescreve bandeira, mas não produto", () => {
    const a = makeBenefit({ id: "a", benefitKey: "k", layer: { kind: "network_tier", key: "x" } });
    const b = makeBenefit({ id: "b", benefitKey: "k", layer: { kind: "issuer", key: "y" } });
    const c = makeBenefit({ id: "c", benefitKey: "k", layer: { kind: "product", key: "z" } });
    expect(mergeLayers([c, b, a]).map((x) => x.id)).toEqual(["c"]);
    expect(mergeLayers([a, b]).map((x) => x.id)).toEqual(["b"]);
  });

  it("ignora benefícios ocultos", () => {
    const a = makeBenefit({ id: "a", status: "hidden" });
    expect(mergeLayers([a])).toEqual([]);
  });
});
