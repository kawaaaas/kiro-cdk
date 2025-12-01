import * as cdk from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import type { Construct } from "constructs";

/**
 * バックエンドスタック
 * DynamoDB、Lambda、API Gatewayを含む
 */
export class BackendStack extends cdk.Stack {
  public readonly memoryTable: dynamodb.Table;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // DynamoDB Memory Table の作成
    // 要件: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 10.2
    this.memoryTable = new dynamodb.Table(this, "MemoryTable", {
      // パーティションキー: userId (要件 4.1)
      partitionKey: {
        name: "userId",
        type: dynamodb.AttributeType.STRING,
      },
      // ソートキー: date (要件 4.2)
      sortKey: {
        name: "date",
        type: dynamodb.AttributeType.STRING,
      },
      // オンデマンド課金モード (要件 4.3)
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      // 暗号化を有効化 (要件 4.4)
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      // ポイントインタイムリカバリを有効化 (要件 4.6)
      pointInTimeRecovery: true,
      // 開発環境用の削除ポリシー (要件 4.5, 10.2)
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // スタックレベルでタグを一括適用 (要件 9.1, 9.2, 9.3, 9.4)
    cdk.Tags.of(this).add("Environment", "Development");
    cdk.Tags.of(this).add("Project", "AIDiary");
    cdk.Tags.of(this).add("ManagedBy", "CDK");
  }
}
