import type { SQSBatchResponse, SQSEvent } from "aws-lambda";
import { loadConfig } from "../config";
import type { Job } from "../jobs";
import { SqsQueue } from "../queue/sqs";
import { DynamoRepository } from "../repo/dynamo";
import { buildWorkerDeps } from "../wiring";
import { runJob } from "../worker-core";

const cfg = loadConfig();
const repo = new DynamoRepository(cfg.tableName!, cfg.region);
const deps = buildWorkerDeps(cfg, repo, new SqsQueue(cfg.queueUrl!, cfg.region));

/** Consome a fila de pesquisa. Falhas voltam para a fila e, após 3 tentativas, vão para a DLQ. */
export async function handler(event: SQSEvent): Promise<SQSBatchResponse> {
  const failures: { itemIdentifier: string }[] = [];
  for (const record of event.Records) {
    try {
      await runJob(JSON.parse(record.body) as Job, deps);
    } catch (e) {
      console.error(JSON.stringify({ level: "error", event: "job_failed", message: e instanceof Error ? e.message : String(e) }));
      failures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures: failures };
}
