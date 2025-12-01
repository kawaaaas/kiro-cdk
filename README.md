# AI Diary Infrastructure

AI 日記アプリケーションのインフラストラクチャを AWS CDK (TypeScript)で構築するプロジェクトです。

## プロジェクト構造

```
.
├── bin/
│   └── kiro-cdk.ts              # CDKアプリケーションのエントリーポイント
├── lib/
│   ├── stacks/
│   │   └── backend-stack.ts     # バックエンドスタック（DynamoDB、Lambda、API Gateway）
│   └── constructs/
│       ├── database-construct.ts # データベースコンストラクト（DynamoDB）
│       ├── lambda-construct.ts   # Lambda関数コンストラクト
│       └── api-construct.ts      # API Gatewayコンストラクト
├── test/
│   └── *.test.ts                # ユニットテスト
└── .kiro/
    └── specs/                   # 仕様書（要件定義、設計、タスク）
```

## アーキテクチャ

- **DynamoDB**: 日記データの永続化
- **Lambda**: 日記の取得・生成・保存ロジック
- **API Gateway**: HTTP API エンドポイント
- **Amazon Bedrock**: AI 日記生成（Claude Haiku 4.5）

## セットアップ

### 前提条件

- Node.js 18.x 以上
- AWS CLI 設定済み
- AWS CDK CLI (`npm install -g aws-cdk`)

### インストール

```bash
npm install
```

### ビルド

```bash
npm run build
```

### テスト

```bash
npm test
```

### デプロイ

```bash
# CloudFormationテンプレートの確認
npx cdk synth

# 変更内容の確認
npx cdk diff

# デプロイ
npx cdk deploy
```

### クリーンアップ

開発環境では、以下のコマンドですべてのリソースを削除できます：

```bash
npx cdk destroy
```

## 開発ガイドライン

### コーディング規約

- **Biome**を使用してコードの品質を維持
- コミット前に`npm run lint:fix`を実行
- L2 コンストラクトを優先的に使用
- コメントとドキュメントは日本語で記述
- リソース名とタグは英語で記述

### タグ付け

すべてのリソースには以下のタグが自動的に付与されます：

- `Environment`: Development
- `Project`: AIDiary
- `ManagedBy`: CDK

### セキュリティ

- すべてのデータは暗号化（保存時・転送時）
- 最小権限の原則に基づく IAM 権限
- パブリックアクセスのブロック

## 有用なコマンド

- `npm run build` - TypeScript を JavaScript にコンパイル
- `npm run watch` - 変更を監視して自動コンパイル
- `npm run test` - Jest ユニットテストを実行
- `npm run lint` - Biome でコードチェック
- `npm run lint:fix` - Biome で自動修正
- `npm run format` - Biome でフォーマット
- `npx cdk deploy` - AWS アカウントにデプロイ
- `npx cdk diff` - デプロイ済みスタックと現在の状態を比較
- `npx cdk synth` - CloudFormation テンプレートを生成
- `npx cdk destroy` - スタックを削除

## ドキュメント

詳細な仕様書は`.kiro/specs/ai-diary-infrastructure/`を参照してください：

- `requirements.md` - 要件定義書
- `design.md` - 設計書
- `tasks.md` - 実装タスク一覧
