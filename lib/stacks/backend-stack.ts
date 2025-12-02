import * as cdk from "aws-cdk-lib";
import type { Construct } from "constructs";
import { ApiConstruct } from "../constructs/api-construct";
import { DatabaseConstruct } from "../constructs/database-construct";
import { LambdaConstruct } from "../constructs/lambda-construct";

/**
 * バックエンドスタック
 *
 * 責務: すべてのコンストラクトを統合し、スタックとして管理
 *
 * 含まれるリソース:
 * - DatabaseConstruct: DynamoDB Memory Table
 * - LambdaConstruct: Lambda関数
 * - ApiConstruct: API Gateway（今後実装）
 *
 * 実装内容:
 * - データベースコンストラクトの作成
 * - Lambda関数コンストラクトの作成
 * - API Gatewayコンストラクトの作成（今後実装）
 * - スタックレベルでのタグ一括適用
 */
export class BackendStack extends cdk.Stack {
  /**
   * データベースコンストラクト
   */
  public readonly database: DatabaseConstruct;

  /**
   * Lambda関数コンストラクト
   */
  public readonly lambda: LambdaConstruct;

  /**
   * API Gatewayコンストラクト
   */
  public readonly api: ApiConstruct;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, {
      ...props,
      // 開発環境用: 削除保護を無効化 (要件 10.5)
      terminationProtection: false,
    });

    // データベースコンストラクトの作成
    this.database = new DatabaseConstruct(this, "Database");

    // Lambda関数コンストラクトの作成
    this.lambda = new LambdaConstruct(this, "Lambda", {
      memoryTable: this.database.memoryTable,
    });

    // API Gatewayコンストラクトの作成
    this.api = new ApiConstruct(this, "Api", {
      memoryFunction: this.lambda.memoryFunction,
    });

    // スタックレベルでタグを一括適用 (要件 9.1, 9.2, 9.3, 9.4)
    cdk.Tags.of(this).add("Environment", "Development");
    cdk.Tags.of(this).add("Project", "AIDiary");
    cdk.Tags.of(this).add("ManagedBy", "CDK");
  }
}
