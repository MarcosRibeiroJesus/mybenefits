import { AIRPORTS } from "./airports";
import { slugify } from "./catalog";
import { isVisible } from "./freshness";
import type { Benefit, Category } from "./types";

/**
 * Índice de estabelecimentos: cada rede, local ou aeroporto citado nos benefícios
 * da base compartilhada, com os cartões que dão benefício nele.
 * É calculado a partir dos benefícios e guardado pronto no banco, para a aba carregar rápido.
 */
export type EstablishmentKind = "chain" | "place" | "airport";

export interface EstablishmentSummary {
  slug: string;
  name: string;
  kind: EstablishmentKind;
  categories: Category[];
  cardCount: number;
  benefitCount: number;
  /**
   * Data mais recente em que um benefício confirmado (verificado automaticamente ou por pessoa)
   * teve a fonte consultada. Vazio quando nenhum benefício daqui está confirmado.
   */
  lastVerifiedAt: string;
}

export interface EstablishmentCardEntry {
  cardId: string;
  displayName: string;
  benefits: Benefit[];
}

export interface EstablishmentEntry extends EstablishmentSummary {
  /** Endereços guardados das unidades (só quando a fonte informa). */
  addresses: string[];
  cards: EstablishmentCardEntry[];
}

export interface CardBenefits {
  cardId: string;
  displayName: string;
  /** Benefícios já combinados entre as camadas do cartão (mergeLayers). */
  benefits: Benefit[];
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** Estabelecimentos citados num benefício. Benefícios que valem "em qualquer lugar" ou online não têm. */
export function establishmentRefs(b: Benefit): { slug: string; name: string; kind: EstablishmentKind; address?: string }[] {
  const out: { slug: string; name: string; kind: EstablishmentKind; address?: string }[] = [];
  const push = (name: string, kind: EstablishmentKind, address?: string) => {
    const n = clean(name);
    const slug = slugify(n);
    if (!slug) return;
    out.push({ slug, name: n, kind, address });
  };
  if (b.locationType === "chain") for (const c of b.chains) push(c, "chain");
  for (const p of b.places ?? []) push(p.name, "place", p.address);
  if (b.locationType === "airport") {
    for (const code of b.airports) {
      const a = AIRPORTS.find((x) => x.iata === code.toUpperCase());
      push(a ? `${a.name} (${a.iata})` : `Aeroporto ${code.toUpperCase()}`, "airport");
    }
  }
  return out;
}

export const isConfirmed = (b: Pick<Benefit, "status">) => b.status === "verified_auto" || b.status === "verified_human";

const KIND_RANK: Record<EstablishmentKind, number> = { chain: 0, place: 1, airport: 2 };

export function buildEstablishmentIndex(cards: CardBenefits[], now: Date): EstablishmentEntry[] {
  const map = new Map<
    string,
    { names: Map<string, number>; kind: EstablishmentKind; categories: Set<Category>; addresses: Set<string>; cards: Map<string, EstablishmentCardEntry> }
  >();
  for (const card of cards) {
    for (const b of card.benefits) {
      if (!isVisible(b, now)) continue;
      const seen = new Set<string>();
      for (const ref of establishmentRefs(b)) {
        let e = map.get(ref.slug);
        if (!e) {
          e = { names: new Map(), kind: ref.kind, categories: new Set(), addresses: new Set(), cards: new Map() };
          map.set(ref.slug, e);
        }
        e.names.set(ref.name, (e.names.get(ref.name) ?? 0) + 1);
        if (KIND_RANK[ref.kind] < KIND_RANK[e.kind]) e.kind = ref.kind;
        e.categories.add(b.category);
        if (ref.address) e.addresses.add(ref.address);
        if (seen.has(ref.slug)) continue; // mesmo benefício citando a mesma rede duas vezes
        seen.add(ref.slug);
        let c = e.cards.get(card.cardId);
        if (!c) {
          c = { cardId: card.cardId, displayName: card.displayName, benefits: [] };
          e.cards.set(card.cardId, c);
        }
        c.benefits.push(b);
      }
    }
  }
  const entries: EstablishmentEntry[] = [];
  for (const [slug, e] of map) {
    const name = [...e.names.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"))[0]![0];
    const cardsOut = [...e.cards.values()].sort((a, b) => a.displayName.localeCompare(b.displayName, "pt-BR"));
    const ids = new Set<string>();
    let last = "";
    for (const c of cardsOut) {
      c.benefits.sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
      for (const b of c.benefits) {
        ids.add(b.id);
        if (isConfirmed(b) && b.retrievedAt > last) last = b.retrievedAt;
      }
    }
    entries.push({
      slug,
      name,
      kind: e.kind,
      categories: [...e.categories].sort(),
      cardCount: cardsOut.length,
      benefitCount: ids.size,
      lastVerifiedAt: last,
      addresses: [...e.addresses].sort(),
      cards: cardsOut,
    });
  }
  return entries.sort((a, b) => a.slug.localeCompare(b.slug));
}

export function toEstablishmentSummary(e: EstablishmentEntry): EstablishmentSummary {
  return {
    slug: e.slug,
    name: e.name,
    kind: e.kind,
    categories: e.categories,
    cardCount: e.cardCount,
    benefitCount: e.benefitCount,
    lastVerifiedAt: e.lastVerifiedAt,
  };
}
