---
inclusion: fileMatch
fileMatchPattern: "test/**/*"
---

# AWS CDK テストの推奨事項

## テスト戦略

### テストの種類

- **ユニットテスト**: スタックとコンストラクトの構造を検証
- **スナップショットテスト**: CloudFormation テンプレートの変更を追跡
- **ファイングレインアサーション**: 特定のリソースプロパティを検証

### テストフレームワーク

- **Jest** を使用（プロジェクトで設定済み）
- `aws-cdk-lib/assertions` モジュールを使用してアサーションを記述

## ユニットテストの基本

### テストファイルの構造

```typescript
import * as cdk from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { MyStack } from "../lib/stacks/my-stack";

describe("MyStack", () => {
  let app: cdk.App;
  let stack: MyStack;
  let template: Template;

  beforeEach(() => {
    app = new cdk.App();
    stack = new MyStack(app, "TestStack");
    template = Template.fromStack(stack);
  });

  test("スタックが正しく作成される", () => {
    expect(template).toBeDefined();
  });
});
```

## スナップショットテスト

### 基本的な使用方法

```typescript
import * as cdk from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { MyStack } from "../lib/stacks/my-stack";

test("スタックのスナップショット", () => {
  const app = new cdk.App();
  const stack = new MyStack(app, "TestStack");
  const template = Template.fromStack(stack);

  // CloudFormation テンプレート全体のスナップショット
  expect(template.toJSON()).toMatchSnapshot();
});
```

### スナップショットテストの利点

- テンプレートの意図しない変更を検出
- リファクタリング時の安全性を確保
- レビュー時に変更内容を明確化

## ファイングレインアサーション

### リソースの存在確認

```typescript
import { Template, Match } from "aws-cdk-lib/assertions";

test("S3 バケットが作成される", () => {
  const app = new cdk.App();
  const stack = new MyStack(app, "TestStack");
  const template = Template.fromStack(stack);

  // リソースの存在を確認
  template.resourceCountIs("AWS::S3::Bucket", 1);
});
```

### リソースプロパティの検証

```typescript
test("S3 バケットが正しく設定される", () => {
  const app = new cdk.App();
  const stack = new MyStack(app, "TestStack");
  const template = Template.fromStack(stack);

  // 特定のプロパティを検証
  template.hasResourceProperties("AWS::S3::Bucket", {
    VersioningConfiguration: {
      Status: "Enabled",
    },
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
});
```

### Match を使用した柔軟な検証

```typescript
import { Match } from "aws-cdk-lib/assertions";

test("Lambda 関数の環境変数を検証", () => {
  const app = new cdk.App();
  const stack = new MyStack(app, "TestStack");
  const template = Template.fromStack(stack);

  template.hasResourceProperties("AWS::Lambda::Function", {
    Runtime: "nodejs20.x",
    Environment: {
      Variables: {
        BUCKET_NAME: Match.anyValue(), // 任意の値を許可
        TABLE_NAME: Match.stringLikeRegexp(".*Table.*"), // 正規表現でマッチ
      },
    },
  });
});
```

## IAM ポリシーのテスト

### ポリシーステートメントの検証

```typescript
test("Lambda に S3 読み取り権限が付与される", () => {
  const app = new cdk.App();
  const stack = new MyStack(app, "TestStack");
  const template = Template.fromStack(stack);

  template.hasResourceProperties("AWS::IAM::Policy", {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Action: ["s3:GetObject*", "s3:GetBucket*", "s3:List*"],
          Effect: "Allow",
          Resource: Match.anyValue(),
        }),
      ]),
    },
  });
});
```

## 出力値のテスト

### スタック出力の検証

```typescript
test("API エンドポイントが出力される", () => {
  const app = new cdk.App();
  const stack = new MyStack(app, "TestStack");
  const template = Template.fromStack(stack);

  template.hasOutput("ApiEndpoint", {
    Value: Match.objectLike({
      "Fn::GetAtt": Match.arrayWith([Match.stringLikeRegexp(".*Api.*")]),
    }),
  });
});
```

## テストのベストプラクティス

### 1. テストは独立させる

```typescript
// 良い例: 各テストで新しいスタックを作成
describe("MyStack", () => {
  test("テスト1", () => {
    const app = new cdk.App();
    const stack = new MyStack(app, "TestStack1");
    // テストロジック
  });

  test("テスト2", () => {
    const app = new cdk.App();
    const stack = new MyStack(app, "TestStack2");
    // テストロジック
  });
});
```

### 2. 意味のあるテスト名を付ける

```typescript
// 良い例
test("S3 バケットがバージョニング有効で作成される", () => {
  // テストロジック
});

// 避けるべき例
test("test1", () => {
  // テストロジック
});
```

### 3. 重要なプロパティのみをテストする

```typescript
// 良い例: セキュリティに関連する重要なプロパティをテスト
test("S3 バケットがパブリックアクセスをブロックする", () => {
  const app = new cdk.App();
  const stack = new MyStack(app, "TestStack");
  const template = Template.fromStack(stack);

  template.hasResourceProperties("AWS::S3::Bucket", {
    PublicAccessBlockConfiguration: {
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    },
  });
});
```

### 4. エラーケースもテストする

```typescript
test("無効なパラメータでスタック作成が失敗する", () => {
  const app = new cdk.App();

  expect(() => {
    new MyStack(app, "TestStack", {
      bucketName: "", // 無効な値
    });
  }).toThrow();
});
```

## テストカバレッジ

### 最低限テストすべき項目

- [ ] すべてのスタックが正しく作成される
- [ ] 重要なリソースが存在する
- [ ] セキュリティ設定（暗号化、アクセス制御）が正しい
- [ ] IAM 権限が適切に設定される
- [ ] 環境変数や設定値が正しく渡される
- [ ] リソース間の依存関係が正しい

## テスト実行

### コマンド

```bash
# すべてのテストを実行
npm test

# 特定のテストファイルを実行
npm test -- my-stack.test.ts

# カバレッジレポートを生成
npm test -- --coverage

# ウォッチモードで実行（開発時）
npm test -- --watch
```

## インテグレーションテスト

### 実際のデプロイをテストする場合

```typescript
import { IntegTest } from "@aws-cdk/integ-tests-alpha";

// 注意: インテグレーションテストは実際の AWS リソースを作成します
const app = new cdk.App();
const stack = new MyStack(app, "IntegTestStack");

new IntegTest(app, "MyIntegTest", {
  testCases: [stack],
});
```

### インテグレーションテストの注意点

- 実際の AWS リソースが作成されるため、コストが発生する
- テスト後はリソースを削除する
- CI/CD パイプラインでの実行を検討する
- 本番環境とは別のアカウント/リージョンで実行する

## デバッグ

### テンプレートの内容を確認

```typescript
test("デバッグ用: テンプレートを出力", () => {
  const app = new cdk.App();
  const stack = new MyStack(app, "TestStack");
  const template = Template.fromStack(stack);

  // テンプレート全体を出力
  console.log(JSON.stringify(template.toJSON(), null, 2));
});
```

### 特定のリソースを確認

```typescript
test("デバッグ用: Lambda 関数の設定を確認", () => {
  const app = new cdk.App();
  const stack = new MyStack(app, "TestStack");
  const template = Template.fromStack(stack);

  // 特定のリソースタイプをすべて取得
  const functions = template.findResources("AWS::Lambda::Function");
  console.log(JSON.stringify(functions, null, 2));
});
```
