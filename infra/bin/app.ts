import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { App } from "aws-cdk-lib";
import { MyBenefitsStack } from "../lib/stack";

const app = new App();
/**
 * Valores privados (ex.: e-mail do alerta de orçamento) não ficam no repositório:
 * vêm de -c chave=valor (GitHub Actions, a partir de segredos) ou de infra/local.config.json (gitignored).
 */
const localFile = path.join(import.meta.dirname, "..", "local.config.json");
const local: Record<string, unknown> = existsSync(localFile) ? JSON.parse(readFileSync(localFile, "utf8")) : {};
const ctx = (k: string) => {
  const v = app.node.tryGetContext(k);
  return v === undefined || v === "" ? (local[k] ?? v) : v;
};

new MyBenefitsStack(app, "MyBenefits", {
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: String(ctx("region") ?? "sa-east-1") },
  claudeRegion: String(ctx("claudeRegion") ?? "sa-east-1"),
  claudeWorkspaceId: String(ctx("claudeWorkspaceId") ?? ""),
  cognitoDomainPrefix: String(ctx("cognitoDomainPrefix") ?? ""),
  budgetUsd: Number(ctx("budgetUsd") ?? 30),
  budgetEmail: String(ctx("budgetEmail") ?? ""),
  dailyAiBudgetUsd: Number(ctx("dailyAiBudgetUsd") ?? 5),
  researchModel: String(ctx("researchModel") ?? "claude-opus-5-5"),
  verifierModel: String(ctx("verifierModel") ?? "claude-haiku-5-5"),
  googleClientId: String(ctx("googleClientId") ?? ""),
  googleClientSecretName: String(ctx("googleClientSecretName") ?? ""),
});
