"use client";

import { CATEGORY_LABELS, REPORT_REASONS, type BenefitDTO, type Place } from "@mybenefits/core";
import { useEffect, useRef, useState } from "react";
import { useApi } from "@/lib/api";
import { CategoryIcon, IconFlag, IconLink, IconX } from "./icons";
import { Button, Notice, TrustBadge, formatDate, formatDistance } from "./ui";

const reasonLabel: Record<(typeof REPORT_REASONS)[number], string> = {
  expired: "Está vencido",
  wrong: "A informação está errada",
  not_accepted: "Não foi aceito na loja",
  other: "Outro problema",
};

const originLabel: Record<BenefitDTO["evidenceOrigin"], string> = {
  fetched: "",
  web_fetch: "Página oficial lida pelo leitor da Anthropic.",
  search_citation: "Trecho citado pelo buscador: o site oficial não permite leitura automática.",
  manual_upload: "Regulamento oficial enviado por um revisor.",
  third_party_blog: "Fonte não oficial: blog especializado. Confirme as regras com o banco ou a bandeira antes de usar.",
  browser_session: "Lido na página oficial do programa, aberta por um dono do cartão na própria conta.",
};

/** Detalhe do benefício: fonte, data da consulta, validade, condições e denúncia. */
export function BenefitSheet({ benefit, cards, place, onClose }: { benefit: BenefitDTO; cards?: string[]; place?: Place; onClose: () => void }) {
  const api = useApi();
  const dialog = useRef<HTMLDivElement>(null);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<(typeof REPORT_REASONS)[number]>("wrong");
  const [sent, setSent] = useState<string | null>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [onClose]);

  async function sendReport() {
    try {
      await api.report(benefit.id, { reason });
      setSent("Obrigado! Vamos revisar esse benefício.");
      setReporting(false);
    } catch (e) {
      setSent(e instanceof Error ? e.message : "Não foi possível enviar.");
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 md:items-center" onClick={onClose}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="benefit-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] bg-bg md:rounded-[28px] md:border md:border-line"
      >
        <div className="hero-glow relative h-[150px] p-5">
          <button onClick={onClose} aria-label="Fechar" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-ink hover:bg-white/20">
            <IconX />
          </button>
          <CategoryIcon category={benefit.category} large className="absolute bottom-0 right-5 translate-y-1/3 ring-[6px] ring-bg" />
        </div>

        <div className="space-y-4 px-5 pb-6 pt-2">
          <div className="space-y-1.5">
            <p className="text-xs uppercase tracking-wider text-muted">
              {CATEGORY_LABELS[benefit.category]}
              {cards && cards.length > 0 ? ` · ${cards.join(", ")}` : ""}
            </p>
            <h2 id="benefit-title" className="text-[26px] font-semibold leading-tight">{benefit.title}</h2>
            <TrustBadge b={benefit} />
          </div>

          <p className="text-[15px] leading-relaxed text-[#e4e4e7]">{benefit.description}</p>

          <dl className="grid grid-cols-2 gap-2">
            {place && (
              <div className="col-span-2 rounded-2xl bg-surface p-3">
                <dt className="text-[11px] text-muted">Onde</dt>
                <dd className="mt-1 text-sm font-semibold">
                  {place.name} · {formatDistance(place.distanceM)}
                  {place.address ? <span className="block font-normal text-muted">{place.address}</span> : null}
                </dd>
              </div>
            )}
            {!place && benefit.places.length > 0 && (
              <div className="col-span-2 rounded-2xl bg-surface p-3">
                <dt className="text-[11px] text-muted">Unidades</dt>
                {benefit.places.map((p) => (
                  <dd key={p.address} className="mt-1 text-sm font-semibold">
                    {p.name}
                    <span className="block font-normal text-muted">{p.address}</span>
                  </dd>
                ))}
              </div>
            )}
            <div className={`rounded-2xl bg-surface p-3 ${benefit.conditions.length > 60 ? "col-span-2" : ""}`}>
              <dt className="text-[11px] text-muted">Condições</dt>
              <dd className="mt-1 text-sm font-semibold">{benefit.conditions || "A fonte não informa condições."}</dd>
            </div>
            <div className={`rounded-2xl bg-surface p-3 ${benefit.conditions.length > 60 ? "col-span-2" : ""}`}>
              <dt className="text-[11px] text-muted">Validade</dt>
              <dd className="mt-1 text-sm font-semibold">{benefit.validUntil ? `Até ${formatDate(benefit.validUntil)}` : "Sem data de fim na fonte"}</dd>
            </div>
          </dl>

          <figure className="space-y-2 rounded-2xl bg-surface p-3.5">
            <figcaption className="text-[11px] text-muted">
              {benefit.evidenceOrigin === "browser_session" ? "Trecho copiado da página oficial do programa" : "Trecho da fonte, conferido palavra por palavra"}
            </figcaption>
            <blockquote className="border-l-2 border-accent pl-3 text-[13px] italic leading-relaxed text-[#d4d4d8]">“{benefit.evidenceQuote}”</blockquote>
          </figure>

          <div className="space-y-1 text-[13px]">
            {benefit.demo ? (
              <span className="text-muted">{benefit.sourceTitle} (sem link: dado fictício)</span>
            ) : (
              <a href={benefit.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 break-all text-blue-300 underline hover:text-blue-200">
                {sourceHost(benefit.sourceUrl)}
                {benefit.sourceTitle ? ` · ${benefit.sourceTitle}` : ""} <IconLink width={13} height={13} className="shrink-0" />
              </a>
            )}
            <p className="text-muted">Consultado em {formatDate(benefit.retrievedAt)}</p>
            {originLabel[benefit.evidenceOrigin] && <p className="text-muted">{originLabel[benefit.evidenceOrigin]}</p>}
            {place && (
              <a
                className="inline-block text-blue-300 underline hover:text-blue-200"
                target="_blank"
                rel="noopener noreferrer"
                href={`https://www.openstreetmap.org/?mlat=${place.position.lat}&mlon=${place.position.lng}#map=18/${place.position.lat}/${place.position.lng}`}
              >
                Ver o local no mapa
              </a>
            )}
          </div>

          <div className="space-y-3 border-t border-[#1f1f23] pt-4">
            <p className="text-[11px] leading-relaxed text-muted">
              Resumo de fonte pública. Confirme as regras com o emissor antes de usar. O MyBenefits não é oficial do banco nem da bandeira.
            </p>
            {sent && <Notice>{sent}</Notice>}
            {!reporting && !sent && (
              <Button variant="ghost" className="w-full" onClick={() => setReporting(true)}>
                <IconFlag width={16} height={16} /> Reportar problema
              </Button>
            )}
            {reporting && (
              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-medium">O que está errado?</legend>
                {REPORT_REASONS.map((r) => (
                  <label key={r} className="flex min-h-11 items-center gap-3 rounded-xl bg-surface px-3 text-sm">
                    <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
                    {reasonLabel[r]}
                  </label>
                ))}
                <div className="flex gap-2 pt-2">
                  <Button onClick={sendReport}>Enviar</Button>
                  <Button variant="ghost" onClick={() => setReporting(false)}>Cancelar</Button>
                </div>
              </fieldset>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function sourceHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
