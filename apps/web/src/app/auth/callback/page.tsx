"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";

export default function AuthCallback() {
  const { completeLogin } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    done.current = true;
    completeLogin()
      .then(() => router.replace("/app/"))
      .catch((e: unknown) => {
        // Mostra o motivo técnico para diagnóstico (não contém token nem dado pessoal).
        const why = e instanceof Error ? e.message : String(e);
        console.error("login callback", e);
        setError(`Não foi possível concluir o login (${why}). Tente de novo.`);
      });
  }, [completeLogin, router]);

  return (
    <main className="p-8" role="status">
      {error ? (
        <p>
          {error} <a className="underline" href="/">Voltar</a>
        </p>
      ) : (
        "Entrando…"
      )}
    </main>
  );
}
