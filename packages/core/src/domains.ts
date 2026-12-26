export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** Subdomínios com conteúdo escrito por usuários (fóruns, comunidades): não são fonte oficial. */
const USER_CONTENT_LABELS = new Set(["comunidade", "community", "forum", "foruns", "forums", "grupos"]);

/** URL https cujo host é um domínio da lista ou subdomínio dele (exceto fóruns e comunidades). */
export function isOfficialUrl(url: string, allowlist: readonly string[]): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase();
  if (host.split(".").some((label) => USER_CONTENT_LABELS.has(label))) return false;
  return allowlist.some((d) => {
    const domain = d.toLowerCase();
    return host === domain || host.endsWith(`.${domain}`);
  });
}

/** Remove fragmento e barra final para comparar URLs. */
export function canonicalUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    const s = u.toString();
    return s.endsWith("/") ? s.slice(0, -1) : s;
  } catch {
    return url;
  }
}
