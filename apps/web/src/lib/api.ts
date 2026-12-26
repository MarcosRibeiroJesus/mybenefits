"use client";

import type {
  BenefitDTO,
  CardRequestInput,
  CatalogDTO,
  Category,
  EstablishmentDetailDTO,
  EstablishmentListDTO,
  MeDTO,
  NearbyRequest,
  NearbyResponseDTO,
  ReportRequest,
  UserCardDTO,
} from "@mybenefits/core";
import { useMemo } from "react";
import { useAuth } from "./auth";
import { config } from "./config";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(bearer: string | null, method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${config.apiUrl}${path}`, {
      method,
      headers: {
        ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "network", "Sem conexão com o servidor. Verifique sua internet.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "error", data.message ?? "Algo deu errado.");
  return data as T;
}

export interface CardBenefitsDTO {
  card: { cardId: string; displayName: string };
  research: UserCardDTO["research"];
  items: BenefitDTO[];
}

export function useApi() {
  const { session } = useAuth();
  const bearer = session?.bearer ?? null;
  return useMemo(
    () => ({
      catalog: () => request<CatalogDTO>(null, "GET", "/catalog"),
      me: () => request<MeDTO>(bearer, "GET", "/me"),
      deleteAccount: () => request<void>(bearer, "DELETE", "/me"),
      addCard: (issuerId: string, network: string, tier: string) =>
        request<{ cardId: string; displayName: string; researchQueued: boolean }>(bearer, "POST", "/me/cards", { issuerId, network, tier }),
      confirmProgram: (cardId: string, status: "confirmed" | "not_found") =>
        request<void>(bearer, "POST", `/me/cards/${encodeURIComponent(cardId)}/program`, { status }),
      removeCard: (cardId: string) => request<void>(bearer, "DELETE", `/me/cards/${encodeURIComponent(cardId)}`),
      cardBenefits: (cardId: string) => request<CardBenefitsDTO>(bearer, "GET", `/me/cards/${encodeURIComponent(cardId)}/benefits`),
      requestCard: (input: CardRequestInput) => request<{ cardId: string; displayName: string }>(bearer, "POST", "/card-requests", input),
      nearby: (input: NearbyRequest) => request<NearbyResponseDTO>(bearer, "POST", "/nearby", input),
      establishments: (q: { category?: Category; cursor?: string | null; limit?: number }) => {
        const p = new URLSearchParams();
        if (q.category) p.set("category", q.category);
        if (q.cursor) p.set("cursor", q.cursor);
        if (q.limit) p.set("limit", String(q.limit));
        const qs = p.toString();
        return request<EstablishmentListDTO>(bearer, "GET", `/establishments${qs ? `?${qs}` : ""}`);
      },
      establishment: (slug: string) => request<EstablishmentDetailDTO>(bearer, "GET", `/establishments/${encodeURIComponent(slug)}`),
      report: (benefitId: string, input: ReportRequest) => request<void>(bearer, "POST", `/benefits/${encodeURIComponent(benefitId)}/reports`, input),
      admin: {
        queue: () => request<{ items: (BenefitDTO & { reportsCount: number })[] }>(bearer, "GET", "/admin/review-queue"),
        audit: () => request<{ items: BenefitDTO[] }>(bearer, "GET", "/admin/audit-sample"),
        review: (id: string, decision: "approve" | "hide") => request<void>(bearer, "POST", `/admin/benefits/${encodeURIComponent(id)}/review`, { decision }),
        pendingCards: () => request<{ items: { id: string; displayName: string; issuerName?: string; createdAt: string }[] }>(bearer, "GET", "/admin/pending-cards"),
        uploadDocument: (kind: "network_tier" | "issuer", key: string, body: { sourceUrl: string; title?: string; contentBase64?: string; text?: string }) =>
          request<{ ok: true; chars: number }>(bearer, "POST", `/admin/layers/${kind}/${encodeURIComponent(key)}/documents`, body),
        verifyCard: (id: string, decision: "approve" | "reject", issuerDomains: string[]) =>
          request<void>(bearer, "POST", `/admin/cards/${encodeURIComponent(id)}/verify`, { decision, issuerDomains }),
      },
    }),
    [bearer],
  );
}
