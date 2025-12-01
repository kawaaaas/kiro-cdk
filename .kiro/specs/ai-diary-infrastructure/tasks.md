# 実装計画

- [x] 1. プロジェクト構造とコア設定のセットアップ

  - CDK プロジェクトの基本構造を作成
  - 必要な依存関係を package.json に追加
  - TypeScript 設定と Biome 設定を確認
  - 要件: 全般

- [ ] 2. バックエンドスタックの実装
- [x] 2.1 DynamoDB Table の作成

  - Memory Table を作成
  - パーティションキー userId、ソートキー date を設定
  - オンデマンド課金モード、暗号化、PITR、RemovalPolicy.DESTROY を設定
  - 要件: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 10.2

- [ ] 2.2 Lambda 関数のコード実装

  - Memory Function のハンドラーコードを作成
  - クエリパラメータの抽出ロジックを実装
  - DynamoDB 検索ロジックを実装
  - Bedrock 呼び出しロジックを実装
  - エラーハンドリングを実装
  - 要件: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 6.1, 6.2, 6.3, 6.4

- [ ]\* 2.3 Lambda 関数のプロパティテストを作成

  - Property 20: クエリパラメータの抽出
  - Property 21: DynamoDB 検索の実行
  - Property 27: プロンプトへの日付含有
  - Property 28: AI レスポンスのパース
  - fast-check を使用して 100 回以上の反復テストを実装
  - 要件: 5.1, 5.2, 6.3, 6.4

- [ ] 2.4 Lambda 関数リソースの作成

  - Memory Function の Lambda リソースを作成
  - Node.js 22.x、512MB、30 秒タイムアウトを設定
  - 環境変数 TABLE_NAME、MODEL_ID を設定
  - CloudWatch Logs の保持期間を 1 週間に設定
  - 要件: 3.1, 3.2, 3.4, 3.5, 8.1, 8.3

- [ ] 2.5 IAM 権限の付与

  - Memory Table への grantReadWriteData 権限を付与
  - Bedrock InvokeModel API への権限を付与
  - 要件: 3.3, 6.5, 7.1, 7.2

- [ ] 2.6 API Gateway の作成

  - HTTP API を作成
  - GET /memories エンドポイントを作成
  - Lambda 関数を統合
  - CloudWatch Logs へのアクセスログ出力を有効化
  - 要件: 2.1, 2.3, 2.4, 2.5, 8.2

- [ ]\* 2.7 バックエンドスタックのユニットテストを作成

  - DynamoDB Table の設定を検証
  - Lambda 関数の設定を検証
  - API Gateway の設定を検証
  - IAM 権限を検証
  - 要件: 全般

- [ ] 3. フロントエンドスタックの実装
- [ ] 3.1 S3 Bucket の作成

  - Frontend Bucket を作成
  - 暗号化、パブリックアクセスブロックを設定
  - RemovalPolicy.DESTROY、autoDeleteObjects を設定
  - 要件: 1.1, 1.2, 10.1

- [ ] 3.2 CloudFront Distribution の作成

  - S3 オリジンをデフォルトとして作成（OAC 使用）
  - API Gateway オリジンを作成
  - デフォルトビヘイビア / を S3 にルーティング
  - /api/\* ビヘイビアを API Gateway にルーティング
  - HTTPS 強制、デフォルトルートオブジェクト index.html を設定
  - 要件: 1.3, 1.4, 1.5

- [ ]\* 3.3 フロントエンドスタックのユニットテストを作成

  - S3 Bucket の設定を検証
  - CloudFront の複数オリジン設定を検証
  - CloudFront のパスルーティングを検証
  - OAC 設定を検証
  - 要件: 全般

- [ ] 4. スタック統合とタグ付け
- [ ] 4.1 スタック間の依存関係を設定

  - BackendStack の API Gateway URL を FrontendStack に渡す
  - CloudFront の API Gateway オリジン設定を完成させる
  - 要件: 全般

- [ ] 4.2 リソースタグの一括適用

  - Environment、Project、ManagedBy タグをスタックレベルで適用
  - Tags.of(this).add を使用
  - 要件: 9.1, 9.2, 9.3, 9.4

- [ ] 4.3 削除保護の無効化

  - terminationProtection を false に設定
  - 要件: 10.5

- [ ]\* 4.4 インフラストラクチャのプロパティテストを作成

  - Property 1: S3 バケットのセキュリティ設定
  - Property 2: S3 バケットの削除設定
  - Property 3: CloudFront の OAC 設定
  - Property 4: CloudFront の HTTPS 強制
  - Property 5: CloudFront のデフォルトルートオブジェクト
  - Property 6: CloudFront の複数オリジン設定
  - Property 7: CloudFront の API パスルーティング
  - Property 8: API Gateway のエンドポイント存在
  - Property 9-19: Lambda、DynamoDB、IAM、CloudWatch、タグの各設定
  - CDK Assertions を使用して CloudFormation テンプレートを検証
  - 要件: 全般

- [ ] 5. チェックポイント - すべてのテストが通ることを確認

  - すべてのテストが通ることを確認し、問題があればユーザーに質問する

- [ ] 6. デプロイメントとドキュメント
- [ ] 6.1 CDK アプリケーションのエントリーポイントを作成

  - bin/ディレクトリにエントリーポイントを作成
  - BackendStack と FrontendStack をインスタンス化
  - 要件: 全般

- [ ] 6.2 README の更新

  - デプロイ手順を記載
  - 環境変数の説明を記載
  - クリーンアップ手順を記載
  - 要件: 全般

- [ ]\* 6.3 統合テストの作成（オプション）

  - デプロイ後の API Gateway エンドポイントへの実際の HTTP リクエストテスト
  - DynamoDB へのデータ保存と取得テスト
  - Bedrock との実際の連携テスト
  - 要件: 全般

- [ ] 7. 最終チェックポイント - すべてのテストが通ることを確認
  - すべてのテストが通ることを確認し、問題があればユーザーに質問する
