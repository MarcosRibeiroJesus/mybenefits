import {
  NETWORK_INFO,
  reviewDueAt,
  type Benefit,
  type Category,
  type LatLng,
  type LocationType,
  type Place,
  type PlacesProvider,
} from "@mybenefits/core";
import type { Repository } from "./repo/repository";
import type { ResearchClient } from "./worker-core";

/**
 * DADOS FICTÍCIOS para testar o app localmente sem IA nem AWS.
 * Ficam só na camada do emissor "demo" (nunca numa bandeira real) e carregam demo=true.
 */
const DEMO_SOURCE = "https://demo.mybenefits.local/regulamento-ficticio";

const demoItems: { key: string; title: string; description: string; category: Category; locationType: LocationType; chains?: string[]; conditions: string }[] = [
  { key: "demo-sala-vip", title: "Sala VIP (exemplo)", description: "Acesso a salas VIP participantes em aeroportos.", category: "sala_vip", locationType: "airport", conditions: "4 acessos por ano. Benefício fictício." },
  { key: "demo-cinema", title: "50% no Cine Exemplo", description: "Metade do preço no ingresso pagando com o cartão.", category: "cinema", locationType: "chain", chains: ["Cine Exemplo"], conditions: "Até 2 ingressos por mês. Benefício fictício." },
  { key: "demo-estacionamento", title: "1h grátis no Estaciona Exemplo", description: "Primeira hora sem custo.", category: "estacionamento", locationType: "chain", chains: ["Estaciona Exemplo"], conditions: "Pagando com o cartão. Benefício fictício." },
  { key: "demo-restaurante", title: "15% no Restaurante Modelo", description: "Desconto na conta.", category: "restaurante", locationType: "chain", chains: ["Restaurante Modelo"], conditions: "De segunda a quinta. Benefício fictício." },
  { key: "demo-seguro-viagem", title: "Seguro viagem (exemplo)", description: "Cobertura médica em viagens pagas com o cartão.", category: "seguro", locationType: "anywhere", conditions: "Passagem paga com o cartão. Benefício fictício." },
  { key: "demo-garantia", title: "Garantia estendida (exemplo)", description: "Mais 12 meses de garantia de fábrica.", category: "garantia", locationType: "anywhere", conditions: "Produtos de até R$ 10.000. Benefício fictício." },
  { key: "demo-compra-online", title: "Proteção de compra online (exemplo)", description: "Reembolso se o produto não chegar.", category: "compras", locationType: "online", conditions: "Compras online com o cartão. Benefício fictício." },
];

export async function seedDemo(repo: Repository, now: Date): Promise<void> {
  const benefits: Benefit[] = demoItems.map((d) => ({
    id: `demo-${d.key}`,
    benefitKey: d.key,
    layer: { kind: "issuer", key: "demo" },
    title: d.title,
    description: d.description,
    category: d.category,
    locationType: d.locationType,
    airports: [],
    chains: d.chains ?? [],
    conditions: d.conditions,
    validUntil: null,
    sourceUrl: DEMO_SOURCE,
    sourceTitle: "Regulamento fictício (demonstração)",
    evidenceQuote: "Este é um benefício fictício usado apenas para demonstrar o aplicativo.",
    retrievedAt: now.toISOString(),
    reviewDueAt: reviewDueAt(d.locationType, now),
    status: "verified_auto",
    reportsCount: 0,
    demo: true,
  }));
  for (const n of NETWORK_INFO) {
    for (const t of n.tiers) {
      const card = await repo.ensureCard("demo", n.id, t.id, now);
      await repo.putCard({ ...card, status: "active", displayName: `Banco Demonstração ${n.name} ${t.name}` });
      await repo.setResearchStatus({ cardId: card.id, state: "done", updatedAt: now.toISOString() });
    }
  }
  await repo.replaceLayerBenefits({ kind: "issuer", key: "demo" }, benefits, "demo:visa:infinite", now);
}

/** Lugares fictícios em volta de qualquer posição, só para as redes de demonstração. */
export const demoPlaces: PlacesProvider = {
  async searchChain(chain: string, center: LatLng, radiusM: number): Promise<Place[]> {
    const offsets: Record<string, [number, number, string]> = {
      "Cine Exemplo": [350, 0, "Shopping Exemplo, piso 3"],
      "Estaciona Exemplo": [0, 900, "Rua das Amostras, 120"],
      "Restaurante Modelo": [-1200, 600, "Praça Fictícia, 45"],
    };
    const o = offsets[chain];
    if (!o) return [];
    const [north, east, address] = o;
    const position = { lat: center.lat + north / 111_320, lng: center.lng + east / (111_320 * Math.cos((center.lat * Math.PI) / 180)) };
    const distanceM = Math.round(Math.hypot(north, east));
    return distanceM <= radiusM ? [{ name: `${chain} (fictício)`, address, position, distanceM }] : [];
  },
};

const CITIES: Record<string, LatLng> = {
  "sao paulo": { lat: -23.5505, lng: -46.6333 },
  paulista: { lat: -23.5614, lng: -46.6559 },
  "rio de janeiro": { lat: -22.9068, lng: -43.1729 },
  brasilia: { lat: -15.7939, lng: -47.8828 },
  "belo horizonte": { lat: -19.9167, lng: -43.9345 },
  curitiba: { lat: -25.4284, lng: -49.2733 },
  "porto alegre": { lat: -30.0346, lng: -51.2177 },
  salvador: { lat: -12.9777, lng: -38.5016 },
  recife: { lat: -8.0476, lng: -34.877 },
  fortaleza: { lat: -3.7319, lng: -38.5267 },
  florianopolis: { lat: -27.5954, lng: -48.548 },
  guarulhos: { lat: -23.4356, lng: -46.4731 },
  gru: { lat: -23.4356, lng: -46.4731 },
};

export async function demoGeocode(query: string): Promise<{ label: string; position: LatLng } | null> {
  const q = query.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const hit = Object.entries(CITIES).find(([name]) => q.includes(name));
  return hit ? { label: `${query} (aproximado, modo demonstração)`, position: hit[1] } : null;
}

/** Sem IA configurada: a pesquisa de cartões reais falha com mensagem clara. */
export const offResearch: ResearchClient = {
  async discover() {
    throw new Error("Pesquisa com IA desativada neste ambiente (RESEARCH_PROVIDER=off).");
  },
  async extract() {
    return [];
  },
  async verify() {
    return false;
  },
  async verifyCardExists() {
    throw new Error("Pesquisa com IA desativada neste ambiente (RESEARCH_PROVIDER=off).");
  },
};
