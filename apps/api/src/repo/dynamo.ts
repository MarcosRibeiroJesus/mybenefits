import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { createHash } from "node:crypto";
import { CATEGORIES, keepCuratedOnResearch, toEstablishmentSummary, type Benefit, type CardProduct, type CardResearchStatus, type CardStatus, type Category, type EstablishmentEntry, type EstablishmentSummary, type Layer, type Network, type ProgramStatus, type SourceDocument } from "@mybenefits/core";
import { layerMetaFor, newCatalogCard, preserveHumanReview } from "./memory";
import { layerKeyString, type EstablishmentIndexMeta, type LayerMeta, type Repository, type UserProfile } from "./repository";

/**
 * Tabela única (on-demand). Chaves:
 *   USER#<id>            PROFILE | CARD#<cardId>
 *   CARD#<id>            META | RESEARCH
 *   LAYER#<kind:key>     META | BENEFIT#<id> | DOC#<hash da url> (regulamento enviado por pessoa)
 *   BENEFIT#<id>         REPORT#<userId>
 *   COUNTER#<key>        COUNTER (com TTL)
 *   ESTAB#INDEX          META (versão do índice de estabelecimentos)
 *   ESTAB#LIST#<all|cat> <slug> → resumo, para paginar por categoria
 *   ESTAB#<slug>         DETAIL → benefícios por cartão
 * GSI1 (GSI1PK/GSI1SK): BENEFIT#<id> → benefício; STATUS#<status> → fila de revisão;
 *   CARDSTATUS#<status> → cartões pendentes; RESEARCH#<state> → pesquisas; LAYERS → camadas por próxima revisão.
 */
export class DynamoRepository implements Repository {
  private db: DynamoDBDocumentClient;

  constructor(
    private table: string,
    region?: string,
  ) {
    this.db = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), { marshallOptions: { removeUndefinedValues: true } });
  }

  private get(pk: string, sk: string) {
    return this.db.send(new GetCommand({ TableName: this.table, Key: { PK: pk, SK: sk } })).then((r) => r.Item ?? null);
  }
  private put(item: Record<string, unknown>) {
    return this.db.send(new PutCommand({ TableName: this.table, Item: item }));
  }
  private async query(pk: string, skPrefix?: string, index?: string, limit?: number) {
    const items: Record<string, any>[] = [];
    let start: Record<string, any> | undefined;
    const pkName = index ? "GSI1PK" : "PK";
    const skName = index ? "GSI1SK" : "SK";
    do {
      const r = await this.db.send(
        new QueryCommand({
          TableName: this.table,
          IndexName: index,
          KeyConditionExpression: skPrefix ? `${pkName} = :pk AND begins_with(${skName}, :sk)` : `${pkName} = :pk`,
          ExpressionAttributeValues: skPrefix ? { ":pk": pk, ":sk": skPrefix } : { ":pk": pk },
          ExclusiveStartKey: start,
          Limit: limit,
        }),
      );
      items.push(...(r.Items ?? []));
      start = r.LastEvaluatedKey;
    } while (start && (!limit || items.length < limit));
    return limit ? items.slice(0, limit) : items;
  }
  private async deleteMany(keys: { PK: string; SK: string }[]) {
    for (let i = 0; i < keys.length; i += 25) {
      await this.db.send(
        new BatchWriteCommand({ RequestItems: { [this.table]: keys.slice(i, i + 25).map((Key) => ({ DeleteRequest: { Key } })) } }),
      );
    }
  }

  async getUser(userId: string) {
    const i = await this.get(`USER#${userId}`, "PROFILE");
    return i ? ({ userId: i.userId, email: i.email, createdAt: i.createdAt } as UserProfile) : null;
  }
  async upsertUser(p: UserProfile) {
    await this.db.send(
      new UpdateCommand({
        TableName: this.table,
        Key: { PK: `USER#${p.userId}`, SK: "PROFILE" },
        UpdateExpression: "SET userId = :u, email = :e, createdAt = if_not_exists(createdAt, :c)",
        ExpressionAttributeValues: { ":u": p.userId, ":e": p.email, ":c": p.createdAt },
      }),
    );
  }
  async deleteUserData(userId: string) {
    const own = await this.query(`USER#${userId}`);
    await this.deleteMany(own.map((i) => ({ PK: i.PK, SK: i.SK })));
    const reports = await this.query(`REPORTER#${userId}`, undefined, "GSI1");
    await this.deleteMany(reports.map((i) => ({ PK: i.PK, SK: i.SK })));
  }

  async listUserCards(userId: string) {
    return (await this.query(`USER#${userId}`, "CARD#")).map((i) => i.cardId as string);
  }
  async addUserCard(userId: string, cardId: string) {
    await this.put({ PK: `USER#${userId}`, SK: `CARD#${cardId}`, cardId });
  }
  async listProgramStatuses(userId: string) {
    const out: Record<string, ProgramStatus> = {};
    for (const i of await this.query(`USER#${userId}`, "CARD#")) out[i.cardId as string] = (i.programStatus as ProgramStatus) ?? "pending";
    return out;
  }
  async setProgramStatus(userId: string, cardId: string, status: ProgramStatus) {
    await this.db.send(
      new UpdateCommand({
        TableName: this.table,
        Key: { PK: `USER#${userId}`, SK: `CARD#${cardId}` },
        UpdateExpression: "SET programStatus = :s",
        ConditionExpression: "attribute_exists(PK)",
        ExpressionAttributeValues: { ":s": status },
      }),
    );
  }
  async saveManualDocument(layer: Layer, doc: SourceDocument) {
    // Item do DynamoDB tem limite de 400 KB: o texto é cortado em ~300 mil caracteres.
    const id = createHash("sha256").update(doc.url).digest("hex").slice(0, 32);
    await this.put({ PK: `LAYER#${layerKeyString(layer)}`, SK: `DOC#${id}`, doc: { ...doc, text: doc.text.slice(0, 300_000) } });
  }
  async listManualDocuments(layer: Layer) {
    return (await this.query(`LAYER#${layerKeyString(layer)}`, "DOC#")).map((i) => i.doc as SourceDocument);
  }
  async removeUserCard(userId: string, cardId: string) {
    await this.db.send(new DeleteCommand({ TableName: this.table, Key: { PK: `USER#${userId}`, SK: `CARD#${cardId}` } }));
  }

  async getCard(id: string) {
    const i = await this.get(`CARD#${id}`, "META");
    return i ? (i.card as CardProduct) : null;
  }
  async putCard(card: CardProduct) {
    await this.put({ PK: `CARD#${card.id}`, SK: "META", card, GSI1PK: `CARDSTATUS#${card.status}`, GSI1SK: card.createdAt });
  }
  async ensureCard(issuerId: string, network: Network, tier: string, now: Date) {
    const card = newCatalogCard(issuerId, network, tier, now);
    try {
      await this.db.send(
        new PutCommand({
          TableName: this.table,
          Item: { PK: `CARD#${card.id}`, SK: "META", card, GSI1PK: `CARDSTATUS#${card.status}`, GSI1SK: card.createdAt },
          ConditionExpression: "attribute_not_exists(PK)",
        }),
      );
      return card;
    } catch (e) {
      if ((e as { name?: string }).name === "ConditionalCheckFailedException") return (await this.getCard(card.id))!;
      throw e;
    }
  }
  async listPendingCards(limit: number) {
    return this.listCardsByStatus("pending_verification", limit);
  }
  async listCardsByStatus(status: CardStatus, limit: number) {
    return (await this.query(`CARDSTATUS#${status}`, undefined, "GSI1", limit)).map((i) => i.card as CardProduct);
  }

  async getResearchStatus(cardId: string): Promise<CardResearchStatus> {
    const i = await this.get(`CARD#${cardId}`, "RESEARCH");
    return i ? (i.status as CardResearchStatus) : { cardId, state: "not_started", updatedAt: new Date(0).toISOString() };
  }
  async setResearchStatus(s: CardResearchStatus) {
    await this.put({ PK: `CARD#${s.cardId}`, SK: "RESEARCH", status: s, GSI1PK: `RESEARCH#${s.state}`, GSI1SK: s.updatedAt });
  }
  async listCardsByResearchState(state: CardResearchStatus["state"], limit: number) {
    return (await this.query(`RESEARCH#${state}`, undefined, "GSI1", limit)).map((i) => (i.status as CardResearchStatus).cardId);
  }

  async listBenefitsByLayer(layer: Layer) {
    return (await this.query(`LAYER#${layerKeyString(layer)}`, "BENEFIT#")).map((i) => i.benefit as Benefit);
  }
  private benefitItem(b: Benefit) {
    return {
      PK: `LAYER#${layerKeyString(b.layer)}`,
      SK: `BENEFIT#${b.id}`,
      benefit: b,
      GSI1PK: b.status === "unconfirmed" || b.status === "hidden" ? `STATUS#${b.status}` : `BENEFIT#${b.id}`,
      GSI1SK: b.status === "unconfirmed" || b.status === "hidden" ? b.retrievedAt : "A",
      benefitId: b.id,
    };
  }
  async replaceLayerBenefits(layer: Layer, incoming: Benefit[], sampleCardId: string, now: Date) {
    const old = await this.listBenefitsByLayer(layer);
    const merged = preserveHumanReview(old, keepCuratedOnResearch(old, incoming));
    // Grava os novos antes de apagar os antigos: nunca fica um intervalo sem dados.
    for (const b of merged) await this.put(this.benefitItem(b));
    const keep = new Set(merged.map((b) => b.id));
    await this.deleteMany(old.filter((b) => !keep.has(b.id)).map((b) => ({ PK: `LAYER#${layerKeyString(layer)}`, SK: `BENEFIT#${b.id}` })));
    const meta = layerMetaFor(layer, merged, sampleCardId, now);
    await this.put({ PK: `LAYER#${layerKeyString(layer)}`, SK: "META", meta, GSI1PK: "LAYERS", GSI1SK: meta.nextReviewAt });
    await this.markEstablishmentsDirty();
  }
  async getBenefit(id: string) {
    // Benefícios ativos ficam no GSI1 por id; os da fila, por status. Procura nos dois.
    const byId = await this.query(`BENEFIT#${id}`, undefined, "GSI1", 1);
    if (byId[0]) return byId[0].benefit as Benefit;
    for (const st of ["unconfirmed", "hidden"]) {
      const hit = (await this.query(`STATUS#${st}`, undefined, "GSI1")).find((i) => i.benefitId === id);
      if (hit) return hit.benefit as Benefit;
    }
    return null;
  }
  async updateBenefit(b: Benefit) {
    await this.put(this.benefitItem(b));
    await this.markEstablishmentsDirty();
  }
  async getLayerMeta(layer: Layer) {
    const i = await this.get(`LAYER#${layerKeyString(layer)}`, "META");
    return i ? (i.meta as LayerMeta) : null;
  }
  async listLayersDue(now: Date, limit: number) {
    const r = await this.db.send(
      new QueryCommand({
        TableName: this.table,
        IndexName: "GSI1",
        KeyConditionExpression: "GSI1PK = :pk AND GSI1SK <= :now",
        ExpressionAttributeValues: { ":pk": "LAYERS", ":now": now.toISOString() },
        Limit: limit,
      }),
    );
    return (r.Items ?? []).map((i) => i.meta as LayerMeta);
  }

  async addReport(benefitId: string, userId: string, reason: string, now: Date) {
    await this.put({ PK: `BENEFIT#${benefitId}`, SK: `REPORT#${userId}`, reason, at: now.toISOString(), GSI1PK: `REPORTER#${userId}`, GSI1SK: benefitId });
    return (await this.query(`BENEFIT#${benefitId}`, "REPORT#")).length;
  }

  async listReviewQueue(limit: number) {
    const a = await this.query("STATUS#unconfirmed", undefined, "GSI1", limit);
    const b = await this.query("STATUS#hidden", undefined, "GSI1", limit);
    return [...a, ...b].slice(0, limit).map((i) => i.benefit as Benefit);
  }
  async sampleBenefits(n: number) {
    // Amostra a partir das camadas com revisão mais próxima (barato e cobre o que mais muda).
    const layers = await this.query("LAYERS", undefined, "GSI1", 40);
    const all: Benefit[] = [];
    for (const l of layers) all.push(...(await this.listBenefitsByLayer((l.meta as LayerMeta).layer)));
    const visible = all.filter((b) => b.status !== "hidden");
    for (let i = visible.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [visible[i], visible[j]] = [visible[j]!, visible[i]!];
    }
    return visible.slice(0, n);
  }

  async incrementCounter(key: string, by: number, ttlSeconds: number) {
    const r = await this.db.send(
      new UpdateCommand({
        TableName: this.table,
        Key: { PK: `COUNTER#${key}`, SK: "COUNTER" },
        UpdateExpression: "ADD #v :by SET #ttl = if_not_exists(#ttl, :ttl)",
        ExpressionAttributeNames: { "#v": "value", "#ttl": "ttl" },
        ExpressionAttributeValues: { ":by": by, ":ttl": Math.floor(Date.now() / 1000) + (ttlSeconds || 3 * 86_400) },
        ReturnValues: "UPDATED_NEW",
      }),
    );
    return Number(r.Attributes?.value ?? 0);
  }
  async getCounter(key: string) {
    const i = await this.get(`COUNTER#${key}`, "COUNTER");
    return Number(i?.value ?? 0);
  }

  // ---------- índice de estabelecimentos ----------
  async getEstablishmentIndexMeta(): Promise<EstablishmentIndexMeta> {
    const i = await this.get("ESTAB#INDEX", "META");
    return {
      version: Number(i?.version ?? 0),
      builtVersion: i?.builtVersion === undefined ? -1 : Number(i.builtVersion),
      builtAt: (i?.builtAt as string | undefined) ?? null,
      count: Number(i?.count ?? 0),
    };
  }
  async markEstablishmentsDirty() {
    await this.db.send(
      new UpdateCommand({ TableName: this.table, Key: { PK: "ESTAB#INDEX", SK: "META" }, UpdateExpression: "ADD #v :one", ExpressionAttributeNames: { "#v": "version" }, ExpressionAttributeValues: { ":one": 1 } }),
    );
  }
  private async batchWrite(requests: Record<string, unknown>[]) {
    for (let i = 0; i < requests.length; i += 25) {
      let pending: Record<string, unknown>[] = requests.slice(i, i + 25);
      for (let attempt = 0; pending.length && attempt < 6; attempt++) {
        if (attempt) await new Promise((r) => setTimeout(r, 100 * 2 ** attempt));
        const r = await this.db.send(new BatchWriteCommand({ RequestItems: { [this.table]: pending as never } }));
        pending = (r.UnprocessedItems?.[this.table] as Record<string, unknown>[] | undefined) ?? [];
      }
      if (pending.length) throw new Error(`DynamoDB não gravou ${pending.length} itens do índice de estabelecimentos.`);
    }
  }
  async saveEstablishmentIndex(entries: EstablishmentEntry[], builtAt: Date, version: number) {
    const old = (await this.query("ESTAB#LIST#all")).map((i) => i.summary as EstablishmentSummary);
    const puts: Record<string, unknown>[] = [];
    const wanted = new Set<string>();
    for (const e of entries) {
      const summary = toEstablishmentSummary(e);
      for (const part of ["all", ...e.categories]) {
        wanted.add(`ESTAB#LIST#${part}|${e.slug}`);
        puts.push({ PutRequest: { Item: { PK: `ESTAB#LIST#${part}`, SK: e.slug, summary } } });
      }
      wanted.add(`ESTAB#${e.slug}|DETAIL`);
      puts.push({ PutRequest: { Item: { PK: `ESTAB#${e.slug}`, SK: "DETAIL", entry: fitItem(e) } } });
    }
    const deletes: Record<string, unknown>[] = [];
    for (const o of old) {
      for (const part of ["all", ...o.categories]) {
        if (!wanted.has(`ESTAB#LIST#${part}|${o.slug}`)) deletes.push({ DeleteRequest: { Key: { PK: `ESTAB#LIST#${part}`, SK: o.slug } } });
      }
      if (!wanted.has(`ESTAB#${o.slug}|DETAIL`)) deletes.push({ DeleteRequest: { Key: { PK: `ESTAB#${o.slug}`, SK: "DETAIL" } } });
    }
    await this.batchWrite(puts);
    await this.batchWrite(deletes);
    await this.db.send(
      new UpdateCommand({
        TableName: this.table,
        Key: { PK: "ESTAB#INDEX", SK: "META" },
        UpdateExpression: "SET builtVersion = :v, builtAt = :at, #c = :n",
        ExpressionAttributeNames: { "#c": "count" },
        ExpressionAttributeValues: { ":v": version, ":at": builtAt.toISOString(), ":n": entries.length },
      }),
    );
  }
  async listEstablishments(category: Category | null, afterSlug: string | null, limit: number) {
    if (category && !(CATEGORIES as readonly string[]).includes(category)) return { items: [], lastSlug: null };
    const pk = `ESTAB#LIST#${category ?? "all"}`;
    const r = await this.db.send(
      new QueryCommand({
        TableName: this.table,
        KeyConditionExpression: "PK = :pk",
        ExpressionAttributeValues: { ":pk": pk },
        ExclusiveStartKey: afterSlug ? { PK: pk, SK: afterSlug } : undefined,
        Limit: limit,
      }),
    );
    const items = (r.Items ?? []).map((i) => i.summary as EstablishmentSummary);
    return { items, lastSlug: r.LastEvaluatedKey ? String(r.LastEvaluatedKey.SK) : null };
  }
  async getEstablishment(slug: string) {
    const i = await this.get(`ESTAB#${slug}`, "DETAIL");
    return i ? (i.entry as EstablishmentEntry) : null;
  }
}

/** Item do DynamoDB vai até 400 KB: se o detalhe passar de ~350 KB, encurta os trechos de evidência. */
function fitItem(e: EstablishmentEntry): EstablishmentEntry {
  if (JSON.stringify(e).length < 350_000) return e;
  return { ...e, cards: e.cards.map((c) => ({ ...c, benefits: c.benefits.map((b) => ({ ...b, evidenceQuote: b.evidenceQuote.slice(0, 200) })) })) };
}
