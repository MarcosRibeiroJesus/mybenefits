import { describe, expect, it } from "vitest";
import { buildEstablishmentIndex, establishmentRefs, toEstablishmentSummary } from "../src/establishments";
import { makeBenefit } from "./fixtures";

const now = new Date("2026-12-26T12:00:00Z");

describe("índice de estabelecimentos", () => {
  it("extrai redes, unidades com endereço e aeroportos; ignora 'qualquer lugar'", () => {
    expect(establishmentRefs(makeBenefit({ locationType: "anywhere" }))).toEqual([]);
    expect(establishmentRefs(makeBenefit({ locationType: "chain", chains: ["  Cinemark "] }))).toEqual([{ slug: "cinemark", name: "Cinemark", kind: "chain", address: undefined }]);
    const airport = establishmentRefs(makeBenefit({ locationType: "airport", airports: ["gru", "XYZ"] }));
    expect(airport.map((r) => r.name)).toEqual(["Aeroporto Internacional de Guarulhos (GRU)", "Aeroporto XYZ"]);
    const place = establishmentRefs(
      makeBenefit({ locationType: "chain", chains: [], places: [{ name: "Bistrô X", address: "Rua A, 1", position: { lat: 0, lng: 0 } }] }),
    );
    expect(place).toEqual([{ slug: "bistro-x", name: "Bistrô X", kind: "place", address: "Rua A, 1" }]);
  });

  it("junta o mesmo estabelecimento de vários cartões, com a data de verificação mais recente", () => {
    const cine1 = makeBenefit({ id: "c1", title: "Meia-entrada", category: "cinema", locationType: "chain", chains: ["Cinemark"], retrievedAt: "2026-12-01T00:00:00.000Z" });
    const cine2 = makeBenefit({ id: "c2", title: "Pipoca grátis", category: "restaurante", locationType: "chain", chains: ["CINEMARK"], retrievedAt: "2026-12-20T00:00:00.000Z" });
    const seguro = makeBenefit({ id: "s1", category: "seguro" });
    const index = buildEstablishmentIndex(
      [
        { cardId: "b", displayName: "Banco B Visa", benefits: [cine2, seguro] },
        { cardId: "a", displayName: "Banco A Visa", benefits: [cine1, cine2] },
      ],
      now,
    );
    expect(index).toHaveLength(1);
    const e = index[0]!;
    expect(e.slug).toBe("cinemark");
    expect(e.name).toBe("CINEMARK"); // nome mais citado (2x contra 1x)
    expect(e.categories).toEqual(["cinema", "restaurante"]);
    expect(e.cardCount).toBe(2);
    expect(e.benefitCount).toBe(2);
    expect(e.lastVerifiedAt).toBe("2026-12-20T00:00:00.000Z");
    expect(e.cards.map((c) => c.displayName)).toEqual(["Banco A Visa", "Banco B Visa"]);
    expect(e.cards[0]!.benefits.map((b) => b.id)).toEqual(["c1", "c2"]);
    expect(toEstablishmentSummary(e)).not.toHaveProperty("cards");
  });

  it("data de verificação considera só benefícios confirmados", () => {
    const naoConf = makeBenefit({ id: "u", locationType: "chain", chains: ["Loja U"], status: "unconfirmed", retrievedAt: "2026-12-25T00:00:00.000Z" });
    const conf = makeBenefit({ id: "k", locationType: "chain", chains: ["Loja U"], retrievedAt: "2026-12-10T00:00:00.000Z" });
    expect(buildEstablishmentIndex([{ cardId: "a", displayName: "A", benefits: [naoConf] }], now)[0]!.lastVerifiedAt).toBe("");
    expect(buildEstablishmentIndex([{ cardId: "a", displayName: "A", benefits: [naoConf, conf] }], now)[0]!.lastVerifiedAt).toBe("2026-12-10T00:00:00.000Z");
  });

  it("deixa de fora benefícios ocultos ou vencidos", () => {
    const oculto = makeBenefit({ id: "h", locationType: "chain", chains: ["Loja H"], status: "hidden" });
    const vencido = makeBenefit({ id: "v", locationType: "chain", chains: ["Loja V"], validUntil: "2026-01-01" });
    expect(buildEstablishmentIndex([{ cardId: "a", displayName: "A", benefits: [oculto, vencido] }], now)).toEqual([]);
  });

  it("não repete o benefício quando ele cita a mesma rede duas vezes", () => {
    const b = makeBenefit({ id: "d", locationType: "chain", chains: ["Rede", "rede"] });
    const [e] = buildEstablishmentIndex([{ cardId: "a", displayName: "A", benefits: [b] }], now);
    expect(e!.cards[0]!.benefits).toHaveLength(1);
  });
});
