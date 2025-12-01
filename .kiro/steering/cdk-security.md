# AWS CDK セキュリティの推奨事項

## IAM 権限管理

### 最小権限の原則

- **常に最小権限の原則を適用する**
- 必要な権限のみを付与し、過剰な権限を避ける
- ワイルドカード（`*`）の使用は最小限に抑える

### grant メソッドの使用

- **L2 コンストラクトの `grant` メソッドを優先的に使用する**
- CDK が自動的に最小権限の IAM ポリシーを生成する
- 手動で IAM ロールやポリシーを作成しない

## 利用可能な grant メソッド

### S3

- `grantRead()` - 読み取り権限
- `grantWrite()` - 書き込み権限
- `grantReadWrite()` - 読み書き権限
- `grantDelete()` - 削除権限
- `grantPut()` - オブジェクトの配置権限

### DynamoDB

- `grantReadData()` - データ読み取り権限
- `grantWriteData()` - データ書き込み権限
- `grantReadWriteData()` - データ読み書き権限
- `grantStreamRead()` - ストリーム読み取り権限

## データ保護

### 暗号化

- **すべてのデータは暗号化する**
- 保存時の暗号化（encryption at rest）を有効にする
- 転送時の暗号化（encryption in transit）を有効にする

### S3 バケット

- S3 マネージド暗号化を有効化
- HTTPS 通信を強制（enforceSSL: true）
- パブリックアクセスをブロック（BlockPublicAccess.BLOCK_ALL）

### DynamoDB テーブル

- AWS マネージド暗号化を有効化
- ポイントインタイムリカバリを有効化

## ログとモニタリング

### CloudWatch Logs

- すべてのリソースでログを有効にする
- ログの保持期間を適切に設定する（開発環境: 1 週間）
- 機密情報をログに出力しない

## セキュリティチェックリスト

デプロイ前に以下を確認:

- [ ] すべてのリソースで暗号化が有効
- [ ] IAM 権限は最小限に設定（grant メソッド使用）
- [ ] S3 バケットはパブリックアクセスブロック
- [ ] CloudFront は OAC を使用
- [ ] ログとモニタリングが有効
- [ ] DynamoDB はポイントインタイムリカバリ有効
