# AWS CDK 開発環境ガイド

このファイルは、開発環境に特化した設定とベストプラクティスをまとめたものです。

## 開発環境の定義

本プロジェクトにおける「開発環境」とは:

- ローカル開発やテスト用の AWS 環境
- 頻繁にリソースの作成・削除を繰り返す環境
- コスト最適化よりもクリーンアップの容易さを優先する環境

## 開発環境での最重要原則

### 1. 完全なクリーンアップを保証する

**目標**: `cdk destroy` 一発ですべてのリソースがきれいに削除される

**実装方法**:

- S3 バケット: `removalPolicy: RemovalPolicy.DESTROY` と `autoDeleteObjects: true` を設定
- DynamoDB テーブル: `removalPolicy: RemovalPolicy.DESTROY` を設定
- CloudWatch Logs: `removalPolicy: RemovalPolicy.DESTROY` を設定

### 2. ステートフルリソースの削除ポリシー一覧

以下のリソースには必ず `RemovalPolicy.DESTROY` を設定:

| リソースタイプ  | 必須設定                               | 追加設定                  |
| --------------- | -------------------------------------- | ------------------------- |
| S3 Bucket       | `removalPolicy: RemovalPolicy.DESTROY` | `autoDeleteObjects: true` |
| DynamoDB Table  | `removalPolicy: RemovalPolicy.DESTROY` | -                         |
| CloudWatch Logs | `removalPolicy: RemovalPolicy.DESTROY` | -                         |

### 3. 削除保護の無効化

開発環境では、CloudFormation スタックの削除保護を無効にする（`terminationProtection: false`）

## 開発環境での推奨設定

### コスト最適化

開発環境では最小限のリソースを使用:

- DynamoDB: オンデマンドモード（`billingMode: PAY_PER_REQUEST`）
- Lambda: 必要最小限のメモリ設定
- CloudFront: PriceClass 100（北米・ヨーロッパのみ）

### ログ保持期間

開発環境では短い保持期間を設定（1 週間）

## 開発ワークフロー

### デプロイ前のチェックリスト

```bash
# 1. 変更内容を確認
cdk diff

# 2. Biomeでコードチェック
npm run lint

# 3. テストを実行
npm test

# 4. デプロイ
cdk deploy
```

### クリーンアップの確認

```bash
# スタックを削除
cdk destroy

# 削除が完了したことを確認
aws cloudformation describe-stacks --stack-name YourStackName
# エラーが返ればスタックは削除されている
```

### トラブルシューティング

#### S3 バケットが削除できない場合

`autoDeleteObjects: true` を追加して、バケット内のオブジェクトも自動削除されるようにする

## 環境の切り替え

### コンテキスト値での環境判定

cdk.json で環境を定義し、スタック内で `this.node.tryGetContext("environment")` を使用して環境に応じた設定を適用する

## まとめ

開発環境では:

1. **すべてのステートフルリソースに `RemovalPolicy.DESTROY` を設定**
2. **S3 バケットには `autoDeleteObjects: true` を追加**
3. **削除保護機能は無効化**
4. **コストを抑えるため最小限のリソースを使用**
5. **ログ保持期間は短く設定**
6. **`cdk destroy` で完全にクリーンアップできることを確認**
