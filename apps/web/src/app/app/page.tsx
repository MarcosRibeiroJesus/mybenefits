"use client";

import { CATEGORY_LABELS, issuerById, type BenefitDTO, type Category, type MeDTO, type NearbyItemDTO, type NearbyResponseDTO, type Place } from "@mybenefits/core";
import Link from "next/link";
import { ProgramOffersLink, programsWithOffers } from "@/components/ProgramOffers";
import { InstallApp } from "@/components/InstallApp";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { BenefitRow } from "@/components/BenefitRow";
import { BenefitSheet } from "@/components/BenefitSheet";
import { IconPin, IconPlane, IconPlus } from "@/components/icons";
import { Button, Notice, Panel, ResearchBadge, formatDistance } from "@/components/ui";
import { useApi } from "@/lib/api";

const RADII = [1000, 2000, 5000, 10000];

export default function Home() {
  return (
    <AppShell>
      <HomeContent />
    </AppShell>
  );
}

function HomeContent() {
  const api = useApi();
  const [me, setMe] = useState<MeDTO | null>(null);
  const [result, setResult] = useState<NearbyResponseDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [city, setCity] = useState("");
  const [askCity, setAskCity] = useState(false);
  const [radius, setRadius] = useState(2000);
  const [filter, setFilter] = useState<Category | "all">("all");
  const [open, setOpen] = useState<{ benefit: BenefitDTO; cards?: string[]; place?: Place } | null>(null);
  const [lastQuery, setLastQuery] = useState<{ position?: { lat: number; lng: number }; query?: string } | null>(null);

  useEffect(() => {
    api.me().then(setMe).catch((e) => setError(e.message));
  }, [api]);

  const search = useCallback(
    async (q: { position?: { lat: number; lng: number }; query?: string }, r = radius) => {
      setLoading(true);
      setError(null);
      try {
        setResult(await api.nearby({ ...q, radiusM: r }));
        setLastQuery(q);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Erro na busca.");
      } finally {
        setLoading(false);
      }
    },
    [api, radius],
  );

  function useLocation() {
    if (!("geolocation" in navigator)) {
      setAskCity(true);
      return;
    }
    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      // A posição vai só nesta requisição; não é salva no aparelho nem no servidor.
      (pos) => search({ position: { lat: pos.coords.latitude, lng: pos.coords.longitude } }),
      () => {
        setLoading(false);
        setAskCity(true);
        setError("Sem acesso à localização. Digite a cidade ou o bairro.");
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  function onCity(e: FormEvent) {
    e.preventDefault();
    if (city.trim().length >= 2) search({ query: city.trim() });
  }

  const categories = useMemo(() => {
    if (!result) return [];
    const all = [...result.here, ...result.anywhere].map((i) => i.benefit.category);
    return [...new Set(all)];
  }, [result]);
  const visible = (items: NearbyItemDTO[]) => (filter === "all" ? items : items.filter((i) => i.benefit.category === filter));

  const hasCards = (me?.cards.length ?? 0) > 0;

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="min-w-0 space-y-5">
        <section aria-labelledby="wallet-title">
          <div className="mb-3 flex items-center justify-between">
            <h1 id="wallet-title" className="text-xl font-semibold">Meus cartões</h1>
            <Link href="/app/cartoes/" className="flex min-h-11 items-center gap-1.5 rounded-full bg-surface px-4 text-sm font-medium hover:bg-surface-2">
              <IconPlus width={16} height={16} /> Adicionar
            </Link>
          </div>
          {!me ? (
            <div className="card-graphite h-[124px] animate-pulse rounded-3xl" />
          ) : hasCards ? (
            <ul className="grid grid-cols-1 gap-3">
              {me.cards.map((c, i) => (
                <li
                  key={c.cardId}
                  className={`${i % 2 ? "card-violet" : "card-graphite"} flex min-h-[124px] w-full min-w-0 flex-col justify-between gap-3 rounded-3xl border border-line p-5`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-medium text-muted">{cardNames(c).issuer}</span>
                    <NetworkMark network={c.cardId.split(":")[1] ?? ""} />
                  </div>
                  <div className="space-y-1.5">
                    <p className="font-display text-xl font-semibold leading-tight break-words">{cardNames(c).product}</p>
                    <p className="text-xs text-muted">
                      {c.research.state === "done" ? `${c.benefitCount} benefícios` : <ResearchBadge state={c.research.state} />}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <section className="card-graphite rounded-3xl border border-line p-5">
              <p className="font-display text-lg font-semibold">Adicione seu primeiro cartão</p>
              <p className="mt-1 text-sm text-muted">Só banco, bandeira e categoria. Nunca o número.</p>
              <Link href="/app/cartoes/" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-sm font-semibold">
                Escolher cartões
              </Link>
            </section>
          )}
        </section>

        {me && me.cards.some((c) => c.program && c.programStatus !== "confirmed") && (
          <Link href="/app/cartoes/" className="flex items-center gap-3 rounded-[18px] border border-[#5c4a17] bg-[#1d1808] p-4 text-sm hover:brightness-110">
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-cat-yellow" />
            <span>
              <strong className="block">Confirme seus cartões no programa da bandeira</strong>
              <span className="text-muted">Garante que os benefícios da bandeira estão ativos. Toque para ver como.</span>
            </span>
          </Link>
        )}

        <InstallApp />

        {me && programsWithOffers(me.cards).length > 0 && (
          <section className="space-y-3 rounded-[22px] bg-surface p-4">
            <div>
              <h2 className="text-base font-semibold">Ofertas da bandeira</h2>
              <p className="mt-1 text-[13px] text-muted">
                Seus cartões também têm ofertas que mudam com frequência. Elas aparecem no site oficial do programa, na sua conta de lá.
              </p>
            </div>
            {programsWithOffers(me.cards).map((p) => (
              <ProgramOffersLink key={p.offersUrl} program={p} />
            ))}
          </section>
        )}

        <Panel>
          <h2 className="text-lg font-semibold">Perto de você</h2>
          <p className="mt-1 text-sm text-muted">Usamos sua localização só nesta busca. Não guardamos histórico.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={useLocation} disabled={!hasCards || loading}>
              <IconPin /> {loading ? "Buscando…" : "Usar minha localização"}
            </Button>
            <Button variant="ghost" onClick={() => setAskCity((v) => !v)} disabled={!hasCards} aria-expanded={askCity}>
              Digitar cidade
            </Button>
          </div>
          {askCity && (
            <form onSubmit={onCity} className="mt-3 flex gap-2">
              <label className="sr-only" htmlFor="city">Cidade ou bairro</label>
              <input
                id="city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Ex.: Pinheiros, São Paulo"
                className="min-h-11 min-w-0 flex-1 rounded-full border border-line bg-surface-2 px-4"
              />
              <Button type="submit" disabled={loading}>Buscar</Button>
            </form>
          )}
          <fieldset className="mt-4">
            <legend className="mb-2 text-sm text-muted">Raio</legend>
            <div className="flex flex-wrap gap-2">
              {RADII.map((r) => (
                <button
                  key={r}
                  aria-pressed={radius === r}
                  onClick={() => {
                    setRadius(r);
                    if (lastQuery) search(lastQuery, r);
                  }}
                  className={`min-h-11 rounded-full px-4 text-sm ${radius === r ? "bg-ink font-semibold text-bg" : "bg-surface-2 text-muted hover:text-ink"}`}
                >
                  {formatDistance(r)}
                </button>
              ))}
            </div>
          </fieldset>
          {!hasCards && me && <p className="mt-3 text-sm text-muted">Adicione um cartão para buscar.</p>}
        </Panel>
      </div>

      <div className="min-w-0 space-y-5" aria-live="polite">
        {error && <Notice tone="error">{error}</Notice>}
        {!result && !error && (
          <section className="flex flex-col items-start gap-3 rounded-[22px] border border-dashed border-line p-6 text-sm text-muted">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-2 text-accent-soft"><IconPin /></span>
            <p>
              Toque em <strong className="text-ink">Usar minha localização</strong> ou digite uma cidade para ver o que seus cartões oferecem aí.
            </p>
          </section>
        )}
        {result && (
          <>
            <p className="flex items-center gap-1.5 text-sm">
              <IconPin width={16} height={16} className="text-accent-soft" />
              <span className="font-semibold">{result.origin.label}</span>
              <span className="text-muted">· raio de {formatDistance(result.radiusM)}</span>
            </p>
            {result.airport && (
              <section className="flex items-center gap-3.5 rounded-3xl border border-violet-line bg-violet-deep p-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-white">
                  <IconPlane />
                </span>
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold">
                    {result.here.length} {result.here.length === 1 ? "benefício" : "benefícios"} neste aeroporto
                  </p>
                  <p className="truncate text-[13px] text-accent-soft">
                    {result.airport.name} ({result.airport.iata})
                  </p>
                </div>
              </section>
            )}
            {categories.length > 1 && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por categoria">
                {(["all", ...categories] as const).map((c) => (
                  <button
                    key={c}
                    aria-pressed={filter === c}
                    onClick={() => setFilter(c)}
                    className={`min-h-11 shrink-0 rounded-full px-4 text-sm ${filter === c ? "bg-ink font-semibold text-bg" : "bg-surface text-muted hover:text-ink"}`}
                  >
                    {c === "all" ? "Todos" : CATEGORY_LABELS[c]}
                  </button>
                ))}
              </div>
            )}
            <section aria-labelledby="here-title" className="space-y-2">
              <h2 id="here-title" className="text-lg font-semibold">Vale aqui</h2>
              {visible(result.here).length ? (
                <ul className="space-y-1.5">
                  {visible(result.here).map((i) => (
                    <BenefitRow key={i.benefit.id} {...i} onOpen={() => setOpen(i)} />
                  ))}
                </ul>
              ) : (
                <div className="rounded-[18px] bg-surface p-4 text-sm text-muted">
                  <p>Nenhum benefício com local físico neste raio.</p>
                  {result.nearestOutside?.place && (
                    <button className="mt-3 w-full rounded-2xl bg-surface-2 p-3 text-left hover:brightness-110" onClick={() => setOpen(result.nearestOutside!)}>
                      Mais perto: <strong className="text-ink">{result.nearestOutside.benefit.title}</strong> em {result.nearestOutside.place.name}, a{" "}
                      {formatDistance(result.nearestOutside.place.distanceM)}.
                    </button>
                  )}
                </div>
              )}
            </section>
            <section aria-labelledby="anywhere-title" className="space-y-2">
              <h2 id="anywhere-title" className="text-lg font-semibold">Vale em qualquer lugar</h2>
              <p className="text-xs text-muted">Seguros, garantias, cashback e o que vale online.</p>
              {visible(result.anywhere).length ? (
                <ul className="space-y-1.5">
                  {visible(result.anywhere).map((i) => (
                    <BenefitRow key={i.benefit.id} {...i} onOpen={() => setOpen(i)} />
                  ))}
                </ul>
              ) : (
                <p className="rounded-[18px] bg-surface p-4 text-sm text-muted">Nada nesta categoria.</p>
              )}
            </section>
          </>
        )}
      </div>

      {open && <BenefitSheet {...open} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Separa "Banco X Visa Infinite" em emissor ("Banco X") e produto ("Visa Infinite"). */
function cardNames(c: { cardId: string; displayName: string }): { issuer: string; product: string } {
  const issuer = issuerById(c.cardId.split(":")[0] ?? "")?.name;
  if (issuer && c.displayName.startsWith(`${issuer} `)) return { issuer, product: c.displayName.slice(issuer.length + 1) };
  return { issuer: "", product: c.displayName };
}

function NetworkMark({ network }: { network: string }) {
  if (network === "mastercard")
    return (
      <span aria-label="Mastercard" role="img" className="flex">
        <span className="h-[22px] w-[22px] rounded-full bg-cat-red opacity-90" />
        <span className="-ml-[9px] h-[22px] w-[22px] rounded-full bg-cat-yellow opacity-90" />
      </span>
    );
  const label: Record<string, string> = { visa: "VISA", elo: "elo", amex: "AMEX" };
  return <span className="font-display text-sm font-bold italic tracking-wide text-[#d4d4d8]">{label[network] ?? network.toUpperCase()}</span>;
}
