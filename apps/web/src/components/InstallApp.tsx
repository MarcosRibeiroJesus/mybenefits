"use client";

import { useEffect, useState } from "react";

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "mb.install.dismissed";

/**
 * Convite para instalar o app na tela inicial. Instalado, ele abre em tela cheia,
 * sem barra de endereço nem botões do navegador. Some quando o app já está instalado.
 * Android/Chrome: botão que abre o pedido de instalação do sistema. iPhone: o Safari não tem esse pedido, então mostramos o caminho.
 */
export function InstallApp({ variant = "banner" }: { variant?: "banner" | "panel" }) {
  const [deferred, setDeferred] = useState<InstallEvent | null>(null);
  const [platform, setPlatform] = useState<"installed" | "ios" | "android" | "other" | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const ua = navigator.userAgent;
    setPlatform(standalone ? "installed" : /iphone|ipad|ipod/i.test(ua) ? "ios" : /android/i.test(ua) ? "android" : "other");
    setDismissed(window.localStorage.getItem(DISMISS_KEY) === "1");
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as InstallEvent);
    };
    const onInstalled = () => setPlatform("installed");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!platform || platform === "installed") return null;
  if (variant === "banner" && (dismissed || (!deferred && platform !== "ios" && platform !== "android"))) return null;

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setDeferred(null);
  }

  function dismiss() {
    window.localStorage.setItem(DISMISS_KEY, "1");
    setDismissed(true);
  }

  const howTo =
    platform === "ios"
      ? "No Safari, toque em Compartilhar (o quadrado com a seta para cima) e depois em “Adicionar à Tela de Início”."
      : platform === "android"
        ? "No Chrome, abra o menu ⋮ e toque em “Instalar app” ou “Adicionar à tela inicial”."
        : "No Chrome ou no Edge, use o ícone de instalar na barra de endereço.";

  return (
    <section className={`space-y-3 rounded-[22px] ${variant === "banner" ? "border border-violet-line bg-violet-deep" : "bg-surface"} p-4 text-sm`}>
      <div>
        <h2 className="text-base font-semibold">Instale o MyBenefits</h2>
        <p className="mt-1 text-[13px] text-muted">Fica na tela inicial e abre em tela cheia, sem a barra do navegador.</p>
      </div>
      {deferred ? (
        <button onClick={install} className="flex min-h-11 w-full items-center justify-center rounded-full bg-accent px-5 font-semibold text-accent-ink hover:brightness-110">
          Instalar app
        </button>
      ) : (
        <p className="text-[13px] text-[#d4d4d8]">{howTo}</p>
      )}
      {variant === "banner" && (
        <button onClick={dismiss} className="min-h-11 text-[13px] text-muted underline">
          Agora não
        </button>
      )}
    </section>
  );
}
