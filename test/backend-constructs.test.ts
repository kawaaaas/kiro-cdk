import * as cdk from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { ApiConstruct } from "../lib/constructs/api-construct";
import { DatabaseConstruct } from "../lib/constructs/database-construct";
import { LambdaConstruct } from "../lib/constructs/lambda-construct";
import { BackendStack } from "../lib/stacks/backend-stack";

/**
 * DatabaseConstructのユニットテスト
 *
 * テスト対象:
 * - DynamoDBテーブルの作成
 * - パーティションキーとソートキーの設定
 * - オンデマンド課金モードの設定
 * - 暗号化の有効化
 * - ポイントインタイムリカバリの有効化
 * - 削除ポリシーの設定
 *
 * 要件: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 10.2
 */
describe("DatabaseConstruct", () => {
  let app: cdk.App;
  let stack: cdk.Stack;
  let construct: DatabaseConstruct;
  let template: Template;

  beforeEach(() => {
    app = new cdk.App();
    stack = new cdk.Stack(app, "TestStack");
    construct = new DatabaseConstruct(stack, "TestDatabase");
    template = Template.fromStack(stack);
  });

  test("DynamoDBテーブルが作成される", () => {
    // DynamoDBテーブルが1つ作成されることを確認
    template.resourceCountIs("AWS::DynamoDB::Table", 1);
  });

  test("パーティションキーが正しく設定される (要件 4.1)", () => {
    // パーティションキー「userId」が文字列型で設定されることを確認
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
  });

  test("ソートキーが正しく設定される (要件 4.2)", () => {
    // ソートキー「date」が文字列型で設定されることを確認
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
  });

  test("オンデマンド課金モードが設定される (要件 4.3)", () => {
    // BillingModeがPAY_PER_REQUESTに設定されることを確認
    template.hasResourceProperties("AWS::DynamoDB::Table", {
      BillingMode: "PAY_PER_REQUEST",
    });
  });

  test("暗号化が有効化される (要件 4.4)", () => {
    // SSESpecificationが設定されることを確認
    template.hasResourceProperties("AWS::DynamoDB::Table", {
      SSESpecification: {
        SSEEnabled: true,
      },
    });
  });

  test("ポイントインタイムリカバリが有効化される (要件 4.6)", () => {
    // PointInTimeRecoverySpecificationが有効化されることを確認
    template.hasResourceProperties("AWS::DynamoDB::Table", {
      PointInTimeRecoverySpecification: {
        PointInTimeRecoveryEnabled: true,
      },
    });
  });

  test("削除ポリシーがDESTROYに設定される (要件 4.5, 10.2)", () => {
    // DeletionPolicyがDeleteに設定されることを確認
    template.hasResource("AWS::DynamoDB::Table", {
      DeletionPolicy: "Delete",
    });
  });

  test("memoryTableプロパティが公開される", () => {
    // memoryTableプロパティが存在し、DynamoDB Tableであることを確認
    expect(construct.memoryTable).toBeDefined();
    expect(construct.memoryTable.tableName).toBeDefined();
  });
});

/**
 * LambdaConstructのユニットテスト
 *
 * テスト対象:
 * - Lambda関数の作成
 * - Node.js 22.xランタイムの設定
 * - タイムアウトの設定
 * - 環境変数の設定
 * - CloudWatch Logsの設定
 * - DynamoDBへの権限付与
 * - Bedrockへの権限付与
 *
 * 要件: 3.1, 3.2, 3.3, 3.4, 3.5, 6.5, 7.1, 7.2, 8.1, 8.3
 */
describe("LambdaConstruct", () => {
  let app: cdk.App;
  let stack: cdk.Stack;
  let database: DatabaseConstruct;
  let construct: LambdaConstruct;
  let template: Template;

  beforeEach(() => {
    app = new cdk.App();
    stack = new cdk.Stack(app, "TestStack");
    database = new DatabaseConstruct(stack, "TestDatabase");
    construct = new LambdaConstruct(stack, "TestLambda", {
      memoryTable: database.memoryTable,
    });
    template = Template.fromStack(stack);
  });

  test("Lambda関数が作成される", () => {
    // Lambda関数が1つ作成されることを確認
    template.resourceCountIs("AWS::Lambda::Function", 1);
  });

  test("Node.js 22.xランタイムが設定される (要件 3.1)", () => {
    // Runtimeがnodejs22.xに設定されることを確認
    template.hasResourceProperties("AWS::Lambda::Function", {
      Runtime: "nodejs22.x",
    });
  });

  test("タイムアウトが30秒に設定される (要件 3.2)", () => {
    // Timeoutが30秒に設定されることを確認
    template.hasResourceProperties("AWS::Lambda::Function", {
      Timeout: 30,
    });
  });

  test("メモリが512MBに設定される", () => {
    // MemorySizeが512MBに設定されることを確認
    template.hasResourceProperties("AWS::Lambda::Function", {
      MemorySize: 512,
    });
  });

  test("環境変数TABLE_NAMEが設定される (要件 3.4)", () => {
    // 環境変数TABLE_NAMEが設定されることを確認
    template.hasResourceProperties("AWS::Lambda::Function", {
      Environment: {
        Variables: {
          TABLE_NAME: Match.anyValue(),
        },
      },
    });
  });

  test("環境変数MODEL_IDが設定される (要件 3.4)", () => {
    // 環境変数MODEL_IDがデフォルト値で設定されることを確認
    template.hasResourceProperties("AWS::Lambda::Function", {
      Environment: {
        Variables: {
          MODEL_ID: "anthropic.claude-haiku-4-5-20251001-v1:0",
        },
      },
    });
  });

  test("カスタムMODEL_IDが設定される", () => {
    // カスタムMODEL_IDを指定した場合のテスト
    const customApp = new cdk.App();
    const customStack = new cdk.Stack(customApp, "CustomStack");
    const customDatabase = new DatabaseConstruct(customStack, "CustomDatabase");
    new LambdaConstruct(customStack, "CustomLambda", {
      memoryTable: customDatabase.memoryTable,
      modelId: "custom-model-id",
    });
    const customTemplate = Template.fromStack(customStack);

    customTemplate.hasResourceProperties("AWS::Lambda::Function", {
      Environment: {
        Variables: {
          MODEL_ID: "custom-model-id",
        },
      },
    });
  });

  test("CloudWatch Logsグループが作成される (要件 3.5, 8.3)", () => {
    // CloudWatch Logsグループが1つ作成されることを確認
    template.resourceCountIs("AWS::Logs::LogGroup", 1);
  });

  test("CloudWatch Logsの保持期間が1週間に設定される (要件 8.3)", () => {
    // RetentionInDaysが7日に設定されることを確認
    template.hasResourceProperties("AWS::Logs::LogGroup", {
      RetentionInDays: 7,
    });
  });

  test("CloudWatch Logsの削除ポリシーがDESTROYに設定される", () => {
    // DeletionPolicyがDeleteに設定されることを確認
    template.hasResource("AWS::Logs::LogGroup", {
      DeletionPolicy: "Delete",
    });
  });

  test("DynamoDBへの読み書き権限が付与される (要件 3.3, 7.1)", () => {
    // IAMロールにDynamoDBへの権限が付与されることを確認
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
            Resource: Match.anyValue(),
          }),
        ]),
      },
    });
  });

  test("Bedrock InvokeModel APIへの権限が付与される (要件 3.3, 6.5, 7.2)", () => {
    // IAMロールにBedrockへの権限が付与されることを確認
    template.hasResourceProperties("AWS::IAM::Policy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: "bedrock:InvokeModel",
            Effect: "Allow",
            Resource: Match.anyValue(),
          }),
        ]),
      },
    });
  });

  test("memoryFunctionプロパティが公開される", () => {
    // memoryFunctionプロパティが存在し、Lambda Functionであることを確認
    expect(construct.memoryFunction).toBeDefined();
    expect(construct.memoryFunction.functionName).toBeDefined();
  });
});

/**
 * ApiConstructのユニットテスト
 *
 * テスト対象:
 * - HTTP APIの作成
 * - GET /memoriesエンドポイントの設定
 * - Lambda統合の設定
 * - CloudWatch Logsへのアクセスログ出力
 * - CloudFront認証用のシークレット生成
 * - Lambda関数へのシークレット読み取り権限付与
 *
 * 要件: 2.1, 2.3, 2.4, 2.5, 7.4, 8.2
 */
describe("ApiConstruct", () => {
  let app: cdk.App;
  let stack: cdk.Stack;
  let database: DatabaseConstruct;
  let lambda: LambdaConstruct;
  let construct: ApiConstruct;
  let template: Template;

  beforeEach(() => {
    app = new cdk.App();
    stack = new cdk.Stack(app, "TestStack");
    database = new DatabaseConstruct(stack, "TestDatabase");
    lambda = new LambdaConstruct(stack, "TestLambda", {
      memoryTable: database.memoryTable,
    });
    construct = new ApiConstruct(stack, "TestApi", {
      memoryFunction: lambda.memoryFunction,
    });
    template = Template.fromStack(stack);
  });

  test("HTTP APIが作成される (要件 2.1)", () => {
    // HTTP APIが1つ作成されることを確認
    template.resourceCountIs("AWS::ApiGatewayV2::Api", 1);
  });

  test("HTTP APIの名前が設定される", () => {
    // API名が「AIDiaryApi」に設定されることを確認
    template.hasResourceProperties("AWS::ApiGatewayV2::Api", {
      Name: "AIDiaryApi",
    });
  });

  test("HTTP APIのプロトコルタイプがHTTPに設定される", () => {
    // ProtocolTypeがHTTPに設定されることを確認
    template.hasResourceProperties("AWS::ApiGatewayV2::Api", {
      ProtocolType: "HTTP",
    });
  });

  test("GET /memoriesエンドポイントが作成される (要件 2.3)", () => {
    // Routeが作成されることを確認
    template.resourceCountIs("AWS::ApiGatewayV2::Route", 1);

    // RouteKeyが「GET /memories」に設定されることを確認
    template.hasResourceProperties("AWS::ApiGatewayV2::Route", {
      RouteKey: "GET /memories",
    });
  });

  test("Lambda統合が作成される (要件 2.4)", () => {
    // Integrationが作成されることを確認
    template.resourceCountIs("AWS::ApiGatewayV2::Integration", 1);

    // IntegrationTypeがAWS_PROXYに設定されることを確認
    template.hasResourceProperties("AWS::ApiGatewayV2::Integration", {
      IntegrationType: "AWS_PROXY",
    });
  });

  test("CloudWatch Logsグループが作成される (要件 8.2)", () => {
    // CloudWatch Logsグループが作成されることを確認（Lambda用とAPI用で2つ）
    template.resourceCountIs("AWS::Logs::LogGroup", 2);
  });

  test("CloudWatch Logsの保持期間が1週間に設定される (要件 8.3)", () => {
    // RetentionInDaysが7日に設定されることを確認
    template.hasResourceProperties("AWS::Logs::LogGroup", {
      RetentionInDays: 7,
    });
  });

  test("Secrets Managerシークレットが作成される (要件 7.4)", () => {
    // Secrets Managerシークレットが1つ作成されることを確認
    template.resourceCountIs("AWS::SecretsManager::Secret", 1);
  });

  test("シークレットの説明が設定される", () => {
    // シークレットの説明が設定されることを確認
    template.hasResourceProperties("AWS::SecretsManager::Secret", {
      Description:
        "Secret header value for CloudFront to API Gateway authentication",
    });
  });

  test("シークレットの生成設定が正しい", () => {
    // シークレットの生成設定が正しいことを確認
    template.hasResourceProperties("AWS::SecretsManager::Secret", {
      GenerateSecretString: {
        ExcludePunctuation: true,
        IncludeSpace: false,
        PasswordLength: 32,
      },
    });
  });

  test("Lambda関数にシークレット読み取り権限が付与される (要件 7.1, 7.2)", () => {
    // IAMロールにSecrets Managerへの権限が付与されることを確認
    template.hasResourceProperties("AWS::IAM::Policy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith([
              "secretsmanager:GetSecretValue",
              "secretsmanager:DescribeSecret",
            ]),
            Effect: "Allow",
            Resource: Match.anyValue(),
          }),
        ]),
      },
    });
  });

  test("Lambda関数にAPI_SECRET_ARN環境変数が設定される", () => {
    // 環境変数API_SECRET_ARNが設定されることを確認
    template.hasResourceProperties("AWS::Lambda::Function", {
      Environment: {
        Variables: {
          API_SECRET_ARN: Match.anyValue(),
        },
      },
    });
  });

  test("CloudFormation出力が作成される", () => {
    // CloudFormation出力が作成されることを確認
    template.hasOutput("*", {
      Description: "Secret ARN for CloudFront custom header (x-origin-verify)",
    });
  });

  test("httpApiプロパティが公開される", () => {
    // httpApiプロパティが存在し、HttpApiであることを確認
    expect(construct.httpApi).toBeDefined();
    expect(construct.httpApi.apiId).toBeDefined();
  });

  test("apiSecretプロパティが公開される", () => {
    // apiSecretプロパティが存在し、Secretであることを確認
    expect(construct.apiSecret).toBeDefined();
    expect(construct.apiSecret.secretArn).toBeDefined();
  });
});

/**
 * BackendStackの統合テスト
 *
 * テスト対象:
 * - すべてのコンストラクトの統合
 * - DynamoDB、Lambda、API Gatewayの作成
 * - リソース間の依存関係
 * - タグの一括適用
 *
 * 要件: 全般
 */
describe("BackendStack", () => {
  let app: cdk.App;
  let stack: BackendStack;
  let template: Template;

  beforeEach(() => {
    app = new cdk.App();
    stack = new BackendStack(app, "TestBackendStack");
    template = Template.fromStack(stack);
  });

  test("すべてのリソースが正しく統合される", () => {
    // DynamoDB、Lambda、API Gatewayが存在することを確認
    template.resourceCountIs("AWS::DynamoDB::Table", 1);
    template.resourceCountIs("AWS::Lambda::Function", 1);
    template.resourceCountIs("AWS::ApiGatewayV2::Api", 1);
  });

  test("DynamoDBテーブルが作成される", () => {
    // DynamoDBテーブルが正しく設定されることを確認
    template.hasResourceProperties("AWS::DynamoDB::Table", {
      KeySchema: Match.arrayWith([
        Match.objectLike({
          AttributeName: "userId",
          KeyType: "HASH",
        }),
        Match.objectLike({
          AttributeName: "date",
          KeyType: "RANGE",
        }),
      ]),
    });
  });

  test("Lambda関数が作成される", () => {
    // Lambda関数が正しく設定されることを確認
    template.hasResourceProperties("AWS::Lambda::Function", {
      Runtime: "nodejs22.x",
      Timeout: 30,
      MemorySize: 512,
    });
  });

  test("API Gatewayが作成される", () => {
    // API Gatewayが正しく設定されることを確認
    template.hasResourceProperties("AWS::ApiGatewayV2::Api", {
      Name: "AIDiaryApi",
      ProtocolType: "HTTP",
    });
  });

  test("Lambda関数にDynamoDBへの権限が付与される", () => {
    // IAMロールにDynamoDBへの権限が付与されることを確認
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
  });

  test("Lambda関数にBedrockへの権限が付与される", () => {
    // IAMロールにBedrockへの権限が付与されることを確認
    template.hasResourceProperties("AWS::IAM::Policy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: "bedrock:InvokeModel",
            Effect: "Allow",
          }),
        ]),
      },
    });
  });

  test("Lambda関数にSecrets Managerへの権限が付与される", () => {
    // IAMロールにSecrets Managerへの権限が付与されることを確認
    template.hasResourceProperties("AWS::IAM::Policy", {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.arrayWith([
              "secretsmanager:GetSecretValue",
              "secretsmanager:DescribeSecret",
            ]),
            Effect: "Allow",
          }),
        ]),
      },
    });
  });

  test("Environmentタグが適用される (要件 9.1)", () => {
    // Environmentタグが適用されることを確認
    template.allResourcesProperties("AWS::DynamoDB::Table", {
      Tags: Match.arrayWith([
        Match.objectLike({
          Key: "Environment",
          Value: "Development",
        }),
      ]),
    });
  });

  test("Projectタグが適用される (要件 9.2)", () => {
    // Projectタグが適用されることを確認
    template.allResourcesProperties("AWS::DynamoDB::Table", {
      Tags: Match.arrayWith([
        Match.objectLike({
          Key: "Project",
          Value: "AIDiary",
        }),
      ]),
    });
  });

  test("ManagedByタグが適用される (要件 9.3)", () => {
    // ManagedByタグが適用されることを確認
    template.allResourcesProperties("AWS::DynamoDB::Table", {
      Tags: Match.arrayWith([
        Match.objectLike({
          Key: "ManagedBy",
          Value: "CDK",
        }),
      ]),
    });
  });

  test("databaseプロパティが公開される", () => {
    // databaseプロパティが存在することを確認
    expect(stack.database).toBeDefined();
    expect(stack.database.memoryTable).toBeDefined();
  });

  test("lambdaプロパティが公開される", () => {
    // lambdaプロパティが存在することを確認
    expect(stack.lambda).toBeDefined();
    expect(stack.lambda.memoryFunction).toBeDefined();
  });

  test("apiプロパティが公開される", () => {
    // apiプロパティが存在することを確認
    expect(stack.api).toBeDefined();
    expect(stack.api.httpApi).toBeDefined();
    expect(stack.api.apiSecret).toBeDefined();
  });

  test("削除保護が無効化される (要件 10.5)", () => {
    // terminationProtectionがfalseに設定されることを確認
    expect(stack.terminationProtection).toBe(false);
  });
});
