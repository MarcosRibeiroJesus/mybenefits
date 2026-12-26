"use client";

import { CATEGORY_LABELS, type BenefitDTO, type EstablishmentDetailDTO } from "@mybenefits/core";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { BenefitSheet } from "@/components/BenefitSheet";
import { CategoryIcon, IconChevronLeft } from "@/components/icons";
import { Notice, TrustBadge, formatDate } from "@/components/ui";
import { useApi } from "@/lib/api";

export default function EstablishmentPage() {
  return (
    <AppShell>
      <Suspense fallback={<p className="text-sm text-muted">Carregando…</p>}>
        <Establishment />
      </Suspense>
    </AppShell>
  );
}

function Establishment() {
  const api = useApi();
  const slug = useSearchParams().get("id") ?? "";
  const [data, setData] = useState<EstablishmentDetailDTO | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ benefit: BenefitDTO; card: string } | null>(null);

  useEffect(() => {
    if (!slug) return setError("Estabelecimento não informado.");
    setData(null);
    setError(null);
    api.establishment(slug).then(setData, (e: Error) => setError(e.message));
  }, [api, slug]);

  return (
    <div className="space-y-5">
      <Link href="/app/estabelecimentos/" className="inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-ink">
        <IconChevronLeft /> Estabelecimentos
      </Link>

      {error && <Notice tone="error">{error}</Notice>}
      {!data && !error && <p className="text-sm text-muted">Carregando…</p>}

      {data && (
        <>
          <header className="space-y-2">
            <h1 className="break-words text-2xl font-semibold">{data.establishment.name}</h1>
            <p className="flex flex-wrap gap-1.5 text-xs">
              {data.establishment.categories.map((c) => (
                <span key={c} className="rounded-full bg-surface px-2.5 py-1 text-muted">
                  {CATEGORY_LABELS[c]}
                </span>
              ))}
            </p>
            <p className="text-sm text-muted">
              {data.establishment.lastVerifiedAt
                ? `Última verificação: ${formatDate(data.establishment.lastVerifiedAt)}`
                : "Nenhum benefício daqui foi confirmado em fonte oficial ainda."}
            </p>
            {data.establishment.addresses.length > 0 && (
              <ul className="space-y-0.5 text-sm text-muted">
                {data.establishment.addresses.map((a) => (
                  <li key={a} className="break-words">{a}</li>
                ))}
              </ul>
            )}
          </header>

          {data.cards.length === 0 && <p className="rounded-[18px] bg-surface p-4 text-sm text-muted">Nenhum benefício válido aqui no momento.</p>}

          {data.cards.map((c) => (
            <section key={c.cardId} aria-label={c.displayName} className="space-y-2">
              <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                <span className="min-w-0 break-words">{c.displayName}</span>
                {c.mine && <span className="rounded-full bg-accent/20 px-2.5 py-0.5 text-xs font-semibold text-accent">Seu cartão</span>}
              </h2>
              <ul className="grid grid-cols-1 gap-1.5">
                {c.benefits.map((b) => (
                  <li key={b.id} className="min-w-0">
                    <button
                      onClick={() => setOpen({ benefit: b, card: c.displayName })}
                      className="flex w-full min-w-0 items-center gap-3.5 rounded-[18px] bg-surface p-3 text-left transition hover:bg-surface-2"
                    >
                      <CategoryIcon category={b.category} />
                      <span className="min-w-0 flex-1 space-y-1">
                        <span className="block text-[15px] font-semibold [overflow-wrap:anywhere]">{b.title}</span>
                        {b.conditions && <span className="line-clamp-2 block text-xs text-muted">{b.conditions}</span>}
                        <span className="block text-xs text-muted">
                          {b.status === "verified_auto" || b.status === "verified_human" ? "Verificado em" : "Fonte consultada em"} {formatDate(b.retrievedAt)}
                          {b.validUntil ? ` · até ${formatDate(b.validUntil)}` : ""}
                        </span>
                        <TrustBadge b={b} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}

      {open && <BenefitSheet benefit={open.benefit} cards={[open.card]} onClose={() => setOpen(null)} />}
    </div>
  );
}
