# Fictional Memories Infrastructure Architecture

## アーキテクチャ概要

このドキュメントは、「架空の記憶」Web アプリケーションのインフラストラクチャアーキテクチャを説明します。

## アーキテクチャ図

![Architecture Diagram](../generated-diagrams/fictional-memories-architecture-v2.png)

## コンポーネント説明

### フロントエンド層

#### CloudFront (CDN)

- **役割**: コンテンツ配信ネットワーク
- **機能**:
  - HTTPS 配信
  - グローバルキャッシング
  - OAC (Origin Access Control) による S3 保護
  - HTTP から HTTPS へのリダイレクト
  - SPA ルーティングのサポート (404 → index.html)

#### S3 Bucket (静的ファイル)

- **役割**: 静的ファイルストレージ
- **機能**:
  - フロントエンドアセット (HTML, CSS, JavaScript) の保存
  - パブリックアクセスのブロック
  - AES256 暗号化
  - CloudFront OAC によるアクセス制御

### バックエンド API 層

#### API Gateway (REST API)

- **役割**: HTTPS エンドポイント
- **機能**:
  - RESTful API エンドポイントの提供
  - CORS 設定
  - リクエストルーティング
  - Lambda 統合 (プロキシ統合)
  - クエリパラメータのバリデーション

#### Lambda Function (Node.js)

- **役割**: ビジネスロジック実行
- **機能**:
  - リクエストパラメータの検証
  - DynamoDB からのデータ取得
  - データが存在しない場合の Bedrock 呼び出し
  - **AI 生成データの DynamoDB への保存（重要）**
  - エラーハンドリングとロギング
- **設定**:
  - ランタイム: Node.js 18.x 以降
  - メモリ: 512 MB
  - タイムアウト: 30 秒

### データ & AI サービス層

#### DynamoDB (Memory Table)

- **役割**: 日記データの永続化
- **スキーマ**:
  - パーティションキー: `userId` (String)
  - ソートキー: `date` (String, YYYY-MM-DD 形式)
  - 属性: `title`, `content`, `createdAt`, `ttl` (オプション)
- **設定**:
  - 課金モード: オンデマンド
  - 保管時の暗号化: 有効 (デフォルト)

#### Amazon Bedrock (Claude)

- **役割**: AI 日記生成
- **機能**:
  - DynamoDB にデータが存在しない場合に架空の日記を生成
  - Claude 3 Sonnet モデルを使用
  - 日付を含むプロンプトで創造的な日記エントリを生成

## データフロー

### 1. 静的コンテンツの配信

```
User → CloudFront → S3 Bucket → CloudFront → User
```

### 2. 既存の日記取得（DynamoDB にデータが存在する場合）

```
User → CloudFront → API Gateway → Lambda
                                    ↓
                              DynamoDB (Query)
                                    ↓
                              データが存在
                                    ↓
                              Lambda → API Gateway → CloudFront → User
```

### 3. AI 生成日記の取得と保存（DynamoDB にデータが存在しない場合）

```
User → CloudFront → API Gateway → Lambda
                                    ↓
                              DynamoDB (Query)
                                    ↓
                              データが存在しない
                                    ↓
                              Bedrock (AI生成)
                                    ↓
                              生成されたデータ
                                    ↓
                              DynamoDB (Save) ← 指定されたuserIdとdateで保存
                                    ↓
                              Lambda → API Gateway → CloudFront → User
```

**重要なポイント**:

- DynamoDB にデータが存在しない場合、Lambda は以下の順序で処理を実行します：
  1. DynamoDB にクエリを実行（userId + date）
  2. データが見つからない場合、Bedrock を呼び出して AI 日記を生成
  3. **生成されたデータを、リクエストで指定された userId と date をキーとして DynamoDB に保存**
  4. 保存されたデータをレスポンスとして返す
- これにより、同じ userId と date の組み合わせで再度リクエストがあった場合、DynamoDB から既存のデータが返されます

## Lambda 処理フロー詳細

```
┌─────────────────────────────────────────────────────────────┐
│ Lambda Function                                             │
│                                                             │
│  1. リクエストパラメータの検証 (userId, date)                │
│     ↓                                                       │
│  2. DynamoDB Query (userId + date)                         │
│     ↓                                                       │
│  3. データが存在する？                                       │
│     ├─ YES → レスポンスを返す (source: "database")          │
│     └─ NO  → 4へ                                           │
│                                                             │
│  4. Bedrock呼び出し (日付を含むプロンプト)                   │
│     ↓                                                       │
│  5. AI生成レスポンスのパース (title, content抽出)            │
│     ↓                                                       │
│  6. DynamoDB PutItem                                       │
│     - userId: リクエストで指定されたuserId                   │
│     - date: リクエストで指定されたdate                       │
│     - title: Bedrockが生成したtitle                         │
│     - content: Bedrockが生成したcontent                     │
│     - createdAt: 現在のタイムスタンプ                        │
│     ↓                                                       │
│  7. レスポンスを返す (source: "generated")                  │
└─────────────────────────────────────────────────────────────┘
```

## セキュリティ

### ネットワークセキュリティ

- すべての通信は HTTPS 経由
- S3 バケットはパブリックアクセスをブロック
- CloudFront OAC による S3 アクセス制御

### IAM セキュリティ

Lambda 実行ロールには以下の権限が必要:

- `dynamodb:GetItem` - メモリテーブルへの読み取り
- `dynamodb:PutItem` - メモリテーブルへの書き込み（AI 生成データの保存に必要）
- `bedrock:InvokeModel` - Bedrock モデルの呼び出し
- CloudWatch Logs への書き込み

### データセキュリティ

- DynamoDB 保管時の暗号化 (デフォルト有効)
- Lambda 環境変数の暗号化
- CloudFront セキュリティヘッダー (CSP, X-Frame-Options)

## コスト最適化

1. **DynamoDB**: オンデマンド課金で予測不可能なトラフィックに対応
2. **Lambda**: 適切なメモリ割り当て (512MB から開始)
3. **CloudFront**: 適切なキャッシュ TTL の設定
4. **Bedrock**: 生成されたメモリを DynamoDB に保存することで、同じ userId と date の組み合わせに対する重複した API 呼び出しを削減

## デプロイメント

### 前提条件

- AWS CLI の設定
- Node.js 18+のインストール
- AWS CDK CLI のインストール (`npm install -g aws-cdk`)

### デプロイ手順

1. **ブートストラップ** (初回のみ):

   ```bash
   cdk bootstrap aws://ACCOUNT-ID/REGION
   ```

2. **合成**:

   ```bash
   cdk synth
   ```

3. **デプロイ**:

   ```bash
   cdk deploy
   ```

4. **デプロイ後**:

   - スタック出力から CloudFront URL を確認
   - スタック出力から API Gateway URL を確認
   - フロントエンドファイルを S3 バケットにアップロード
   - API エンドポイントをテスト

5. **クリーンアップ**:
   ```bash
   cdk destroy
   ```

## 参考資料

詳細な設計情報については、以下のドキュメントを参照してください:

- [要件定義書](../.kiro/specs/fictional-memories-infrastructure/requirements.md)
- [設計書](../.kiro/specs/fictional-memories-infrastructure/design.md)
- [実装タスク](../.kiro/specs/fictional-memories-infrastructure/tasks.md)
