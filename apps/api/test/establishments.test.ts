import { describe, expect, it } from "vitest";
import type { Benefit, CardProduct } from "@mybenefits/core";
import { setup } from "./helpers";

function benefit(over: Partial<Benefit>): Benefit {
  return {
    id: "b1",
    benefitKey: "cinema",
    layer: { kind: "network_tier", key: "visa:infinite" },
    title: "Meia-entrada",
    description: "Desconto no ingresso.",
    category: "cinema",
    locationType: "chain",
    airports: [],
    chains: ["Cinema Teste"],
    conditions: "",
    validUntil: null,
    sourceUrl: "https://www.visa.com.br/x",
    sourceTitle: "Visa",
    evidenceQuote: "meia-entrada no Cinema Teste para portadores",
    retrievedAt: "2026-12-20T00:00:00.000Z",
    reviewDueAt: "2027-01-20T00:00:00.000Z",
    status: "verified_auto",
    reportsCount: 0,
    demo: false,
    ...over,
  };
}

const card = (id: string, displayName: string): CardProduct => {
  const [issuerId, network, tier] = id.split(":") as [string, CardProduct["network"], string];
  return { id, issuerId, network, tier, displayName, productName: null, status: "active", createdAt: "2026-12-01T00:00:00.000Z" };
};

async function seeded() {
  const s = setup();
  await s.repo.putCard(card("itau:visa:infinite", "Itaú Visa Infinite"));
  await s.repo.putCard(card("bb:visa:infinite", "BB Visa Infinite"));
  await s.repo.putCard(card("bb:mastercard:black", "BB Mastercard Black"));
  const now = new Date("2026-12-20T00:00:00Z");
  await s.repo.replaceLayerBenefits(
    { kind: "network_tier", key: "visa:infinite" },
    [
      benefit({}),
      benefit({ id: "s1", benefitKey: "seguro", category: "seguro", locationType: "anywhere", chains: [] }),
      benefit({ id: "p1", benefitKey: "estac", title: "Desconto no estacionamento", category: "estacionamento", chains: ["Estapar"], retrievedAt: "2026-12-22T00:00:00.000Z" }),
    ],
    "itau:visa:infinite",
    now,
  );
  await s.repo.replaceLayerBenefits(
    { kind: "issuer", key: "bb" },
    [benefit({ id: "bb1", benefitKey: "bb-cinema", layer: { kind: "issuer", key: "bb" }, title: "Ingresso grátis", sourceUrl: "https://www.bb.com.br/x" })],
    "bb:mastercard:black",
    now,
  );
  return s;
}

describe("aba de estabelecimentos", () => {
  it("exige login", async () => {
    const { call } = setup();
    expect((await call("GET", "/establishments")).status).toBe(401);
  });

  it("lista os estabelecimentos de todos os cartões da base, com data de verificação", async () => {
    const { call } = await seeded();
    const r = await call("GET", "/establishments", { user: "u1" });
    expect(r.status).toBe(200);
    const body = r.body as any;
    expect(body.items.map((i: any) => i.slug)).toEqual(["cinema-teste", "estapar"]);
    const cine = body.items[0];
    expect(cine.cardCount).toBe(3); // 2 Visa Infinite (bandeira) + BB Mastercard (emissor)
    expect(cine.lastVerifiedAt).toBe("2026-12-20T00:00:00.000Z");
    expect(body.items[1].lastVerifiedAt).toBe("2026-12-22T00:00:00.000Z");
    expect(body.nextCursor).toBeNull();
  });

  it("filtra por categoria e pagina com cursor (carregamento sob demanda)", async () => {
    const { call } = await seeded();
    const est = await call("GET", "/establishments?category=estacionamento", { user: "u1" });
    expect((est.body as any).items.map((i: any) => i.slug)).toEqual(["estapar"]);

    const p1 = (await call("GET", "/establishments?limit=1", { user: "u1" })).body as any;
    expect(p1.items.map((i: any) => i.slug)).toEqual(["cinema-teste"]);
    expect(p1.nextCursor).toBeTruthy();
    const p2 = (await call("GET", `/establishments?limit=1&cursor=${p1.nextCursor}`, { user: "u1" })).body as any;
    expect(p2.items.map((i: any) => i.slug)).toEqual(["estapar"]);
    expect(p2.nextCursor).toBeNull();

    expect((await call("GET", "/establishments?category=xyz", { user: "u1" })).status).toBe(400);
    expect((await call("GET", "/establishments?cursor=@@", { user: "u1" })).status).toBe(400);
  });

  it("detalhe mostra os benefícios por cartão, com os cartões do usuário primeiro", async () => {
    const { call, repo } = await seeded();
    await repo.addUserCard("u1", "bb:mastercard:black");
    const r = await call("GET", "/establishments/cinema-teste", { user: "u1" });
    expect(r.status).toBe(200);
    const body = r.body as any;
    expect(body.establishment.name).toBe("Cinema Teste");
    expect(body.cards.map((c: any) => [c.displayName, c.mine])).toEqual([
      ["BB Mastercard Black", true],
      ["BB Visa Infinite", false],
      ["Itaú Visa Infinite", false],
    ]);
    // BB Visa Infinite herda a camada da bandeira e a do emissor.
    expect(body.cards[1].benefits.map((b: any) => b.id).sort()).toEqual(["b1", "bb1"]);
    expect(body.cards[0].benefits[0].retrievedAt).toBe("2026-12-20T00:00:00.000Z");
    expect((await call("GET", "/establishments/nao-existe", { user: "u1" })).status).toBe(404);
  });

  it("guarda o índice pronto e só refaz quando algum benefício muda", async () => {
    const { call, repo } = await seeded();
    await call("GET", "/establishments", { user: "u1" });
    const m1 = await repo.getEstablishmentIndexMeta();
    expect(m1.builtVersion).toBe(m1.version);

    await call("GET", "/establishments", { user: "u1" });
    expect((await repo.getEstablishmentIndexMeta()).builtAt).toBe(m1.builtAt);

    // Benefício oculto por revisão: some do índice na próxima leitura.
    const b = (await repo.getBenefit("p1"))!;
    await repo.updateBenefit({ ...b, status: "hidden" });
    expect((await repo.getEstablishmentIndexMeta()).version).toBeGreaterThan(m1.version);
    const after = (await call("GET", "/establishments", { user: "u1" })).body as any;
    expect(after.items.map((i: any) => i.slug)).toEqual(["cinema-teste"]);
  });

  it("admin pode refazer o índice na hora", async () => {
    const { call } = await seeded();
    expect((await call("POST", "/admin/establishments/rebuild", { user: "u1" })).status).toBe(403);
    const r = await call("POST", "/admin/establishments/rebuild", { user: "adm", admin: true });
    expect(r.body).toEqual({ count: 2 });
  });
});
