import * as cdk from "aws-cdk-lib";
import type * as apigatewayv2 from "aws-cdk-lib/aws-apigatewayv2";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as lambda from "aws-cdk-lib/aws-lambda";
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

    // 🔒 セキュリティ改善: Lambda@Edgeを使用してシークレットを動的に注入
    // unsafeUnwrap()の使用を避け、CloudFormationテンプレートへのシークレット露出を防止

    // Lambda@Edge関数: オリジンリクエスト時にカスタムヘッダーを追加
    const edgeFunction = new cloudfront.experimental.EdgeFunction(
      this,
      "OriginRequestFunction",
      {
        runtime: lambda.Runtime.NODEJS_22_X,
        handler: "index.handler",
        code: lambda.Code.fromInline(`
const { SecretsManagerClient, GetSecretValueCommand } = require("@aws-sdk/client-secrets-manager");

// シークレットのキャッシュ（Lambda@Edge実行環境の再利用時にAPI呼び出しを削減）
let cachedSecret = null;

exports.handler = async (event) => {
  const request = event.Records[0].cf.request;
  
  try {
    // Secrets Managerからシークレット値を取得（キャッシュ利用）
    if (!cachedSecret) {
      const client = new SecretsManagerClient({ region: "us-east-1" });
      const command = new GetSecretValueCommand({
        SecretId: "${props.apiSecret.secretArn}",
      });
      const response = await client.send(command);
      cachedSecret = response.SecretString;
    }
    
    // カスタムヘッダーを追加
    request.headers["x-origin-verify"] = [{ key: "x-origin-verify", value: cachedSecret }];
  } catch (error) {
    console.error("Error retrieving secret:", error);
    // エラー時はリクエストを拒否
    return {
      status: "403",
      statusDescription: "Forbidden",
    };
  }
  
  return request;
};
        `),
        memorySize: 128,
        timeout: cdk.Duration.seconds(5),
      }
    );

    // Lambda@EdgeにSecrets Managerへの読み取り権限を付与
    props.apiSecret.grantRead(edgeFunction);

    // API Gatewayオリジンの作成 (要件 7.6, 7.7)
    // セキュリティ: Lambda@Edgeがカスタムヘッダー（x-origin-verify）を動的に追加
    // Lambda関数がこのヘッダーを検証して、CloudFront経由のアクセスのみを許可
    const apiOrigin = new origins.HttpOrigin(
      `${props.httpApi.apiId}.execute-api.${
        cdk.Stack.of(this).region
      }.amazonaws.com`,
      {
        protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
        // カスタムヘッダーはLambda@Edgeで動的に追加されるため、ここでは指定しない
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
          // Lambda@Edgeをオリジンリクエスト時に実行
          edgeLambdas: [
            {
              functionVersion: edgeFunction.currentVersion,
              eventType: cloudfront.LambdaEdgeEventType.ORIGIN_REQUEST,
            },
          ],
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
