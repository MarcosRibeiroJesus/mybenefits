import { describe, expect, it } from "vitest";
import { setup } from "./helpers";

const regText = "Regulamento de benefícios Mastercard Platinum. ".repeat(10) + "O portador tem direito ao seguro de proteção de compra.";

describe("regulamento enviado por pessoa", () => {
  it("só admin envia", async () => {
    const { call } = setup();
    const r = await call("POST", "/admin/layers/network_tier/mastercard:platinum/documents", { user: "u1", body: { sourceUrl: "https://www.mastercard.com.br/r.pdf", text: regText } });
    expect(r.status).toBe(403);
  });

  it("guarda o texto, marca a origem e reenfileira a pesquisa da camada", async () => {
    const { call, repo, queue } = setup();
    const r = await call("POST", "/admin/layers/network_tier/mastercard:platinum/documents", {
      user: "adm",
      admin: true,
      body: { sourceUrl: "https://www.mastercard.com.br/regulamento-platinum.pdf", text: regText },
    });
    expect(r.status).toBe(202);
    const docs = await repo.listManualDocuments({ kind: "network_tier", key: "mastercard:platinum" });
    expect(docs).toHaveLength(1);
    expect(docs[0]!.origin).toBe("manual_upload");
    expect(queue.jobs).toEqual([{ type: "refresh_layer", layer: { kind: "network_tier", key: "mastercard:platinum" }, sampleCardId: "" }]);
  });

  it("extrai texto de PDF enviado em base64", async () => {
    const { call, repo } = setup({ pdfToText: async () => regText });
    const r = await call("POST", "/admin/layers/issuer/itau/documents", {
      user: "adm",
      admin: true,
      body: { sourceUrl: "https://www.itau.com.br/regulamento.pdf", contentBase64: Buffer.from("%PDF-1.4 fake").toString("base64") },
    });
    expect(r.status).toBe(202);
    expect((await repo.listManualDocuments({ kind: "issuer", key: "itau" }))[0]!.text).toContain("proteção de compra");
  });

  it("recusa URL fora dos domínios oficiais da camada e camada inexistente", async () => {
    const { call } = setup();
    const bad = await call("POST", "/admin/layers/network_tier/mastercard:platinum/documents", { user: "adm", admin: true, body: { sourceUrl: "https://blog.qualquer.com/r.pdf", text: regText } });
    expect(bad.status).toBe(400);
    const none = await call("POST", "/admin/layers/network_tier/mastercard:ouro/documents", { user: "adm", admin: true, body: { sourceUrl: "https://www.mastercard.com.br/r.pdf", text: regText } });
    expect(none.status).toBe(404);
  });
});
