import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { CfnOutput, Duration, RemovalPolicy, SecretValue, Stack, type StackProps } from "aws-cdk-lib";
import * as apigw from "aws-cdk-lib/aws-apigatewayv2";
import { HttpJwtAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as budgets from "aws-cdk-lib/aws-budgets";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { SqsEventSource } from "aws-cdk-lib/aws-lambda-event-sources";
import { NodejsFunction, OutputFormat } from "aws-cdk-lib/aws-lambda-nodejs";
import * as logs from "aws-cdk-lib/aws-logs";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3deploy from "aws-cdk-lib/aws-s3-deployment";
import * as sqs from "aws-cdk-lib/aws-sqs";
import type { Construct } from "constructs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");

export interface MyBenefitsProps extends StackProps {
  claudeRegion: string;
  claudeWorkspaceId: string;
  cognitoDomainPrefix: string;
  budgetUsd: number;
  budgetEmail: string;
  dailyAiBudgetUsd: number;
  researchModel: string;
  verifierModel: string;
  googleClientId: string;
  googleClientSecretName: string;
}

/**
 * Tudo serverless e cobrado por uso: nada fica ligado esperando requisição.
 * DynamoDB on-demand, Lambda, HTTP API, SQS, S3 + CloudFront, Cognito Essentials.
 */
export class MyBenefitsStack extends Stack {
  constructor(scope: Construct, id: string, props: MyBenefitsProps) {
    super(scope, id, props);

    // ---------- dados ----------
    const table = new dynamodb.TableV2(this, "Table", {
      partitionKey: { name: "PK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "SK", type: dynamodb.AttributeType.STRING },
      billing: dynamodb.Billing.onDemand(),
      timeToLiveAttribute: "ttl",
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      globalSecondaryIndexes: [
        {
          indexName: "GSI1",
          partitionKey: { name: "GSI1PK", type: dynamodb.AttributeType.STRING },
          sortKey: { name: "GSI1SK", type: dynamodb.AttributeType.STRING },
        },
      ],
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const dlq = new sqs.Queue(this, "ResearchDLQ", { retentionPeriod: Duration.days(14), enforceSSL: true });
    const queue = new sqs.Queue(this, "ResearchQueue", {
      visibilityTimeout: Duration.minutes(16),
      deadLetterQueue: { queue: dlq, maxReceiveCount: 3 },
      enforceSSL: true,
    });

    // ---------- login ----------
    const userPool = new cognito.UserPool(this, "Users", {
      featurePlan: cognito.FeaturePlan.ESSENTIALS,
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      standardAttributes: { email: { required: true, mutable: true } },
      passwordPolicy: { minLength: 10, requireDigits: true, requireLowercase: true, requireUppercase: false, requireSymbols: false },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      // Sem SMS no MVP. E-mail pelo Cognito tem limite diário baixo: trocar por SES antes de abrir o beta.
      removalPolicy: RemovalPolicy.RETAIN,
    });
    new cognito.CfnUserPoolGroup(this, "AdminGroup", { userPoolId: userPool.userPoolId, groupName: "admin", description: "Revisores de benefícios" });

    const providers: cognito.UserPoolClientIdentityProvider[] = [cognito.UserPoolClientIdentityProvider.COGNITO];
    let google: cognito.UserPoolIdentityProviderGoogle | undefined;
    if (props.googleClientId && props.googleClientSecretName) {
      google = new cognito.UserPoolIdentityProviderGoogle(this, "Google", {
        userPool,
        clientId: props.googleClientId,
        clientSecretValue: SecretValue.secretsManager(props.googleClientSecretName),
        scopes: ["openid", "email", "profile"],
        attributeMapping: { email: cognito.ProviderAttribute.GOOGLE_EMAIL },
      });
      providers.push(cognito.UserPoolClientIdentityProvider.GOOGLE);
    }

    // ---------- site ----------
    const siteBucket = new s3.Bucket(this, "Site", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // /app/ → /app/index.html (export estático do Next com trailingSlash).
    const rewrite = new cloudfront.Function(this, "IndexRewrite", {
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromInline(
        "function handler(event){var r=event.request;if(r.uri.endsWith('/')){r.uri+='index.html';}else if(!r.uri.includes('.')){r.uri+='/index.html';}return r;}",
      ),
    });

    const headers = new cloudfront.ResponseHeadersPolicy(this, "SecurityHeaders", {
      securityHeadersBehavior: {
        strictTransportSecurity: { accessControlMaxAge: Duration.days(365), includeSubdomains: true, override: true },
        contentTypeOptions: { override: true },
        frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
        referrerPolicy: { referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN, override: true },
      },
      customHeadersBehavior: {
        customHeaders: [{ header: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=()", override: true }],
      },
    });

    const distribution = new cloudfront.Distribution(this, "Cdn", {
      defaultRootObject: "index.html",
      priceClass: cloudfront.PriceClass.PRICE_CLASS_ALL,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(siteBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        responseHeadersPolicy: headers,
        functionAssociations: [{ function: rewrite, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }],
      },
      errorResponses: [{ httpStatus: 404, responseHttpStatus: 404, responsePagePath: "/404/index.html" }],
    });
    const siteUrl = `https://${distribution.distributionDomainName}`;

    const client = userPool.addClient("Web", {
      generateSecret: false,
      authFlows: { userSrp: true },
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL, cognito.OAuthScope.PROFILE],
        callbackUrls: [`${siteUrl}/auth/callback/`, "http://localhost:3000/auth/callback/"],
        logoutUrls: [`${siteUrl}/`, "http://localhost:3000/"],
      },
      supportedIdentityProviders: providers,
      idTokenValidity: Duration.hours(1),
      accessTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(30),
      preventUserExistenceErrors: true,
    });
    if (google) client.node.addDependency(google);

    const domainPrefix = props.cognitoDomainPrefix || `mybenefits-${this.account}`.slice(0, 63);
    const domain = userPool.addDomain("Domain", {
      cognitoDomain: { domainPrefix },
      managedLoginVersion: cognito.ManagedLoginVersion.NEWER_MANAGED_LOGIN,
    });
    new cognito.CfnManagedLoginBranding(this, "LoginBranding", {
      userPoolId: userPool.userPoolId,
      clientId: client.userPoolClientId,
      useCognitoProvidedValues: true,
    });

    // ---------- funções ----------
    const commonEnv = {
      APP_ENV: "prod",
      TABLE_NAME: table.tableName,
      QUEUE_URL: queue.queueUrl,
      NODE_OPTIONS: "--enable-source-maps",
    };
    const fn = (name: string, entry: string, extra: Partial<lambda.FunctionProps> & { environment?: Record<string, string> }) =>
      new NodejsFunction(this, name, {
        entry: path.join(root, "apps/api/src/lambda", entry),
        runtime: lambda.Runtime.NODEJS_22_X,
        architecture: lambda.Architecture.ARM_64,
        memorySize: 512,
        timeout: Duration.seconds(29),
        logGroup: new logs.LogGroup(this, `${name}Logs`, { retention: logs.RetentionDays.TWO_WEEKS, removalPolicy: RemovalPolicy.DESTROY }),
        bundling: {
          format: OutputFormat.ESM,
          target: "node22",
          sourceMap: true,
          mainFields: ["module", "main"],
          banner: "import { createRequire } from 'module';const require = createRequire(import.meta.url);",
        },
        depsLockFilePath: path.join(root, "package-lock.json"),
        projectRoot: root,
        ...extra,
        environment: { ...commonEnv, ...(extra.environment ?? {}) },
      });

    const apiFn = fn("ApiFn", "api.ts", {
      environment: { USER_POOL_ID: userPool.userPoolId, PLACES: "amazon", PLACES_REGION: this.region, NEW_CARDS_PER_USER_PER_DAY: "3" },
    });
    table.grantReadWriteData(apiFn);
    queue.grantSendMessages(apiFn);
    apiFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["geo-places:SearchText", "geo-places:Geocode"],
        resources: [`arn:aws:geo-places:${this.region}::provider/default`],
      }),
    );
    apiFn.addToRolePolicy(new iam.PolicyStatement({ actions: ["cognito-idp:AdminDeleteUser"], resources: [userPool.userPoolArn] }));

    const workerFn = fn("WorkerFn", "worker.ts", {
      memorySize: 1024,
      timeout: Duration.minutes(15),
      environment: {
        RESEARCH_PROVIDER: props.claudeWorkspaceId ? "aws" : "off",
        CLAUDE_AWS_REGION: props.claudeRegion,
        ANTHROPIC_AWS_WORKSPACE_ID: props.claudeWorkspaceId,
        RESEARCH_MODEL: props.researchModel,
        VERIFIER_MODEL: props.verifierModel,
        DAILY_AI_BUDGET_USD: String(props.dailyAiBudgetUsd),
      },
    });
    table.grantReadWriteData(workerFn);
    queue.grantSendMessages(workerFn);
    workerFn.addEventSource(new SqsEventSource(queue, {
        batchSize: 1,
        reportBatchItemFailures: true,
        // No máximo 2 pesquisas ao mesmo tempo: limita gasto e respeita os sites oficiais. Limite na fila, e não
        // concorrência reservada, porque contas novas têm cota baixa de Lambda e não permitem reservar.
        maxConcurrency: 2,
      }));
    if (props.claudeWorkspaceId) {
      // Claude Platform on AWS: acesso por IAM (SigV4), sem chave de API guardada.
      workerFn.addToRolePolicy(
        new iam.PolicyStatement({
          actions: ["aws-external-anthropic:CreateInference"],
          resources: [`arn:aws:aws-external-anthropic:${props.claudeRegion}:${this.account}:workspace/${props.claudeWorkspaceId}`],
        }),
      );
      // O gateway troca as credenciais IAM por um JWT para a Anthropic (outbound web identity federation).
      // https://platform.claude.com/docs/en/build-with-claude/claude-platform-on-aws#iam-policies
      workerFn.addToRolePolicy(
        new iam.PolicyStatement({ actions: ["sts:GetWebIdentityToken", "sts:TagGetWebIdentityToken"], resources: ["*"] }),
      );
    }

    const schedulerFn = fn("SchedulerFn", "scheduler.ts", { timeout: Duration.minutes(2) });
    table.grantReadWriteData(schedulerFn);
    queue.grantSendMessages(schedulerFn);
    new events.Rule(this, "DailyRefresh", {
      // 09:00 UTC = 06:00 em Brasília
      schedule: events.Schedule.cron({ minute: "0", hour: "9" }),
      targets: [new targets.LambdaFunction(schedulerFn)],
    });

    // ---------- API ----------
    const authorizer = new HttpJwtAuthorizer("Cognito", `https://cognito-idp.${this.region}.amazonaws.com/${userPool.userPoolId}`, {
      jwtAudience: [client.userPoolClientId],
    });
    const api = new apigw.HttpApi(this, "Api", {
      corsPreflight: {
        allowOrigins: [siteUrl, "http://localhost:3000"],
        allowMethods: [apigw.CorsHttpMethod.GET, apigw.CorsHttpMethod.POST, apigw.CorsHttpMethod.DELETE],
        allowHeaders: ["authorization", "content-type"],
        maxAge: Duration.hours(1),
      },
    });
    const integration = new HttpLambdaIntegration("ApiIntegration", apiFn);
    api.addRoutes({ path: "/health", methods: [apigw.HttpMethod.GET], integration });
    api.addRoutes({ path: "/catalog", methods: [apigw.HttpMethod.GET], integration });
    for (const method of [apigw.HttpMethod.GET, apigw.HttpMethod.POST, apigw.HttpMethod.DELETE]) {
      api.addRoutes({ path: "/{proxy+}", methods: [method], integration, authorizer });
    }
    const stage = api.defaultStage!.node.defaultChild as apigw.CfnStage;
    stage.defaultRouteSettings = { throttlingRateLimit: 20, throttlingBurstLimit: 40 };

    // ---------- publicação do site + config de runtime ----------
    new s3deploy.BucketDeployment(this, "DeploySite", {
      destinationBucket: siteBucket,
      distribution,
      sources: [
        s3deploy.Source.asset(path.join(root, "apps/web/out")),
        s3deploy.Source.jsonData("config.json", {
          apiUrl: api.apiEndpoint,
          authMode: "cognito",
          cognito: {
            region: this.region,
            userPoolId: userPool.userPoolId,
            clientId: client.userPoolClientId,
            domain: domain.baseUrl(),
          },
        }),
      ],
      memoryLimit: 512,
    });

    // ---------- alerta de orçamento ----------
    if (props.budgetEmail) {
      const subscribers = [{ subscriptionType: "EMAIL", address: props.budgetEmail }];
      new budgets.CfnBudget(this, "MonthlyBudget", {
        budget: { budgetType: "COST", timeUnit: "MONTHLY", budgetLimit: { amount: props.budgetUsd, unit: "USD" } },
        notificationsWithSubscribers: [
          { notification: { notificationType: "ACTUAL", comparisonOperator: "GREATER_THAN", threshold: 50, thresholdType: "PERCENTAGE" }, subscribers },
          { notification: { notificationType: "ACTUAL", comparisonOperator: "GREATER_THAN", threshold: 80, thresholdType: "PERCENTAGE" }, subscribers },
          { notification: { notificationType: "FORECASTED", comparisonOperator: "GREATER_THAN", threshold: 100, thresholdType: "PERCENTAGE" }, subscribers },
        ],
      });
    }

    new CfnOutput(this, "WebUrl", { value: siteUrl });
    new CfnOutput(this, "ApiUrl", { value: api.apiEndpoint });
    new CfnOutput(this, "UserPoolId", { value: userPool.userPoolId });
    new CfnOutput(this, "UserPoolClientId", { value: client.userPoolClientId });
    new CfnOutput(this, "CognitoDomain", { value: domain.baseUrl() });
    new CfnOutput(this, "TableName", { value: table.tableName });
    new CfnOutput(this, "DeadLetterQueue", { value: dlq.queueUrl });
  }
}
