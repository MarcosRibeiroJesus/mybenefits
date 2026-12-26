import type { Benefit, CardProduct, Layer } from "./types";

const PRIORITY: Record<Layer["kind"], number> = { network_tier: 0, issuer: 1, product: 2 };

export function layerId(layer: Layer): string {
  return `${layer.kind}:${layer.key}`;
}

/** As 3 camadas que um cartão herda: bandeira+categoria, emissor e produto. */
export function layerKeysForCard(card: CardProduct): Layer[] {
  return [
    { kind: "network_tier", key: `${card.network}:${card.tier}` },
    { kind: "issuer", key: card.issuerId },
    { kind: "product", key: card.id },
  ];
}

/**
 * Junta os benefícios das camadas. Para o mesmo benefitKey vence a camada mais
 * específica (produto > emissor > bandeira). Ocultos ficam de fora.
 */
export function mergeLayers(benefits: Benefit[]): Benefit[] {
  const best = new Map<string, Benefit>();
  for (const b of benefits) {
    if (b.status === "hidden") continue;
    const current = best.get(b.benefitKey);
    if (!current || PRIORITY[b.layer.kind] > PRIORITY[current.layer.kind]) best.set(b.benefitKey, b);
  }
  return [...best.values()];
}
