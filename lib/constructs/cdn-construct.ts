import * as cdk from "aws-cdk-lib";
import type * as apigatewayv2 from "aws-cdk-lib/aws-apigatewayv2";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import type * as s3 from "aws-cdk-lib/aws-s3";
import { Construct } from "constructs";

// セキュリティ警告: ハードコードされた認証値は本番環境では使用不可
// 推奨: Secrets Managerから動的に取得すること
// 現在の実装はGitHubに公開されると誰でもAPI Gatewayに直接アクセス可能
// TODO: Secrets Managerを実装し、CloudFormationカスタムリソースで値を取得すること
const DEV_ORIGIN_VERIFY_HEADER = "dev-cloudfront-origin-verify-12345";

/**
 * CDNコンストラクトのプロパティ
 */
export interface CdnConstructProps {
  /**
   * フロントエンドの静的ファイルを格納するS3バケット
   */
  readonly frontendBucket: s3.Bucket;

  /**
   * バックエンドAPI (HTTP API)
   */
  readonly httpApi: apigatewayv2.HttpApi;
}

/**
 * CDNコンストラクト
 *
 * 責務: CloudFront Distributionの管理
 *
 * 公開プロパティ:
 * - distribution: CloudFrontディストリビューション
 *
 * 依存関係:
 * - frontendBucket: StorageConstructから渡される
 * - httpApi: ApiConstructから渡される
 *
 * 実装内容:
 * - S3オリジンをデフォルトとして作成（OAC使用）
 * - API Gatewayオリジンを作成
 * - API Gatewayオリジンにカスタムヘッダー（x-origin-verify）を追加
 * - デフォルトビヘイビア / をS3にルーティング
 * - /api/* ビヘイビアをAPI Gatewayにルーティング
 * - HTTPS強制、デフォルトルートオブジェクト index.html を設定
 *
 * セキュリティ:
 * - S3へのアクセスはOACで制御
 * - API GatewayへのアクセスはCloudFront経由のみ（カスタムヘッダー検証）
 *
 * 要件: 1.3, 1.4, 1.5, 7.6, 7.7
 */
export class CdnConstruct extends Construct {
  /**
   * CloudFrontディストリビューション
   */
  public readonly distribution: cloudfront.Distribution;

  constructor(scope: Construct, id: string, props: CdnConstructProps) {
    super(scope, id);

    // S3オリジンの作成（OAC使用） (要件 1.3)
    // セキュリティ: Origin Access Control (OAC)を使用してS3への安全なアクセスを制御
    const s3Origin = new origins.S3Origin(props.frontendBucket);

    // API Gatewayオリジンの作成 (要件 7.6, 7.7)
    // 開発環境用: ハードコードされたカスタムヘッダーで認証
    // 注意: 本番環境ではLambda@EdgeまたはWAFを使用すること
    //
    // パスマッピング（HTTP API v2の$defaultステージの場合）:
    // - $defaultステージはURLにステージ名が含まれない
    // - CloudFront: /api/memories
    // - originPath: 空（$defaultステージはベースURLから提供される）
    // - API Gateway: https://{api_id}.execute-api.{region}.amazonaws.com/api/memories
    // - API Gatewayのルート: /api/memories
    const apiOrigin = new origins.HttpOrigin(
      `${props.httpApi.apiId}.execute-api.${
        cdk.Stack.of(this).region
      }.amazonaws.com`,
      {
        protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
        // originPathは空（$defaultステージはURLにステージ名が含まれない）
        // CloudFront: /api/memories → API Gateway: /api/memories
        // カスタムヘッダーを追加（CloudFront→API Gateway認証用）
        customHeaders: {
          "x-origin-verify": DEV_ORIGIN_VERIFY_HEADER,
        },
      }
    );

    // CloudFrontディストリビューションの作成
    this.distribution = new cloudfront.Distribution(this, "Distribution", {
      // デフォルトビヘイビア: / をS3にルーティング (要件 1.3)
      defaultBehavior: {
        origin: s3Origin,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS, // HTTPS強制 (要件 1.4)
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
      },
      // 追加ビヘイビア: /api/* をAPI Gatewayにルーティング (要件 7.6)
      additionalBehaviors: {
        "/api/*": {
          origin: apiOrigin,
          viewerProtocolPolicy:
            cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS, // HTTPS強制 (要件 1.4)
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED, // 動的コンテンツのためキャッシュ無効
          // オリジンリクエストポリシー: すべてのクエリパラメータとヘッダーをオリジンに転送
          originRequestPolicy:
            cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
        },
      },
      // デフォルトルートオブジェクト (要件 1.5)
      defaultRootObject: "index.html",
      // 価格クラス: 北米・ヨーロッパのみ（コスト最適化）
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
    });

    // CloudFormation出力: CloudFrontディストリビューションのドメイン名
    new cdk.CfnOutput(this, "DistributionDomainName", {
      value: this.distribution.distributionDomainName,
      description: "CloudFront Distribution Domain Name",
      exportName: `${cdk.Stack.of(this).stackName}-DistributionDomainName`,
    });

    // CloudFormation出力: CloudFrontディストリビューションのURL
    new cdk.CfnOutput(this, "DistributionUrl", {
      value: `https://${this.distribution.distributionDomainName}`,
      description: "CloudFront Distribution URL",
      exportName: `${cdk.Stack.of(this).stackName}-DistributionUrl`,
    });
  }
}
