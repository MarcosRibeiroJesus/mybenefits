import { createServer, type IncomingMessage } from "node:http";
import { slugify } from "@mybenefits/core";
import { createApp } from "../app";
import { loadConfig } from "../config";
import { seedDemo } from "../demo";
import type { AuthUser } from "../http";
import type { Job } from "../jobs";
import { InProcessQueue } from "../queue/sqs";
import { MemoryRepository } from "../repo/memory";
import { buildAppDeps, buildWorkerDeps } from "../wiring";
import { runJob } from "../worker-core";

/**
 * API local para desenvolvimento: banco em memória, fila no mesmo processo,
 * login simulado ("Bearer dev:<email>") e dados de demonstração.
 */
if (process.env.APP_ENV === "prod") throw new Error("O servidor local (login simulado) não pode rodar com APP_ENV=prod.");
const cfg = { ...loadConfig(), demoMode: process.env.DEMO_MODE !== "0" };
const PORT = Number(process.env.PORT ?? 4000);
const ORIGIN = process.env.WEB_ORIGIN ?? "http://localhost:3000";

const repo = new MemoryRepository();
let workerDeps: ReturnType<typeof buildWorkerDeps>;
const queue = new InProcessQueue((job: Job) => runJob(job, workerDeps));
workerDeps = buildWorkerDeps(cfg, repo, queue);
const app = createApp(buildAppDeps(cfg, repo, queue));

if (cfg.demoMode) await seedDemo(repo, new Date());

/** Servidor só de desenvolvimento: aceita o app aberto em localhost ou num IP da rede local (192.168.x, 10.x, 172.16-31.x). */
const LAN_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}):\d{2,5}$/;
function allowedOrigin(origin: string | undefined): string {
  return origin && (origin === ORIGIN || LAN_ORIGIN.test(origin)) ? origin : ORIGIN;
}

function devUser(req: IncomingMessage): AuthUser | null {
  const m = /^Bearer dev:(.+)$/.exec(req.headers.authorization ?? "");
  if (!m) return null;
  const email = decodeURIComponent(m[1]!).trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) return null;
  return { userId: `dev-${slugify(email)}`, email, isAdmin: cfg.adminEmails.includes(email) };
}

createServer(async (req, res) => {
  res.setHeader("access-control-allow-origin", allowedOrigin(req.headers.origin));
  res.setHeader("vary", "origin");
  res.setHeader("access-control-allow-headers", "authorization, content-type");
  res.setHeader("access-control-allow-methods", "GET, POST, DELETE, OPTIONS");
  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  const out = await app.handle({
    method: req.method ?? "GET",
    path: url.pathname,
    query: Object.fromEntries(url.searchParams),
    body: chunks.length ? Buffer.concat(chunks).toString("utf8") : undefined,
    user: devUser(req),
  });
  res.writeHead(out.status, { "content-type": "application/json; charset=utf-8" });
  res.end(out.body === undefined ? "" : JSON.stringify(out.body));
}).listen(PORT, () => {
  console.log(`API local em http://localhost:${PORT}`);
  console.log(`  pesquisa com IA: ${cfg.researchProvider}${cfg.researchProvider === "off" ? " (cartões reais ficam como 'falhou')" : ` (${cfg.researchModel})`}`);
  console.log(`  lugares: ${cfg.places} | demonstração: ${cfg.demoMode ? "ligada" : "desligada"} | admins: ${cfg.adminEmails.join(", ")}`);
});
