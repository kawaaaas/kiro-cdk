---
inclusion: always
---

# AWS CDK コンストラクト設計ガイドライン

## コンストラクト分割の原則

### 単一責務の原則

- **各コンストラクトは単一の責務を持つ**
- 1 つのコンストラクトは 1 つの AWS サービスまたは密接に関連するリソースグループを管理
- スタックファイルは巨大にせず、コンストラクトの統合のみを担当

### コンストラクトの種類

#### 1. リソースコンストラクト

単一の AWS リソースまたは密接に関連するリソースグループを管理

**例**:

- `DatabaseConstruct`: DynamoDB テーブル
- `LambdaConstruct`: Lambda 関数と関連する CloudWatch Logs
- `ApiConstruct`: API Gateway と統合設定

#### 2. パターンコンストラクト

複数のリソースを組み合わせた一般的なパターンを実装

**例**:

- `ApiLambdaConstruct`: API Gateway + Lambda の統合パターン
- `S3CloudFrontConstruct`: S3 + CloudFront の静的サイトホスティング

#### 3. スタック

コンストラクトを統合し、デプロイ可能な単位として管理

**例**:

- `BackendStack`: バックエンドリソースの統合
- `FrontendStack`: フロントエンドリソースの統合

## コンストラクトの設計パターン

### プロパティインターフェース

コンストラクトのプロパティは専用のインターフェースで定義する

```typescript
export interface LambdaConstructProps {
  readonly memoryTable: dynamodb.Table;
  readonly modelId?: string;
}

export class LambdaConstruct extends Construct {
  constructor(scope: Construct, id: string, props: LambdaConstructProps) {
    super(scope, id);
    // 実装
  }
}
```

### 公開プロパティ

他のコンストラクトから参照する必要があるリソースは `public readonly` で公開

```typescript
export class DatabaseConstruct extends Construct {
  public readonly memoryTable: dynamodb.Table;

  constructor(scope: Construct, id: string) {
    super(scope, id);
    this.memoryTable = new dynamodb.Table(this, "MemoryTable", {
      // 設定
    });
  }
}
```

### 依存関係の注入

コンストラクト間の依存関係はコンストラクタのプロパティで注入

```typescript
// 良い例: 依存関係を明示的に注入
const database = new DatabaseConstruct(this, "Database");
const lambda = new LambdaConstruct(this, "Lambda", {
  memoryTable: database.memoryTable,
});

// 避けるべき例: グローバル変数や暗黙的な依存
```

## ディレクトリ構造

```
lib/
├── stacks/                      # スタック定義
│   ├── backend-stack.ts
│   └── frontend-stack.ts
├── constructs/                  # 再利用可能なコンストラクト
│   ├── database-construct.ts
│   ├── lambda-construct.ts
│   └── api-construct.ts
└── config/                      # 環境設定（オプション）
    ├── development.ts
    └── production.ts
```

## コンストラクトの命名規則

### クラス名

- PascalCase を使用
- 末尾に `Construct` を付ける
- 責務を明確に表す名前を使用

**例**:

- `DatabaseConstruct`
- `LambdaConstruct`
- `ApiConstruct`

### ファイル名

- kebab-case を使用
- クラス名に対応する名前を使用

**例**:

- `database-construct.ts`
- `lambda-construct.ts`
- `api-construct.ts`

### プロパティインターフェース名

- クラス名 + `Props`

**例**:

- `LambdaConstructProps`
- `ApiConstructProps`

## コンストラクトの実装ガイドライン

### 1. コンストラクタの引数

```typescript
constructor(
  scope: Construct,        // 親コンストラクト
  id: string,              // 論理ID
  props?: MyConstructProps // プロパティ（オプション可）
) {
  super(scope, id);
  // 実装
}
```

### 2. リソースの作成

- L2 コンストラクトを優先的に使用
- リソース名は論理的で一意な ID を使用
- 設定値はコメントで要件番号を記載

```typescript
this.memoryTable = new dynamodb.Table(this, "MemoryTable", {
  // パーティションキー: userId (要件 4.1)
  partitionKey: {
    name: "userId",
    type: dynamodb.AttributeType.STRING,
  },
  // その他の設定
});
```

### 3. IAM 権限の付与

- `grant*` メソッドを使用
- コンストラクト内で権限を完結させる

```typescript
export class LambdaConstruct extends Construct {
  constructor(scope: Construct, id: string, props: LambdaConstructProps) {
    super(scope, id);

    const fn = new lambda.Function(this, "Function", {
      // 設定
    });

    // このコンストラクト内で権限を付与
    props.memoryTable.grantReadWriteData(fn);
  }
}
```

### 4. タグ付け

- スタックレベルでタグを一括適用
- コンストラクトレベルでは個別のタグは付けない

```typescript
// BackendStack内で
cdk.Tags.of(this).add("Environment", "Development");
cdk.Tags.of(this).add("Project", "AIDiary");
cdk.Tags.of(this).add("ManagedBy", "CDK");
```

## テスト戦略

### コンストラクトのユニットテスト

各コンストラクトを個別にテスト

```typescript
describe("DatabaseConstruct", () => {
  let app: cdk.App;
  let stack: cdk.Stack;
  let construct: DatabaseConstruct;

  beforeEach(() => {
    app = new cdk.App();
    stack = new cdk.Stack(app, "TestStack");
    construct = new DatabaseConstruct(stack, "TestDatabase");
  });

  test("DynamoDB テーブルが作成される", () => {
    const template = Template.fromStack(stack);
    template.resourceCountIs("AWS::DynamoDB::Table", 1);
  });

  test("パーティションキーが正しく設定される", () => {
    const template = Template.fromStack(stack);
    template.hasResourceProperties("AWS::DynamoDB::Table", {
      KeySchema: Match.arrayWith([
        Match.objectLike({
          AttributeName: "userId",
          KeyType: "HASH",
        }),
      ]),
    });
  });
});
```

### スタックの統合テスト

スタック全体の統合をテスト

```typescript
describe("BackendStack", () => {
  test("すべてのリソースが正しく統合される", () => {
    const app = new cdk.App();
    const stack = new BackendStack(app, "TestStack");
    const template = Template.fromStack(stack);

    // DynamoDB、Lambda、API Gatewayが存在することを確認
    template.resourceCountIs("AWS::DynamoDB::Table", 1);
    template.resourceCountIs("AWS::Lambda::Function", 1);
    template.resourceCountIs("AWS::ApiGatewayV2::Api", 1);
  });
});
```

## ベストプラクティス

### 1. 小さく保つ

- 1 つのコンストラクトは 100-200 行程度に抑える
- 複雑になったら分割を検討

### 2. 明確なインターフェース

- 公開プロパティは最小限に
- 必要なものだけを公開

### 3. ドキュメント

- クラスとメソッドに JSDoc コメントを記載
- 要件番号を明記

```typescript
/**
 * データベースコンストラクト
 * DynamoDB Memory Tableを管理
 *
 * @remarks
 * 要件: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 10.2
 */
export class DatabaseConstruct extends Construct {
  // 実装
}
```

### 4. 再利用性

- 環境固有の値はハードコードしない
- プロパティで注入可能にする

```typescript
export interface DatabaseConstructProps {
  readonly tableName?: string;
  readonly removalPolicy?: cdk.RemovalPolicy;
}
```

### 5. エラーハンドリング

- 無効なプロパティは早期に検証

```typescript
constructor(scope: Construct, id: string, props: MyConstructProps) {
  super(scope, id);

  if (!props.memoryTable) {
    throw new Error("memoryTable is required");
  }

  // 実装
}
```

## アンチパターン

### 避けるべきパターン

❌ **巨大なスタックファイル**

```typescript
// 避けるべき: すべてをスタックに詰め込む
export class BackendStack extends cdk.Stack {
  constructor(scope: Construct, id: string) {
    super(scope, id);

    // 100行以上のDynamoDB設定
    const table = new dynamodb.Table(this, "Table", {
      // ...
    });

    // 100行以上のLambda設定
    const fn = new lambda.Function(this, "Function", {
      // ...
    });

    // 100行以上のAPI Gateway設定
    const api = new apigateway.HttpApi(this, "Api", {
      // ...
    });
  }
}
```

✅ **コンストラクトに分割**

```typescript
// 推奨: コンストラクトに分割
export class BackendStack extends cdk.Stack {
  constructor(scope: Construct, id: string) {
    super(scope, id);

    const database = new DatabaseConstruct(this, "Database");
    const lambda = new LambdaConstruct(this, "Lambda", {
      memoryTable: database.memoryTable,
    });
    const api = new ApiConstruct(this, "Api", {
      memoryFunction: lambda.memoryFunction,
    });
  }
}
```

❌ **暗黙的な依存関係**

```typescript
// 避けるべき: グローバル変数
let globalTable: dynamodb.Table;

export class DatabaseConstruct extends Construct {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    globalTable = new dynamodb.Table(this, "Table", {});
  }
}

export class LambdaConstruct extends Construct {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    // グローバル変数に依存
    globalTable.grantReadWriteData(fn);
  }
}
```

✅ **明示的な依存関係**

```typescript
// 推奨: プロパティで注入
export class LambdaConstruct extends Construct {
  constructor(scope: Construct, id: string, props: LambdaConstructProps) {
    super(scope, id);
    props.memoryTable.grantReadWriteData(fn);
  }
}
```

## まとめ

- **単一責務**: 各コンストラクトは 1 つの責務を持つ
- **明示的な依存**: プロパティで依存関係を注入
- **公開プロパティ**: 必要なものだけを公開
- **テスト容易性**: 各コンストラクトを個別にテスト可能
- **再利用性**: 他のスタックでも使用可能な設計
