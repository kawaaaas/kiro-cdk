import * as cdk from "aws-cdk-lib";
import * as apigatewayv2 from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import type * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import { Construct } from "constructs";

/**
 * API Gatewayコンストラクトのプロパティ
 */
export interface ApiConstructProps {
  /**
   * 日記の取得・生成・保存を行うLambda関数
   */
  readonly memoryFunction: lambda.Function;
}

/**
 * API Gatewayコンストラクト
 *
 * 責務: API Gatewayの管理
 *
 * 公開プロパティ:
 * - httpApi: HTTP API
 * - apiSecret: CloudFront→API Gateway認証用のシークレット
 *
 * 依存関係:
 * - memoryFunction: LambdaConstructから渡される
 *
 * 実装内容:
 * - HTTP APIの作成
 * - GET /memoriesエンドポイントの設定
 * - Lambda統合の設定
 * - CloudWatch Logsへのアクセスログ出力
 * - CloudFront認証用のシークレット生成
 *
 * セキュリティ:
 * - CloudFrontからのカスタムヘッダー（x-origin-verify）をLambda関数内で検証
 * - 直接API Gatewayへのアクセスを防止
 *
 * 要件: 2.1, 2.3, 2.4, 2.5, 7.4, 8.2
 */
export class ApiConstruct extends Construct {
  /**
   * HTTP API
   */
  public readonly httpApi: apigatewayv2.HttpApi;

  /**
   * CloudFront→API Gateway認証用のシークレット
   */
  public readonly apiSecret: secretsmanager.Secret;

  constructor(scope: Construct, id: string, props: ApiConstructProps) {
    super(scope, id);

    // CloudFront→API Gateway認証用のシークレットを生成 (要件 7.4)
    // セキュリティ: CloudFront経由のアクセスのみを許可するため
    // CloudFrontはこのシークレット値をカスタムヘッダー（x-origin-verify）として送信
    // Lambda関数はこのヘッダーを検証して、CloudFront経由のリクエストのみを処理
    this.apiSecret = new secretsmanager.Secret(this, "ApiSecret", {
      description:
        "Secret header value for CloudFront to API Gateway authentication",
      generateSecretString: {
        excludePunctuation: true,
        includeSpace: false,
        passwordLength: 32,
      },
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      // クロス環境で使用するため物理名を明示的に設定
      secretName: `ai-diary-api-secret-${cdk.Stack.of(this).account}`,
    });

    // Lambda関数にシークレットへの読み取り権限を付与 (要件 7.1, 7.2)
    this.apiSecret.grantRead(props.memoryFunction);

    // Lambda関数にシークレットARNを環境変数として渡す
    props.memoryFunction.addEnvironment(
      "API_SECRET_ARN",
      this.apiSecret.secretArn
    );

    // CloudWatch Logsのロググループを作成 (要件 8.2)
    const logGroup = new logs.LogGroup(this, "ApiLogGroup", {
      // ログ保持期間: 1週間
      retention: logs.RetentionDays.ONE_WEEK,
      // 開発環境用の削除ポリシー
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // Lambda統合の作成 (要件 2.4)
    const memoryIntegration = new HttpLambdaIntegration(
      "MemoryIntegration",
      props.memoryFunction
    );

    // HTTP APIの作成 (要件 2.1, 7.4)
    // セキュリティ: CloudFrontからのカスタムヘッダーをLambda関数内で検証
    // Lambda関数がx-origin-verifyヘッダーの値をSecretsManagerのシークレットと照合
    this.httpApi = new apigatewayv2.HttpApi(this, "HttpApi", {
      // API名
      apiName: "AIDiaryApi",
      // 説明
      description: "AI Diary Backend API - CloudFront origin only",
      // CORS設定は無効（CloudFrontが単一オリジンとして機能するため不要）
      corsPreflight: undefined,
    });

    // GET /memoriesエンドポイントの作成 (要件 2.3)
    this.httpApi.addRoutes({
      path: "/memories",
      methods: [apigatewayv2.HttpMethod.GET],
      integration: memoryIntegration,
    });

    // デフォルトステージの取得とアクセスログ設定 (要件 2.5, 8.2)
    const defaultStage = this.httpApi.defaultStage?.node
      .defaultChild as apigatewayv2.CfnStage;
    if (defaultStage) {
      defaultStage.accessLogSettings = {
        destinationArn: logGroup.logGroupArn,
        format: JSON.stringify({
          requestId: "$context.requestId",
          ip: "$context.identity.sourceIp",
          requestTime: "$context.requestTime",
          httpMethod: "$context.httpMethod",
          routeKey: "$context.routeKey",
          status: "$context.status",
          protocol: "$context.protocol",
          responseLength: "$context.responseLength",
          integrationErrorMessage: "$context.integrationErrorMessage",
        }),
      };
    }

    // CloudFormation出力: CloudFrontで使用するシークレットARN (要件 7.4)
    new cdk.CfnOutput(this, "ApiSecretArn", {
      value: this.apiSecret.secretArn,
      description: "Secret ARN for CloudFront custom header (x-origin-verify)",
      exportName: `${cdk.Stack.of(this).stackName}-ApiSecretArn`,
    });
  }
}
