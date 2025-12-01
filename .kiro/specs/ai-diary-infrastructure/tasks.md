# 実装計画

このドキュメントは、AI 日記インフラストラクチャを AWS CDK (TypeScript) で実装するための段階的なタスクリストです。各タスクは前のタスクの成果物を基に構築され、最終的に完全に機能するインフラストラクチャが完成します。

## タスクリスト

- [x] 1. プロジェクト構造とコア設定のセットアップ

  - CDK プロジェクトのディレクトリ構造を作成
  - 必要な依存パッケージを package.json に追加（@aws-cdk/aws-apigatewayv2-integrations 等）
  - tsconfig.json と biome.json の設定を確認
  - _Requirements: 全般_

- [ ] 2. バックエンドスタックの実装
- [ ] 2.1 DynamoDB テーブルの作成

  - lib/stacks/backend-stack.ts を作成
  - Memory Table を定義（userId、date キー、オンデマンドモード、暗号化、PITR、削除ポリシー）
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

- [ ]\* 2.2 DynamoDB テーブル設定のユニットテスト

  - test/backend-stack.test.ts を作成
  - テーブルのキースキーマ、課金モード、暗号化、削除ポリシーを検証
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

- [ ] 2.3 Lambda 関数リソースの作成

  - Memory Function を定義（Node.js 22.x、タイムアウト 30 秒、メモリ 512MB）
  - 環境変数（TABLE_NAME、MODEL_ID）を設定
  - CloudWatch Logs の保持期間を 1 週間に設定
  - _Requirements: 3.1, 3.2, 3.4, 3.5_

- [ ]\* 2.4 Lambda 関数設定のユニットテスト

  - Lambda 関数のランタイム、タイムアウト、環境変数、ログ保持期間を検証
  - _Requirements: 3.1, 3.2, 3.4, 3.5_

- [ ] 2.5 IAM 権限の付与

  - Memory Table への grantReadWriteData を実行
  - Bedrock InvokeModel API への権限を追加
  - _Requirements: 3.3, 7.1, 7.2, 6.5_

- [ ]\* 2.6 IAM 権限のユニットテスト

  - Lambda 関数の IAM ロールに DynamoDB と Bedrock への権限が含まれることを検証
  - _Requirements: 3.3, 7.1, 7.2_

- [ ] 2.7 API Gateway の作成

  - HTTP API を作成
  - CORS 設定を有効化
  - GET /memories エンドポイントを定義
  - Lambda 統合を設定
  - CloudWatch Logs へのアクセスログを有効化
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

- [ ]\* 2.8 API Gateway 設定のユニットテスト

  - CORS 設定、エンドポイント、Lambda 統合を検証
  - _Requirements: 2.2, 2.3, 2.4_

- [ ] 2.9 スタックレベルのタグ付け

  - Tags.of(this).add で Environment、Project、ManagedBy タグを追加
  - terminationProtection を false に設定
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 10.5_

- [ ]\* 2.10 タグ付けのユニットテスト

  - スタック内のリソースに正しいタグが付与されることを検証
  - _Requirements: 9.1, 9.2, 9.3, 9.4_

- [ ] 3. Lambda 関数のビジネスロジック実装
- [ ] 3.1 Lambda 関数のエントリーポイント作成

  - lambda/memory/index.ts を作成
  - ハンドラー関数の基本構造を実装
  - 型定義（MemoryRequest、MemoryResponse、MemoryData）を定義
  - _Requirements: 5.1_

- [ ] 3.2 パラメータ検証ロジックの実装

  - クエリパラメータから userId と date を抽出
  - パラメータ不足時に 400 エラーを返却
  - _Requirements: 5.1, 5.7_

- [ ]\* 3.3 パラメータ検証のプロパティテスト

  - **Property 19: クエリパラメータの抽出**
  - **Validates: Requirements 5.1**
  - fast-check を使用して任意の userId と date でパラメータ抽出が正しく動作することを検証
  - 100 回以上の反復実行

- [ ] 3.4 DynamoDB 検索ロジックの実装

  - DynamoDBClient と GetItemCommand を使用
  - userId と date で Memory Table を検索
  - 検索結果の有無を判定
  - _Requirements: 5.2_

- [ ]\* 3.5 DynamoDB 検索のプロパティテスト

  - **Property 20: DynamoDB 検索の実行**
  - **Validates: Requirements 5.2**
  - 任意の userId と date に対して GetItem が呼び出されることを検証
  - AWS SDK Mock を使用
  - 100 回以上の反復実行

- [ ] 3.6 既存データ取得時のレスポンス実装

  - DynamoDB から取得したデータを JSON 形式で返却
  - CORS ヘッダーを含める
  - _Requirements: 5.3_

- [ ]\* 3.7 既存データ取得のプロパティテスト

  - **Property 21: 既存データの JSON 返却**
  - **Validates: Requirements 5.3**
  - 任意の既存データに対してタイトルと本文を含む JSON が返却されることを検証
  - 100 回以上の反復実行

- [ ] 3.8 Bedrock 呼び出しロジックの実装

  - BedrockRuntimeClient と InvokeModelCommand を使用
  - Claude Haiku 4.5 モデル（anthropic.claude-haiku-4-5-20251001-v1:0）を指定
  - 日付を含むプロンプトを生成
  - _Requirements: 5.4, 6.1, 6.2, 6.3_

- [ ]\* 3.9 Bedrock プロンプト生成のプロパティテスト

  - **Property 26: プロンプトへの日付含有**
  - **Validates: Requirements 6.3**
  - 任意の日付に対してプロンプトに日付が含まれることを検証
  - 100 回以上の反復実行

- [ ] 3.10 Bedrock レスポンスのパース実装

  - InvokeModel レスポンスからタイトルと本文を抽出
  - パース失敗時のエラーハンドリング
  - _Requirements: 6.4_

- [ ]\* 3.11 Bedrock レスポンスパースのプロパティテスト

  - **Property 27: AI レスポンスのパース**
  - **Validates: Requirements 6.4**
  - 任意の Bedrock レスポンス形式に対してタイトルと本文が正しく抽出されることを検証
  - 100 回以上の反復実行

- [ ] 3.12 AI 生成データの DynamoDB 保存実装

  - PutItemCommand を使用して Memory Table に保存
  - userId、date、title、content、createdAt を含める
  - _Requirements: 5.5_

- [ ]\* 3.13 AI 生成データ保存のプロパティテスト

  - **Property 23: AI 生成データの DB 保存**
  - **Validates: Requirements 5.5**
  - 任意の AI 生成データに対して PutItem が呼び出されることを検証
  - AWS SDK Mock を使用
  - 100 回以上の反復実行

- [ ] 3.14 AI 生成データのレスポンス実装

  - 生成されたタイトルと本文を JSON 形式で返却
  - CORS ヘッダーを含める
  - _Requirements: 5.6_

- [ ]\* 3.15 AI 生成データ返却のプロパティテスト

  - **Property 24: AI 生成データの JSON 返却**
  - **Validates: Requirements 5.6**
  - 任意の AI 生成データに対してタイトルと本文を含む JSON が返却されることを検証
  - 100 回以上の反復実行

- [ ] 3.16 エラーハンドリングの実装

  - try-catch ブロックでエラーをキャッチ
  - エラータイプに応じた適切な HTTP ステータスコードを返却
  - エラーメッセージを JSON 形式で返却
  - エラー詳細を CloudWatch Logs に記録
  - _Requirements: 5.7, 8.5_

- [ ]\* 3.17 エラーハンドリングのプロパティテスト

  - **Property 25: エラー時の適切なレスポンス**
  - **Validates: Requirements 5.7**
  - 任意のエラーケースに対して適切なステータスコードとエラーメッセージが返却されることを検証
  - 100 回以上の反復実行

- [ ]\* 3.18 ログ出力のプロパティテスト

  - **Property 28: CloudWatch Logs へのログ出力**
  - **Validates: Requirements 8.1**
  - 任意の Lambda 実行に対してログが出力されることを検証
  - **Property 29: エラー時のログ記録**
  - **Validates: Requirements 8.5**
  - 任意のエラー発生時にエラー詳細がログに記録されることを検証

- [ ]\* 3.19 Lambda 関数の統合ユニットテスト

  - 正常系: 既存データの取得
  - 正常系: 新規データの生成と保存
  - 異常系: パラメータ不足
  - 異常系: DynamoDB エラー
  - 異常系: Bedrock エラー
  - AWS SDK Mock を使用して DynamoDB と Bedrock をモック化
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7_

- [ ] 4. チェックポイント - すべてのテストが通ることを確認

  - すべてのテストを実行し、パスすることを確認
  - 質問があればユーザーに確認

- [ ] 5. フロントエンドスタックの実装
- [ ] 5.1 S3 バケットの作成

  - lib/stacks/frontend-stack.ts を作成
  - Frontend Bucket を定義（暗号化、パブリックアクセスブロック、削除ポリシー、autoDeleteObjects）
  - _Requirements: 1.1, 1.2, 10.1_

- [ ]\* 5.2 S3 バケット設定のユニットテスト

  - バケットの暗号化、パブリックアクセスブロック、削除ポリシーを検証
  - _Requirements: 1.1, 1.2, 10.1_

- [ ] 5.3 CloudFront ディストリビューションの作成

  - OAC を作成
  - CloudFront ディストリビューションを定義（S3 オリジン、OAC、HTTPS 強制、デフォルトルートオブジェクト）
  - _Requirements: 1.3, 1.4, 1.5, 7.3, 7.4_

- [ ]\* 5.4 CloudFront 設定のユニットテスト

  - OAC、HTTPS 強制、デフォルトルートオブジェクトを検証
  - _Requirements: 1.3, 1.4, 1.5_

- [ ] 5.5 スタックレベルのタグ付け

  - Tags.of(this).add で Environment、Project、ManagedBy タグを追加
  - terminationProtection を false に設定
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 10.5_

- [ ]\* 5.6 タグ付けのユニットテスト

  - スタック内のリソースに正しいタグが付与されることを検証
  - _Requirements: 9.1, 9.2, 9.3, 9.4_

- [ ] 6. CDK アプリケーションのエントリーポイント作成
- [ ] 6.1 bin/kiro-cdk.ts の更新

  - FrontendStack と BackendStack をインスタンス化
  - 環境変数から AWS アカウントとリージョンを取得
  - スタック間の依存関係を設定（必要に応じて）
  - _Requirements: 全般_

- [ ] 7. Lambda 関数の依存パッケージ設定
- [ ] 7.1 lambda/memory/package.json の作成

  - @aws-sdk/client-dynamodb、@aws-sdk/client-bedrock-runtime を依存関係に追加
  - TypeScript 型定義を追加
  - _Requirements: 5.2, 6.1_

- [ ] 7.2 Lambda 関数のビルド設定

  - lambda/memory/tsconfig.json を作成
  - ビルドスクリプトを package.json に追加（必要に応じて）
  - _Requirements: 全般_

- [ ] 8. 最終チェックポイント - すべてのテストが通ることを確認

  - すべてのユニットテストとプロパティテストを実行
  - CDK スタックの synthesize が成功することを確認
  - 質問があればユーザーに確認

- [ ] 9. デプロイメント準備
- [ ] 9.1 README の更新

  - デプロイ手順を記載
  - 必要な環境変数を記載
  - cdk deploy と cdk destroy のコマンドを記載
  - _Requirements: 全般_

- [ ]\* 9.2 デプロイメントスクリプトの作成（オプション）
  - scripts/deploy.sh を作成
  - 環境変数のチェックとデプロイコマンドを含める
  - _Requirements: 全般_
