"use client";

import type { BenefitDTO, ResearchState } from "@mybenefits/core";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Button({ variant = "primary", className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" }) {
  const styles = {
    primary: "bg-accent text-accent-ink hover:brightness-110",
    ghost: "border border-[#3f3f46] bg-transparent text-ink hover:bg-surface-2",
    danger: "bg-cat-red text-white hover:brightness-110",
  }[variant];
  return (
    <button
      {...p}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
    />
  );
}

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-[22px] bg-surface p-5 ${className}`}>{children}</section>;
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "warn"; children: ReactNode }) {
  const c = { info: "border-line text-muted", error: "border-cat-red/60 text-red-200", warn: "border-cat-yellow/60 text-yellow-100" }[tone];
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`rounded-2xl border px-4 py-3 text-sm ${c}`}>
      {children}
    </p>
  );
}

export function TrustBadge({ b }: { b: Pick<BenefitDTO, "status" | "state" | "demo"> & Partial<Pick<BenefitDTO, "evidenceOrigin">> }) {
  const items: { label: string; cls: string; title: string }[] = [];
  if (b.demo) items.push({ label: "Demonstração", cls: "bg-[#2e2510] text-yellow-100", title: "Benefício fictício, só para testar o app." });
  if (b.status === "verified_human") items.push({ label: "Verificado por pessoa", cls: "bg-[#10291a] text-green-100", title: "Conferido por uma pessoa na fonte oficial." });
  else if (b.status === "verified_auto") items.push({ label: "Verificado automaticamente", cls: "bg-[#10263f] text-blue-100", title: "Trecho conferido automaticamente na fonte oficial." });
  else items.push({ label: "Não confirmado", cls: "bg-surface-2 text-muted", title: "Encontrado em fonte oficial, mas a checagem automática não confirmou. Confira no link." });
  if (b.evidenceOrigin === "third_party_blog")
    items.push({ label: "Fonte não oficial", cls: "bg-[#2e2510] text-yellow-100", title: "Encontrado num blog especializado, não no site do banco ou da bandeira." });
  if (b.state === "stale") items.push({ label: "Pode estar desatualizado", cls: "bg-[#2e2510] text-yellow-100", title: "Passou do prazo de revisão." });
  return (
    <span className="flex flex-wrap gap-1.5">
      {items.map((i) => (
        <span key={i.label} title={i.title} className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${i.cls}`}>
          {i.label}
        </span>
      ))}
    </span>
  );
}

export function ResearchBadge({ state, message }: { state: ResearchState; message?: string }) {
  const map: Record<ResearchState, { label: string; cls: string }> = {
    not_started: { label: "Aguardando", cls: "text-muted" },
    queued: { label: "Na fila de pesquisa", cls: "text-blue-200" },
    running: { label: "Pesquisando benefícios…", cls: "text-blue-200" },
    done: { label: "Pronto", cls: "text-green-300" },
    failed: { label: "Não foi possível pesquisar", cls: "text-red-200" },
    waiting_budget: { label: "Pesquisa continua amanhã", cls: "text-yellow-200" },
    waiting_review: { label: "Em revisão manual", cls: "text-yellow-200" },
  };
  const m = map[state];
  return (
    <span className={`text-xs ${m.cls}`} title={message}>
      {m.label}
      {message && state !== "done" ? ` · ${message}` : ""}
    </span>
  );
}

export function formatDate(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDistance(m: number): string {
  return m < 1000 ? `${m} m` : `${(m / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`;
}
