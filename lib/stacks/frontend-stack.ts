import * as cdk from "aws-cdk-lib";
import type * as apigatewayv2 from "aws-cdk-lib/aws-apigatewayv2";
import type * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import type { Construct } from "constructs";
import { CdnConstruct } from "../constructs/cdn-construct";
import { StorageConstruct } from "../constructs/storage-construct";

/**
 * フロントエンドスタックのプロパティ
 */
export interface FrontendStackProps extends cdk.StackProps {
  /**
   * バックエンドAPI (HTTP API)
   */
  readonly httpApi: apigatewayv2.HttpApi;

  /**
   * CloudFront→API Gateway認証用のシークレット
   */
  readonly apiSecret: secretsmanager.Secret;
}

/**
 * フロントエンドスタック
 *
 * 責務: フロントエンド関連のコンストラクトを統合し、スタックとして管理
 *
 * 含まれるリソース:
 * - StorageConstruct: S3 Frontend Bucket
 * - CdnConstruct: CloudFront Distribution
 *
 * 実装内容:
 * - ストレージコンストラクトの作成
 * - CDNコンストラクトの作成
 * - スタックレベルでのタグ一括適用
 *
 * 依存関係:
 * - BackendStackからhttpApiとapiSecretを受け取る
 */
export class FrontendStack extends cdk.Stack {
  /**
   * ストレージコンストラクト
   */
  public readonly storage: StorageConstruct;

  /**
   * CDNコンストラクト
   */
  public readonly cdn: CdnConstruct;

  constructor(scope: Construct, id: string, props: FrontendStackProps) {
    super(scope, id, {
      ...props,
      // 開発環境用: 削除保護を無効化 (要件 10.5)
      terminationProtection: false,
    });

    // ストレージコンストラクトの作成
    this.storage = new StorageConstruct(this, "Storage");

    // CDNコンストラクトの作成
    this.cdn = new CdnConstruct(this, "Cdn", {
      frontendBucket: this.storage.frontendBucket,
      httpApi: props.httpApi,
      apiSecret: props.apiSecret,
    });

    // スタックレベルでタグを一括適用 (要件 9.1, 9.2, 9.3, 9.4)
    cdk.Tags.of(this).add("Environment", "Development");
    cdk.Tags.of(this).add("Project", "AIDiary");
    cdk.Tags.of(this).add("ManagedBy", "CDK");
  }
}
