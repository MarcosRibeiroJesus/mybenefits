"use client";

import Link from "next/link";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Button, Notice, Panel } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { InstallApp } from "@/components/InstallApp";

export default function ProfilePage() {
  return (
    <AppShell>
      <Profile />
    </AppShell>
  );
}

function Profile() {
  const { session, logout } = useAuth();
  const api = useApi();
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function deleteAccount() {
    setBusy(true);
    setError(null);
    try {
      await api.deleteAccount();
      await logout();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível excluir.");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="text-xl font-semibold">Perfil</h1>
      <InstallApp variant="panel" />
      <Panel>
        <p className="text-sm text-muted">Conta</p>
        <p className="font-medium">{session?.email}</p>
        <Button variant="ghost" className="mt-4" onClick={logout}>Sair</Button>
      </Panel>

      <Panel>
        <h2 className="font-semibold">Seus dados</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Guardamos só seu e-mail e a lista de cartões (banco, bandeira e categoria).</li>
          <li>Nunca pedimos número do cartão, CVV, validade ou senha.</li>
          <li>A localização é usada na hora da busca e descartada. Não há histórico.</li>
        </ul>
        <p className="mt-3 text-sm">
          <Link className="underline" href="/privacidade/">Política de Privacidade</Link> · <Link className="underline" href="/termos/">Termos de Uso</Link>
        </p>
      </Panel>

      <Panel className="border border-cat-red/40">
        <h2 className="font-semibold">Excluir conta</h2>
        <p className="mt-1 text-sm text-muted">Apaga seu login, seus cartões e suas denúncias. Não dá para desfazer.</p>
        <label className="mt-3 block text-sm">
          Digite <strong>EXCLUIR</strong> para confirmar
          <input value={confirm} onChange={(e) => setConfirm(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-2 px-3" />
        </label>
        <Button variant="danger" className="mt-3" disabled={confirm !== "EXCLUIR" || busy} onClick={deleteAccount}>
          {busy ? "Excluindo…" : "Excluir minha conta"}
        </Button>
        {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
      </Panel>
    </div>
  );
}
