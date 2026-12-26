"use client";

import type { BenefitDTO, CatalogDTO } from "@mybenefits/core";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { BenefitSheet } from "@/components/BenefitSheet";
import { Button, Notice, Panel, TrustBadge, formatDate } from "@/components/ui";
import { useApi } from "@/lib/api";

export default function AdminPage() {
  return (
    <AppShell requireAdmin>
      <Admin />
    </AppShell>
  );
}

type Tab = "queue" | "audit" | "cards" | "docs";

function Admin() {
  const api = useApi();
  const [tab, setTab] = useState<Tab>("queue");
  const [queue, setQueue] = useState<(BenefitDTO & { reportsCount: number })[]>([]);
  const [audit, setAudit] = useState<BenefitDTO[]>([]);
  const [cards, setCards] = useState<{ id: string; displayName: string; issuerName?: string; createdAt: string }[]>([]);
  const [open, setOpen] = useState<BenefitDTO | null>(null);
  const [domains, setDomains] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    if (tab === "queue") setQueue((await api.admin.queue()).items);
    if (tab === "audit") setAudit((await api.admin.audit()).items);
    if (tab === "cards") setCards((await api.admin.pendingCards()).items);
    if (tab === "docs") return;
  }, [api, tab]);

  useEffect(() => {
    load();
  }, [load]);

  async function review(id: string, decision: "approve" | "hide") {
    await api.admin.review(id, decision);
    await load();
  }

  const list = tab === "queue" ? queue : audit;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Revisão</h1>
      <div role="tablist" className="flex gap-2">
        {([
          ["queue", "Fila (não confirmados e ocultos)"],
          ["audit", "Auditoria semanal (20 aleatórios)"],
          ["cards", "Cartões pendentes"],
          ["docs", "Enviar regulamento"],
        ] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`min-h-9 rounded-full px-4 text-sm ${tab === id ? "bg-ink text-bg" : "bg-surface-2 text-muted"}`}>
            {label}
          </button>
        ))}
      </div>

      {(tab === "queue" || tab === "audit") && (
        <ul className="space-y-3">
          {list.length === 0 && <p className="text-muted">Nada aqui.</p>}
          {list.map((b) => (
            <li key={b.id}>
              <Panel>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{b.title}</p>
                    <p className="text-sm text-muted">{b.layer.kind}: {b.layer.key} · consultado em {formatDate(b.retrievedAt)}</p>
                    {"reportsCount" in b && (b as { reportsCount: number }).reportsCount > 0 && (
                      <p className="text-sm text-yellow-200">{(b as { reportsCount: number }).reportsCount} denúncias</p>
                    )}
                    <div className="mt-2"><TrustBadge b={b} /></div>
                    <a className="mt-2 block break-all text-sm text-blue-300 underline" href={b.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">{b.sourceUrl}</a>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="ghost" onClick={() => setOpen(b)}>Detalhes</Button>
                    <Button onClick={() => review(b.id, "approve")}>Aprovar</Button>
                    <Button variant="danger" onClick={() => review(b.id, "hide")}>Ocultar</Button>
                  </div>
                </div>
              </Panel>
            </li>
          ))}
        </ul>
      )}

      {tab === "cards" && (
        <ul className="space-y-3">
          {cards.length === 0 && <p className="text-muted">Nenhum cartão pendente.</p>}
          {cards.map((c) => (
            <li key={c.id}>
              <Panel>
                <p className="font-semibold">{c.displayName}</p>
                <p className="text-sm text-muted">{c.issuerName ? `Emissor novo: ${c.issuerName}` : "Emissor do catálogo"} · pedido em {formatDate(c.createdAt)}</p>
                <label className="mt-3 block text-sm">
                  Domínios oficiais do emissor (separados por vírgula)
                  <input
                    value={domains[c.id] ?? ""}
                    onChange={(e) => setDomains((d) => ({ ...d, [c.id]: e.target.value }))}
                    placeholder="bancoexemplo.com.br"
                    className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-2 px-3"
                  />
                </label>
                <div className="mt-3 flex gap-2">
                  <Button
                    onClick={async () => {
                      await api.admin.verifyCard(c.id, "approve", (domains[c.id] ?? "").split(",").map((s) => s.trim()).filter(Boolean));
                      await load();
                    }}
                  >
                    Aprovar e pesquisar
                  </Button>
                  <Button variant="danger" onClick={async () => { await api.admin.verifyCard(c.id, "reject", []); await load(); }}>
                    Rejeitar
                  </Button>
                </div>
              </Panel>
            </li>
          ))}
        </ul>
      )}

      {tab === "docs" && <UploadDocument />}

      {open && <BenefitSheet benefit={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Regulamento baixado por pessoa no navegador (sites que bloqueiam leitura automática). */
function UploadDocument() {
  const api = useApi();
  const [catalog, setCatalog] = useState<CatalogDTO | null>(null);
  const [layer, setLayer] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [msg, setMsg] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.catalog().then(setCatalog);
  }, [api]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file || !layer) return;
    if (file.size > 4 * 1024 * 1024) return setMsg({ tone: "error", text: "PDF acima de 4 MB." });
    setBusy(true);
    setMsg(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const [kind, ...rest] = layer.split("|");
      const r = await api.admin.uploadDocument(kind as "network_tier" | "issuer", rest.join("|"), { sourceUrl: url, title: file.name, contentBase64: btoa(bin) });
      setMsg({ tone: "info", text: `Recebido (${r.chars.toLocaleString("pt-BR")} caracteres). A camada será pesquisada de novo com este regulamento.` });
      setFile(null);
    } catch (err) {
      setMsg({ tone: "error", text: err instanceof Error ? err.message : "Falha no envio." });
    } finally {
      setBusy(false);
    }
  }

  const input = "mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-2 px-3";
  return (
    <Panel className="max-w-xl">
      <h2 className="font-semibold">Enviar regulamento oficial</h2>
      <p className="mt-1 text-sm text-muted">
        Para sites que bloqueiam leitura automática (ex.: Itaú, Mastercard): baixe o PDF do regulamento no navegador e envie aqui. A URL precisa ser do domínio oficial da camada.
      </p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <label className="block text-sm">
          Camada
          <select required value={layer} onChange={(e) => setLayer(e.target.value)} className={input}>
            <option value="">Escolha…</option>
            <optgroup label="Bandeira + categoria">
              {catalog?.networks.flatMap((n) =>
                n.tiers.map((t) => (
                  <option key={`${n.id}:${t.id}`} value={`network_tier|${n.id}:${t.id}`}>
                    {n.name} {t.name}
                  </option>
                )),
              )}
            </optgroup>
            <optgroup label="Emissor">
              {catalog?.issuers.filter((i) => i.id !== "demo").map((i) => (
                <option key={i.id} value={`issuer|${i.id}`}>
                  {i.name}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <label className="block text-sm">
          URL oficial de onde o PDF foi baixado
          <input required type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.mastercard.com.br/...pdf" className={input} />
        </label>
        <label className="block text-sm">
          Arquivo PDF
          <input required type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-sm" />
        </label>
        <Button type="submit" disabled={busy}>{busy ? "Enviando…" : "Enviar"}</Button>
      </form>
      {msg && <div className="mt-3"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
    </Panel>
  );
}
