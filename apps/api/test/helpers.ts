import type { Place, PlacesProvider } from "@mybenefits/core";
import { createApp, type AppDeps } from "../src/app";
import type { Job, JobQueue } from "../src/jobs";
import { MemoryRepository } from "../src/repo/memory";
import type { HttpRequest } from "../src/http";

export class RecordingQueue implements JobQueue {
  jobs: Job[] = [];
  async enqueue(job: Job): Promise<void> {
    this.jobs.push(job);
  }
}

export const fakePlaces: PlacesProvider & { geocode: AppDeps["geocode"] } = {
  async searchChain(chain, center): Promise<Place[]> {
    if (chain === "Cinema Teste") return [{ name: "Cinema Teste Centro", address: "Rua A, 1", position: center, distanceM: 120 }];
    return [];
  },
  async geocode(query) {
    if (query.toLowerCase().includes("paulista")) return { label: "Av. Paulista, São Paulo", position: { lat: -23.5614, lng: -46.6559 } };
    return null;
  },
};

export function setup(over: Partial<AppDeps> = {}) {
  const repo = new MemoryRepository();
  const queue = new RecordingQueue();
  let t = new Date("2026-12-25T12:00:00Z");
  const deps: AppDeps = {
    repo,
    queue,
    places: fakePlaces,
    geocode: fakePlaces.geocode,
    now: () => t,
    newCardsPerUserPerDay: 3,
    reportsToHide: 3,
    demoMode: false,
    deleteIdentity: async () => {},
    ...over,
  };
  const app = createApp(deps);
  const call = (method: string, path: string, opts: { user?: string; admin?: boolean; body?: unknown } = {}) => {
    const url = new URL(path, "http://teste");
    const req: HttpRequest = {
      method,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      user: opts.user ? { userId: opts.user, email: `${opts.user}@teste.com`, isAdmin: Boolean(opts.admin) } : null,
    };
    return app.handle(req);
  };
  return { repo, queue, deps, call, setNow: (d: Date) => (t = d) };
}
