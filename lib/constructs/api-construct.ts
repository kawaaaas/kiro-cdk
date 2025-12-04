import * as cdk from "aws-cdk-lib";
import * as apigatewayv2 from "aws-cdk-lib/aws-apigatewayv2";
import { HttpLambdaIntegration } from "aws-cdk-lib/aws-apigatewayv2-integrations";
import type * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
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
 *
 * 依存関係:
 * - memoryFunction: LambdaConstructから渡される
 *
 * 実装内容:
 * - HTTP APIの作成
 * - GET /memoriesエンドポイントの設定
 * - Lambda統合の設定
 * - CloudWatch Logsへのアクセスログ出力
 *
 * セキュリティ:
 * - CloudFrontからのカスタムヘッダー（x-origin-verify）をLambda関数内で検証
 * - 直接API Gatewayへのアクセスを防止（開発環境用ハードコード値）
 *
 * 要件: 2.1, 2.3, 2.4, 2.5, 7.4, 8.2
 */
export class ApiConstruct extends Construct {
  /**
   * HTTP API
   */
  public readonly httpApi: apigatewayv2.HttpApi;

  constructor(scope: Construct, id: string, props: ApiConstructProps) {
    super(scope, id);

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
    // Lambda関数がx-origin-verifyヘッダーの値をハードコード値と照合（開発環境用）
    this.httpApi = new apigatewayv2.HttpApi(this, "HttpApi", {
      // API名
      apiName: "AIDiaryApi",
      // 説明
      description: "AI Diary Backend API - CloudFront origin only",
      // CORS設定は無効（CloudFrontが単一オリジンとして機能するため不要）
      corsPreflight: undefined,
    });

    // GET /api/memoriesエンドポイントの作成 (要件 2.3)
    // CloudFrontから /api/memories でアクセスされ、originPathで /$default が追加される
    // 最終的に /$default/api/memories となるため、API Gatewayのルートも /api/memories にする
    this.httpApi.addRoutes({
      path: "/api/memories",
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
  }
}
