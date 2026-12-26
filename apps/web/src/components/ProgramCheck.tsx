"use client";

import type { UserCardDTO } from "@mybenefits/core";
import { useState } from "react";
import { useApi } from "@/lib/api";
import { IconCheck, IconLink, IconLock } from "./icons";
import { Button, Notice } from "./ui";

/**
 * Passo guiado: o cliente entra no programa de benefícios da bandeira (site oficial, em nova aba),
 * confere se o cartão está cadastrado e volta para confirmar. O app nunca vê o login nem dados do cartão.
 */
export function ProgramCheck({ card, onChange }: { card: UserCardDTO; onChange: () => void }) {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!card.program) return null;

  async function answer(status: "confirmed" | "not_found") {
    setBusy(true);
    setError(null);
    try {
      await api.confirmProgram(card.cardId, status);
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }

  if (card.programStatus === "confirmed") {
    return (
      <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#10291a] px-2.5 py-1 text-xs text-green-100">
        <IconCheck width={14} height={14} strokeWidth={2.4} /> Cadastrado no {card.program.name}
      </p>
    );
  }

  return (
    <div className="mt-3 space-y-3 rounded-2xl bg-surface-2 p-4 text-sm">
      <p className="font-semibold">Confirme no {card.program.name}</p>
      {card.programStatus === "not_found" && (
        <Notice tone="warn">
          Se o cartão aparece lá com outra categoria (ex.: Platinum em vez de Black), remova este e adicione a categoria certa. Se não aparece, cadastre-o no programa para ativar os benefícios da bandeira.
        </Notice>
      )}
      <ol className="list-decimal space-y-1 pl-5 text-[13px] text-[#d4d4d8]">
        <li>Abra o site oficial e entre na sua conta de lá.</li>
        <li>Veja se o cartão aparece e qual categoria ele tem.</li>
        <li>Volte aqui e responda.</li>
      </ol>
      <a
        href={card.program.url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-accent px-5 font-semibold text-accent-ink hover:brightness-110"
      >
        Abrir {card.program.name} <IconLink width={15} height={15} />
      </a>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="ghost" className="px-3 text-[13px] font-medium" disabled={busy} onClick={() => answer("confirmed")}>
          Está cadastrado
        </Button>
        <Button variant="ghost" className="px-3 text-[13px] font-medium" disabled={busy} onClick={() => answer("not_found")}>
          Não encontrei
        </Button>
      </div>
      <p className="flex items-start gap-1.5 text-[11px] text-muted">
        <IconLock width={14} height={14} className="mt-px shrink-0" />
        O login acontece só no site da bandeira. O MyBenefits não vê sua senha nem os dados do cartão.
      </p>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}
