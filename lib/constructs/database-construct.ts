import * as cdk from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import { Construct } from "constructs";

/**
 * データベースコンストラクト
 *
 * 責務: DynamoDB Memory Tableの管理
 *
 * 公開プロパティ:
 * - memoryTable: 日記データを保存するDynamoDBテーブル
 *
 * 実装内容:
 * - パーティションキーとソートキーの設定
 * - オンデマンド課金モードの設定
 * - 暗号化とポイントインタイムリカバリの有効化
 * - 開発環境用の削除ポリシー設定
 *
 * 要件: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 10.2
 */
export class DatabaseConstruct extends Construct {
	/**
	 * 日記データを保存するDynamoDBテーブル
	 */
	public readonly memoryTable: dynamodb.Table;

	constructor(scope: Construct, id: string) {
		super(scope, id);

		// DynamoDB Memory Table の作成
		// 要件: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 10.2
		this.memoryTable = new dynamodb.Table(this, "MemoryTable", {
			// パーティションキー: userId (要件 4.1)
			partitionKey: {
				name: "userId",
				type: dynamodb.AttributeType.STRING,
			},
			// ソートキー: date (要件 4.2)
			sortKey: {
				name: "date",
				type: dynamodb.AttributeType.STRING,
			},
			// オンデマンド課金モード (要件 4.3)
			billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
			// 暗号化を有効化 (要件 4.4)
			encryption: dynamodb.TableEncryption.AWS_MANAGED,
			// ポイントインタイムリカバリを有効化 (要件 4.6)
			pointInTimeRecoverySpecification: {
				pointInTimeRecoveryEnabled: true,
			},
			// 開発環境用の削除ポリシー (要件 4.5, 10.2)
			removalPolicy: cdk.RemovalPolicy.DESTROY,
		});
	}
}
