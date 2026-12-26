"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button, Notice } from "@/components/ui";
import { IconPin, IconShield, IconCard } from "@/components/icons";
import { useAuth } from "@/lib/auth";
import { config } from "@/lib/config";

export default function Landing() {
  const { session, ready, login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");

  useEffect(() => {
    if (ready && session) router.replace("/app/");
  }, [ready, session, router]);

  async function onDevLogin(e: FormEvent) {
    e.preventDefault();
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) await login(email.trim().toLowerCase());
  }

  return (
    <main className="landing-glow min-h-dvh pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex min-h-dvh max-w-5xl flex-col justify-between gap-10 px-6 pb-8 pt-14 md:flex-row md:items-center md:gap-16 md:py-16">
        <section className="flex-1 space-y-7">
          <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-accent-soft">MyBenefits · beta</p>

          <div aria-hidden className="relative h-[150px] w-full max-w-[340px] overflow-hidden">
            <div className="card-violet absolute left-[34px] top-[18px] h-[132px] w-[230px] -rotate-[8deg] rounded-[20px] border border-line" />
            <div className="card-graphite absolute left-[92px] top-0 flex h-[132px] w-[230px] flex-col justify-end rounded-[20px] border border-[#3f3f46] p-4">
              <span className="flex items-center gap-1.5 text-xs text-[#e4e4e7]">
                <IconPin width={14} height={14} className="text-[#a78bfa]" /> Vale aqui
              </span>
            </div>
          </div>

          <div className="space-y-3">
            <h1 className="text-4xl font-semibold leading-[1.08] md:text-5xl">O que seus cartões te dão aqui.</h1>
            <p className="max-w-md text-[15px] leading-relaxed text-[#d4d4d8] md:text-lg">
              Salas VIP, seguros, descontos e parcerias de todos os seus cartões, perto de onde você está. Cada benefício com a fonte oficial.
            </p>
          </div>

          <ul className="space-y-3 text-sm text-[#e4e4e7]">
            <li className="flex items-center gap-2.5"><IconCard width={18} height={18} className="text-[#a78bfa]" /> Vários bancos e bandeiras num lugar só</li>
            <li className="flex items-center gap-2.5"><IconShield width={18} height={18} className="text-[#a78bfa]" /> Nunca pedimos número, CVV ou senha</li>
            <li className="flex items-center gap-2.5"><IconPin width={18} height={18} className="text-[#a78bfa]" /> Localização só na hora da busca, sem histórico</li>
          </ul>
        </section>

        <section aria-label="Entrar" className="w-full space-y-3 md:max-w-sm md:rounded-[28px] md:border md:border-line md:bg-surface/80 md:p-6">
          {!ready ? (
            <p className="text-sm text-muted" role="status">Carregando…</p>
          ) : config.authMode === "cognito" ? (
            <Button className="min-h-[52px] w-full text-[15px]" onClick={() => login()}>
              Entrar ou criar conta
            </Button>
          ) : (
            <form onSubmit={onDevLogin} className="space-y-3">
              <Notice tone="warn">Modo de desenvolvimento: login simulado, sem senha. Não use em produção.</Notice>
              <label className="block text-sm">
                E-mail
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-full border border-line bg-surface-2 px-4 text-ink"
                  placeholder="voce@exemplo.com"
                />
              </label>
              <Button type="submit" className="min-h-[52px] w-full text-[15px]">Entrar</Button>
              <p className="text-xs text-muted">Use admin@local.test para ver a tela de revisão.</p>
            </form>
          )}
          <p className="pt-1 text-center text-[11px] leading-relaxed text-muted md:text-left">
            App independente, não é oficial de nenhum banco ou bandeira. Ao entrar, você aceita os{" "}
            <Link href="/termos/" className="text-accent-soft underline">Termos</Link> e a{" "}
            <Link href="/privacidade/" className="text-accent-soft underline">Privacidade</Link>.
          </p>
        </section>
      </div>
    </main>
  );
}
