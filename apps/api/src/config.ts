export interface Config {
  env: "local" | "prod";
  region: string;
  tableName?: string;
  queueUrl?: string;
  userPoolId?: string;
  researchProvider: "aws" | "anthropic" | "off";
  claudeAwsRegion: string;
  workspaceId?: string;
  researchModel: string;
  verifierModel: string;
  dailyBudgetUsd: number;
  places: "amazon" | "demo";
  placesRegion: string;
  demoMode: boolean;
  adminEmails: string[];
  newCardsPerUserPerDay: number;
}

const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const region = env.AWS_REGION ?? "sa-east-1";
  return {
    env: env.APP_ENV === "prod" ? "prod" : "local",
    region,
    tableName: env.TABLE_NAME,
    queueUrl: env.QUEUE_URL,
    userPoolId: env.USER_POOL_ID,
    researchProvider: (["aws", "anthropic"].includes(env.RESEARCH_PROVIDER ?? "") ? env.RESEARCH_PROVIDER : "off") as Config["researchProvider"],
    claudeAwsRegion: env.CLAUDE_AWS_REGION ?? region,
    workspaceId: env.ANTHROPIC_AWS_WORKSPACE_ID,
    researchModel: env.RESEARCH_MODEL ?? "claude-opus-5-5",
    verifierModel: env.VERIFIER_MODEL ?? "claude-haiku-5-5",
    dailyBudgetUsd: num(env.DAILY_AI_BUDGET_USD, 5),
    places: env.PLACES === "amazon" ? "amazon" : "demo",
    placesRegion: env.PLACES_REGION ?? region,
    demoMode: env.DEMO_MODE === "1",
    adminEmails: (env.ADMIN_EMAILS ?? "admin@local.test").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
    newCardsPerUserPerDay: num(env.NEW_CARDS_PER_USER_PER_DAY, 3),
  };
}

/**
 * Preço por milhão de tokens (US$), usado só para o teto diário de gasto.
 * Fonte: página oficial de preços da Anthropic, consultada em 2026-12-25.
 * Claude Platform on AWS cobra pela AWS Marketplace; confira o preço lá antes de produção.
 */
/** Preços oficiais por milhão de tokens: https://platform.claude.com/docs/en/about-claude/pricing */
export const MODEL_PRICES: Record<string, { input: number; output: number; longContext?: { aboveInputTokens: number; input: number; output: number } }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-sonnet-5-6": { input: 2, output: 10 },
  // Haiku 5.5: US$ 0,10/0,50 até 100 mil tokens de entrada; acima disso US$ 0,50/2,50.
  "claude-haiku-5-5": { input: 0.1, output: 0.5, longContext: { aboveInputTokens: 100_000, input: 0.5, output: 2.5 } },
};
export const WEB_SEARCH_USD_PER_1000 = 10;
