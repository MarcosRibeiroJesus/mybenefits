import { describe, expect, it } from "vitest";
import { hostOf, isOfficialUrl } from "../src/domains";

const allow = ["visa.com.br", "itau.com.br"];

describe("isOfficialUrl", () => {
  it("recusa fóruns e comunidades de usuários, mesmo no domínio do emissor", () => {
    expect(isOfficialUrl("https://comunidade.nubank.com.br/t/x/1", ["nubank.com.br"])).toBe(false);
    expect(isOfficialUrl("https://community.visa.com.br/x", ["visa.com.br"])).toBe(false);
    expect(isOfficialUrl("https://blog.nubank.com.br/x", ["nubank.com.br"])).toBe(true);
  });

  it("aceita o domínio e seus subdomínios, só em https", () => {
    expect(isOfficialUrl("https://www.visa.com.br/beneficios", allow)).toBe(true);
    expect(isOfficialUrl("https://itau.com.br/cartoes", allow)).toBe(true);
  });

  it("rejeita http, domínios parecidos e lixo", () => {
    expect(isOfficialUrl("http://www.visa.com.br/x", allow)).toBe(false);
    expect(isOfficialUrl("https://visa.com.br.golpe.com/x", allow)).toBe(false);
    expect(isOfficialUrl("https://fakevisa.com.br/x", allow)).toBe(false);
    expect(isOfficialUrl("not a url", allow)).toBe(false);
  });

  it("hostOf devolve o host em minúsculas", () => {
    expect(hostOf("https://WWW.Visa.com.br/a")).toBe("www.visa.com.br");
    expect(hostOf("xx")).toBeNull();
  });
});
