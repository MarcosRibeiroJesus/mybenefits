import { describe, expect, it } from "vitest";
import { validateCandidate } from "../src/validate";
import type { ExtractedBenefit, SourceDocument } from "../src/types";

const doc: SourceDocument = {
  url: "https://www.visa.com.br/infinite",
  title: "Visa Infinite",
  text:
    "Com o Visa Infinite você tem acesso ilimitado às salas VIP participantes do programa Visa Airport Companion. " +
    "Seguro viagem com cobertura de até US$ 500.000 para viagens pagas com o cartão.",
  retrievedAt: "2026-12-20T10:00:00.000Z",
};

const base: ExtractedBenefit = {
  benefitKey: "sala-vip-airport-companion",
  title: "Salas VIP ilimitadas",
  description: "Acesso ilimitado às salas VIP participantes.",
  category: "sala_vip",
  locationType: "airport",
  airports: [],
  chains: [],
  conditions: "Salas participantes do programa.",
  validUntil: null,
  sourceUrl: "https://www.visa.com.br/infinite",
  evidenceQuote: "você tem acesso ilimitado às salas VIP participantes do programa Visa Airport Companion",
};

const now = new Date("2026-12-25T12:00:00Z");

describe("validateCandidate", () => {
  it("aprova benefício com domínio oficial e trecho literal presente", () => {
    const r = validateCandidate(base, doc, ["visa.com.br"], now);
    expect(r.ok).toBe(true);
    expect(r.reasons).toEqual([]);
  });

  it("reprova quando o trecho não está na página (IA inventou)", () => {
    const r = validateCandidate({ ...base, evidenceQuote: "você tem 20 acessos por mês às salas VIP de todos os aeroportos" }, doc, ["visa.com.br"], now);
    expect(r.ok).toBe(false);
    expect(r.reasons).toContain("quote_not_found");
  });

  it("reprova fonte fora da lista oficial", () => {
    const r = validateCandidate({ ...base, sourceUrl: "https://blogdemilhas.com/visa" }, { ...doc, url: "https://blogdemilhas.com/visa" }, ["visa.com.br"], now);
    expect(r.reasons).toContain("unofficial_domain");
  });

  it("reprova quando a URL citada não é o documento lido", () => {
    const r = validateCandidate({ ...base, sourceUrl: "https://www.visa.com.br/outra" }, doc, ["visa.com.br"], now);
    expect(r.reasons).toContain("source_mismatch");
  });

  it("reprova benefício já vencido", () => {
    const r = validateCandidate({ ...base, validUntil: "2026-01-31" }, doc, ["visa.com.br"], now);
    expect(r.reasons).toContain("expired");
  });

  it("reprova benefício com lugar físico mas sem rede ou aeroporto", () => {
    const r = validateCandidate({ ...base, locationType: "chain", chains: [] }, doc, ["visa.com.br"], now);
    expect(r.reasons).toContain("missing_location_target");
  });
});
