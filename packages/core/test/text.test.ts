import { describe, expect, it } from "vitest";
import { containsQuote, normalizeText } from "../src/text";

describe("normalizeText", () => {
  it("remove acentos, caixa e espaços repetidos", () => {
    expect(normalizeText("  Acesso   às SALAS\nVIP ")).toBe("acesso as salas vip");
  });

  it("unifica aspas e travessões", () => {
    expect(normalizeText("“Seguro” – viagem")).toBe('"seguro" - viagem');
  });
});

describe("containsQuote", () => {
  const source =
    "Benefícios do cartão. O portador tem direito a 4 acessos gratuitos por ano às salas VIP do programa, " +
    "mediante apresentação do cartão. Consulte o regulamento.";

  it("aceita trecho literal com diferenças só de acento, caixa ou espaço", () => {
    expect(containsQuote(source, "o PORTADOR tem direito a 4 acessos gratuitos   por ano as salas vip")).toBe(true);
  });

  it("rejeita trecho que não existe na fonte", () => {
    expect(containsQuote(source, "o portador tem direito a 10 acessos gratuitos por ano")).toBe(false);
  });

  it("rejeita trecho curto demais para provar algo", () => {
    expect(containsQuote(source, "salas VIP")).toBe(false);
  });
});
