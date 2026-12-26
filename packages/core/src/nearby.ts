import type { Airport } from "./airports";
import { isVisible, displayState, type DisplayState } from "./freshness";
import { airportsNear, distanceMeters } from "./geo";
import { mergeLayers } from "./layers";
import type { Benefit, LatLng } from "./types";

export interface Place {
  name: string;
  address: string;
  position: LatLng;
  distanceM: number;
}

export interface PlacesProvider {
  /** Unidades de uma rede dentro do raio, da mais próxima para a mais distante. */
  searchChain(chain: string, center: LatLng, radiusM: number): Promise<Place[]>;
}

export interface CardWithBenefits {
  cardId: string;
  displayName: string;
  benefits: Benefit[];
}

export interface NearbyItem {
  benefit: Benefit;
  /** Nomes dos cartões do usuário que dão esse benefício. */
  cards: string[];
  place?: Place;
  state: DisplayState;
}

export interface NearbyResult {
  airport: Airport | null;
  here: NearbyItem[];
  anywhere: NearbyItem[];
  nearestOutside: NearbyItem | null;
}

/** Raio usado para sugerir o parceiro mais próximo quando não há nada perto. */
export const FALLBACK_RADIUS_M = 15_000;

/**
 * Cruza os benefícios dos cartões do usuário com a posição.
 * Não chama IA: usa só a base pronta e o provedor de lugares.
 */
export async function buildNearby(input: {
  cards: CardWithBenefits[];
  position: LatLng;
  radiusM: number;
  places: PlacesProvider;
  now: Date;
}): Promise<NearbyResult> {
  const { cards, position, radiusM, places, now } = input;

  // Um benefício pode vir de vários cartões; agrupa pelo id já com camadas resolvidas.
  const byId = new Map<string, { benefit: Benefit; cards: string[] }>();
  for (const card of cards) {
    for (const b of mergeLayers(card.benefits)) {
      if (!isVisible(b, now)) continue;
      const entry = byId.get(b.id) ?? { benefit: b, cards: [] };
      if (!entry.cards.includes(card.displayName)) entry.cards.push(card.displayName);
      byId.set(b.id, entry);
    }
  }
  const entries = [...byId.values()];

  const airport = airportsNear(position)[0] ?? null;
  const here: NearbyItem[] = [];
  const anywhere: NearbyItem[] = [];
  const chainBenefits: typeof entries = [];

  for (const e of entries) {
    const item: NearbyItem = { ...e, state: displayState(e.benefit, now) };
    switch (e.benefit.locationType) {
      case "anywhere":
      case "online":
        anywhere.push(item);
        break;
      case "airport":
        if (airport && (e.benefit.airports.length === 0 || e.benefit.airports.includes(airport.iata))) here.push(item);
        break;
      case "chain":
        chainBenefits.push(e);
        break;
    }
  }

  // Endereços guardados na base (curadoria) dispensam o serviço de mapas.
  const storedPlaces = (b: Benefit): Place[] =>
    (b.places ?? [])
      .map((p) => ({ ...p, distanceM: Math.round(distanceMeters(position, p.position)) }))
      .sort((a, b2) => a.distanceM - b2.distanceM);
  const withStored = chainBenefits.filter((e) => (e.benefit.places ?? []).length > 0);
  const viaMap = chainBenefits.filter((e) => (e.benefit.places ?? []).length === 0);

  for (const e of withStored) {
    const closest = storedPlaces(e.benefit)[0];
    if (closest && closest.distanceM <= radiusM) here.push({ ...e, place: closest, state: displayState(e.benefit, now) });
  }

  // Uma consulta por rede, mesmo que várias vantagens usem a mesma rede.
  const chains = [...new Set(viaMap.flatMap((e) => e.benefit.chains))];
  const placesByChain = new Map<string, Place[]>();
  await Promise.all(
    chains.map(async (c) => {
      placesByChain.set(c, await places.searchChain(c, position, radiusM));
    }),
  );

  for (const e of viaMap) {
    const closest = e.benefit.chains
      .flatMap((c) => placesByChain.get(c) ?? [])
      .sort((a, b) => a.distanceM - b.distanceM)[0];
    if (closest) here.push({ ...e, place: closest, state: displayState(e.benefit, now) });
  }

  here.sort((a, b) => (a.place?.distanceM ?? 0) - (b.place?.distanceM ?? 0));

  let nearestOutside: NearbyItem | null = null;
  if (here.length === 0 && chainBenefits.length > 0) {
    let best: { e: (typeof entries)[number]; p: Place } | null = null;
    for (const e of withStored) {
      const p = storedPlaces(e.benefit)[0];
      if (p && p.distanceM <= FALLBACK_RADIUS_M && (!best || p.distanceM < best.p.distanceM)) best = { e, p };
    }
    for (const e of viaMap) {
      for (const c of e.benefit.chains) {
        const p = (await places.searchChain(c, position, FALLBACK_RADIUS_M))[0];
        if (p && (!best || p.distanceM < best.p.distanceM)) best = { e, p };
      }
    }
    if (best) nearestOutside = { ...best.e, place: best.p, state: displayState(best.e.benefit, now) };
  }

  return { airport, here, anywhere, nearestOutside };
}
