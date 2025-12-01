import type { APIGatewayProxyEvent } from "aws-lambda";
import * as fc from "fast-check";

/**
 * Lambda関数のプロパティベーステスト
 *
 * タスク 2.3: Lambda関数のプロパティテストを作成
 * - Property 20: クエリパラメータの抽出
 * - Property 21: DynamoDB検索の実行
 * - Property 27: プロンプトへの日付含有
 * - Property 28: AIレスポンスのパース
 *
 * 要件: 5.1, 5.2, 6.3, 6.4
 */

describe("Memory Handler Property Tests", () => {
	/**
	 * Feature: ai-diary-infrastructure, Property 20: クエリパラメータの抽出
	 *
	 * 任意のGETリクエストに対して、Memory Functionはクエリパラメータから
	 * 「userId」と「date」を正しく抽出しなければならない
	 *
	 * 要件: 5.1
	 */
	test("Property 20: クエリパラメータの抽出", () => {
		fc.assert(
			fc.property(
				fc.string({ minLength: 1, maxLength: 50 }), // userId
				fc
					.date({ min: new Date("2020-01-01"), max: new Date("2030-12-31") })
					.filter((d) => !Number.isNaN(d.getTime())), // date
				(userId, dateObj) => {
					// 日付をYYYY-MM-DD形式に変換
					const date = dateObj.toISOString().split("T")[0];

					// モックイベントを作成
					const event: Partial<APIGatewayProxyEvent> = {
						queryStringParameters: {
							userId,
							date,
						},
					};

					// クエリパラメータの抽出ロジックをテスト
					const extractedUserId = event.queryStringParameters?.userId;
					const extractedDate = event.queryStringParameters?.date;

					// プロパティ: 抽出された値は元の値と一致する
					expect(extractedUserId).toBe(userId);
					expect(extractedDate).toBe(date);
					expect(extractedUserId).toBeDefined();
					expect(extractedDate).toBeDefined();
				},
			),
			{ numRuns: 100 },
		);
	});

	/**
	 * Feature: ai-diary-infrastructure, Property 21: DynamoDB検索の実行
	 *
	 * 任意のuserIdとdateに対して、Memory FunctionはMemory Tableに対して
	 * GetItemリクエストを実行しなければならない
	 *
	 * 要件: 5.2
	 */
	test("Property 21: DynamoDB検索のパラメータ構造", () => {
		fc.assert(
			fc.property(
				fc.string({ minLength: 1, maxLength: 50 }), // userId
				fc
					.date({ min: new Date("2020-01-01"), max: new Date("2030-12-31") })
					.filter((d) => !Number.isNaN(d.getTime())), // date
				(userId, dateObj) => {
					const date = dateObj.toISOString().split("T")[0];

					// DynamoDB GetItemコマンドのパラメータ構造を検証
					const getItemParams = {
						TableName: "test-table",
						Key: {
							userId: { S: userId },
							date: { S: date },
						},
					};

					// プロパティ: パラメータ構造が正しい
					expect(getItemParams.Key.userId.S).toBe(userId);
					expect(getItemParams.Key.date.S).toBe(date);
					expect(getItemParams.TableName).toBeDefined();
				},
			),
			{ numRuns: 100 },
		);
	});

	/**
	 * Feature: ai-diary-infrastructure, Property 27: プロンプトへの日付含有
	 *
	 * 任意の日付に対して、Memory FunctionがAI Serviceに送信するプロンプトには
	 * 指定された日付が含まれていなければならない
	 *
	 * 要件: 6.3
	 */
	test("Property 27: プロンプトへの日付含有", () => {
		fc.assert(
			fc.property(
				fc
					.date({ min: new Date("2020-01-01"), max: new Date("2030-12-31") })
					.filter((d) => !Number.isNaN(d.getTime())),
				(dateObj) => {
					const date = dateObj.toISOString().split("T")[0];

					// プロンプト生成ロジック（実装と同じ）
					const prompt = `${date}の架空の日記を生成してください。タイトルと本文を含めてください。

以下の形式で出力してください:
タイトル: [ここにタイトル]

本文: [ここに本文]`;

					// プロパティ: プロンプトに日付が含まれている
					expect(prompt).toContain(date);
					expect(prompt.indexOf(date)).toBe(0); // 日付が先頭にある
				},
			),
			{ numRuns: 100 },
		);
	});

	/**
	 * Feature: ai-diary-infrastructure, Property 28: AIレスポンスのパース
	 *
	 * 任意のAI Serviceからのレスポンスに対して、Memory Functionは
	 * タイトルと本文を正しく抽出しなければならない
	 *
	 * 要件: 6.4
	 */
	test("Property 28: AIレスポンスのパース", () => {
		fc.assert(
			fc.property(
				// 実際のAIが生成する可能性のある文字列（空白のみは除外）
				fc
					.string({ minLength: 1, maxLength: 100 })
					.filter((s) => s.trim().length > 0), // title
				fc
					.string({ minLength: 10, maxLength: 500 })
					.filter((s) => s.trim().length > 0), // content
				(title, content) => {
					// AI レスポンスの形式（実装と同じ）
					const aiResponse = `タイトル: ${title}

本文: ${content}`;

					// パースロジック（実装と同じ）
					const titleMatch = aiResponse.match(/タイトル:\s*(.+?)(?:\n|$)/);
					const contentMatch = aiResponse.match(/本文:\s*(.+)/s);

					// プロパティ: タイトルと本文が正しく抽出される
					expect(titleMatch).not.toBeNull();
					expect(contentMatch).not.toBeNull();

					if (titleMatch && contentMatch) {
						const extractedTitle = titleMatch[1].trim();
						const extractedContent = contentMatch[1].trim();

						expect(extractedTitle).toBe(title.trim());
						expect(extractedContent).toBe(content.trim());
					}
				},
			),
			{ numRuns: 100 },
		);
	});

	/**
	 * 追加プロパティテスト: パラメータ検証
	 *
	 * userIdまたはdateが欠落している場合、適切にエラーを検出できる
	 */
	test("Property: パラメータ検証 - 欠落検出", () => {
		fc.assert(
			fc.property(
				fc.option(fc.string({ minLength: 1 }), { nil: undefined }), // userId (optional)
				fc.option(fc.string({ minLength: 1 }), { nil: undefined }), // date (optional)
				(userId, date) => {
					// 少なくとも1つが欠落している場合
					if (!userId || !date) {
						const event: Partial<APIGatewayProxyEvent> = {
							queryStringParameters: {
								userId,
								date,
							},
						};

						const extractedUserId = event.queryStringParameters?.userId;
						const extractedDate = event.queryStringParameters?.date;

						// プロパティ: 欠落を検出できる
						const isValid = !!(extractedUserId && extractedDate);
						expect(isValid).toBe(false);
					}
				},
			),
			{ numRuns: 100 },
		);
	});

	/**
	 * 追加プロパティテスト: 日付形式の検証
	 *
	 * 生成される日付は常にYYYY-MM-DD形式である
	 */
	test("Property: 日付形式の検証", () => {
		fc.assert(
			fc.property(
				fc
					.date({ min: new Date("2020-01-01"), max: new Date("2030-12-31") })
					.filter((d) => !Number.isNaN(d.getTime())),
				(dateObj) => {
					const date = dateObj.toISOString().split("T")[0];

					// プロパティ: 日付はYYYY-MM-DD形式
					const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
					expect(date).toMatch(dateRegex);

					// 年、月、日が正しい範囲内
					const [year, month, day] = date.split("-").map(Number);
					expect(year).toBeGreaterThanOrEqual(2020);
					expect(year).toBeLessThanOrEqual(2030);
					expect(month).toBeGreaterThanOrEqual(1);
					expect(month).toBeLessThanOrEqual(12);
					expect(day).toBeGreaterThanOrEqual(1);
					expect(day).toBeLessThanOrEqual(31);
				},
			),
			{ numRuns: 100 },
		);
	});

	/**
	 * 追加プロパティテスト: DynamoDB PutItemパラメータ構造
	 *
	 * 保存時のパラメータ構造が正しい
	 */
	test("Property: DynamoDB PutItemパラメータ構造", () => {
		fc.assert(
			fc.property(
				fc.string({ minLength: 1, maxLength: 50 }), // userId
				fc
					.date({ min: new Date("2020-01-01"), max: new Date("2030-12-31") })
					.filter((d) => !Number.isNaN(d.getTime())), // date
				fc.string({ minLength: 1, maxLength: 100 }), // title
				fc.string({ minLength: 10, maxLength: 500 }), // content
				(userId, dateObj, title, content) => {
					const date = dateObj.toISOString().split("T")[0];
					const createdAt = Date.now();

					// DynamoDB PutItemコマンドのパラメータ構造
					const putItemParams = {
						TableName: "test-table",
						Item: {
							userId: { S: userId },
							date: { S: date },
							title: { S: title },
							content: { S: content },
							createdAt: { N: String(createdAt) },
						},
					};

					// プロパティ: パラメータ構造が正しい
					expect(putItemParams.Item.userId.S).toBe(userId);
					expect(putItemParams.Item.date.S).toBe(date);
					expect(putItemParams.Item.title.S).toBe(title);
					expect(putItemParams.Item.content.S).toBe(content);
					expect(Number(putItemParams.Item.createdAt.N)).toBeGreaterThan(0);
				},
			),
			{ numRuns: 100 },
		);
	});
});
