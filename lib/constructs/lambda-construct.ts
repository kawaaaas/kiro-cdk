import * as cdk from "aws-cdk-lib";
import type * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import { Construct } from "constructs";

/**
 * Lambda関数コンストラクトのプロパティ
 */
export interface LambdaConstructProps {
  /**
   * 日記データを保存するDynamoDBテーブル
   */
  readonly memoryTable: dynamodb.Table;

  /**
   * Bedrockモデル識別子（オプション）
   * デフォルト: amazon.nova-lite-v1:0 (Amazon Nova Lite)
   * us-east-1でオンデマンド直接呼び出し可能、追加の承認不要
   */
  readonly modelId?: string;
}

/**
 * Lambda関数コンストラクト
 *
 * 責務: Lambda関数の管理
 *
 * 公開プロパティ:
 * - memoryFunction: 日記の取得・生成・保存を行うLambda関数
 *
 * 依存関係:
 * - memoryTable: DatabaseConstructから渡される
 *
 * 実装内容:
 * - Lambda関数の作成（Node.js 22.x、512MB、30秒タイムアウト）
 * - 環境変数の設定（TABLE_NAME、MODEL_ID）
 * - CloudWatch Logsの設定（1週間保持）
 * - DynamoDBとBedrockへのIAM権限付与
 *
 * 要件: 3.1, 3.2, 3.3, 3.4, 3.5, 6.5, 7.1, 7.2, 8.1, 8.3
 */
export class LambdaConstruct extends Construct {
  /**
   * 日記の取得・生成・保存を行うLambda関数
   */
  public readonly memoryFunction: lambda.Function;

  constructor(scope: Construct, id: string, props: LambdaConstructProps) {
    super(scope, id);

    // CloudWatch Logsのロググループを作成 (要件 3.5, 8.3)
    const logGroup = new logs.LogGroup(this, "MemoryFunctionLogGroup", {
      // ログ保持期間: 1週間
      retention: logs.RetentionDays.ONE_WEEK,
      // 開発環境用の削除ポリシー
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // Lambda関数の作成
    // 要件: 3.1, 3.2, 3.3, 3.4, 3.5, 8.1, 8.3
    this.memoryFunction = new lambda.Function(this, "MemoryFunction", {
      // Node.js 22.xランタイム (要件 3.1)
      runtime: lambda.Runtime.NODEJS_22_X,
      // ハンドラーコードの場所
      code: lambda.Code.fromAsset("lambda/handlers"),
      handler: "memory-handler.handler",
      // メモリ設定: 512MB
      memorySize: 512,
      // タイムアウト: 30秒 (要件 3.2)
      timeout: cdk.Duration.seconds(30),
      // 環境変数の設定 (要件 3.4)
      environment: {
        TABLE_NAME: props.memoryTable.tableName,
        MODEL_ID: props.modelId || "amazon.nova-lite-v1:0",
      },
      // CloudWatch Logsグループを明示的に指定 (要件 3.5, 8.3)
      logGroup: logGroup,
    });

    // DynamoDBへの読み書き権限を付与 (要件 3.3, 7.1)
    props.memoryTable.grantReadWriteData(this.memoryFunction);

    // Bedrock InvokeModel APIへの権限を付与 (要件 3.3, 6.5, 7.2)
    // セキュリティ: リージョンとモデルを明示的に指定して最小権限の原則に従う
    // 注意: Bedrockのモデルアクセスには、リージョンのみを指定し、アカウントIDは不要
    const region = cdk.Stack.of(this).region;
    const modelId = props.modelId || "amazon.nova-lite-v1:0";
    // モデルIDからバージョン番号を除去してワイルドカードを使用
    // 例: amazon.nova-lite-v1:0 → amazon.nova-lite-v1:*
    const modelIdPattern = modelId.replace(/:0$/, ":*");
    this.memoryFunction.addToRolePolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ["bedrock:InvokeModel"],
        resources: [
          `arn:aws:bedrock:${region}::foundation-model/${modelIdPattern}`,
        ],
      })
    );
  }
}
