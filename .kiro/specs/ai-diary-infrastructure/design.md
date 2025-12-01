# 設計書

## 概要

本設計書は、AI 日記アプリケーションのインフラストラクチャを AWS CDK (TypeScript) で構築するための詳細な設計を定義します。フロントエンドの静的ファイル配信には Amazon S3 と CloudFront を使用し、バックエンド API には API Gateway、Lambda、DynamoDB、Amazon Bedrock を組み合わせたサーバーレスアーキテクチャを採用します。

### 設計目標

1. **スケーラビリティ**: サーバーレスアーキテクチャにより、トラフィックの増減に自動対応
2. **セキュリティ**: 最小権限の原則、暗号化、OAC による安全なアクセス制御
3. **コスト効率**: オンデマンド課金とサーバーレスサービスによる従量課金
4. **開発効率**: CDK L2 コンストラクトによる宣言的なインフラ定義
5. **削除容易性**: 開発環境でのクリーンアップを容易にする設定

## アーキテクチャ

### システム構成図

```
┌─────────────┐
│   ユーザー   │
└──────┬──────┘
       │
       │ (HTTPS)
       ▼
┌──────────────────────────────┐
│      CloudFront (CDN)        │
│  単一オリジン・単一ドメイン   │
└──────┬───────────────────────┘
       │
       ├─────────────────┬
       │                 │
       │ (/)             │ (/api/*)
       │ (OAC)           │
       ▼                 ▼
┌──────────────┐  ┌──────────────────┐
│  S3 Bucket   │  │  API Gateway     │
│  (Frontend)  │  │  (HTTP API)      │
└──────────────┘  └────────┬─────────┘
                           │
                           ▼
                  ┌──────────────────┐
                  │  Lambda Function │
                  │  (Node.js 22.x)  │
                  └────────┬─────────┘
                           │
                  ┌────────┴────────┐
                  │                 │
                  ▼                 ▼
           ┌─────────────┐   ┌─────────────────┐
           │  DynamoDB   │   │    Bedrock      │
           │  (Memories) │   │ (Claude H 4.5)  │
           └─────────────┘   └─────────────────┘
```

### データフロー

1. **静的コンテンツ配信**:

   - ユーザー → CloudFront (/) → S3 Bucket → HTML/CSS/JS 返却

2. **日記取得（既存データ）**:

   - ユーザー → CloudFront (/api/\*) → API Gateway → Lambda → DynamoDB 検索 → データ返却

3. **日記生成（新規データ）**:
   - ユーザー → CloudFront (/api/\*) → API Gateway → Lambda → DynamoDB 検索（データなし）
   - → Bedrock 呼び出し → AI 生成 → DynamoDB 保存 → データ返却

## コンポーネントとインターフェース

### 1. フロントエンド配信スタック

#### S3 Bucket (Frontend Bucket)

**目的**: フロントエンドの静的ファイル（HTML、CSS、JavaScript）を格納

**設定**:

- バケット名: 自動生成（CDK による一意な名前）
- 暗号化: S3 マネージド暗号化（BucketEncryption.S3_MANAGED）
- パブリックアクセス: 完全ブロック（BlockPublicAccess.BLOCK_ALL）
- バージョニング: 無効（開発環境のため）
- 削除ポリシー: RemovalPolicy.DESTROY
- 自動削除: autoDeleteObjects: true

#### CloudFront Distribution (CDN)

**目的**: 単一ドメインで静的コンテンツと API を配信する統合エントリーポイント

**設定**:

- オリジン 1（デフォルト）: Frontend Bucket（OAC 使用）
  - パスパターン: `/`（デフォルト）
  - キャッシュポリシー: CachingOptimized
- オリジン 2: API Gateway
  - パスパターン: `/api/*`
  - キャッシュポリシー: CachingDisabled（動的コンテンツのため）
  - オリジンプロトコルポリシー: HTTPS_ONLY
- デフォルトルートオブジェクト: index.html
- ビューワープロトコルポリシー: REDIRECT_TO_HTTPS
- 価格クラス: PriceClass.PRICE_CLASS_100（北米・ヨーロッパ）

**ビヘイビア設定**:

- デフォルトビヘイビア（`/*`）: S3 オリジンへルーティング
- `/api/*` ビヘイビア: API Gateway オリジンへルーティング

### 2. バックエンド API スタック

#### DynamoDB Table (Memory Table)

**目的**: 日記データの永続化

**スキーマ**:

- パーティションキー: `userId` (String) - ユーザーを識別
- ソートキー: `date` (String) - 日付（YYYY-MM-DD 形式）
- 属性:
  - `title` (String) - 日記のタイトル
  - `content` (String) - 日記の本文
  - `createdAt` (Number) - 作成タイムスタンプ
  - `ttl` (Number, オプション) - TTL 用のタイムスタンプ

**設定**:

- 課金モード: PAY_PER_REQUEST（オンデマンド）
- 暗号化: AWS_MANAGED
- ポイントインタイムリカバリ: 有効
- 削除ポリシー: RemovalPolicy.DESTROY

#### Lambda Function (Memory Function)

**目的**: 日記データの取得・生成・保存ロジックを実行

**設定**:

- ランタイム: Node.js 22.x
- メモリ: 512 MB
- タイムアウト: 30 秒
- 環境変数:
  - `TABLE_NAME`: DynamoDB テーブル名
  - `MODEL_ID`: Bedrock モデル識別子
- ログ保持期間: 1 週間

**ハンドラーインターフェース**:

```typescript
interface MemoryRequest {
  queryStringParameters: {
    userId: string;
    date: string; // YYYY-MM-DD
  };
}

interface MemoryResponse {
  statusCode: number;
  headers: {
    "Content-Type": "application/json";
    "Access-Control-Allow-Origin": string;
  };
  body: string; // JSON stringified
}

interface MemoryData {
  title: string;
  content: string;
}
```

#### API Gateway (HTTP API)

**目的**: CloudFront 経由で HTTP リクエストを受け付け、Lambda 関数にルーティング

**設定**:

- タイプ: HTTP API（REST API より低コスト・低レイテンシ）
- CORS: 無効（CloudFront が単一オリジンとして機能するため不要）
- ログ: CloudWatch Logs に出力
- セキュリティ: CloudFront 認証用のシークレットを Secrets Manager で生成

**エンドポイント**:

- `GET /memories?userId={userId}&date={date}`
  - CloudFront 経由のアクセスパス: `/api/memories?userId={userId}&date={date}`
  - レスポンス: `{ title: string, content: string }`

**セキュリティ機能**:

- Secrets Manager でランダムなシークレット値を生成（32 文字）
- CloudFront はカスタムヘッダー（x-origin-verify）でシークレット値を送信
- Lambda 関数はヘッダーを検証し、CloudFront 経由のアクセスのみを許可
- 不正なアクセスは 403 Forbidden で拒否

**注意事項**:

- API Gateway は CloudFront からのみアクセスされる
- フロントエンドからは `/api/*` パスで CloudFront 経由でアクセス
- 直接 API Gateway へのアクセスは Lambda 関数で拒否される

## データモデル

### DynamoDB Memory Table

| 属性名    | 型     | 説明                                 | 必須 |
| --------- | ------ | ------------------------------------ | ---- |
| userId    | String | ユーザー識別子（パーティションキー） | ✓    |
| date      | String | 日付 YYYY-MM-DD 形式（ソートキー）   | ✓    |
| title     | String | 日記のタイトル                       | ✓    |
| content   | String | 日記の本文                           | ✓    |
| createdAt | Number | 作成タイムスタンプ（Unix 時間）      | ✓    |
| ttl       | Number | TTL 用タイムスタンプ（オプション）   | -    |

**アクセスパターン**:

1. ユーザー ID と日付による単一アイテム取得
   - `GetItem(userId, date)`
2. ユーザー ID と日付による新規アイテム作成
   - `PutItem(userId, date, title, content, createdAt)`

### Lambda 関数のレスポンス形式

**成功レスポンス**:

```json
{
  "statusCode": 200,
  "headers": {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*"
  },
  "body": "{\"title\":\"素晴らしい一日\",\"content\":\"今日は...\"}"
}
```

**エラーレスポンス**:

```json
{
  "statusCode": 400,
  "headers": {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*"
  },
  "body": "{\"error\":\"userId and date are required\"}"
}
```

### Bedrock API リクエスト形式

**InvokeModel リクエスト**:

```typescript
{
  modelId: 'anthropic.claude-haiku-4-5-20251001-v1:0',
  contentType: 'application/json',
  accept: 'application/json',
  body: JSON.stringify({
    anthropic_version: 'bedrock-2023-05-31',
    max_tokens: 1000,
    messages: [
      {
        role: 'user',
        content: `${date}の架空の日記を生成してください。タイトルと本文を含めてください。`
      }
    ]
  })
}
```

**InvokeModel レスポンス**:

```typescript
{
  content: [
    {
      type: "text",
      text: "タイトル: 素晴らしい一日\n\n本文: 今日は...",
    },
  ];
}
```

## 正確性プロパティ

_プロパティとは、システムのすべての有効な実行において真であるべき特性や動作のことです。プロパティは、人間が読める仕様と機械で検証可能な正確性保証の橋渡しとなります。_

### インフラストラクチャ設定プロパティ

これらのプロパティは、CDK スタックが生成する CloudFormation テンプレートまたはデプロイ後のリソース設定を検証します。

**Property 1: S3 バケットのセキュリティ設定**
_すべての_ Frontend Bucket は、暗号化が有効でありパブリックアクセスがブロックされていなければならない
**検証方法**: Requirements 1.1

**Property 2: S3 バケットの削除設定**
_すべての_ Frontend Bucket は、RemovalPolicy.DESTROY と autoDeleteObjects: true が設定されていなければならない
**検証方法**: Requirements 1.2, 10.1

**Property 3: CloudFront の OAC 設定**
_すべての_ CloudFront ディストリビューションは、S3 オリジンに対して OAC を使用していなければならない
**検証方法**: Requirements 1.3

**Property 4: CloudFront の HTTPS 強制**
_すべての_ CloudFront ディストリビューションは、ビューワープロトコルポリシーが REDIRECT_TO_HTTPS に設定されていなければならない
**検証方法**: Requirements 1.4

**Property 5: CloudFront のデフォルトルートオブジェクト**
_すべての_ CloudFront ディストリビューションは、デフォルトルートオブジェクトが「index.html」に設定されていなければならない
**検証方法**: Requirements 1.5

**Property 6: CloudFront の複数オリジン設定**
_すべての_ CloudFront ディストリビューションは、S3 オリジン（デフォルト）と API Gateway オリジン（/api/\*）の 2 つのオリジンが設定されていなければならない
**検証方法**: Requirements 1.6

**Property 7: CloudFront の API パスルーティング**
_すべての_ CloudFront ディストリビューションは、`/api/*` パスパターンが API Gateway オリジンにルーティングされていなければならない
**検証方法**: Requirements 1.7

**Property 8: API Gateway のエンドポイント存在**
_すべての_ API Gateway は、`GET /memories`エンドポイントが定義されていなければならない
**検証方法**: Requirements 2.3

**Property 9: Lambda 関数のランタイム設定**
_すべての_ Memory Function は、Node.js 22.x ランタイムを使用していなければならない
**検証方法**: Requirements 3.1

**Property 10: Lambda 関数のタイムアウト設定**
_すべての_ Memory Function は、タイムアウトが 30 秒以上に設定されていなければならない
**検証方法**: Requirements 3.2

**Property 11: Lambda 関数の環境変数設定**
_すべての_ Memory Function は、環境変数 TABLE_NAME が設定されていなければならない
**検証方法**: Requirements 3.4

**Property 12: DynamoDB テーブルのキースキーマ**
_すべての_ Memory Table は、パーティションキー「userId」とソートキー「date」が文字列型で定義されていなければならない
**検証方法**: Requirements 4.1, 4.2

**Property 13: DynamoDB テーブルの課金モード**
_すべての_ Memory Table は、オンデマンド課金モードが設定されていなければならない
**検証方法**: Requirements 4.3

**Property 14: DynamoDB テーブルの暗号化**
_すべての_ Memory Table は、暗号化が有効になっていなければならない
**検証方法**: Requirements 4.4

**Property 15: DynamoDB テーブルの削除ポリシー**
_すべての_ Memory Table は、RemovalPolicy.DESTROY が設定されていなければならない
**検証方法**: Requirements 4.5, 10.2

**Property 16: DynamoDB テーブルの PITR**
_すべての_ Memory Table は、ポイントインタイムリカバリが有効になっていなければならない
**検証方法**: Requirements 4.6

**Property 17: IAM 権限の付与方法**
_すべての_ Memory Function は、Memory Table へのアクセスに grantReadWriteData メソッドを使用して権限が付与されていなければならない
**検証方法**: Requirements 7.1

**Property 18: CloudWatch Logs の保持期間**
_すべての_ CloudWatch Log Groups は、ログ保持期間が 1 週間に設定されていなければならない
**検証方法**: Requirements 8.3

**Property 19: リソースタグの一括適用**
_すべての_ CDK スタックは、Environment、Project、ManagedBy タグがスタックレベルで適用されていなければならない
**検証方法**: Requirements 9.1, 9.2, 9.3, 9.4

### ランタイム動作プロパティ

これらのプロパティは、Lambda 関数の実行時の動作を検証します。

**Property 20: クエリパラメータの抽出**
_任意の_ GET リクエストに対して、Memory Function はクエリパラメータから「userId」と「date」を正しく抽出しなければならない
**検証方法**: Requirements 5.1

**Property 21: DynamoDB 検索の実行**
_任意の_ userId と date に対して、Memory Function は Memory Table に対して GetItem リクエストを実行しなければならない
**検証方法**: Requirements 5.2

**Property 22: 既存データの JSON 返却**
_任意の_ Memory Table に存在するデータに対して、Memory Function はタイトルと本文を含む JSON 形式のレスポンスを返却しなければならない
**検証方法**: Requirements 5.3

**Property 23: データ不在時の AI 呼び出し**
_任意の_ Memory Table に存在しない userId と date の組み合わせに対して、Memory Function は AI Service を呼び出さなければならない
**検証方法**: Requirements 5.4

**Property 24: AI 生成データの DB 保存**
_任意の_ AI Service が生成した日記データに対して、Memory Function は Memory Table に PutItem リクエストを実行しなければならない
**検証方法**: Requirements 5.5

**Property 25: AI 生成データの JSON 返却**
_任意の_ AI Service が生成した日記データに対して、Memory Function はタイトルと本文を含む JSON 形式のレスポンスを返却しなければならない
**検証方法**: Requirements 5.6

**Property 26: エラー時の適切なレスポンス**
_任意の_ エラーケース（パラメータ不足、DB 接続エラー、AI 呼び出しエラー等）に対して、Memory Function は適切な HTTP ステータスコード（400、500 等）とエラーメッセージを返却しなければならない
**検証方法**: Requirements 5.7

**Property 27: プロンプトへの日付含有**
_任意の_ 日付に対して、Memory Function が AI Service に送信するプロンプトには指定された日付が含まれていなければならない
**検証方法**: Requirements 6.3

**Property 28: AI レスポンスのパース**
_任意の_ AI Service からのレスポンスに対して、Memory Function はタイトルと本文を正しく抽出しなければならない
**検証方法**: Requirements 6.4

**Property 29: CloudWatch Logs へのログ出力**
_任意の_ Memory Function の実行に対して、システムは CloudWatch Logs にログを出力しなければならない
**検証方法**: Requirements 8.1

**Property 30: エラー時のログ記録**
_任意の_ Memory Function でのエラー発生時に対して、システムはエラー詳細を CloudWatch Logs に記録しなければならない
**検証方法**: Requirements 8.5

**Property 31: CloudFront 認証用シークレットの生成**
_すべての_ API Construct は、Secrets Manager で CloudFront 認証用のシークレットを生成しなければならない
**検証方法**: Requirements 7.6

**Property 32: カスタムヘッダーの検証**
_任意の_ Memory Function へのリクエストに対して、x-origin-verify ヘッダーが Secrets Manager のシークレット値と一致しなければならない
**検証方法**: Requirements 7.7

**Property 33: 不正なヘッダーの拒否**
_任意の_ x-origin-verify ヘッダーが無効または欠落しているリクエストに対して、Memory Function は 403 Forbidden エラーを返却しなければならない
**検証方法**: Requirements 7.8

**Property 34: シークレット読み取り権限の付与**
_すべての_ Memory Function は、Secrets Manager のシークレットへの読み取り権限を持たなければならない
**検証方法**: Requirements 7.6

## エラーハンドリング

### Lambda 関数のエラー処理

**1. パラメータ検証エラー**

- 条件: `userId`または`date`が欠落
- レスポンス: 400 Bad Request
- メッセージ: `"userId and date are required"`

**2. DynamoDB 接続エラー**

- 条件: DynamoDB への接続失敗、タイムアウト
- レスポンス: 500 Internal Server Error
- メッセージ: `"Database connection error"`
- ログ: エラースタックトレースを記録

**3. Bedrock 呼び出しエラー**

- 条件: Bedrock API の呼び出し失敗、レート制限
- レスポンス: 500 Internal Server Error
- メッセージ: `"AI service error"`
- ログ: エラー詳細とリクエストパラメータを記録

**4. データパースエラー**

- 条件: Bedrock レスポンスのパース失敗
- レスポンス: 500 Internal Server Error
- メッセージ: `"Failed to parse AI response"`
- ログ: 生のレスポンスを記録

**5. 予期しないエラー**

- 条件: その他のすべてのエラー
- レスポンス: 500 Internal Server Error
- メッセージ: `"Internal server error"`
- ログ: エラースタックトレースを記録

## テスト戦略

本プロジェクトでは、インフラストラクチャの正確性を保証するために、ユニットテストとプロパティベーステストの両方を使用します。

### ユニットテスト

ユニットテストは、特定の例やエッジケースを検証します。

**CDK スタックのテスト**:

- 使用フレームワーク: Jest + AWS CDK Assertions
- テスト対象:
  - 各リソースが正しく作成されているか
  - リソースのプロパティが期待通りに設定されているか
  - リソース間の依存関係が正しいか

**Lambda 関数のテスト**:

- 使用フレームワーク: Jest + AWS SDK Mock
- テスト対象:
  - 正常系: 既存データの取得
  - 正常系: 新規データの生成と保存
  - 異常系: パラメータ不足
  - 異常系: DynamoDB エラー
  - 異常系: Bedrock エラー

### プロパティベーステスト

プロパティベーステストは、すべての入力に対して成り立つべき普遍的なプロパティを検証します。

**使用ライブラリ**: fast-check（JavaScript のプロパティベーステストライブラリ）

**テスト設定**:

- 各プロパティテストは最低 100 回の反復を実行
- ランダムな入力を生成してプロパティを検証
- 失敗時には反例を記録

**プロパティテストの対象**:

1. Lambda 関数のパラメータ抽出ロジック
2. DynamoDB 検索ロジック
3. Bedrock プロンプト生成ロジック
4. レスポンス形式の検証
5. エラーハンドリングの網羅性

**各プロパティテストには、設計書のプロパティ番号を明示的にコメントで記載します**:

- フォーマット: `// Feature: {feature_name}, Property {number}: {property_text}`
- 例: `// Feature: ai-diary-infrastructure, Property 19: クエリパラメータの抽出`

### テストカバレッジ目標

- CDK スタック: すべてのリソースとプロパティを検証
- Lambda 関数: 80%以上のコードカバレッジ
- プロパティテスト: 設計書の全プロパティを実装

### 統合テスト

統合テストは、デプロイ後の実環境で実施します（オプション）:

- API Gateway エンドポイントへの実際の HTTP リクエスト
- DynamoDB へのデータ保存と取得
- Bedrock との実際の連携

## セキュリティ考慮事項

### 1. 最小権限の原則

すべての IAM 権限は、L2 コンストラクトの`grant`メソッドを使用して付与します。

DynamoDB へは grantReadWriteData メソッド、Bedrock へは InvokeModel API への最小権限のみを付与します。

### 2. 暗号化

**保存時の暗号化**:

- S3: S3 マネージド暗号化
- DynamoDB: AWS マネージド暗号化
- CloudWatch Logs: デフォルト暗号化

**転送時の暗号化**:

- CloudFront: HTTPS 強制（REDIRECT_TO_HTTPS）
- API Gateway: HTTPS エンドポイント
- Lambda: VPC 不要（パブリックサービスとの通信のみ）

### 3. アクセス制御

**S3 バケット**:

- パブリックアクセス完全ブロック
- CloudFront からのアクセスのみ許可（OAC 使用）

**API Gateway**:

- CloudFront からのアクセスのみ許可（カスタムヘッダー検証）
- Secrets Manager でシークレット値を管理
- Lambda 関数でヘッダー検証を実施
- 将来的な認証機能の追加を考慮（Cognito 等）

**カスタムヘッダー検証の仕組み**:

1. API Construct が Secrets Manager でシークレット値を生成
2. Lambda 関数にシークレット読み取り権限を付与
3. CloudFront がカスタムヘッダー（x-origin-verify）でシークレット値を送信
4. Lambda 関数がヘッダー値を検証
5. 不正なアクセスは 403 Forbidden で拒否し、CloudWatch Logs に記録

**DynamoDB**:

- Lambda 関数からのアクセスのみ許可
- IAM ロールベースのアクセス制御

### 4. ログとモニタリング

**ログ記録**:

- Lambda 関数: すべての実行ログを CloudWatch Logs に記録
- API Gateway: アクセスログを CloudWatch Logs に記録
- エラー: 詳細なエラー情報をログに記録（ただし機密情報は除外）

**モニタリング**:

- CloudWatch Metrics による自動監視
- Lambda 関数のエラー率、実行時間
- API Gateway のリクエスト数、レイテンシ
- DynamoDB の読み書きキャパシティ

## CDK コンストラクト設計

### コンストラクト分割戦略

CDK のベストプラクティスに従い、役割ごとにコンストラクトを分割します。これにより、可読性、再利用性、テスト容易性が向上します。

### プロジェクト構造

```
lib/
├── stacks/                      # スタック定義
│   ├── backend-stack.ts         # バックエンドスタック
│   └── frontend-stack.ts        # フロントエンドスタック（今後実装）
└── constructs/                  # 再利用可能なコンストラクト
    ├── database-construct.ts    # データベースコンストラクト
    ├── lambda-construct.ts      # Lambda関数コンストラクト
    └── api-construct.ts         # API Gatewayコンストラクト
```

### コンストラクトの責務

#### DatabaseConstruct

**責務**: DynamoDB Memory Table の管理

**公開プロパティ**:

- `memoryTable: dynamodb.Table` - 日記データを保存する DynamoDB テーブル

**実装内容**:

- パーティションキーとソートキーの設定
- オンデマンド課金モードの設定
- 暗号化とポイントインタイムリカバリの有効化
- 開発環境用の削除ポリシー設定

**使用例**:

```typescript
const database = new DatabaseConstruct(this, "Database");
const table = database.memoryTable;
```

#### LambdaConstruct

**責務**: Lambda 関数の管理

**公開プロパティ**:

- `memoryFunction: lambda.Function` - 日記の取得・生成・保存を行う Lambda 関数

**依存関係**:

- `memoryTable: dynamodb.Table` - DatabaseConstruct から渡される

**実装内容**:

- Lambda 関数の作成（Node.js 22.x、512MB、30 秒タイムアウト）
- 環境変数の設定（TABLE_NAME、MODEL_ID）
- CloudWatch Logs の設定（1 週間保持）
- DynamoDB と Bedrock への IAM 権限付与

**使用例**:

```typescript
const lambda = new LambdaConstruct(this, "Lambda", {
  memoryTable: database.memoryTable,
});
```

#### ApiConstruct

**責務**: API Gateway の管理

**公開プロパティ**:

- `httpApi: apigateway.HttpApi` - HTTP API
- `apiSecret: secretsmanager.Secret` - CloudFront 認証用のシークレット

**依存関係**:

- `memoryFunction: lambda.Function` - LambdaConstruct から渡される

**実装内容**:

- HTTP API の作成
- GET /memories エンドポイントの設定
- Lambda 統合の設定
- CloudWatch Logs へのアクセスログ出力
- CloudFront 認証用のシークレット生成（Secrets Manager）
- Lambda 関数にシークレット読み取り権限を付与
- CloudFormation 出力でシークレット ARN をエクスポート

**セキュリティ機能**:

- Secrets Manager でランダムなシークレット値を生成（32 文字）
- Lambda 関数にシークレット読み取り権限を付与（grantRead メソッド使用）
- 環境変数 API_SECRET_ARN を Lambda 関数に渡す
- CloudFront Construct で使用するためにシークレット ARN を出力

**使用例**:

```typescript
const api = new ApiConstruct(this, "Api", {
  memoryFunction: lambda.memoryFunction,
});
// CloudFront Constructでapi.apiSecret.secretArnを使用
```

#### BackendStack

**責務**: すべてのコンストラクトを統合し、スタックとして管理

**実装内容**:

```typescript
export class BackendStack extends cdk.Stack {
  public readonly database: DatabaseConstruct;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // データベースコンストラクトの作成
    this.database = new DatabaseConstruct(this, "Database");

    // Lambda関数コンストラクトの作成（今後実装）
    // const lambda = new LambdaConstruct(this, "Lambda", {
    //   memoryTable: this.database.memoryTable,
    // });

    // API Gatewayコンストラクトの作成（今後実装）
    // const api = new ApiConstruct(this, "Api", {
    //   memoryFunction: lambda.memoryFunction,
    // });

    // スタックレベルでタグを一括適用
    cdk.Tags.of(this).add("Environment", "Development");
    cdk.Tags.of(this).add("Project", "AIDiary");
    cdk.Tags.of(this).add("ManagedBy", "CDK");
  }
}
```

### コンストラクト分割の利点

1. **関心の分離**: 各コンストラクトが単一の責務を持つ
2. **再利用性**: コンストラクトは他のスタックでも使用可能
3. **テスト容易性**: 各コンストラクトを個別にテスト可能
4. **可読性**: スタックファイルがシンプルで理解しやすい
5. **保守性**: 変更時に該当コンストラクトのみを修正

### 依存関係の流れ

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

## デプロイメント

### CDK スタック構成

プロジェクトは 2 つのスタックに分割します:

1. **FrontendStack**: S3 + CloudFront（今後実装）
2. **BackendStack**: API Gateway + Lambda + DynamoDB

**理由**:

- 関心の分離: フロントエンドとバックエンドの独立したデプロイ
- 更新頻度の違い: フロントエンドは頻繁に更新、インフラは安定
- 依存関係の管理: バックエンドスタックの API URL をフロントエンドに渡す

## 運用考慮事項

### コスト最適化

**開発環境**:

- DynamoDB: オンデマンドモード（使用量に応じた課金）
- Lambda: 最小限のメモリ設定（512MB）
- CloudFront: PriceClass 100（北米・ヨーロッパのみ）
- CloudWatch Logs: 1 週間の保持期間

**推定コスト**（月間 1000 リクエスト想定）:

- Lambda: $0.20
- DynamoDB: $0.25
- API Gateway: $0.01
- CloudFront: $0.10
- S3: $0.02
- 合計: 約$0.60/月

### スケーラビリティ

すべてのサービスがサーバーレスのため、自動スケーリング:

- Lambda: 同時実行数 1000 まで自動スケール
- DynamoDB: オンデマンドモードで自動スケール
- API Gateway: 自動スケール
- CloudFront: グローバルに分散

### 削除とクリーンアップ

開発環境では`cdk destroy`一発ですべてのリソースを削除可能:

- S3: autoDeleteObjects: true により中身も削除
- DynamoDB: RemovalPolicy.DESTROY により完全削除
- CloudWatch Logs: RemovalPolicy.DESTROY により完全削除
- Lambda: 自動削除
- API Gateway: 自動削除
- CloudFront: 自動削除（ただし削除に時間がかかる）

## 今後の拡張

### 認証・認可

- Amazon Cognito の統合
- API Gateway に Cognito オーソライザーを追加
- フロントエンドにログイン機能を追加

### データ分析

- DynamoDB Streams と Lambda で変更をキャプチャ
- Amazon Kinesis Data Firehose でデータレイクに保存
- Amazon Athena で分析

### 多言語対応

- Bedrock プロンプトに言語パラメータを追加
- フロントエンドで言語選択機能を実装

### キャッシング

- API Gateway にキャッシュレイヤーを追加
- DynamoDB DAX で読み取りパフォーマンス向上
