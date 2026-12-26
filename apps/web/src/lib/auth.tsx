"use client";

import { UserManager, WebStorageStateStore, type User } from "oidc-client-ts";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { config, loadRuntimeConfig } from "./config";

export interface Session {
  email: string;
  /** Valor enviado no cabeçalho Authorization. */
  bearer: string;
}

interface AuthCtx {
  session: Session | null;
  ready: boolean;
  login(devEmail?: string): Promise<void>;
  logout(): Promise<void>;
  completeLogin(): Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);
const DEV_KEY = "mb.dev.email";

let manager: UserManager | null = null;
function getManager(): UserManager {
  if (!manager) {
    const { region, userPoolId, clientId } = config.cognito;
    manager = new UserManager({
      authority: `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`,
      client_id: clientId,
      redirect_uri: `${window.location.origin}/auth/callback/`,
      post_logout_redirect_uri: `${window.location.origin}/`,
      response_type: "code",
      scope: "openid email profile",
      // sessionStorage: a sessão some ao fechar a aba; nada sensível fica no aparelho.
      userStore: new WebStorageStateStore({ store: window.sessionStorage }),
      automaticSilentRenew: false,
    });
  }
  return manager;
}

function fromOidc(u: User | null): Session | null {
  if (!u || u.expired || !u.id_token) return null;
  return { email: String(u.profile.email ?? ""), bearer: u.id_token };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      await loadRuntimeConfig();
      if (config.authMode === "dev") {
        const email = window.sessionStorage.getItem(DEV_KEY);
        setSession(email ? { email, bearer: `dev:${encodeURIComponent(email)}` } : null);
      } else {
        setSession(fromOidc(await getManager().getUser()));
      }
      setReady(true);
    })();
  }, []);

  const login = useCallback(async (devEmail?: string) => {
    if (config.authMode === "dev") {
      if (!devEmail) return;
      window.sessionStorage.setItem(DEV_KEY, devEmail);
      setSession({ email: devEmail, bearer: `dev:${encodeURIComponent(devEmail)}` });
      return;
    }
    await loadRuntimeConfig();
    await getManager().signinRedirect();
  }, []);

  const completeLogin = useCallback(async () => {
    // A página de retorno roda o efeito dela antes do efeito deste provedor: carrega a configuração antes de
    // montar o cliente OIDC, senão ele nasce com Cognito vazio e falha.
    await loadRuntimeConfig();
    const user = await getManager().signinRedirectCallback();
    setSession(fromOidc(user));
  }, []);

  const logout = useCallback(async () => {
    setSession(null);
    if (config.authMode === "dev") {
      window.sessionStorage.removeItem(DEV_KEY);
      return;
    }
    await getManager().removeUser();
    const { domain, clientId } = config.cognito;
    window.location.href = `${domain}/logout?client_id=${encodeURIComponent(clientId)}&logout_uri=${encodeURIComponent(`${window.location.origin}/`)}`;
  }, []);

  const value = useMemo(() => ({ session, ready, login, logout, completeLogin }), [session, ready, login, logout, completeLogin]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth fora do AuthProvider");
  return c;
}
