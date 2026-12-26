export interface RuntimeConfig {
  apiUrl: string;
  authMode: "dev" | "cognito";
  cognito: { region: string; userPoolId: string; clientId: string; domain: string };
}

/**
 * Valores padrão vêm das variáveis NEXT_PUBLIC_* (desenvolvimento local).
 * Em produção, o CDK publica /config.json com a URL da API e os ids do Cognito,
 * e esses valores substituem os padrões na inicialização (o mesmo build serve qualquer ambiente).
 */
export const config: RuntimeConfig = {
  apiUrl: (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/$/, ""),
  authMode: process.env.NEXT_PUBLIC_AUTH_MODE === "cognito" ? "cognito" : "dev",
  cognito: {
    region: process.env.NEXT_PUBLIC_COGNITO_REGION ?? "sa-east-1",
    userPoolId: process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID ?? "",
    clientId: process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID ?? "",
    domain: (process.env.NEXT_PUBLIC_COGNITO_DOMAIN ?? "").replace(/\/$/, ""),
  },
};

let loaded: Promise<RuntimeConfig> | null = null;

export function loadRuntimeConfig(): Promise<RuntimeConfig> {
  if (!loaded) {
    loaded = fetch("/config.json", { cache: "no-store" })
      .then((r): Promise<Partial<RuntimeConfig>> => (r.ok ? r.json() : Promise.resolve({})))
      .catch((): Partial<RuntimeConfig> => ({}))
      .then((remote: Partial<RuntimeConfig>) => {
        if (remote.apiUrl) config.apiUrl = remote.apiUrl.replace(/\/$/, "");
        if (remote.authMode) config.authMode = remote.authMode;
        localApiForLan();
        if (remote.cognito) config.cognito = { ...config.cognito, ...remote.cognito, domain: (remote.cognito.domain ?? config.cognito.domain).replace(/\/$/, "") };
        return config;
      });
  }
  return loaded;
}

/**
 * Teste na rede local: aberto de outro aparelho (ex.: http://192.168.1.8:3000), "localhost" apontaria
 * para o próprio celular. Troca pelo endereço que o navegador usou para abrir o app, mantendo a porta da API.
 */
function localApiForLan(): void {
  if (typeof window === "undefined") return;
  const page = window.location.hostname;
  try {
    const api = new URL(config.apiUrl);
    if ((api.hostname === "localhost" || api.hostname === "127.0.0.1") && page !== "localhost" && page !== "127.0.0.1") {
      api.hostname = page;
      config.apiUrl = api.toString().replace(/\/$/, "");
    }
  } catch {
    /* apiUrl inválida: mantém como está */
  }
}
