"use client";

import type { BenefitDTO, CatalogDTO, MeDTO, UserCardDTO } from "@mybenefits/core";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { BenefitRow } from "@/components/BenefitRow";
import { BenefitSheet } from "@/components/BenefitSheet";
import { ProgramOffersLink } from "@/components/ProgramOffers";
import { ProgramCheck } from "@/components/ProgramCheck";
import { IconPlus } from "@/components/icons";
import { Button, Notice, Panel, ResearchBadge } from "@/components/ui";
import { useApi, type CardBenefitsDTO } from "@/lib/api";

export default function CardsPage() {
  return (
    <AppShell>
      <Cards />
    </AppShell>
  );
}

const selectCls = "mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-2 px-3";

function Cards() {
  const api = useApi();
  const [catalog, setCatalog] = useState<CatalogDTO | null>(null);
  const [me, setMe] = useState<MeDTO | null>(null);
  const [issuer, setIssuer] = useState("");
  const [network, setNetwork] = useState("");
  const [tier, setTier] = useState("");
  const [msg, setMsg] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, CardBenefitsDTO>>({});
  const [open, setOpen] = useState<BenefitDTO | null>(null);

  const reload = useCallback(() => api.me().then(setMe), [api]);

  useEffect(() => {
    api.catalog().then(setCatalog);
    reload();
  }, [api, reload]);

  // Atualiza o status enquanto alguma pesquisa estiver em andamento.
  useEffect(() => {
    const busy = me?.cards.some((c) => c.research.state === "queued" || c.research.state === "running");
    if (!busy) return;
    const t = setInterval(reload, 4000);
    return () => clearInterval(t);
  }, [me, reload]);

  const tiers = useMemo(() => catalog?.networks.find((n) => n.id === network)?.tiers ?? [], [catalog, network]);

  async function add(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      const r = await api.addCard(issuer, network, tier);
      setMsg({ tone: "info", text: `${r.displayName} adicionado.${r.researchQueued ? " Estamos pesquisando os benefícios." : ""} Agora confirme o cartão no programa da bandeira, na lista.` });
      setTier("");
      await reload();
    } catch (err) {
      setMsg({ tone: "error", text: err instanceof Error ? err.message : "Erro ao adicionar." });
    }
  }

  async function remove(c: UserCardDTO) {
    await api.removeCard(c.cardId);
    await reload();
  }

  async function toggle(cardId: string) {
    if (expanded === cardId) return setExpanded(null);
    setExpanded(cardId);
    if (!details[cardId]) {
      const d = await api.cardBenefits(cardId);
      setDetails((s) => ({ ...s, [cardId]: d }));
    }
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">Meus cartões</h1>
          <a href="#adicionar" className="flex min-h-11 items-center gap-1.5 rounded-full bg-accent px-4 text-sm font-semibold text-accent-ink hover:brightness-110 md:hidden">
            <IconPlus width={16} height={16} /> Adicionar
          </a>
        </div>
        <p className="text-[13px] text-muted">Só banco, bandeira e categoria. Nunca número, CVV ou senha.</p>
        {me?.cards.length === 0 && <p className="rounded-[22px] border border-dashed border-line p-5 text-sm text-muted">Nenhum cartão ainda. Adicione o primeiro ao lado.</p>}
        <ul className="space-y-3">
          {me?.cards.map((c) => {
            const pending = !!c.program && c.programStatus !== "confirmed";
            return (
              <li key={c.cardId} className={`rounded-[22px] bg-surface p-4 ${pending ? "border border-[#5c4a17]" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="font-semibold">{c.displayName}</p>
                    {c.research.state === "done" ? (
                      <p className="text-xs text-green-300">Pronto · {c.benefitCount} benefícios</p>
                    ) : (
                      <ResearchBadge state={c.research.state} message={c.research.message} />
                    )}
                  </div>
                  <button
                    onClick={() => remove(c)}
                    className="-mr-1 -mt-1 min-h-11 shrink-0 rounded-full px-3 text-sm text-muted hover:bg-surface-2 hover:text-ink"
                    aria-label={`Remover ${c.displayName}`}
                  >
                    Remover
                  </button>
                </div>
                <ProgramCheck card={c} onChange={reload} />
                {c.program && <ProgramOffersLink program={c.program} compact />}
                {c.research.state === "done" && c.benefitCount > 0 && (
                  <button onClick={() => toggle(c.cardId)} aria-expanded={expanded === c.cardId} className="mt-3 min-h-11 text-sm text-accent-soft underline">
                    {expanded === c.cardId ? "Esconder benefícios" : "Ver todos os benefícios"}
                  </button>
                )}
                {expanded === c.cardId && details[c.cardId] && (
                  <ul className="mt-2 space-y-1.5">
                    {details[c.cardId]!.items.map((b) => (
                      <BenefitRow key={b.id} benefit={b} onOpen={() => setOpen(b)} />
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="space-y-4" id="adicionar">
        <Panel>
          <h2 className="text-lg font-semibold">Adicionar cartão</h2>
          <p className="mt-1 text-sm text-muted">Só pedimos banco, bandeira e categoria. Nunca número, validade, CVV ou senha.</p>
          {catalog?.demoMode && <Notice tone="warn">Modo demonstração: “Banco Demonstração” tem benefícios fictícios para testar.</Notice>}
          <form onSubmit={add} className="mt-4 space-y-3">
            <label className="block text-sm">
              Banco emissor
              <select required value={issuer} onChange={(e) => setIssuer(e.target.value)} className={selectCls}>
                <option value="">Escolha…</option>
                {catalog?.issuers.map((i) => (
                  <option key={i.id} value={i.id}>{i.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              Bandeira
              <select required value={network} onChange={(e) => { setNetwork(e.target.value); setTier(""); }} className={selectCls}>
                <option value="">Escolha…</option>
                {catalog?.networks.map((n) => (
                  <option key={n.id} value={n.id}>{n.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              Categoria
              <select required value={tier} onChange={(e) => setTier(e.target.value)} className={selectCls} disabled={!network}>
                <option value="">Escolha…</option>
                {tiers.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </label>
            <Button type="submit" className="w-full">Adicionar</Button>
          </form>
          {msg && <div className="mt-3"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
          <button onClick={() => setNotFound((v) => !v)} className="mt-3 min-h-11 text-sm text-accent-soft underline" aria-expanded={notFound}>
            Não achei meu cartão
          </button>
        </Panel>
        {notFound && catalog && <NotFoundForm catalog={catalog} onDone={reload} />}
      </div>

      {open && <BenefitSheet benefit={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function NotFoundForm({ catalog, onDone }: { catalog: CatalogDTO; onDone: () => void }) {
  const api = useApi();
  const [issuerName, setIssuerName] = useState("");
  const [network, setNetwork] = useState("");
  const [tierName, setTierName] = useState("");
  const [productName, setProductName] = useState("");
  const [msg, setMsg] = useState<{ tone: "info" | "error"; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const r = await api.requestCard({ issuerName, network: network as "visa", tierName, productName });
      setMsg({ tone: "info", text: `Recebemos o pedido de ${r.displayName}. Vamos confirmar em fonte oficial antes de pesquisar.` });
      onDone();
    } catch (err) {
      setMsg({ tone: "error", text: err instanceof Error ? err.message : "Erro ao enviar." });
    }
  }

  const input = "mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-2 px-3";
  return (
    <Panel>
      <h2 className="text-lg font-semibold">Não achei meu cartão</h2>
      <p className="mt-1 text-sm text-muted">Confirmamos que o cartão existe num site oficial do emissor antes de pesquisar.</p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <label className="block text-sm">Banco emissor<input required maxLength={40} value={issuerName} onChange={(e) => setIssuerName(e.target.value)} className={input} /></label>
        <label className="block text-sm">
          Bandeira
          <select required value={network} onChange={(e) => setNetwork(e.target.value)} className={input}>
            <option value="">Escolha…</option>
            {catalog.networks.map((n) => (<option key={n.id} value={n.id}>{n.name}</option>))}
          </select>
        </label>
        <label className="block text-sm">Categoria (ex.: Black, Infinite)<input required maxLength={30} value={tierName} onChange={(e) => setTierName(e.target.value)} className={input} /></label>
        <label className="block text-sm">Nome do produto (opcional)<input maxLength={50} value={productName} onChange={(e) => setProductName(e.target.value)} className={input} /></label>
        <Button type="submit" className="w-full">Enviar pedido</Button>
      </form>
      {msg && <div className="mt-3"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
    </Panel>
  );
}
