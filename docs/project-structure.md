# プロジェクト構造

## 概要

このプロジェクトは、CDK のベストプラクティスに従って、役割ごとにコンストラクトを分割した構造になっています。

## ディレクトリ構造

```
.
├── bin/
│   └── kiro-cdk.ts              # CDKアプリケーションのエントリーポイント
├── lib/
│   ├── stacks/                  # スタック定義
│   │   └── backend-stack.ts     # バックエンドスタック
│   └── constructs/              # 再利用可能なコンストラクト
│       ├── database-construct.ts # データベースコンストラクト
│       ├── lambda-construct.ts   # Lambda関数コンストラクト
│       └── api-construct.ts      # API Gatewayコンストラクト
├── test/                        # テストコード
│   └── *.test.ts
└── docs/                        # ドキュメント
    └── project-structure.md
```

## コンストラクトの役割

### DatabaseConstruct

**責務**: DynamoDB Memory Table の管理

**公開プロパティ**:

- `memoryTable: dynamodb.Table` - 日記データを保存する DynamoDB テーブル

**設定内容**:

- パーティションキー: `userId` (String)
- ソートキー: `date` (String)
- オンデマンド課金モード
- AWS マネージド暗号化
- ポイントインタイムリカバリ有効
- RemovalPolicy.DESTROY（開発環境用）

### LambdaConstruct（実装予定）

**責務**: Lambda 関数の管理

**公開プロパティ**:

- `memoryFunction: lambda.Function` - 日記の取得・生成・保存を行う Lambda 関数

**依存関係**:

- `memoryTable` - DatabaseConstruct から渡される

**設定内容**:

- Node.js 22.x ランタイム
- 512MB メモリ
- 30 秒 タイムアウト
- 環境変数: TABLE_NAME, MODEL_ID
- CloudWatch Logs（1 週間保持）

### ApiConstruct（実装予定）

**責務**: API Gateway の管理

**公開プロパティ**:

- `httpApi: apigateway.HttpApi` - HTTP API

**依存関係**:

- `memoryFunction` - LambdaConstruct から渡される

**設定内容**:

- HTTP API
- GET /memories エンドポイント
- CloudWatch Logs へのアクセスログ出力

### BackendStack

**責務**: すべてのコンストラクトを統合し、スタックとして管理

**構成**:

1. DatabaseConstruct のインスタンス化
2. LambdaConstruct のインスタンス化（DatabaseConstruct に依存）
3. ApiConstruct のインスタンス化（LambdaConstruct に依存）
4. スタックレベルでのタグ一括適用

**タグ**:

- `Environment`: Development
- `Project`: AIDiary
- `ManagedBy`: CDK

## 設計の利点

### 1. 関心の分離

各コンストラクトは単一の責務を持ち、独立して管理できます。

### 2. 再利用性

コンストラクトは他のスタックでも再利用可能です。

### 3. テスト容易性

各コンストラクトを個別にテストできます。

### 4. 可読性

スタックファイルがシンプルになり、全体の構造が把握しやすくなります。

### 5. 保守性

変更が必要な場合、該当するコンストラクトのみを修正すればよいです。

## 依存関係の流れ

```
BackendStack
  ├── DatabaseConstruct
  │     └── memoryTable
  ├── LambdaConstruct
  │     ├── 依存: memoryTable
  │     └── memoryFunction
  └── ApiConstruct
        ├── 依存: memoryFunction
        └── httpApi
```

## 今後の拡張

### FrontendStack（予定）

```
lib/
├── stacks/
│   ├── backend-stack.ts
│   └── frontend-stack.ts        # 新規追加
└── constructs/
    ├── storage-construct.ts     # S3バケット管理
    └── cdn-construct.ts         # CloudFront管理
```

### 環境別設定

```
lib/
├── config/
│   ├── development.ts
│   ├── staging.ts
│   └── production.ts
```

## ベストプラクティス

### 1. L2 コンストラクトの使用

常に L2 コンストラクト（`aws-cdk-lib/aws-*`）を優先的に使用します。

### 2. grant メソッドの活用

IAM 権限は`grant*`メソッドを使用して付与します。

```typescript
// 良い例
memoryTable.grantReadWriteData(memoryFunction);

// 避けるべき例
// 手動でIAMポリシーを作成
```

### 3. 型安全性

TypeScript の型システムを活用し、コンパイル時にエラーを検出します。

### 4. プロパティインターフェース

コンストラクトのプロパティは専用のインターフェースで定義します。

```typescript
export interface LambdaConstructProps {
  readonly memoryTable: dynamodb.Table;
}
```

### 5. 公開プロパティ

他のコンストラクトから参照する必要があるリソースは`public readonly`で公開します。

```typescript
export class DatabaseConstruct extends Construct {
  public readonly memoryTable: dynamodb.Table;
}
```
