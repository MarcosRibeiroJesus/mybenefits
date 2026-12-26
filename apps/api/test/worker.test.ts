import { describe, expect, it } from "vitest";
import type { ExtractedBenefit, SourceDocument } from "@mybenefits/core";
import { runJob, type WorkerDeps } from "../src/worker-core";
import { MemoryRepository } from "../src/repo/memory";
import { RecordingQueue } from "./helpers";

const doc: SourceDocument = {
  url: "https://www.visa.com.br/infinite",
  title: "Visa Infinite",
  text: "Portadores Visa Infinite têm seguro viagem com cobertura de até US$ 500.000 em passagens pagas com o cartão.",
  retrievedAt: "2026-12-25T12:00:00.000Z",
};

const extracted: ExtractedBenefit = {
  benefitKey: "seguro-viagem",
  title: "Seguro viagem",
  description: "Cobertura de até US$ 500.000.",
  category: "seguro",
  locationType: "anywhere",
  airports: [],
  chains: [],
  conditions: "Passagens pagas com o cartão.",
  validUntil: null,
  sourceUrl: doc.url,
  evidenceQuote: "seguro viagem com cobertura de até US$ 500.000 em passagens pagas com o cartão",
};

function deps(repo: MemoryRepository, over: Partial<WorkerDeps> = {}): WorkerDeps {
  return {
    repo,
    queue: new RecordingQueue(),
    now: () => new Date("2026-12-25T12:00:00Z"),
    dailyBudgetUsd: 5,
    research: {
      async discover(layer) {
        return layer.kind === "network_tier" ? [doc.url] : [];
      },
      async extract() {
        return [extracted];
      },
      async verify() {
        return true;
      },
      async verifyCardExists() {
        return { exists: true, evidenceUrl: doc.url };
      },
    },
    fetchDocument: async (url) => (url === doc.url ? doc : null),
    ...over,
  };
}

describe("worker de pesquisa", () => {
  it("pesquisa o cartão, salva na base compartilhada e marca como pronto", async () => {
    const repo = new MemoryRepository();
    await repo.ensureCard("itau", "visa", "infinite", new Date());
    await runJob({ type: "research_card", cardId: "itau:visa:infinite" }, deps(repo));
    const benefits = await repo.listBenefitsByLayer({ kind: "network_tier", key: "visa:infinite" });
    expect(benefits.map((b) => b.benefitKey)).toEqual(["seguro-viagem"]);
    expect((await repo.getResearchStatus("itau:visa:infinite")).state).toBe("done");
  });

  it("confirma a existência de cartão pendente antes de pesquisar", async () => {
    const repo = new MemoryRepository();
    const card = await repo.ensureCard("itau", "visa", "infinite", new Date());
    await repo.putCard({ ...card, status: "pending_verification" });
    await runJob(
      { type: "research_card", cardId: card.id },
      deps(repo, {
        research: { ...deps(repo).research, verifyCardExists: async () => ({ exists: false }) },
      }),
    );
    expect((await repo.getCard(card.id))?.status).toBe("rejected");
    expect((await repo.getResearchStatus(card.id)).state).toBe("failed");
  });

  it("sem orçamento no dia, espera em vez de gastar", async () => {
    const repo = new MemoryRepository();
    await repo.ensureCard("itau", "visa", "infinite", new Date());
    await repo.incrementCounter("spend:2026-12-25", 600, 0);
    await runJob({ type: "research_card", cardId: "itau:visa:infinite" }, deps(repo));
    expect((await repo.getResearchStatus("itau:visa:infinite")).state).toBe("waiting_budget");
  });

  it("falha da IA vira estado 'failed' com mensagem, sem derrubar o worker", async () => {
    const repo = new MemoryRepository();
    await repo.ensureCard("itau", "visa", "infinite", new Date());
    await runJob(
      { type: "research_card", cardId: "itau:visa:infinite" },
      deps(repo, {
        research: {
          ...deps(repo).research,
          discover: async () => {
            throw new Error("timeout");
          },
        },
      }),
    );
    const st = await repo.getResearchStatus("itau:visa:infinite");
    expect(st.state).toBe("failed");
  });
});

describe("repesquisa de camada após regulamento enviado", () => {
  it("sem cartão de exemplo, usa o regulamento enviado e salva com origem manual", async () => {
    const repo = new MemoryRepository();
    const layer = { kind: "network_tier" as const, key: "visa:infinite" };
    await repo.saveManualDocument(layer, { ...doc, url: "https://www.visa.com.br/regulamento.pdf", origin: "manual_upload" });
    const d = deps(repo, {
      research: { ...deps(repo).research, discover: async () => [], extract: async (_l, dd) => [{ ...extracted, sourceUrl: dd.url }] },
    });
    await runJob({ type: "refresh_layer", layer, sampleCardId: "" }, d);
    const saved = await repo.listBenefitsByLayer(layer);
    expect(saved).toHaveLength(1);
    expect(saved[0]!.evidenceOrigin).toBe("manual_upload");
  });
});
