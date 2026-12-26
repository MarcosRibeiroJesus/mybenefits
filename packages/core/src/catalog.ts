import type { CardProduct, Layer, Network } from "./types";

export interface Issuer {
  id: string;
  name: string;
  /** Domínios oficiais do emissor (sites próprios). */
  domains: string[];
}

export interface NetworkInfo {
  id: Network;
  name: string;
  domains: string[];
  tiers: { id: string; name: string }[];
  /**
   * Programa de benefícios da bandeira, onde o próprio cliente entra e confere se o cartão está cadastrado.
   * O app só abre o link: nunca vê o login nem os dados do cartão.
   * Revisar os endereços antes do beta público (sites bloqueiam verificação automática).
   */
  program: { name: string; url: string; offersUrl?: string };
}

/**
 * Emissores iniciais (persona: quem paga anuidade). Só domínios oficiais.
 * A existência de cada combinação emissor+bandeira+categoria é confirmada
 * pela IA na primeira vez que alguém adiciona o cartão.
 */
export const ISSUERS: Issuer[] = [
  { id: "itau", name: "Itaú", domains: ["itau.com.br"] },
  { id: "bradesco", name: "Bradesco", domains: ["bradesco.com.br", "banco.bradesco"] },
  { id: "bb", name: "Banco do Brasil", domains: ["bb.com.br"] },
  { id: "caixa", name: "Caixa", domains: ["caixa.gov.br"] },
  { id: "santander", name: "Santander", domains: ["santander.com.br"] },
  { id: "nubank", name: "Nubank", domains: ["nubank.com.br"] },
  { id: "inter", name: "Inter", domains: ["bancointer.com.br", "inter.co"] },
  { id: "c6", name: "C6 Bank", domains: ["c6bank.com.br"] },
  { id: "btg", name: "BTG Pactual", domains: ["btgpactual.com"] },
  { id: "xp", name: "XP", domains: ["xpi.com.br"] },
];

/** Programas de benefícios das bandeiras com site próprio (salas VIP). */
const LOUNGE_PROGRAM_DOMAINS = ["loungekey.com", "prioritypass.com"];

export const NETWORK_INFO: NetworkInfo[] = [
  {
    id: "visa",
    name: "Visa",
    program: { name: "Vai de Visa", url: "https://www.vaidevisa.visa.com.br/" },
    domains: ["visa.com.br", ...LOUNGE_PROGRAM_DOMAINS],
    tiers: [
      { id: "internacional", name: "Internacional / Clássico" },
      { id: "gold", name: "Gold" },
      { id: "platinum", name: "Platinum" },
      { id: "signature", name: "Signature" },
      { id: "infinite", name: "Infinite" },
    ],
  },
  {
    id: "mastercard",
    name: "Mastercard",
    program: {
      name: "Mastercard Surpreenda",
      url: "https://www.surpreenda.naotempreco.com.br/",
      // Só o link: os termos do Surpreenda proíbem copiar as ofertas para outra base ou acessar o site com robôs.
      offersUrl: "https://surpreenda.naotempreco.com.br/ofertas/",
    },
    domains: ["mastercard.com.br", ...LOUNGE_PROGRAM_DOMAINS],
    tiers: [
      { id: "internacional", name: "Internacional / Standard" },
      { id: "gold", name: "Gold" },
      { id: "platinum", name: "Platinum" },
      { id: "black", name: "Black" },
    ],
  },
  {
    id: "elo",
    name: "Elo",
    program: { name: "Elo (Meus Cartões / Elo Flex)", url: "https://www.elo.com.br/elo-flex/home/" },
    domains: ["elo.com.br", ...LOUNGE_PROGRAM_DOMAINS],
    tiers: [
      { id: "mais", name: "Mais" },
      { id: "grafite", name: "Grafite" },
      { id: "nanquim", name: "Nanquim" },
    ],
  },
  {
    id: "amex",
    name: "American Express",
    program: { name: "American Express", url: "https://www.americanexpress.com/pt-br/" },
    domains: ["americanexpress.com", ...LOUNGE_PROGRAM_DOMAINS],
    tiers: [
      { id: "gold", name: "Gold" },
      { id: "platinum", name: "Platinum" },
    ],
  },
];

export function issuerById(id: string): Issuer | undefined {
  return ISSUERS.find((i) => i.id === id);
}

export function networkById(id: string): NetworkInfo | undefined {
  return NETWORK_INFO.find((n) => n.id === id);
}

export function cardId(issuerId: string, network: string, tier: string, productSlug?: string | null): string {
  return [issuerId, network, tier, productSlug].filter(Boolean).join(":");
}

export function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/**
 * Blogs especializados em cartões e viagens, usados só para complementar quando as fontes oficiais trazem pouco.
 * Benefício que vem só daqui aparece como "não confirmado", com o link do blog.
 */
export const THIRD_PARTY_BLOGS: readonly string[] = [
  "melhorescartoes.com.br",
  "cartoeseviagens.com.br",
  "mobills.com.br",
  "plusdin.com.br",
  "cartoesdecredito.me",
  "passageirodeprimeira.com",
  "melhoresdestinos.com.br",
];

export function displayNameFor(issuerName: string, networkName: string, tierName: string, productName?: string | null): string {
  return productName ? `${issuerName} ${productName} (${networkName} ${tierName})` : `${issuerName} ${networkName} ${tierName}`;
}

/** Domínios oficiais aceitos como fonte para cada camada do cartão. */
export function officialDomainsForLayer(layer: Layer, card: CardProduct, extraIssuerDomains: string[] = []): string[] {
  const network = networkById(card.network);
  const issuer = issuerById(card.issuerId);
  const issuerDomains = [...(issuer?.domains ?? []), ...extraIssuerDomains];
  switch (layer.kind) {
    case "network_tier":
      return network?.domains ?? [];
    case "issuer":
      return issuerDomains;
    case "product":
      // Página do produto costuma estar no emissor; regulamento pode estar na bandeira.
      return [...issuerDomains, ...(network?.domains ?? [])];
  }
}

/** Domínios oficiais de uma camada de bandeira ou de emissor, sem precisar de um cartão. null = camada inexistente. */
export function officialDomainsForLayerKey(layer: Layer): string[] | null {
  if (layer.kind === "network_tier") {
    const [net, tier] = layer.key.split(":");
    const n = NETWORK_INFO.find((x) => x.id === net);
    return n && n.tiers.some((t) => t.id === tier) ? n.domains : null;
  }
  if (layer.kind === "issuer") return issuerById(layer.key)?.domains ?? null;
  return null;
}

/** Cartão sintético que representa a camada (usado ao repesquisar só a camada, ex.: após upload de regulamento). */
export function cardForLayer(layer: Layer, now: Date): CardProduct | null {
  if (officialDomainsForLayerKey(layer) === null) return null;
  if (layer.kind === "network_tier") {
    const [net, tier] = layer.key.split(":") as [Network, string];
    return { id: `layer:${layer.key}`, issuerId: "", network: net, tier, displayName: displayNameFor("", net, tier), productName: null, status: "active", createdAt: now.toISOString() };
  }
  const issuer = issuerById(layer.key)!;
  return { id: `layer:${layer.key}`, issuerId: issuer.id, network: "visa", tier: "", displayName: issuer.name, productName: null, status: "active", createdAt: now.toISOString() };
}
