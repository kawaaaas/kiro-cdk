# CloudFront → API Gateway セキュリティ実装

## 概要

このドキュメントは、CloudFront 経由でのみ API Gateway にアクセスできるようにするセキュリティ実装について説明します。

## 実装方式

**カスタムヘッダー検証方式**を採用しています。

### アーキテクチャ

```
ユーザー → CloudFront → API Gateway → Lambda関数
                ↓
         カスタムヘッダー
         (x-origin-verify)
         + シークレット値
```

## セキュリティの仕組み

### 1. シークレット生成（ApiConstruct）

- AWS Secrets Manager でランダムなシークレット値を生成（32 文字）
- CloudFormation 出力として、シークレット ARN をエクスポート

```typescript
this.apiSecret = new secretsmanager.Secret(this, "ApiSecret", {
  description:
    "Secret header value for CloudFront to API Gateway authentication",
  generateSecretString: {
    excludePunctuation: true,
    includeSpace: false,
    passwordLength: 32,
  },
  removalPolicy: cdk.RemovalPolicy.DESTROY,
});
```

### 2. Lambda 関数への権限付与

- Lambda 関数に Secrets Manager への読み取り権限を付与
- 環境変数としてシークレット ARN を渡す

```typescript
this.apiSecret.grantRead(props.memoryFunction);
props.memoryFunction.addEnvironment("API_SECRET_ARN", this.apiSecret.secretArn);
```

### 3. Lambda 関数でのヘッダー検証

Lambda 関数は以下の手順でリクエストを検証します：

1. リクエストヘッダーから`x-origin-verify`を取得
2. Secrets Manager からシークレット値を取得（キャッシュ利用）
3. ヘッダー値とシークレット値を比較
4. 一致しない場合は 403 Forbidden を返却

```typescript
const isValidOrigin = await verifyOriginHeader(event);
if (!isValidOrigin) {
  return createErrorResponse(403, "Forbidden: Invalid origin");
}
```

### 4. CloudFront の設定（今後実装）

CloudFront のオリジン設定で、カスタムヘッダーを追加します：

```typescript
// CloudFront Constructで実装予定
customHeaders: [
  {
    headerName: "x-origin-verify",
    headerValue: secretValue, // Secrets Managerから取得
  },
],
```

## セキュリティ上の利点

### ✅ 直接アクセスの防止

- API Gateway への直接アクセスは 403 エラーになる
- CloudFront 経由のアクセスのみが許可される

### ✅ シークレットの安全な管理

- シークレット値は Secrets Manager で管理
- Lambda 実行環境でキャッシュされ、API 呼び出しを削減
- ローテーション可能（手動）

### ✅ 最小権限の原則

- Lambda 関数はシークレットの読み取り権限のみ
- `grantRead()`メソッドで自動的に最小権限を付与

### ✅ 監視とログ記録

- 不正なアクセス試行は CloudWatch Logs に記録
- IP アドレスと User-Agent も記録

```typescript
console.warn("Invalid origin header detected", {
  ip: event.requestContext.identity?.sourceIp,
  userAgent: event.headers["user-agent"],
});
```

## 要件との対応

| 要件 | 説明                              | 実装箇所                                     |
| ---- | --------------------------------- | -------------------------------------------- |
| 7.4  | 転送時の暗号化（HTTPS/TLS）を強制 | API Gateway（デフォルト HTTPS）+ Lambda 検証 |
| 7.1  | 最小権限の原則                    | `grantRead()`メソッド使用                    |
| 7.2  | 最小権限のみを付与                | Secrets Manager 読み取り権限のみ             |

## パフォーマンス最適化

### シークレットのキャッシュ

Lambda 実行環境の再利用時に、Secrets Manager への API 呼び出しを削減：

```typescript
let cachedSecret: string | null = null;

async function getApiSecret(): Promise<string> {
  if (cachedSecret) {
    return cachedSecret; // キャッシュから返却
  }
  // Secrets Managerから取得してキャッシュ
  cachedSecret = response.SecretString;
  return cachedSecret;
}
```

## 開発環境での考慮事項

### 削除ポリシー

開発環境では`cdk destroy`で完全に削除できるよう設定：

```typescript
removalPolicy: cdk.RemovalPolicy.DESTROY;
```

### コスト

- Secrets Manager: $0.40/月/シークレット
- API 呼び出し: $0.05/10,000 リクエスト（キャッシュにより削減）

## 本番環境への移行時の推奨事項

### より堅牢なセキュリティ

本番環境では以下の追加対策を検討：

1. **Lambda Authorizer**

   - より柔軟な認証ロジック
   - キャッシュ機能でパフォーマンス向上

2. **AWS WAF**

   - レート制限
   - IP アドレスフィルタリング
   - SQL インジェクション対策

3. **カスタムドメイン + ACM 証明書**

   - ブランド化されたドメイン
   - より強固な TLS 設定

4. **シークレットローテーション**
   - 定期的なシークレット更新
   - Lambda 関数での自動ローテーション

## トラブルシューティング

### 403 Forbidden エラーが発生する場合

1. CloudFront のカスタムヘッダー設定を確認
2. Secrets Manager のシークレット値を確認
3. Lambda 関数の CloudWatch Logs を確認

```bash
# CloudWatch Logsでエラーを確認
aws logs tail /aws/lambda/MemoryFunction --follow
```

### シークレット値の確認

```bash
# Secrets Managerからシークレット値を取得
aws secretsmanager get-secret-value \
  --secret-id <SECRET_ARN> \
  --query SecretString \
  --output text
```

## 参考資料

- [AWS 公式: CloudFront とカスタムオリジンのセキュリティ](https://docs.aws.amazon.com/whitepapers/latest/secure-content-delivery-amazon-cloudfront/custom-origin-with-cloudfront.html)
- [AWS 公式: API Gateway のセキュリティベストプラクティス](https://docs.aws.amazon.com/apigateway/latest/developerguide/security-best-practices.html)
- [AWS 公式: DDoS 対策 - API Gateway の保護](https://docs.aws.amazon.com/whitepapers/latest/aws-best-practices-ddos-resiliency/protecting-api-endpoints-bp4.html)
