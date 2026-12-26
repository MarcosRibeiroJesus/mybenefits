import { describe, expect, it } from "vitest";
import { displayState, reviewDueAt } from "../src/freshness";
import { makeBenefit } from "./fixtures";

const now = new Date("2026-12-25T12:00:00Z"); // meio-dia UTC = 9h em Brasília

describe("reviewDueAt", () => {
  it("parcerias (rede/online) revalidam em 30 dias", () => {
    expect(reviewDueAt("chain", new Date("2026-12-01T00:00:00Z"))).toBe("2026-12-31T00:00:00.000Z");
    expect(reviewDueAt("online", new Date("2026-12-01T00:00:00Z"))).toBe("2026-12-31T00:00:00.000Z");
  });
  it("regulamento (aeroporto/qualquer lugar) revalida em 90 dias", () => {
    expect(reviewDueAt("anywhere", new Date("2026-12-01T00:00:00Z"))).toBe("2027-03-01T00:00:00.000Z");
  });
});

describe("displayState", () => {
  it("vencido some", () => {
    expect(displayState(makeBenefit({ validUntil: "2026-12-24" }), now)).toBe("expired");
  });
  it("válido até hoje ainda aparece", () => {
    expect(displayState(makeBenefit({ validUntil: "2026-12-25" }), now)).toBe("ok");
  });
  it("passou do prazo de revisão = pode estar desatualizado", () => {
    expect(displayState(makeBenefit({ reviewDueAt: "2026-12-01T00:00:00.000Z" }), now)).toBe("stale");
  });
  it("oculto continua oculto", () => {
    expect(displayState(makeBenefit({ status: "hidden" }), now)).toBe("hidden");
  });
});
