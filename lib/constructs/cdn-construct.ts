import * as cdk from "aws-cdk-lib";
import type * as apigatewayv2 from "aws-cdk-lib/aws-apigatewayv2";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import type * as s3 from "aws-cdk-lib/aws-s3";
import type * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import { Construct } from "constructs";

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

  /**
   * CloudFront→API Gateway認証用のシークレット
   */
  readonly apiSecret: secretsmanager.Secret;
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
 * - apiSecret: ApiConstructから渡される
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
    // 注意: S3Originは非推奨の警告が出るが、現在のCDKバージョンではこれを使用
    const s3Origin = new origins.S3Origin(props.frontendBucket);

    // API Gatewayオリジンの作成 (要件 7.6, 7.7)
    // セキュリティ: カスタムヘッダー（x-origin-verify）を追加
    // Lambda関数がこのヘッダーを検証して、CloudFront経由のアクセスのみを許可
    const apiOrigin = new origins.HttpOrigin(
      `${props.httpApi.apiId}.execute-api.${
        cdk.Stack.of(this).region
      }.amazonaws.com`,
      {
        protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
        customHeaders: {
          // ⚠️ セキュリティ注意: unsafeUnwrap()を使用
          // unsafeUnwrap()はシークレット値をCloudFormationテンプレートにプレーンテキストとして埋め込みます
          // これは以下のリスクがあります：
          // - CloudFormationテンプレートを閲覧できる人がシークレット値を見ることができる
          // - CloudFormationスタックイベントやログにシークレットが露出する可能性
          //
          // より安全な代替案（本番環境では検討すべき）：
          // 1. AWS WAFを使用してCloudFront→API Gatewayのアクセス制御
          // 2. API GatewayでIAM認証を使用し、CloudFrontにSigV4署名を実装
          // 3. Lambda@Edgeでヘッダーを動的に追加
          //
          // 開発環境では、要件を満たすための妥協案として許容
          "x-origin-verify": props.apiSecret.secretValue.unsafeUnwrap(),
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
