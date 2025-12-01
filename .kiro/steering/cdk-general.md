# AWS CDK 全般の推奨事項

## 言語とコミュニケーション

### ドキュメントとコメント

- **すべてのドキュメント、コード内のコメント、コミットメッセージ、Spec の記述は日本語で行う**
- 複雑なロジックには日本語でコメントを記述
- なぜそのような実装をしたのか理由を明記
- TODO コメントには担当者と期限を記載

### 命名規則

- **リソースの論理 ID、クラス名、Description、タグは英語を使用**
- スタック名: `{Purpose}Stack` (例: `ApiStack`, `DatabaseStack`)
- コンストラクト名: `{Purpose}Construct` (例: `ApiConstruct`)
- リソース ID: PascalCase を使用 (例: `MyBucket`, `MyFunction`)
- 変数名: camelCase を使用 (例: `myBucket`, `myFunction`)

## コーディング規約

### Linter と Formatter

- **Biome** を使用してコードの品質を維持する
- **ESLint や Prettier は使用しない**
- コミット前に `npm run lint:fix` を実行する
- フォーマットは `npm run format` で統一する
- import 文の整理も Biome の規則に従う

### Biome 準拠のコーディングスタイル

- **インデント**: タブ（biome.json で設定済み）
- **セミコロン**: 必ず付ける
- **クォート**: ダブルクォートを使用
- **改行**: 適切な位置で改行し、可読性を保つ

### TypeScript の使用

- 厳格な型チェックを有効にする（tsconfig.json で設定済み）
- **`any` 型の使用は極力避け、適切なインターフェースを定義する**
- 非同期処理には `async/await` を使用する
- 型推論を活用し、冗長な型注釈は避ける

## CDK コンストラクトの使用方針

### L2 コンストラクトを優先する（最重要）

- **常に L2 コンストラクトを最優先で使用する**
- L2 が提供されていない場合のみ L1（Cfn\*）を使用する
- **L1 を使用する場合は、その理由をコメントに明記する**
- L2 コンストラクトは以下の利点がある:
  - デフォルトのベストプラクティス設定
  - 便利なヘルパーメソッド
  - 型安全性の向上
  - 自動的な権限管理

### 良い例

```typescript
import * as s3 from "aws-cdk-lib/aws-s3";

const bucket = new s3.Bucket(this, "MyBucket", {
  versioned: true,
  encryption: s3.BucketEncryption.S3_MANAGED,
});
```

### 避けるべき例

```typescript
import * as s3 from "aws-cdk-lib/aws-s3";

// L1を直接使用するのは避ける
const bucket = new s3.CfnBucket(this, "MyBucket", {
  versioningConfiguration: {
    status: "Enabled",
  },
});
```

## プロジェクト構造

### ディレクトリ構成

```
lib/
  ├── stacks/          # スタック定義
  ├── constructs/      # 再利用可能なコンストラクト
  └── config/          # 環境設定
bin/                   # エントリーポイント
test/                  # テストコード
```

### コード構造とモジュール化

- **コンストラクト分割**: 役割ごとにコンストラクトを分割し、スタックファイルをシンプルに保つ（詳細は cdk-constructs.md を参照）
- **スタックの責務分離**: ステートフルなリソースとステートレスなリソースは、必要に応じて Construct や Stack を分離する
- **ファイル構成**: 論理的な単位でファイルを分割する（例: `lib/constructs/` フォルダの活用）
- **再利用性**: 複数のスタックで使用するロジックはカスタムコンストラクトとして抽出
- **環境固有の値**: ハードコードせず、パラメータとして渡す
- **単一責務の原則**: 各コンストラクトは 1 つの AWS サービスまたは密接に関連するリソースグループを管理

## リソース管理（開発環境特化）

### 削除ポリシーの徹底（最重要）

- **本環境は開発用であるため、`cdk destroy` 一発ですべてのリソースがきれいに削除されることを最優先する**
- **原則**: S3 バケット、DynamoDB テーブル、LogGroup などのステートフルなリソースには、必ず **`RemovalPolicy.DESTROY`** を設定する
- **S3 の追加設定**: S3 バケットの場合は、中身が入っていても削除できるよう **`autoDeleteObjects: true`** を必ず併用する

### 削除ポリシーの設定例

```typescript
import * as s3 from "aws-cdk-lib/aws-s3";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as logs from "aws-cdk-lib/aws-logs";
import { RemovalPolicy } from "aws-cdk-lib";

// S3バケット（開発環境）
const bucket = new s3.Bucket(this, "MyBucket", {
  removalPolicy: RemovalPolicy.DESTROY,
  autoDeleteObjects: true, // 必須
});

// DynamoDBテーブル（開発環境）
const table = new dynamodb.Table(this, "MyTable", {
  partitionKey: { name: "id", type: dynamodb.AttributeType.STRING },
  removalPolicy: RemovalPolicy.DESTROY,
});

// CloudWatch Logs（開発環境）
const logGroup = new logs.LogGroup(this, "MyLogGroup", {
  removalPolicy: RemovalPolicy.DESTROY,
});
```

### タグ付け戦略

- **全リソースへのタグ付け**: 管理・コスト配分を容易にするため、作成されるスタック内の全リソースに対して、必ず共通タグを付与する
- **Stack レベルでの一括適用**: `Tags.of(this).add(...)` を使用し、一括で適用する

### 必須タグ

```typescript
import { Tags } from "aws-cdk-lib";

export class MyStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    // スタックレベルで全リソースにタグを適用
    Tags.of(this).add("Environment", "Development");
    Tags.of(this).add("Project", "KiroCDK");
    Tags.of(this).add("ManagedBy", "CDK");
  }
}
```

## デプロイメント

### 環境の分離

- 環境ごとに異なる AWS アカウントまたはリージョンを使用
- 環境変数やコンテキスト値で環境を切り替える

### CDK コマンド

- デプロイ前に必ず `cdk diff` で変更内容を確認
- 開発環境では `cdk destroy` で完全にクリーンアップできることを確認
- 本番環境へのデプロイには承認プロセスを設ける
