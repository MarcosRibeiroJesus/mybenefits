import type { Benefit } from "../src/types";

export function makeBenefit(over: Partial<Benefit> = {}): Benefit {
  return {
    id: "b-default",
    benefitKey: "default",
    layer: { kind: "network_tier", key: "visa:infinite" },
    title: "Benefício",
    description: "Descrição",
    category: "outros",
    locationType: "anywhere",
    airports: [],
    chains: [],
    conditions: "",
    validUntil: null,
    sourceUrl: "https://www.visa.com.br/x",
    sourceTitle: "Visa",
    evidenceQuote: "trecho literal de exemplo com tamanho suficiente",
    retrievedAt: "2026-12-20T00:00:00.000Z",
    reviewDueAt: "2027-03-20T00:00:00.000Z",
    status: "verified_auto",
    reportsCount: 0,
    demo: false,
    ...over,
  };
}
