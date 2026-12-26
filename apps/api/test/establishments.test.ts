import { describe, expect, it } from "vitest";
import type { Benefit, CardProduct } from "@mybenefits/core";
import { rebuildEstablishmentIndex } from "../src/establishments";
import { runDailySchedule } from "../src/worker-core";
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
  await rebuildEstablishmentIndex(s.repo, s.deps.now());
  s.queue.jobs.length = 0;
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
    expect(body.building).toBe(false);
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

  it("primeira leitura sem índice pede a montagem à fila uma vez e avisa que está montando", async () => {
    const { call, queue } = setup();
    const r = (await call("GET", "/establishments", { user: "u1" })).body as any;
    expect(r).toMatchObject({ items: [], building: true, builtAt: null });
    await call("GET", "/establishments", { user: "u1" });
    expect(queue.jobs).toEqual([{ type: "rebuild_establishments" }]);
  });

  it("serve o índice pronto e pede nova montagem quando um benefício muda", async () => {
    const { call, repo, queue, deps, setNow } = await seeded();
    await call("GET", "/establishments", { user: "u1" });
    expect(queue.jobs).toEqual([]); // índice em dia: nenhuma montagem

    const b = (await repo.getBenefit("p1"))!;
    await repo.updateBenefit({ ...b, status: "hidden" });
    const stale = (await call("GET", "/establishments", { user: "u1" })).body as any;
    expect(stale.items.map((i: any) => i.slug)).toEqual(["cinema-teste", "estapar"]); // ainda o anterior
    expect(queue.jobs).toEqual([{ type: "rebuild_establishments" }]);

    await rebuildEstablishmentIndex(repo, deps.now());
    const fresh = (await call("GET", "/establishments", { user: "u1" })).body as any;
    expect(fresh.items.map((i: any) => i.slug)).toEqual(["cinema-teste"]);

    // Mais de 1 dia sem mudanças: pede montagem para tirar benefícios vencidos.
    queue.jobs.length = 0;
    setNow(new Date("2026-12-27T13:00:00Z"));
    await call("GET", "/establishments", { user: "u1" });
    expect(queue.jobs).toEqual([{ type: "rebuild_establishments" }]);
  });

  it("cartão rejeitado sai do índice na próxima montagem", async () => {
    const { call, repo, deps } = await seeded();
    const before = (await repo.getEstablishmentIndexMeta()).version;
    await repo.putCard({ ...(await repo.getCard("itau:visa:infinite"))!, status: "rejected" });
    expect((await repo.getEstablishmentIndexMeta()).version).toBeGreaterThan(before);
    await rebuildEstablishmentIndex(repo, deps.now());
    const d = (await call("GET", "/establishments/cinema-teste", { user: "u1" })).body as any;
    expect(d.cards.map((c: any) => c.displayName)).not.toContain("Itaú Visa Infinite");
  });

  it("montagem antiga não sobrescreve uma mais nova já publicada", async () => {
    const { repo, deps } = await seeded();
    const v = (await repo.getEstablishmentIndexMeta()).builtVersion;
    expect(await repo.saveEstablishmentIndex([], deps.now(), v - 1)).toBe(false);
    expect((await repo.getEstablishmentIndexMeta()).count).toBe(2);
  });

  it("agendamento diário pede a montagem do índice", async () => {
    const { repo, queue, deps } = await seeded();
    await runDailySchedule({ repo, queue, now: deps.now });
    expect(queue.jobs).toContainEqual({ type: "rebuild_establishments" });
  });

  it("admin pode refazer o índice na hora", async () => {
    const { call } = await seeded();
    expect((await call("POST", "/admin/establishments/rebuild", { user: "u1" })).status).toBe(403);
    const r = await call("POST", "/admin/establishments/rebuild", { user: "adm", admin: true });
    expect(r.body).toEqual({ count: 2, published: true });
  });
});
