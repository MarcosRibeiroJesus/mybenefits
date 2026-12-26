import { describe, expect, it } from "vitest";
import { chunks } from "../src/research/claude";
import { DocumentFetcher, htmlToText, isAllowed, parseRobots } from "../src/research/fetcher";

describe("robots.txt", () => {
  it("respeita Disallow do grupo *", () => {
    const r = parseRobots("User-agent: *\nDisallow: /privado\nAllow: /privado/publico\n");
    expect(isAllowed(r, "/cartoes")).toBe(true);
    expect(isAllowed(r, "/privado/x")).toBe(false);
    expect(isAllowed(r, "/privado/publico/y")).toBe(true);
  });

  it("grupo específico do nosso robô vence o *", () => {
    const r = parseRobots("User-agent: *\nAllow: /\n\nUser-agent: MyBenefitsBot\nDisallow: /\n");
    expect(isAllowed(r, "/qualquer")).toBe(false);
  });

  it("não baixa página bloqueada por robots", async () => {
    const calls: string[] = [];
    const fakeFetch = (async (url: string) => {
      calls.push(url);
      if (url.endsWith("/robots.txt")) return new Response("User-agent: *\nDisallow: /bloqueado", { status: 200 });
      return new Response("<html><title>x</title><body>" + "conteúdo ".repeat(50) + "</body></html>", { headers: { "content-type": "text/html" } });
    }) as typeof fetch;
    const f = new DocumentFetcher(fakeFetch);
    expect(await f.fetchDocument("https://banco.com.br/bloqueado/pagina")).toBeNull();
    expect(calls).toEqual(["https://banco.com.br/robots.txt"]);
    const ok = await f.fetchDocument("https://banco.com.br/cartoes");
    expect(ok?.title).toBe("x");
  });

  it("recusa http e página quase vazia (montada só por JavaScript)", async () => {
    const fakeFetch = (async (url: string) =>
      url.endsWith("robots.txt") ? new Response("", { status: 404 }) : new Response("<div id=root></div>", { headers: { "content-type": "text/html" } })) as typeof fetch;
    const f = new DocumentFetcher(fakeFetch);
    expect(await f.fetchDocument("http://banco.com.br/x")).toBeNull();
    expect(await f.fetchDocument("https://banco.com.br/spa")).toBeNull();
  });
});

describe("htmlToText", () => {
  it("remove scripts e tags e decodifica acentos", () => {
    const t = htmlToText("<p>Seguro&nbsp;viagem</p><script>alert(1)</script><li>Prote&ccedil;&atilde;o de compra</li>");
    expect(t).toContain("Seguro viagem");
    expect(t).toContain("Proteção de compra");
    expect(t).not.toContain("alert");
  });
});

describe("chunks", () => {
  it("não perde conteúdo em documento grande", () => {
    const text = "a".repeat(250_000) + "FIM";
    const parts = chunks(text);
    expect(parts.length).toBe(3);
    expect(parts.at(-1)!.endsWith("FIM")).toBe(true);
  });
});
