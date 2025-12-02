import * as cdk from "aws-cdk-lib";
import * as s3 from "aws-cdk-lib/aws-s3";
import { Construct } from "constructs";

/**
 * ストレージコンストラクト
 *
 * 責務: S3 Frontend Bucketの管理
 *
 * 公開プロパティ:
 * - frontendBucket: フロントエンドの静的ファイルを格納するS3バケット
 *
 * 実装内容:
 * - S3バケットの作成
 * - 暗号化の有効化
 * - パブリックアクセスブロックの設定
 * - 開発環境用の削除ポリシー設定
 *
 * 要件: 1.1, 1.2, 10.1
 */
export class StorageConstruct extends Construct {
  /**
   * フロントエンドの静的ファイルを格納するS3バケット
   */
  public readonly frontendBucket: s3.Bucket;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    // S3 Frontend Bucketの作成
    // 要件: 1.1, 1.2, 10.1
    this.frontendBucket = new s3.Bucket(this, "FrontendBucket", {
      // 暗号化を有効化 (要件 1.1)
      encryption: s3.BucketEncryption.S3_MANAGED,
      // パブリックアクセスをブロック (要件 1.1)
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      // 開発環境用の削除ポリシー (要件 1.2, 10.1)
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      // バケット内のオブジェクトも自動削除 (要件 1.2, 10.1)
      autoDeleteObjects: true,
    });
  }
}
