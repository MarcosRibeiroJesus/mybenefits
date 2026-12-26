import { loadConfig } from "../config";
import { SqsQueue } from "../queue/sqs";
import { DynamoRepository } from "../repo/dynamo";
import { runDailySchedule } from "../worker-core";

const cfg = loadConfig();
const repo = new DynamoRepository(cfg.tableName!, cfg.region);
const queue = new SqsQueue(cfg.queueUrl!, cfg.region);

/** EventBridge Scheduler, 1x por dia: revalida camadas vencidas e retoma pesquisas paradas por orçamento. */
export async function handler(): Promise<{ layers: number; cards: number }> {
  const r = await runDailySchedule({ repo, queue, now: () => new Date() });
  console.log(JSON.stringify({ level: "info", event: "daily_schedule", ...r }));
  return r;
}
