import { describe, expect, it } from "vitest";
import { airportsNear, distanceMeters } from "../src/geo";
import { buildNearby, type PlacesProvider } from "../src/nearby";
import { makeBenefit } from "./fixtures";

const paulista = { lat: -23.5614, lng: -46.6559 };
const gru = { lat: -23.4356, lng: -46.4731 };

describe("geo", () => {
  it("distância aproximada correta (Paulista → GRU ≈ 23 km)", () => {
    const d = distanceMeters(paulista, gru);
    expect(d).toBeGreaterThan(20_000);
    expect(d).toBeLessThan(26_000);
  });

  it("detecta que o usuário está no aeroporto", () => {
    expect(airportsNear({ lat: -23.4320, lng: -46.4690 }).map((a) => a.iata)).toContain("GRU");
    expect(airportsNear(paulista).map((a) => a.iata)).not.toContain("GRU");
  });
});

describe("buildNearby", () => {
  const places: PlacesProvider = {
    async searchChain(chain, center, radiusM) {
      if (chain === "Cinema Exemplo") {
        return [{ name: "Cinema Exemplo Paulista", address: "Av. Paulista, 1000", position: { lat: -23.563, lng: -46.654 }, distanceM: 250 }];
      }
      if (chain === "Estaciona Longe") {
        return radiusM > 5000 ? [{ name: "Estaciona Longe Centro", address: "Centro", position: { lat: -23.54, lng: -46.63 }, distanceM: 9000 }] : [];
      }
      return [];
    },
  };

  const cinema = makeBenefit({ id: "cin", benefitKey: "cinema", locationType: "chain", chains: ["Cinema Exemplo"], category: "cinema" });
  const seguro = makeBenefit({ id: "seg", benefitKey: "seguro", locationType: "anywhere", category: "seguro" });
  const sala = makeBenefit({ id: "vip", benefitKey: "vip", locationType: "airport", airports: ["GRU"], category: "sala_vip" });
  const estac = makeBenefit({ id: "est", benefitKey: "estac", locationType: "chain", chains: ["Estaciona Longe"], category: "estacionamento" });

  const cards = [{ cardId: "c1", displayName: "Banco Visa Infinite", benefits: [cinema, seguro, sala, estac] }];

  it("separa 'aqui' de 'em qualquer lugar' e ignora aeroporto longe", async () => {
    const r = await buildNearby({ cards, position: paulista, radiusM: 2000, places, now: new Date("2026-12-25T00:00:00Z") });
    expect(r.here.map((h) => h.benefit.id)).toEqual(["cin"]);
    expect(r.here[0]!.place?.name).toBe("Cinema Exemplo Paulista");
    expect(r.here[0]!.cards).toEqual(["Banco Visa Infinite"]);
    expect(r.anywhere.map((a) => a.benefit.id)).toEqual(["seg"]);
  });

  it("no aeroporto mostra a sala VIP e não precisa de rede", async () => {
    const r = await buildNearby({ cards, position: { lat: -23.4320, lng: -46.4690 }, radiusM: 2000, places, now: new Date("2026-12-25T00:00:00Z") });
    expect(r.here.map((h) => h.benefit.id)).toContain("vip");
    expect(r.airport?.iata).toBe("GRU");
  });

  it("sem nada perto, sugere o mais próximo fora do raio", async () => {
    const onlyFar = [{ cardId: "c1", displayName: "X", benefits: [estac] }];
    const r = await buildNearby({ cards: onlyFar, position: paulista, radiusM: 2000, places, now: new Date("2026-12-25T00:00:00Z") });
    expect(r.here).toEqual([]);
    expect(r.nearestOutside?.benefit.id).toBe("est");
  });

  it("não mostra benefício vencido nem oculto", async () => {
    const vencido = makeBenefit({ id: "old", locationType: "anywhere", validUntil: "2026-01-01" });
    const oculto = makeBenefit({ id: "hid", benefitKey: "h", locationType: "anywhere", status: "hidden" });
    const r = await buildNearby({ cards: [{ cardId: "c", displayName: "X", benefits: [vencido, oculto] }], position: paulista, radiusM: 2000, places, now: new Date("2026-12-25T00:00:00Z") });
    expect(r.anywhere).toEqual([]);
  });

  it("junta o mesmo benefício de dois cartões numa linha só", async () => {
    const two = [
      { cardId: "c1", displayName: "Cartão A", benefits: [seguro] },
      { cardId: "c2", displayName: "Cartão B", benefits: [seguro] },
    ];
    const r = await buildNearby({ cards: two, position: paulista, radiusM: 2000, places, now: new Date("2026-12-25T00:00:00Z") });
    expect(r.anywhere).toHaveLength(1);
    expect(r.anywhere[0]!.cards).toEqual(["Cartão A", "Cartão B"]);
  });

  it("estabelecimento com endereço guardado aparece sem consultar o serviço de mapas", async () => {
    const calls: string[] = [];
    const spy: PlacesProvider = { async searchChain(c) { calls.push(c); return []; } };
    const rest = makeBenefit({
      id: "rest", benefitKey: "rest", locationType: "chain", chains: ["Restaurante Aqui"], category: "restaurante",
      places: [
        { name: "Restaurante Aqui", address: "Rua Augusta, 10", position: { lat: -23.5600, lng: -46.6570 } },
        { name: "Restaurante Aqui Centro", address: "Centro", position: { lat: -23.5450, lng: -46.6340 } },
      ],
    });
    const r = await buildNearby({ cards: [{ cardId: "c", displayName: "X", benefits: [rest] }], position: paulista, radiusM: 2000, places: spy, now: new Date("2026-12-25T00:00:00Z") });
    expect(r.here.map((h) => h.benefit.id)).toEqual(["rest"]);
    expect(r.here[0]!.place?.address).toBe("Rua Augusta, 10");
    expect(r.here[0]!.place!.distanceM).toBeLessThan(500);
    expect(calls).toEqual([]);
  });

  it("estabelecimento com endereço longe vira sugestão fora do raio", async () => {
    const spy: PlacesProvider = { async searchChain() { return []; } };
    const far = makeBenefit({ id: "far", benefitKey: "far", locationType: "chain", chains: ["Longe"], places: [{ name: "Longe", address: "Centro", position: { lat: -23.5450, lng: -46.6340 } }] });
    const r = await buildNearby({ cards: [{ cardId: "c", displayName: "X", benefits: [far] }], position: paulista, radiusM: 1000, places: spy, now: new Date("2026-12-25T00:00:00Z") });
    expect(r.here).toEqual([]);
    expect(r.nearestOutside?.benefit.id).toBe("far");
  });
});
