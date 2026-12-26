import { AdminDeleteUserCommand, CognitoIdentityProviderClient } from "@aws-sdk/client-cognito-identity-provider";
import type { PlacesProvider, LatLng } from "@mybenefits/core";
import type { AppDeps } from "./app";
import { MODEL_PRICES, WEB_SEARCH_USD_PER_1000, type Config } from "./config";
import { demoGeocode, demoPlaces, offResearch } from "./demo";
import type { JobQueue } from "./jobs";
import { AmazonLocationPlaces } from "./places/amazon";
import { ClaudeResearchClient, createClaudeClient, type UsageEntry } from "./research/claude";
import { DocumentFetcher, pdfToText } from "./research/fetcher";
import type { Repository } from "./repo/repository";
import { spendKey, type ResearchClient, type WorkerDeps } from "./worker-core";

export function buildPlaces(cfg: Config): { places: PlacesProvider; geocode: (q: string) => Promise<{ label: string; position: LatLng } | null> } {
  if (cfg.places === "amazon") {
    const amazon = new AmazonLocationPlaces(cfg.placesRegion);
    return { places: amazon, geocode: (q) => amazon.geocode(q) };
  }
  return { places: demoPlaces, geocode: demoGeocode };
}

export function buildAppDeps(cfg: Config, repo: Repository, queue: JobQueue): AppDeps {
  const cognito = cfg.userPoolId ? new CognitoIdentityProviderClient({ region: cfg.region }) : null;
  return {
    repo,
    queue,
    ...buildPlaces(cfg),
    now: () => new Date(),
    newCardsPerUserPerDay: cfg.newCardsPerUserPerDay,
    reportsToHide: 3,
    demoMode: cfg.demoMode,
    pdfToText,
    deleteIdentity: async (username) => {
      if (cognito && cfg.userPoolId) await cognito.send(new AdminDeleteUserCommand({ UserPoolId: cfg.userPoolId, Username: username }));
    },
  };
}

export function buildWorkerDeps(cfg: Config, repo: Repository, queue: JobQueue, onUsage?: (e: UsageEntry) => void): WorkerDeps {
  const fetcher = new DocumentFetcher();
  const fetchDocument = (url: string) => fetcher.fetchDocument(url);
  let research: ResearchClient = offResearch;
  if (cfg.researchProvider !== "off") {
    const client = createClaudeClient({
      provider: cfg.researchProvider,
      awsRegion: cfg.claudeAwsRegion,
      workspaceId: cfg.workspaceId,
      researchModel: cfg.researchModel,
      verifierModel: cfg.verifierModel,
      prices: MODEL_PRICES,
      webSearchUsdPer1000: WEB_SEARCH_USD_PER_1000,
    });
    research = new ClaudeResearchClient(
      client,
      {
        provider: cfg.researchProvider,
        researchModel: cfg.researchModel,
        verifierModel: cfg.verifierModel,
        prices: MODEL_PRICES,
        webSearchUsdPer1000: WEB_SEARCH_USD_PER_1000,
      },
      fetchDocument,
      async (cents) => {
        await repo.incrementCounter(spendKey(new Date()), cents, 3 * 86_400);
      },
      onUsage,
    );
  }
  return { repo, queue, research, fetchDocument, now: () => new Date(), dailyBudgetUsd: cfg.dailyBudgetUsd };
}
