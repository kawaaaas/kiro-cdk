# 要件定義書

## はじめに

本ドキュメントは、AI 日記アプリケーションのインフラストラクチャを AWS CDK (TypeScript) で構築するための要件を定義します。フロントエンドの静的ファイル配信基盤と、バックエンドのサーバーレス API 基盤を構築し、Amazon Bedrock を活用した AI 日記生成機能を実装します。

## 用語集

- **Frontend Bucket**: フロントエンドの静的ファイル（HTML、CSS、JavaScript）を格納する S3 バケット
- **CDN**: CloudFront ディストリビューションを指し、Frontend Bucket をオリジンとしてコンテンツを配信する
- **API Gateway**: フロントエンドからの HTTP リクエストを受け付ける REST または HTTP API
- **Memory Function**: 日記データの取得・生成・保存を行う Lambda 関数
- **Memory Table**: 日記データを保存する DynamoDB テーブル
- **AI Service**: Amazon Bedrock の生成 AI モデル（Claude Haiku 4.5）
- **OAC**: Origin Access Control - CloudFront から S3 への安全なアクセスを制御する仕組み

## 要件

### 要件 1: フロントエンド静的ファイルのホスティング

**ユーザーストーリー:** インフラ管理者として、フロントエンドの静的ファイルを安全かつ効率的に配信したい。そのため、S3 と CloudFront を使用したホスティング環境が必要である。

#### 受入基準

1. WHEN Frontend Bucket が作成される THEN システムはバケットの暗号化を有効にし、パブリックアクセスをブロックしなければならない
2. WHEN Frontend Bucket が作成される THEN システムは開発環境用の削除ポリシー（RemovalPolicy.DESTROY）と autoDeleteObjects を設定しなければならない
3. WHEN CDN が作成される THEN システムは Frontend Bucket をオリジンとして OAC を使用してアクセスを制限しなければならない
4. WHEN CDN が作成される THEN システムは HTTPS 通信のみを許可し、HTTP 通信を自動的に HTTPS にリダイレクトしなければならない
5. WHEN CDN が作成される THEN システムはデフォルトルートオブジェクトとして「index.html」を設定しなければならない

### 要件 2: API Gateway の構築

**ユーザーストーリー:** フロントエンド開発者として、日記データを取得するための API エンドポイントにアクセスしたい。そのため、安全で拡張可能な API Gateway が必要である。

#### 受入基準

1. WHEN API Gateway が作成される THEN システムは HTTP API または REST API を作成しなければならない
2. WHEN API Gateway が作成される THEN システムは CORS 設定を有効にし、フロントエンドからのクロスオリジンリクエストを許可しなければならない
3. WHEN API Gateway が作成される THEN システムは`GET /memories`エンドポイントを公開しなければならない
4. WHEN API Gateway が作成される THEN システムは Memory Function をバックエンドとしてエンドポイントに統合しなければならない
5. WHEN API Gateway が作成される THEN システムは CloudWatch Logs へのアクセスログ出力を有効にしなければならない

### 要件 3: Lambda 関数による日記データ処理

**ユーザーストーリー:** アプリケーション利用者として、指定した日付の日記を取得または生成したい。そのため、データベース検索と AI 生成を行う Lambda 関数が必要である。

#### 受入基準

1. WHEN Memory Function が作成される THEN システムは Node.js 22.x ランタイムを使用しなければならない
2. WHEN Memory Function が作成される THEN システムは適切なタイムアウト値（30 秒以上）を設定しなければならない
3. WHEN Memory Function が作成される THEN システムは Memory Table と AI Service へのアクセス権限を付与しなければならない
4. WHEN Memory Function が作成される THEN システムは環境変数として Memory Table のテーブル名を設定しなければならない
5. WHEN Memory Function が作成される THEN システムは CloudWatch Logs へのログ出力を有効にし、保持期間を 1 週間に設定しなければならない

### 要件 4: DynamoDB テーブルによるデータ永続化

**ユーザーストーリー:** システム管理者として、日記データを永続的に保存したい。そのため、スケーラブルで高可用性な DynamoDB テーブルが必要である。

#### 受入基準

1. WHEN Memory Table が作成される THEN システムはパーティションキーとして「userId」（文字列型）を設定しなければならない
2. WHEN Memory Table が作成される THEN システムはソートキーとして「date」（文字列型）を設定しなければならない
3. WHEN Memory Table が作成される THEN システムはオンデマンド課金モードを使用しなければならない
4. WHEN Memory Table が作成される THEN システムは暗号化を有効にしなければならない
5. WHEN Memory Table が作成される THEN システムは開発環境用の削除ポリシー（RemovalPolicy.DESTROY）を設定しなければならない
6. WHEN Memory Table が作成される THEN システムはポイントインタイムリカバリを有効にしなければならない

### 要件 5: Lambda 関数のビジネスロジック実装

**ユーザーストーリー:** アプリケーション利用者として、既存の日記があればそれを取得し、なければ AI が生成した日記を取得したい。そのため、条件分岐を含むビジネスロジックが必要である。

#### 受入基準

1. WHEN Memory Function が GET リクエストを受信する THEN システムはクエリパラメータから「userId」と「date」を抽出しなければならない
2. WHEN Memory Function が userId と date を取得する THEN システムは Memory Table を検索しなければならない
3. WHEN Memory Table に該当データが存在する THEN システムは取得したタイトルと本文を JSON 形式で返却しなければならない
4. WHEN Memory Table に該当データが存在しない THEN システムは AI Service を呼び出して架空の日記を生成しなければならない
5. WHEN AI Service が日記を生成する THEN システムは生成されたタイトルと本文を Memory Table に保存しなければならない
6. WHEN AI Service が日記を生成する THEN システムは生成されたタイトルと本文を JSON 形式で返却しなければならない
7. WHEN Memory Function でエラーが発生する THEN システムは適切な HTTP ステータスコード（400、500 等）とエラーメッセージを返却しなければならない

### 要件 6: Amazon Bedrock との統合

**ユーザーストーリー:** アプリケーション利用者として、自然で読みやすい AI 生成日記を取得したい。そのため、高品質な生成 AI モデルとの統合が必要である。

#### 受入基準

1. WHEN Memory Function が AI Service を呼び出す THEN システムは AWS SDK for JavaScript v3 の BedrockRuntimeClient を使用しなければならない
2. WHEN Memory Function が AI Service を呼び出す THEN システムは Claude Haiku 4.5 モデル（anthropic.claude-haiku-4-5-20251001-v1:0）を使用しなければならない
3. WHEN Memory Function が AI Service を呼び出す THEN システムは指定された日付を含むプロンプトを生成しなければならない
4. WHEN Memory Function が AI Service を呼び出す THEN システムは生成されたレスポンスからタイトルと本文を抽出しなければならない
5. WHEN Memory Function が AI Service を呼び出す THEN システムは Bedrock の InvokeModel API へのアクセス権限を持たなければならない

### 要件 7: セキュリティとアクセス制御

**ユーザーストーリー:** セキュリティ管理者として、最小権限の原則に基づいたアクセス制御を実装したい。そのため、適切な IAM ロールとポリシーが必要である。

#### 受入基準

1. WHEN Memory Function が Memory Table にアクセスする THEN システムは grantReadWriteData メソッドを使用して権限を付与しなければならない
2. WHEN Memory Function が AI Service にアクセスする THEN システムは InvokeModel API への最小権限のみを付与しなければならない
3. WHEN CDN が Frontend Bucket にアクセスする THEN システムは OAC を使用してバケットポリシーを自動設定しなければならない
4. WHEN すべてのリソースが作成される THEN システムは転送時の暗号化（HTTPS/TLS）を強制しなければならない
5. WHEN すべてのリソースが作成される THEN システムは保存時の暗号化を有効にしなければならない
6. WHEN API Gateway が作成される THEN システムは CloudFront 認証用のシークレットを Secrets Manager で生成しなければならない
7. WHEN Memory Function が実行される THEN システムは CloudFront からのカスタムヘッダー（x-origin-verify）を検証しなければならない
8. WHEN カスタムヘッダーが無効または欠落している THEN システムは 403 Forbidden エラーを返却しなければならない

### 要件 8: 監視とロギング

**ユーザーストーリー:** 運用担当者として、システムの動作状況とエラーを監視したい。そのため、包括的なロギングとモニタリングが必要である。

#### 受入基準

1. WHEN Memory Function が実行される THEN システムは CloudWatch Logs にログを出力しなければならない
2. WHEN API Gateway がリクエストを受信する THEN システムはアクセスログを CloudWatch Logs に出力しなければならない
3. WHEN CloudWatch Logs が作成される THEN システムはログ保持期間を 1 週間に設定しなければならない
4. WHEN CloudWatch Logs が作成される THEN システムは開発環境用の削除ポリシー（RemovalPolicy.DESTROY）を設定しなければならない
5. WHEN Memory Function でエラーが発生する THEN システムはエラー詳細をログに記録しなければならない

### 要件 9: タグ付けとリソース管理

**ユーザーストーリー:** インフラ管理者として、リソースを適切に分類し管理したい。そのため、統一されたタグ付け戦略が必要である。

#### 受入基準

1. WHEN CDK スタックが作成される THEN システムはすべてのリソースに「Environment」タグを付与しなければならない
2. WHEN CDK スタックが作成される THEN システムはすべてのリソースに「Project」タグを付与しなければならない
3. WHEN CDK スタックが作成される THEN システムはすべてのリソースに「ManagedBy」タグ（値: CDK）を付与しなければならない
4. WHEN CDK スタックが作成される THEN システムはスタックレベルで Tags.of(this).add を使用してタグを一括適用しなければならない

### 要件 10: 開発環境での削除容易性

**ユーザーストーリー:** 開発者として、開発環境のリソースを簡単にクリーンアップしたい。そのため、cdk destroy 一発ですべてのリソースが削除される構成が必要である。

#### 受入基準

1. WHEN Frontend Bucket が作成される THEN システムは RemovalPolicy.DESTROY と autoDeleteObjects: true を設定しなければならない
2. WHEN Memory Table が作成される THEN システムは RemovalPolicy.DESTROY を設定しなければならない
3. WHEN CloudWatch Log Groups が作成される THEN システムは RemovalPolicy.DESTROY を設定しなければならない
4. WHEN CDK スタックが削除される THEN システムはすべてのステートフルリソースを完全に削除しなければならない
5. WHEN CDK スタックが作成される THEN システムは terminationProtection を false に設定しなければならない
