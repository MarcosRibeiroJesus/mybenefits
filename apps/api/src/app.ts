import {
  AddCardRequestSchema,
  ManualDocumentSchema,
  ProgramConfirmationSchema,
  isOfficialUrl,
  officialDomainsForLayerKey,
  type UserCardDTO,
  type Layer,
  CardRequestSchema,
  EstablishmentListQuerySchema,
  buildEstablishmentIndex,
  toEstablishmentSummary,
  type EstablishmentDetailDTO,
  type EstablishmentListDTO,
  ISSUERS,
  NETWORK_INFO,
  NearbyRequestSchema,
  ReportRequestSchema,
  ReviewRequestSchema,
  buildNearby,
  cardId as makeCardId,
  displayNameFor,
  displayState,
  isVisible,
  issuerById,
  layerKeysForCard,
  mergeLayers,
  networkById,
  slugify,
  type Benefit,
  type BenefitDTO,
  type CardProduct,
  type CatalogDTO,
  type LatLng,
  type MeDTO,
  type NearbyItem,
  type NearbyItemDTO,
  type NearbyResponseDTO,
  type PlacesProvider,
} from "@mybenefits/core";
import type { z } from "zod";
import { createHash } from "node:crypto";
import { HttpError, error, json, type AuthUser, type HttpRequest, type HttpResponse } from "./http";
import { dayKey, type JobQueue } from "./jobs";
import type { Repository } from "./repo/repository";

export interface AppDeps {
  repo: Repository;
  queue: JobQueue;
  places: PlacesProvider;
  geocode(query: string): Promise<{ label: string; position: LatLng } | null>;
  now(): Date;
  newCardsPerUserPerDay: number;
  reportsToHide: number;
  demoMode: boolean;
  /** Apaga o usuário no provedor de login (Cognito). */
  deleteIdentity(userId: string): Promise<void>;
  /** Extrai texto de PDF (regulamentos enviados por pessoa). */
  pdfToText?(buf: Buffer): Promise<string>;
}

type Handler = (req: HttpRequest, params: Record<string, string>) => Promise<HttpResponse>;
interface Route {
  method: string;
  pattern: RegExp;
  keys: string[];
  handler: Handler;
  auth: "public" | "user" | "admin";
}

const DEFAULT_RADIUS_M = 2000;

export function createApp(deps: AppDeps) {
  const { repo, queue } = deps;
  const routes: Route[] = [];
  const add = (method: string, path: string, auth: Route["auth"], handler: Handler) => {
    const keys: string[] = [];
    const pattern = new RegExp(
      "^" +
        path.replace(/:([a-zA-Z]+)/g, (_, k: string) => {
          keys.push(k);
          return "([^/]+)";
        }) +
        "$",
    );
    routes.push({ method, pattern, keys, handler, auth });
  };

  const userOf = (req: HttpRequest): AuthUser => req.user!;

  async function touchUser(u: AuthUser) {
    await repo.upsertUser({ userId: u.userId, email: u.email, createdAt: deps.now().toISOString() });
  }

  async function benefitsForCard(card: CardProduct): Promise<Benefit[]> {
    const lists = await Promise.all(layerKeysForCard(card).map((l) => repo.listBenefitsByLayer(l)));
    return mergeLayers(lists.flat());
  }

  function toDTO(b: Benefit): BenefitDTO {
    return {
      id: b.id,
      title: b.title,
      description: b.description,
      category: b.category,
      locationType: b.locationType,
      airports: b.airports,
      chains: b.chains,
      conditions: b.conditions,
      validUntil: b.validUntil,
      sourceUrl: b.sourceUrl,
      sourceTitle: b.sourceTitle,
      evidenceQuote: b.evidenceQuote,
      evidenceOrigin: b.evidenceOrigin ?? "fetched",
      retrievedAt: b.retrievedAt,
      status: b.status,
      state: displayState(b, deps.now()),
      layer: b.layer,
      demo: b.demo,
      places: (b.places ?? []).map((p) => ({ name: p.name, address: p.address })),
    };
  }

  /** Monta o índice de estabelecimentos com todos os cartões ativos da base e guarda pronto no banco. */
  async function rebuildEstablishments(): Promise<number> {
    const meta = await repo.getEstablishmentIndexMeta();
    const cards = await repo.listCardsByStatus("active", 5000);
    const layerCache = new Map<string, Promise<Benefit[]>>();
    const layerBenefits = (l: Layer) => {
      const k = `${l.kind}:${l.key}`;
      if (!layerCache.has(k)) layerCache.set(k, repo.listBenefitsByLayer(l));
      return layerCache.get(k)!;
    };
    const withBenefits = await Promise.all(
      cards.map(async (c) => ({
        cardId: c.id,
        displayName: c.displayName,
        benefits: mergeLayers((await Promise.all(layerKeysForCard(c).map(layerBenefits))).flat()),
      })),
    );
    const entries = buildEstablishmentIndex(withBenefits, deps.now());
    await repo.saveEstablishmentIndex(entries, deps.now(), meta.version);
    return entries.length;
  }

  /** Refaz o índice só quando algum benefício mudou desde a última montagem. */
  async function establishmentIndexReady(): Promise<string> {
    const meta = await repo.getEstablishmentIndexMeta();
    if (meta.builtVersion >= meta.version && meta.builtAt) return meta.builtAt;
    await rebuildEstablishments();
    return deps.now().toISOString();
  }

  const encodeCursor = (slug: string) => Buffer.from(slug, "utf8").toString("base64url");
  const decodeCursor = (c: string) => Buffer.from(c, "base64url").toString("utf8");

  const itemDTO = (i: NearbyItem): NearbyItemDTO => ({ benefit: toDTO(i.benefit), cards: i.cards, place: i.place });

  /** Enfileira pesquisa se o cartão ainda não foi pesquisado. Devolve true se enfileirou. */
  async function startResearchIfNeeded(card: CardProduct, u: AuthUser): Promise<boolean> {
    const st = await repo.getResearchStatus(card.id);
    if (st.state !== "not_started") return false;
    // Id com hash: o contador (que expira em 2 dias) não guarda o identificador do usuário.
    const key = `newcard:${createHash("sha256").update(u.userId).digest("hex").slice(0, 16)}:${dayKey(deps.now())}`;
    const used = await repo.getCounter(key);
    if (used >= deps.newCardsPerUserPerDay) {
      throw new HttpError(429, "daily_limit", `Você já adicionou ${deps.newCardsPerUserPerDay} cartões novos hoje. Tente amanhã.`);
    }
    await repo.incrementCounter(key, 1, 2 * 86_400);
    await repo.setResearchStatus({ cardId: card.id, state: "queued", updatedAt: deps.now().toISOString() });
    await queue.enqueue({ type: "research_card", cardId: card.id });
    return true;
  }

  // ---------- público ----------
  add("GET", "/health", "public", async () => json(200, { ok: true }));

  add("GET", "/catalog", "public", async () => {
    const issuers = ISSUERS.map((i) => ({ id: i.id, name: i.name }));
    if (deps.demoMode) issuers.unshift({ id: "demo", name: "Banco Demonstração (fictício)" });
    const body: CatalogDTO = {
      issuers,
      networks: NETWORK_INFO.map((n) => ({ id: n.id, name: n.name, tiers: n.tiers })),
      demoMode: deps.demoMode,
    };
    return json(200, body);
  });

  // ---------- usuário ----------
  add("GET", "/me", "user", async (req) => {
    const u = userOf(req);
    await touchUser(u);
    const ids = await repo.listUserCards(u.userId);
    const programStatuses = await repo.listProgramStatuses(u.userId);
    const cards: UserCardDTO[] = [];
    for (const id of ids) {
      const card = await repo.getCard(id);
      if (!card) continue;
      const visible = (await benefitsForCard(card)).filter((b) => isVisible(b, deps.now()));
      cards.push({
        cardId: card.id,
        displayName: card.displayName,
        status: card.status,
        research: await repo.getResearchStatus(card.id),
        benefitCount: visible.length,
        program: networkById(card.network)?.program ?? null,
        programStatus: programStatuses[card.id] ?? "pending",
      });
    }
    const body: MeDTO = { userId: u.userId, email: u.email, isAdmin: u.isAdmin, cards };
    return json(200, body);
  });

  add("DELETE", "/me", "user", async (req) => {
    const u = userOf(req);
    await repo.deleteUserData(u.userId);
    await deps.deleteIdentity(u.username ?? u.userId);
    return json(204);
  });

  add("POST", "/me/cards", "user", async (req) => {
    const u = userOf(req);
    const input = parse(AddCardRequestSchema, req.body);
    const net = networkById(input.network);
    const known = input.issuerId === "demo" ? deps.demoMode : Boolean(issuerById(input.issuerId));
    if (!known || !net?.tiers.some((t) => t.id === input.tier)) {
      throw new HttpError(400, "not_in_catalog", "Esse emissor, bandeira ou categoria não está no catálogo. Use 'Não achei meu cartão'.");
    }
    await touchUser(u);
    const existing = await repo.getCard(makeCardId(input.issuerId, input.network, input.tier));
    const card = existing ?? (await repo.ensureCard(input.issuerId, input.network, input.tier, deps.now()));
    if (card.status === "rejected") throw new HttpError(422, "card_not_found", "Não encontramos esse cartão em fontes oficiais do emissor.");
    const queued = await startResearchIfNeeded(card, u);
    await repo.addUserCard(u.userId, card.id);
    return json(201, { cardId: card.id, displayName: card.displayName, researchQueued: queued });
  });

  add("DELETE", "/me/cards/:cardId", "user", async (req, p) => {
    await repo.removeUserCard(userOf(req).userId, p.cardId!);
    return json(204);
  });

  // O cliente confere, logado no site da bandeira, se o cartão está no programa. O app só guarda a resposta.
  add("POST", "/me/cards/:cardId/program", "user", async (req, p) => {
    const u = userOf(req);
    const input = parse(ProgramConfirmationSchema, req.body);
    const ids = await repo.listUserCards(u.userId);
    if (!ids.includes(p.cardId!)) throw new HttpError(404, "not_found", "Cartão não está no seu perfil.");
    await repo.setProgramStatus(u.userId, p.cardId!, input.status);
    return json(204);
  });

  add("GET", "/me/cards/:cardId/benefits", "user", async (req, p) => {
    const ids = await repo.listUserCards(userOf(req).userId);
    if (!ids.includes(p.cardId!)) throw new HttpError(404, "not_found", "Cartão não está no seu perfil.");
    const card = await repo.getCard(p.cardId!);
    if (!card) throw new HttpError(404, "not_found", "Cartão não encontrado.");
    const items = (await benefitsForCard(card)).filter((b) => isVisible(b, deps.now())).map(toDTO);
    return json(200, { card: { cardId: card.id, displayName: card.displayName }, research: await repo.getResearchStatus(card.id), items });
  });

  add("POST", "/card-requests", "user", async (req) => {
    const u = userOf(req);
    const input = parse(CardRequestSchema, req.body);
    const net = networkById(input.network)!;
    const known = ISSUERS.find((i) => slugify(i.name) === slugify(input.issuerName));
    const issuerId = known?.id ?? `x-${slugify(input.issuerName)}`;
    const tierSlug = slugify(input.tierName);
    const productSlug = input.productName ? slugify(input.productName) : null;
    const id = makeCardId(issuerId, input.network, tierSlug, productSlug);
    let card = await repo.getCard(id);
    if (!card) {
      card = {
        id,
        issuerId,
        network: input.network,
        tier: tierSlug,
        displayName: displayNameFor(known?.name ?? input.issuerName, net.name, input.tierName, input.productName || null),
        productName: input.productName || null,
        status: "pending_verification",
        createdAt: deps.now().toISOString(),
        issuerName: known ? undefined : input.issuerName,
      };
      await repo.putCard(card);
    }
    await touchUser(u);
    await startResearchIfNeeded(card, u);
    await repo.addUserCard(u.userId, card.id);
    return json(202, { cardId: card.id, displayName: card.displayName, status: card.status });
  });

  add("POST", "/nearby", "user", async (req) => {
    const u = userOf(req);
    const input = parse(NearbyRequestSchema, req.body);
    let origin: { label: string; position: LatLng };
    if (input.position) {
      origin = { label: "Sua localização", position: input.position };
    } else {
      const found = await deps.geocode(input.query!);
      if (!found) throw new HttpError(404, "place_not_found", "Não encontramos esse lugar. Tente cidade e bairro.");
      origin = found;
    }
    const radiusM = input.radiusM ?? DEFAULT_RADIUS_M;
    const cards = [];
    for (const id of await repo.listUserCards(u.userId)) {
      const card = await repo.getCard(id);
      if (card && card.status !== "rejected") cards.push({ cardId: card.id, displayName: card.displayName, benefits: await benefitsForCard(card) });
    }
    const r = await buildNearby({ cards, position: origin.position, radiusM, places: deps.places, now: deps.now() });
    const body: NearbyResponseDTO = {
      origin,
      radiusM,
      airport: r.airport ? { iata: r.airport.iata, name: r.airport.name, city: r.airport.city } : null,
      here: r.here.map(itemDTO),
      anywhere: r.anywhere.map(itemDTO),
      nearestOutside: r.nearestOutside ? itemDTO(r.nearestOutside) : null,
    };
    return json(200, body);
  });

  add("GET", "/establishments", "user", async (req) => {
    const q = parse(EstablishmentListQuerySchema, JSON.stringify(req.query ?? {}));
    const builtAt = await establishmentIndexReady();
    const after = q.cursor ? decodeCursor(q.cursor) : null;
    if (after !== null && !/^[a-z0-9-]{1,48}$/.test(after)) throw new HttpError(400, "invalid", "cursor inválido.");
    const page = await repo.listEstablishments(q.category ?? null, after, q.limit);
    const body: EstablishmentListDTO = { items: page.items, nextCursor: page.lastSlug ? encodeCursor(page.lastSlug) : null, builtAt };
    return json(200, body);
  });

  add("GET", "/establishments/:slug", "user", async (req, p) => {
    if (!/^[a-z0-9-]{1,48}$/.test(p.slug!)) throw new HttpError(404, "not_found", "Estabelecimento não encontrado.");
    await establishmentIndexReady();
    const e = await repo.getEstablishment(p.slug!);
    if (!e) throw new HttpError(404, "not_found", "Estabelecimento não encontrado.");
    const mine = new Set(await repo.listUserCards(userOf(req).userId));
    const cards = e.cards
      .map((c) => ({
        cardId: c.cardId,
        displayName: c.displayName,
        mine: mine.has(c.cardId),
        benefits: c.benefits.filter((b) => isVisible(b, deps.now())).map(toDTO),
      }))
      .filter((c) => c.benefits.length > 0)
      // Os cartões do usuário primeiro; depois, os demais da base.
      .sort((a, b) => Number(b.mine) - Number(a.mine) || a.displayName.localeCompare(b.displayName, "pt-BR"));
    const body: EstablishmentDetailDTO = { establishment: { ...toEstablishmentSummary(e), addresses: e.addresses }, cards };
    return json(200, body);
  });

  add("GET", "/benefits/:id", "user", async (_req, p) => {
    const b = await repo.getBenefit(p.id!);
    if (!b || b.status === "hidden") throw new HttpError(404, "not_found", "Benefício não encontrado.");
    return json(200, toDTO(b));
  });

  add("POST", "/benefits/:id/reports", "user", async (req, p) => {
    const u = userOf(req);
    const input = parse(ReportRequestSchema, req.body);
    const b = await repo.getBenefit(p.id!);
    if (!b) throw new HttpError(404, "not_found", "Benefício não encontrado.");
    const distinct = await repo.addReport(b.id, u.userId, input.reason, deps.now());
    const updated: Benefit = { ...b, reportsCount: distinct };
    if (distinct >= deps.reportsToHide && b.status !== "hidden" && b.status !== "verified_human") {
      updated.status = "hidden";
      const meta = await repo.getLayerMeta(b.layer);
      if (meta) await queue.enqueue({ type: "refresh_layer", layer: b.layer, sampleCardId: meta.sampleCardId });
    }
    await repo.updateBenefit(updated);
    return json(202, { received: true });
  });

  // ---------- admin ----------
  add("GET", "/admin/review-queue", "admin", async () => {
    const items = (await repo.listReviewQueue(100)).map((b) => ({ ...toDTO(b), reportsCount: b.reportsCount }));
    return json(200, { items });
  });

  add("POST", "/admin/benefits/:id/review", "admin", async (req, p) => {
    const { decision } = parse(ReviewRequestSchema, req.body);
    const b = await repo.getBenefit(p.id!);
    if (!b) throw new HttpError(404, "not_found", "Benefício não encontrado.");
    await repo.updateBenefit({ ...b, status: decision === "approve" ? "verified_human" : "hidden" });
    return json(200, { ok: true });
  });

  add("GET", "/admin/audit-sample", "admin", async () => {
    const items = (await repo.sampleBenefits(20)).map(toDTO);
    return json(200, { items });
  });

  add("POST", "/admin/establishments/rebuild", "admin", async () => json(200, { count: await rebuildEstablishments() }));

  add("GET", "/admin/pending-cards", "admin", async () => json(200, { items: await repo.listPendingCards(100) }));

  add("POST", "/admin/layers/:kind/:key/documents", "admin", async (req, p) => {
    const kind = p.kind;
    if (kind !== "network_tier" && kind !== "issuer") throw new HttpError(404, "not_found", "Camada não encontrada.");
    const layer: Layer = { kind, key: p.key! };
    const domains = officialDomainsForLayerKey(layer);
    if (!domains) throw new HttpError(404, "not_found", "Camada não encontrada.");
    const input = parse(ManualDocumentSchema, req.body);
    if (!isOfficialUrl(input.sourceUrl, domains)) {
      throw new HttpError(400, "unofficial_source", `A URL precisa ser de um domínio oficial: ${domains.join(", ")}.`);
    }
    let text = input.text ?? "";
    if (input.contentBase64) {
      if (!deps.pdfToText) throw new HttpError(501, "pdf_unavailable", "Leitura de PDF indisponível neste ambiente.");
      const buf = Buffer.from(input.contentBase64, "base64");
      if (buf.subarray(0, 5).toString() !== "%PDF-") throw new HttpError(400, "not_pdf", "O arquivo não é um PDF.");
      text = await deps.pdfToText(buf);
    }
    if (text.trim().length < 200) throw new HttpError(400, "empty_document", "Não foi possível ler texto suficiente do documento.");
    await repo.saveManualDocument(layer, {
      url: input.sourceUrl,
      title: input.title ?? decodeURIComponent(new URL(input.sourceUrl).pathname.split("/").pop() || input.sourceUrl),
      text,
      retrievedAt: deps.now().toISOString(),
      origin: "manual_upload",
    });
    await queue.enqueue({ type: "refresh_layer", layer, sampleCardId: "" });
    return json(202, { ok: true, chars: text.length });
  });

  add("POST", "/admin/cards/:id/verify", "admin", async (req, p) => {
    const body = safeJson(req.body) as { decision?: string; issuerDomains?: unknown };
    const card = await repo.getCard(p.id!);
    if (!card) throw new HttpError(404, "not_found", "Cartão não encontrado.");
    const domains = Array.isArray(body.issuerDomains)
      ? body.issuerDomains.filter((d): d is string => typeof d === "string" && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(d)).slice(0, 5)
      : [];
    if (body.decision === "reject") {
      await repo.putCard({ ...card, status: "rejected" });
      await repo.setResearchStatus({ cardId: card.id, state: "failed", updatedAt: deps.now().toISOString(), message: "Cartão não confirmado." });
    } else if (body.decision === "approve") {
      await repo.putCard({ ...card, status: "active", extraIssuerDomains: domains.length ? domains : card.extraIssuerDomains });
      await repo.setResearchStatus({ cardId: card.id, state: "queued", updatedAt: deps.now().toISOString() });
      await queue.enqueue({ type: "research_card", cardId: card.id });
    } else {
      throw new HttpError(400, "invalid", "decision deve ser approve ou reject.");
    }
    return json(200, { ok: true });
  });

  async function handle(req: HttpRequest): Promise<HttpResponse> {
    const path = req.path.replace(/\/+$/, "") || "/";
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = r.pattern.exec(path);
      if (!m) continue;
      if (r.auth !== "public" && !req.user) return error(401, "unauthorized", "Faça login para continuar.");
      if (r.auth === "admin" && !req.user?.isAdmin) return error(403, "forbidden", "Acesso restrito.");
      const params: Record<string, string> = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1]!)));
      try {
        return await r.handler(req, params);
      } catch (e) {
        if (e instanceof HttpError) return error(e.status, e.code, e.message);
        // Nunca registra o corpo da requisição (pode conter localização).
        console.error(JSON.stringify({ level: "error", route: `${r.method} ${path.split("/").slice(0, 3).join("/")}`, message: e instanceof Error ? e.message : String(e) }));
        return error(500, "internal", "Erro inesperado. Tente novamente.");
      }
    }
    return error(404, "not_found", "Rota não encontrada.");
  }

  return { handle };
}

function safeJson(body?: string): unknown {
  if (!body) return {};
  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, "invalid_json", "JSON inválido.");
  }
}

function parse<T>(schema: z.ZodType<T>, body?: string): T {
  const r = schema.safeParse(safeJson(body));
  if (!r.success) throw new HttpError(400, "invalid_request", r.error.issues.map((i) => i.message).join("; "));
  return r.data;
}
