"use client";

import { CATEGORIES, CATEGORY_LABELS, type Category, type EstablishmentSummary } from "@mybenefits/core";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { CategoryIcon } from "@/components/icons";
import { Notice, formatDate } from "@/components/ui";
import { useApi } from "@/lib/api";

const PAGE = 20;

export default function EstablishmentsPage() {
  return (
    <AppShell>
      <Establishments />
    </AppShell>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Establishments() {
  const api = useApi();
  const [category, setCategory] = useState<Category | "all">("all");
  const [items, setItems] = useState<EstablishmentSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [building, setBuilding] = useState(false);
  const [retry, setRetry] = useState(0);
  const sentinel = useRef<HTMLDivElement | null>(null);
  // Cada troca de filtro começa uma lista nova; respostas atrasadas da lista anterior são descartadas.
  const generation = useRef(0);
  const busy = useRef(false);

  const loadMore = useCallback(async () => {
    if (busy.current || done) return;
    busy.current = true;
    setLoading(true);
    const gen = generation.current;
    let retryLater = false;
    try {
      const r = await api.establishments({ category: category === "all" ? undefined : category, cursor, limit: PAGE });
      if (gen !== generation.current) return;
      if (r.building) {
        // Primeira montagem da lista ainda em andamento no servidor: tenta de novo em instantes.
        setBuilding(true);
        retryLater = true;
        return;
      }
      setBuilding(false);
      setItems((prev) => [...prev, ...r.items]);
      setCursor(r.nextCursor);
      setDone(!r.nextCursor);
      setError(null);
    } catch (e) {
      if (gen === generation.current) setError(e instanceof Error ? e.message : "Não foi possível carregar.");
    } finally {
      if (gen === generation.current) {
        setLoading(false);
        if (retryLater) {
          setTimeout(() => {
            if (gen !== generation.current) return;
            busy.current = false;
            setRetry((n) => n + 1);
          }, 4000);
        } else {
          busy.current = false;
        }
      }
    }
  }, [api, category, cursor, done]);

  // Troca de filtro zera tudo no mesmo render, para a próxima página nunca usar o cursor do filtro anterior.
  const selectCategory = (c: Category | "all") => {
    if (c === category) return;
    generation.current += 1;
    busy.current = false;
    setLoading(false);
    setCategory(c);
    setItems([]);
    setCursor(null);
    setDone(false);
    setError(null);
  };

  // Carrega a próxima página quando o fim da lista aparece na tela.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || done || error) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && void loadMore(), { rootMargin: "400px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore, done, error, items.length, retry]);

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Estabelecimentos</h1>
        <p className="text-sm text-muted">Lugares onde algum cartão da nossa base dá benefício. Toque para ver o que cada cartão oferece.</p>
      </header>

      {/* Celular: lista de opções compacta. Telas maiores: botões de filtro. */}
      <label className="block md:hidden">
        <span className="text-sm text-muted">Categoria</span>
        <select
          value={category}
          onChange={(e) => selectCategory(e.target.value as Category | "all")}
          className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-2 px-3"
        >
          <option value="all">Todas</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
      </label>
      <div className="hidden flex-wrap gap-2 md:flex" role="group" aria-label="Filtrar por categoria">
        {(["all", ...CATEGORIES] as const).map((c) => (
          <button
            key={c}
            aria-pressed={category === c}
            onClick={() => selectCategory(c)}
            className={`min-h-11 shrink-0 rounded-full px-4 text-sm ${category === c ? "bg-ink font-semibold text-bg" : "bg-surface text-muted hover:text-ink"}`}
          >
            {c === "all" ? "Todos" : CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>

      <ul className="grid grid-cols-1 gap-1.5" aria-live="polite">
        {items.map((e) => (
          <li key={e.slug} className="min-w-0">
            <Link
              href={`/app/estabelecimento/?id=${encodeURIComponent(e.slug)}`}
              className="flex w-full min-w-0 items-center gap-3.5 rounded-[18px] bg-surface p-3 transition hover:bg-surface-2"
            >
              <CategoryIcon category={category === "all" ? e.categories[0]! : category} />
              <span className="min-w-0 flex-1 space-y-0.5">
                <span className="block truncate text-[15px] font-semibold">{e.name}</span>
                <span className="block truncate text-xs text-muted">
                  {plural(e.cardCount, "cartão", "cartões")} · {plural(e.benefitCount, "benefício", "benefícios")}
                  {e.kind === "airport" ? " · aeroporto" : ""}
                </span>
                <span className="block text-xs text-muted">{e.lastVerifiedAt ? `Verificado em ${formatDate(e.lastVerifiedAt)}` : "Nenhum benefício confirmado ainda"}</span>
              </span>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className="shrink-0 text-[#71717a]">
                <path d="M9 6l6 6-6 6" />
              </svg>
            </Link>
          </li>
        ))}
      </ul>

      {error && (
        <div className="space-y-2">
          <Notice tone="error">{error}</Notice>
          <button className="min-h-11 rounded-full bg-surface px-4 text-sm" onClick={() => setError(null)}>
            Tentar de novo
          </button>
        </div>
      )}
      {!done && !error && (
        <div ref={sentinel} className="py-4 text-center text-sm text-muted">
          {building ? "Montando a lista de estabelecimentos. Isso leva poucos segundos…" : loading ? "Carregando…" : " "}
        </div>
      )}
      {done && items.length === 0 && (
        <p className="rounded-[18px] bg-surface p-4 text-sm text-muted">
          {category === "all" ? "Ainda não há estabelecimentos com benefício confirmado na base." : `Nenhum estabelecimento em ${CATEGORY_LABELS[category]} por enquanto.`}
        </p>
      )}
    </div>
  );
}
