"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { IconCard, IconHome, IconShield, IconStore, IconUser } from "./icons";

/** Moldura das telas logadas: navegação inferior no celular, superior no desktop. */
export function AppShell({ children, requireAdmin = false }: { children: ReactNode; requireAdmin?: boolean }) {
  const { session, ready } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const api = useApi();
  const [isAdmin, setIsAdmin] = useState(false);
  const [pendingCards, setPendingCards] = useState(false);

  useEffect(() => {
    if (ready && !session) router.replace("/");
  }, [ready, session, router]);

  useEffect(() => {
    if (!session) return;
    api
      .me()
      .then((m) => {
        setIsAdmin(m.isAdmin);
        setPendingCards(m.cards.some((c) => c.program && c.programStatus !== "confirmed"));
      })
      .catch(() => setIsAdmin(false));
  }, [session, api, path]);

  if (!ready || !session) return <div className="p-8 text-muted" role="status">Carregando…</div>;
  if (requireAdmin && !isAdmin) return <div className="p-8 text-muted">Acesso restrito.</div>;

  const nav: { href: string; label: string; Icon: typeof IconHome; dot?: boolean }[] = [
    { href: "/app/", label: "Início", Icon: IconHome },
    { href: "/app/estabelecimentos/", label: "Lugares", Icon: IconStore },
    { href: "/app/cartoes/", label: "Cartões", Icon: IconCard, dot: pendingCards },
    { href: "/app/perfil/", label: "Perfil", Icon: IconUser },
    ...(isAdmin ? [{ href: "/admin/", label: "Revisão", Icon: IconShield }] : []),
  ];
  const active = (href: string) =>
    path === href || path === href.replace(/\/$/, "") || (href === "/app/estabelecimentos/" && path.startsWith("/app/estabelecimento"));

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col">
      <header className="sticky top-0 z-20 flex items-center justify-between gap-4 bg-bg/90 px-5 pb-4 pt-[calc(1rem+env(safe-area-inset-top))] backdrop-blur">
        <Link href="/app/" className="flex items-center gap-3">
          <span aria-hidden className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-2 text-sm font-bold uppercase">
            {session.email.slice(0, 1)}
          </span>
          <span className="text-base font-semibold">MyBenefits</span>
        </Link>
        <nav aria-label="Principal" className="hidden gap-1 md:flex">
          {nav.map(({ href, label, Icon, dot }) => (
            <Link
              key={href}
              href={href}
              aria-current={active(href) ? "page" : undefined}
              className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm ${active(href) ? "bg-surface-2 text-ink" : "text-muted hover:text-ink"}`}
            >
              <Icon /> {label}
              {dot && <span aria-label="pendência" className="h-2 w-2 rounded-full bg-cat-yellow" />}
            </Link>
          ))}
        </nav>
      </header>

      <main className="flex-1 px-5 pb-28 md:pb-10">{children}</main>

      <footer className="hidden px-5 pb-8 text-xs text-muted md:block">
        App independente. Não é oficial de nenhum banco ou bandeira. ·{" "}
        <Link className="underline" href="/termos/">Termos</Link> ·{" "}
        <Link className="underline" href="/privacidade/">Privacidade</Link>
      </footer>

      <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-20 border-t border-[#1f1f23] bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <ul className="mx-auto grid max-w-md gap-1 px-3 pb-3 pt-2.5" style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}>
          {nav.map(({ href, label, Icon, dot }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={active(href) ? "page" : undefined}
                className={`relative flex min-w-0 flex-col items-center gap-1 rounded-2xl px-1 py-1.5 text-[11px] ${active(href) ? "bg-surface-2 font-semibold text-ink" : "text-muted"}`}
              >
                <Icon /> {label}
                {dot && <span aria-label="pendência" className="absolute right-[calc(50%-18px)] top-1 h-2 w-2 rounded-full bg-cat-yellow" />}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
