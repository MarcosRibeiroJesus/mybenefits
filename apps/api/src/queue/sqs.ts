import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";
import type { Job, JobQueue } from "../jobs";

export class SqsQueue implements JobQueue {
  private client: SQSClient;
  constructor(
    private url: string,
    region: string,
  ) {
    this.client = new SQSClient({ region });
  }
  async enqueue(job: Job): Promise<void> {
    await this.client.send(new SendMessageCommand({ QueueUrl: this.url, MessageBody: JSON.stringify(job) }));
  }
}

/** Fila local: roda o job no mesmo processo, em segundo plano. */
export class InProcessQueue implements JobQueue {
  constructor(private run: (job: Job) => Promise<void>) {}
  async enqueue(job: Job): Promise<void> {
    setImmediate(() => {
      this.run(job).catch((e) => console.error("job falhou:", e instanceof Error ? e.message : e));
    });
  }
}
