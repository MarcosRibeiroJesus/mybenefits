import type { SourceDocument } from "@mybenefits/core";

export const USER_AGENT = "MyBenefitsBot/0.1 (+https://github.com/mybenefits; pesquisa de beneficios publicos)";
const BOT_TOKEN = "mybenefitsbot";
const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 20_000;

type FetchFn = typeof fetch;

/** Baixa páginas oficiais respeitando robots.txt. Converte HTML e PDF em texto. */
export class DocumentFetcher {
  private robotsCache = new Map<string, RobotsRules>();

  constructor(
    private fetchFn: FetchFn = fetch,
    private now: () => Date = () => new Date(),
  ) {}

  async fetchDocument(url: string): Promise<SourceDocument | null> {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return null;
    }
    if (parsed.protocol !== "https:") return null;
    if (!(await this.allowedByRobots(parsed))) return null;

    const res = await this.get(url);
    if (!res || !res.ok) return null;
    const type = res.headers.get("content-type") ?? "";
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > MAX_BYTES) return null;

    let title = parsed.hostname;
    let text: string;
    if (type.includes("pdf") || parsed.pathname.toLowerCase().endsWith(".pdf")) {
      text = await pdfToText(buf);
      title = decodeURIComponent(parsed.pathname.split("/").pop() ?? title);
    } else if (type.includes("html") || type.includes("text/plain") || type === "") {
      const html = buf.toString("utf8");
      title = extractTitle(html) ?? title;
      text = type.includes("text/plain") ? html : htmlToText(html);
    } else {
      return null;
    }
    text = text.trim();
    if (text.length < 200) return null; // página vazia ou montada só por JavaScript
    return { url: res.url || url, title, text, retrievedAt: this.now().toISOString() };
  }

  private async get(url: string): Promise<Response | null> {
    try {
      return await this.fetchFn(url, {
        headers: { "user-agent": USER_AGENT, accept: "text/html,application/pdf;q=0.9,*/*;q=0.5", "accept-language": "pt-BR,pt;q=0.9" },
        redirect: "follow",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return null;
    }
  }

  async allowedByRobots(url: URL): Promise<boolean> {
    let rules = this.robotsCache.get(url.host);
    if (!rules) {
      const res = await this.get(`${url.protocol}//${url.host}/robots.txt`);
      rules = res && res.ok ? parseRobots(await res.text()) : { allow: [], disallow: [] };
      this.robotsCache.set(url.host, rules);
    }
    return isAllowed(rules, url.pathname + url.search);
  }
}

export interface RobotsRules {
  allow: string[];
  disallow: string[];
}

/** Lê as regras do grupo do nosso robô; se não houver, as do grupo "*". */
export function parseRobots(txt: string): RobotsRules {
  const groups: { agents: string[]; allow: string[]; disallow: string[] }[] = [];
  let current: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const field = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], allow: [], disallow: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (field === "allow" && value) current.allow.push(value);
    if (field === "disallow" && value) current.disallow.push(value);
  }
  const mine = groups.find((g) => g.agents.some((a) => a !== "*" && BOT_TOKEN.includes(a)));
  const star = groups.find((g) => g.agents.includes("*"));
  const g = mine ?? star;
  return g ? { allow: g.allow, disallow: g.disallow } : { allow: [], disallow: [] };
}

export function isAllowed(rules: RobotsRules, path: string): boolean {
  const match = (pattern: string) => {
    const re = new RegExp("^" + pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
    return re.test(path);
  };
  const longest = (list: string[]) => Math.max(-1, ...list.filter(match).map((p) => p.length));
  const allow = longest(rules.allow);
  const disallow = longest(rules.disallow);
  return disallow < 0 || allow >= disallow;
}

export function extractTitle(html: string): string | null {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return m ? decodeEntities(m[1]!).replace(/\s+/g, " ").trim().slice(0, 200) || null : null;
}

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|noscript|svg|template|iframe)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\f\v\u00A0]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

function decodeEntities(s: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ordm: "º", ordf: "ª", reg: "®", copy: "©", trade: "™" };
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, code: string) => {
    if (code[0] === "#") {
      const n = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : all;
    }
    return named[code.toLowerCase()] ?? decodeNamedAccent(code) ?? all;
  });
}

/** Entidades de acentos comuns em sites brasileiros (á, ç, õ...). */
function decodeNamedAccent(code: string): string | null {
  const m = /^([a-z])(acute|grave|circ|tilde|uml|cedil)$/i.exec(code);
  if (!m) return null;
  const marks: Record<string, string> = { acute: "\u0301", grave: "\u0300", circ: "\u0302", tilde: "\u0303", uml: "\u0308", cedil: "\u0327" };
  return (m[1]! + marks[m[2]!.toLowerCase()]!).normalize("NFC");
}

export async function pdfToText(buf: Buffer): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: true });
  return Array.isArray(text) ? text.join("\n") : text;
}
