import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyResultV2 } from "aws-lambda";
import { createApp } from "../app";
import { loadConfig } from "../config";
import type { AuthUser } from "../http";
import { SqsQueue } from "../queue/sqs";
import { DynamoRepository } from "../repo/dynamo";
import { buildAppDeps } from "../wiring";

const cfg = loadConfig();
const repo = new DynamoRepository(cfg.tableName!, cfg.region);
const app = createApp(buildAppDeps(cfg, repo, new SqsQueue(cfg.queueUrl!, cfg.region)));

/** Converte claims do ID token do Cognito (validado pelo JWT authorizer do API Gateway). */
function userFrom(event: APIGatewayProxyEventV2WithJWTAuthorizer): AuthUser | null {
  const claims = event.requestContext.authorizer?.jwt?.claims;
  if (!claims?.sub) return null;
  const groupsRaw = claims["cognito:groups"];
  const groups = Array.isArray(groupsRaw) ? groupsRaw.map(String) : String(groupsRaw ?? "").replace(/[[\]]/g, "").split(/[ ,]+/);
  return {
    userId: String(claims.sub),
    email: String(claims.email ?? ""),
    isAdmin: groups.includes("admin"),
    username: claims["cognito:username"] ? String(claims["cognito:username"]) : undefined,
  };
}

export async function handler(event: APIGatewayProxyEventV2WithJWTAuthorizer): Promise<APIGatewayProxyResultV2> {
  const body = event.body && event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body;
  const res = await app.handle({
    method: event.requestContext.http.method,
    path: event.rawPath,
    body: body ?? undefined,
    query: Object.fromEntries(Object.entries(event.queryStringParameters ?? {}).filter((e): e is [string, string] => typeof e[1] === "string")),
    user: userFrom(event),
  });
  return {
    statusCode: res.status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    body: res.body === undefined ? "" : JSON.stringify(res.body),
  };
}
