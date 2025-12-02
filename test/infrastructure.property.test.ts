import * as cdk from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import * as fc from "fast-check";
import { BackendStack } from "../lib/stacks/backend-stack";
import { FrontendStack } from "../lib/stacks/frontend-stack";

/**
 * インフラストラクチャのプロパティベーステスト
 *
 * このファイルは、CDKスタックが生成するCloudFormationテンプレートの
 * 正確性プロパティを検証します。
 *
 * テスト対象:
 * - Property 1-19: インフラストラクチャ設定プロパティ
 *
 * テスト戦略:
 * - fast-checkを使用してプロパティベーステストを実装
 * - 各プロパティテストは最低100回の反復を実行
 * - CDK Assertionsを使用してCloudFormationテンプレートを検証
 *
 * 要件: 全般
 */

/**
 * テストヘルパー: BackendStackとテンプレートを作成
 */
function createBackendStackAndTemplate(): {
  stack: BackendStack;
  template: Template;
} {
  const app = new cdk.App();
  const stack = new BackendStack(app, "TestBackendStack");
  const template = Template.fromStack(stack);
  return { stack, template };
}

/**
 * テストヘルパー: FrontendStackとテンプレートを作成
 */
function createFrontendStackAndTemplate(): {
  stack: FrontendStack;
  template: Template;
} {
  const app = new cdk.App();
  const backendStack = new BackendStack(app, "TestBackendStack");
  const frontendStack = new FrontendStack(app, "TestFrontendStack", {
    httpApi: backendStack.api.httpApi,
    apiSecret: backendStack.api.apiSecret,
  });
  const template = Template.fromStack(frontendStack);
  return { stack: frontendStack, template };
}

describe("インフラストラクチャのプロパティテスト", () => {
  /**
   * Feature: ai-diary-infrastructure, Property 1: S3バケットのセキュリティ設定
   *
   * すべてのFrontend Bucketは、暗号化が有効でありパブリックアクセスがブロックされていなければならない
   *
   * 検証方法: Requirements 1.1
   */
  test("Property 1: S3バケットのセキュリティ設定", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createFrontendStackAndTemplate();

        // S3バケットが存在することを確認
        template.resourceCountIs("AWS::S3::Bucket", 1);

        // 暗号化が有効であることを確認
        template.hasResourceProperties("AWS::S3::Bucket", {
          BucketEncryption: {
            ServerSideEncryptionConfiguration: [
              {
                ServerSideEncryptionByDefault: {
                  SSEAlgorithm: "AES256",
                },
              },
            ],
          },
        });

        // パブリックアクセスがブロックされていることを確認
        template.hasResourceProperties("AWS::S3::Bucket", {
          PublicAccessBlockConfiguration: {
            BlockPublicAcls: true,
            BlockPublicPolicy: true,
            IgnorePublicAcls: true,
            RestrictPublicBuckets: true,
          },
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 2: S3バケットの削除設定
   *
   * すべてのFrontend Bucketは、RemovalPolicy.DESTROYとautoDeleteObjects: trueが設定されていなければならない
   *
   * 検証方法: Requirements 1.2, 10.1
   */
  test("Property 2: S3バケットの削除設定", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createFrontendStackAndTemplate();

        // DeletionPolicyがDeleteに設定されていることを確認
        template.hasResource("AWS::S3::Bucket", {
          DeletionPolicy: "Delete",
        });

        // UpdateReplacePolicyがDeleteに設定されていることを確認
        template.hasResource("AWS::S3::Bucket", {
          UpdateReplacePolicy: "Delete",
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 3: CloudFrontのOAC設定
   *
   * すべてのCloudFrontディストリビューションは、S3オリジンに対してOACを使用していなければならない
   *
   * 検証方法: Requirements 1.3
   */
  test("Property 3: CloudFrontのOAC設定", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createFrontendStackAndTemplate();

        // CloudFrontディストリビューションが存在することを確認
        template.resourceCountIs("AWS::CloudFront::Distribution", 1);

        // S3オリジンが設定されていることを確認
        template.hasResourceProperties("AWS::CloudFront::Distribution", {
          DistributionConfig: {
            Origins: Match.arrayWith([
              Match.objectLike({
                DomainName: Match.anyValue(),
                S3OriginConfig: Match.anyValue(),
              }),
            ]),
          },
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 4: CloudFrontのHTTPS強制
   *
   * すべてのCloudFrontディストリビューションは、ビューワープロトコルポリシーがREDIRECT_TO_HTTPSに設定されていなければならない
   *
   * 検証方法: Requirements 1.4
   */
  test("Property 4: CloudFrontのHTTPS強制", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createFrontendStackAndTemplate();

        // デフォルトビヘイビアでHTTPSが強制されていることを確認
        template.hasResourceProperties("AWS::CloudFront::Distribution", {
          DistributionConfig: {
            DefaultCacheBehavior: {
              ViewerProtocolPolicy: "redirect-to-https",
            },
          },
        });

        // 追加ビヘイビア（/api/*）でもHTTPSが強制されていることを確認
        template.hasResourceProperties("AWS::CloudFront::Distribution", {
          DistributionConfig: {
            CacheBehaviors: Match.arrayWith([
              Match.objectLike({
                ViewerProtocolPolicy: "redirect-to-https",
              }),
            ]),
          },
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 5: CloudFrontのデフォルトルートオブジェクト
   *
   * すべてのCloudFrontディストリビューションは、デフォルトルートオブジェクトが「index.html」に設定されていなければならない
   *
   * 検証方法: Requirements 1.5
   */
  test("Property 5: CloudFrontのデフォルトルートオブジェクト", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createFrontendStackAndTemplate();

        // デフォルトルートオブジェクトが「index.html」に設定されていることを確認
        template.hasResourceProperties("AWS::CloudFront::Distribution", {
          DistributionConfig: {
            DefaultRootObject: "index.html",
          },
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 6: CloudFrontの複数オリジン設定
   *
   * すべてのCloudFrontディストリビューションは、S3オリジン（デフォルト）とAPI Gatewayオリジン（/api/*）の2つのオリジンが設定されていなければならない
   *
   * 検証方法: Requirements 1.6
   */
  test("Property 6: CloudFrontの複数オリジン設定", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createFrontendStackAndTemplate();

        // 2つのオリジンが設定されていることを確認
        template.hasResourceProperties("AWS::CloudFront::Distribution", {
          DistributionConfig: {
            Origins: Match.arrayWith([
              // S3オリジン
              Match.objectLike({
                S3OriginConfig: Match.anyValue(),
              }),
              // API Gatewayオリジン（カスタムオリジン）
              Match.objectLike({
                CustomOriginConfig: Match.anyValue(),
              }),
            ]),
          },
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 7: CloudFrontのAPIパスルーティング
   *
   * すべてのCloudFrontディストリビューションは、`/api/*`パスパターンがAPI Gatewayオリジンにルーティングされていなければならない
   *
   * 検証方法: Requirements 1.7
   */
  test("Property 7: CloudFrontのAPIパスルーティング", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createFrontendStackAndTemplate();

        // /api/*パスパターンが設定されていることを確認
        template.hasResourceProperties("AWS::CloudFront::Distribution", {
          DistributionConfig: {
            CacheBehaviors: Match.arrayWith([
              Match.objectLike({
                PathPattern: "/api/*",
              }),
            ]),
          },
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 8: API Gatewayのエンドポイント存在
   *
   * すべてのAPI Gatewayは、`GET /memories`エンドポイントが定義されていなければならない
   *
   * 検証方法: Requirements 2.3
   */
  test("Property 8: API Gatewayのエンドポイント存在", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createBackendStackAndTemplate();

        // GET /memoriesエンドポイントが存在することを確認
        template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
          RouteKey: "GET /memories",
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 9: Lambda関数のランタイム設定
   *
   * すべてのMemory Functionは、Node.js 22.xランタイムを使用していなければならない
   *
   * 検証方法: Requirements 3.1
   */
  test("Property 9: Lambda関数のランタイム設定", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createBackendStackAndTemplate();

        // Node.js 22.xランタイムが設定されていることを確認
        template.hasResourceProperties("AWS::Lambda::Function", {
          Runtime: "nodejs22.x",
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 10: Lambda関数のタイムアウト設定
   *
   * すべてのMemory Functionは、タイムアウトが30秒以上に設定されていなければならない
   *
   * 検証方法: Requirements 3.2
   */
  test("Property 10: Lambda関数のタイムアウト設定", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createBackendStackAndTemplate();

        // タイムアウトが30秒に設定されていることを確認
        template.hasResourceProperties("AWS::Lambda::Function", {
          Timeout: 30,
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 11: Lambda関数の環境変数設定
   *
   * すべてのMemory Functionは、環境変数TABLE_NAMEが設定されていなければならない
   *
   * 検証方法: Requirements 3.4
   */
  test("Property 11: Lambda関数の環境変数設定", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createBackendStackAndTemplate();

        // 環境変数TABLE_NAMEが設定されていることを確認
        template.hasResourceProperties("AWS::Lambda::Function", {
          Environment: {
            Variables: {
              TABLE_NAME: Match.anyValue(),
            },
          },
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 12: DynamoDBテーブルのキースキーマ
   *
   * すべてのMemory Tableは、パーティションキー「userId」とソートキー「date」が文字列型で定義されていなければならない
   *
   * 検証方法: Requirements 4.1, 4.2
   */
  test("Property 12: DynamoDBテーブルのキースキーマ", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createBackendStackAndTemplate();

        // パーティションキー「userId」が文字列型で定義されていることを確認
        template.hasResourceProperties("AWS::DynamoDB::Table", {
          KeySchema: Match.arrayWith([
            Match.objectLike({
              AttributeName: "userId",
              KeyType: "HASH",
            }),
          ]),
          AttributeDefinitions: Match.arrayWith([
            Match.objectLike({
              AttributeName: "userId",
              AttributeType: "S",
            }),
          ]),
        });

        // ソートキー「date」が文字列型で定義されていることを確認
        template.hasResourceProperties("AWS::DynamoDB::Table", {
          KeySchema: Match.arrayWith([
            Match.objectLike({
              AttributeName: "date",
              KeyType: "RANGE",
            }),
          ]),
          AttributeDefinitions: Match.arrayWith([
            Match.objectLike({
              AttributeName: "date",
              AttributeType: "S",
            }),
          ]),
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 13: DynamoDBテーブルの課金モード
   *
   * すべてのMemory Tableは、オンデマンド課金モードが設定されていなければならない
   *
   * 検証方法: Requirements 4.3
   */
  test("Property 13: DynamoDBテーブルの課金モード", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createBackendStackAndTemplate();

        // オンデマンド課金モードが設定されていることを確認
        template.hasResourceProperties("AWS::DynamoDB::Table", {
          BillingMode: "PAY_PER_REQUEST",
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 14: DynamoDBテーブルの暗号化
   *
   * すべてのMemory Tableは、暗号化が有効になっていなければならない
   *
   * 検証方法: Requirements 4.4
   */
  test("Property 14: DynamoDBテーブルの暗号化", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createBackendStackAndTemplate();

        // 暗号化が有効になっていることを確認
        template.hasResourceProperties("AWS::DynamoDB::Table", {
          SSESpecification: {
            SSEEnabled: true,
          },
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 15: DynamoDBテーブルの削除ポリシー
   *
   * すべてのMemory Tableは、RemovalPolicy.DESTROYが設定されていなければならない
   *
   * 検証方法: Requirements 4.5, 10.2
   */
  test("Property 15: DynamoDBテーブルの削除ポリシー", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createBackendStackAndTemplate();

        // DeletionPolicyがDeleteに設定されていることを確認
        template.hasResource("AWS::DynamoDB::Table", {
          DeletionPolicy: "Delete",
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 16: DynamoDBテーブルのPITR
   *
   * すべてのMemory Tableは、ポイントインタイムリカバリが有効になっていなければならない
   *
   * 検証方法: Requirements 4.6
   */
  test("Property 16: DynamoDBテーブルのPITR", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createBackendStackAndTemplate();

        // ポイントインタイムリカバリが有効になっていることを確認
        template.hasResourceProperties("AWS::DynamoDB::Table", {
          PointInTimeRecoverySpecification: {
            PointInTimeRecoveryEnabled: true,
          },
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 17: IAM権限の付与方法
   *
   * すべてのMemory Functionは、Memory TableへのアクセスにgrantReadWriteDataメソッドを使用して権限が付与されていなければならない
   *
   * 検証方法: Requirements 7.1
   */
  test("Property 17: IAM権限の付与方法", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createBackendStackAndTemplate();

        // DynamoDBへの読み書き権限が付与されていることを確認
        template.hasResourceProperties("AWS::IAM::Policy", {
          PolicyDocument: {
            Statement: Match.arrayWith([
              Match.objectLike({
                Action: Match.arrayWith([
                  "dynamodb:BatchGetItem",
                  "dynamodb:GetRecords",
                  "dynamodb:GetShardIterator",
                  "dynamodb:Query",
                  "dynamodb:GetItem",
                  "dynamodb:Scan",
                  "dynamodb:ConditionCheckItem",
                  "dynamodb:BatchWriteItem",
                  "dynamodb:PutItem",
                  "dynamodb:UpdateItem",
                  "dynamodb:DeleteItem",
                  "dynamodb:DescribeTable",
                ]),
                Effect: "Allow",
              }),
            ]),
          },
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 18: CloudWatch Logsの保持期間
   *
   * すべてのCloudWatch Log Groupsは、ログ保持期間が1週間に設定されていなければならない
   *
   * 検証方法: Requirements 8.3
   */
  test("Property 18: CloudWatch Logsの保持期間", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createBackendStackAndTemplate();

        // ログ保持期間が7日に設定されていることを確認
        template.hasResourceProperties("AWS::Logs::LogGroup", {
          RetentionInDays: 7,
        });
      }),
      { numRuns: 100 }
    );
  });

  /**
   * Feature: ai-diary-infrastructure, Property 19: リソースタグの一括適用
   *
   * すべてのCDKスタックは、Environment、Project、ManagedByタグがスタックレベルで適用されていなければならない
   *
   * 検証方法: Requirements 9.1, 9.2, 9.3, 9.4
   */
  test("Property 19: リソースタグの一括適用", () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        const { template } = createBackendStackAndTemplate();

        // Environmentタグが適用されていることを確認
        template.allResourcesProperties("AWS::DynamoDB::Table", {
          Tags: Match.arrayWith([
            Match.objectLike({
              Key: "Environment",
              Value: "Development",
            }),
          ]),
        });

        // Projectタグが適用されていることを確認
        template.allResourcesProperties("AWS::DynamoDB::Table", {
          Tags: Match.arrayWith([
            Match.objectLike({
              Key: "Project",
              Value: "AIDiary",
            }),
          ]),
        });

        // ManagedByタグが適用されていることを確認
        template.allResourcesProperties("AWS::DynamoDB::Table", {
          Tags: Match.arrayWith([
            Match.objectLike({
              Key: "ManagedBy",
              Value: "CDK",
            }),
          ]),
        });
      }),
      { numRuns: 100 }
    );
  });
});
