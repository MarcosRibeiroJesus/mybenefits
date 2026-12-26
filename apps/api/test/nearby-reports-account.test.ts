import { describe, expect, it } from "vitest";
import type { Benefit } from "@mybenefits/core";
import { setup } from "./helpers";

function benefit(over: Partial<Benefit>): Benefit {
  return {
    id: "b1",
    benefitKey: "cinema",
    layer: { kind: "network_tier", key: "visa:infinite" },
    title: "Meia-entrada no Cinema Teste",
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

async function withCard() {
  const s = setup();
  await s.call("POST", "/me/cards", { user: "u1", body: { issuerId: "itau", network: "visa", tier: "infinite" } });
  await s.repo.replaceLayerBenefits({ kind: "network_tier", key: "visa:infinite" }, [
    benefit({}),
    benefit({ id: "b2", benefitKey: "seguro", title: "Seguro viagem", category: "seguro", locationType: "anywhere", chains: [] }),
  ], "itau:visa:infinite", new Date("2026-12-20T00:00:00Z"));
  return s;
}

describe("perto de mim", () => {
  it("devolve o que vale aqui e em qualquer lugar", async () => {
    const { call } = await withCard();
    const r = await call("POST", "/nearby", { user: "u1", body: { position: { lat: -23.56, lng: -46.65 } } });
    expect(r.status).toBe(200);
    const body = r.body as any;
    expect(body.here.map((h: any) => h.benefit.id)).toEqual(["b1"]);
    expect(body.here[0].place.name).toBe("Cinema Teste Centro");
    expect(body.anywhere.map((h: any) => h.benefit.id)).toEqual(["b2"]);
  });

  it("aceita cidade digitada quando o GPS é negado", async () => {
    const { call } = await withCard();
    const r = await call("POST", "/nearby", { user: "u1", body: { query: "Avenida Paulista" } });
    expect(r.status).toBe(200);
    expect((r.body as any).origin.label).toBe("Av. Paulista, São Paulo");
  });

  it("exige posição OU cidade, não os dois", async () => {
    const { call } = await withCard();
    expect((await call("POST", "/nearby", { user: "u1", body: {} })).status).toBe(400);
    expect((await call("POST", "/nearby", { user: "u1", body: { query: "x y", position: { lat: 1, lng: 1 } } })).status).toBe(400);
  });

  it("não guarda a localização em lugar nenhum", async () => {
    const { call, repo } = await withCard();
    await call("POST", "/nearby", { user: "u1", body: { position: { lat: -23.5614, lng: -46.6559 } } });
    expect(repo.dump()).not.toContain("-23.5614");
    expect(repo.dump()).not.toContain("-46.6559");
  });
});

describe("reportar problema", () => {
  it("3 usuários diferentes ocultam o benefício; o mesmo usuário conta uma vez", async () => {
    const { call, repo, queue } = await withCard();
    await call("POST", "/benefits/b2/reports", { user: "u1", body: { reason: "wrong" } });
    await call("POST", "/benefits/b2/reports", { user: "u1", body: { reason: "wrong" } });
    await call("POST", "/benefits/b2/reports", { user: "u2", body: { reason: "expired" } });
    expect((await repo.getBenefit("b2"))?.status).toBe("verified_auto");
    await call("POST", "/benefits/b2/reports", { user: "u3", body: { reason: "not_accepted" } });
    expect((await repo.getBenefit("b2"))?.status).toBe("hidden");
    expect(queue.jobs.some((j) => j.type === "refresh_layer")).toBe(true);
  });
});

describe("admin", () => {
  it("bloqueia quem não é admin", async () => {
    const { call } = await withCard();
    expect((await call("GET", "/admin/review-queue", { user: "u1" })).status).toBe(403);
  });

  it("admin aprova e o benefício vira 'verificado por pessoa'", async () => {
    const { call, repo } = await withCard();
    const r = await call("POST", "/admin/benefits/b1/review", { user: "adm", admin: true, body: { decision: "approve" } });
    expect(r.status).toBe(200);
    expect((await repo.getBenefit("b1"))?.status).toBe("verified_human");
  });

  it("amostra de auditoria devolve até 20 benefícios visíveis", async () => {
    const { call } = await withCard();
    const r = await call("GET", "/admin/audit-sample", { user: "adm", admin: true });
    expect((r.body as any).items.length).toBe(2);
  });
});

describe("excluir conta (LGPD)", () => {
  it("apaga perfil, cartões e denúncias do usuário e a identidade de login", async () => {
    let deletedIdentity = "";
    const s = setup({ deleteIdentity: async (id) => void (deletedIdentity = id) });
    await s.call("POST", "/me/cards", { user: "u1", body: { issuerId: "itau", network: "visa", tier: "infinite" } });
    const r = await s.call("DELETE", "/me", { user: "u1" });
    expect(r.status).toBe(204);
    expect(deletedIdentity).toBe("u1");
    expect(await s.repo.listUserCards("u1")).toEqual([]);
    expect(s.repo.dump()).not.toContain("u1@teste.com");
  });
});
