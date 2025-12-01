import {
	BedrockRuntimeClient,
	InvokeModelCommand,
} from "@aws-sdk/client-bedrock-runtime";
import {
	DynamoDBClient,
	GetItemCommand,
	PutItemCommand,
} from "@aws-sdk/client-dynamodb";
import {
	GetSecretValueCommand,
	SecretsManagerClient,
} from "@aws-sdk/client-secrets-manager";
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";

// 環境変数の取得
const TABLE_NAME = process.env.TABLE_NAME || "";
const MODEL_ID =
	process.env.MODEL_ID || "anthropic.claude-haiku-4-5-20251001-v1:0";
const API_SECRET_ARN = process.env.API_SECRET_ARN || "";
const AWS_REGION = process.env.AWS_REGION || "us-east-1";

// クライアントの初期化
const dynamoClient = new DynamoDBClient({ region: AWS_REGION });
const bedrockClient = new BedrockRuntimeClient({ region: AWS_REGION });
const secretsClient = new SecretsManagerClient({ region: AWS_REGION });

// シークレットのキャッシュ（Lambda実行環境の再利用時にAPI呼び出しを削減）
let cachedSecret: string | null = null;

/**
 * メモリデータの型定義
 */
interface MemoryData {
	title: string;
	content: string;
}

/**
 * CloudFrontからのカスタムヘッダーを検証
 * 要件 7.4: 転送時の暗号化（HTTPS/TLS）を強制
 *
 * @param event API Gateway イベント
 * @returns 検証結果（true: 有効, false: 無効）
 */
async function verifyOriginHeader(
	event: APIGatewayProxyEvent,
): Promise<boolean> {
	try {
		// カスタムヘッダー（x-origin-verify）を取得
		// API Gatewayはヘッダー名を小文字に変換するため、小文字でアクセス
		const providedSecret = event.headers["x-origin-verify"];

		if (!providedSecret) {
			console.warn("Missing x-origin-verify header");
			return false;
		}

		// Secrets Managerからシークレット値を取得（キャッシュ利用）
		const expectedSecret = await getApiSecret();

		// シークレット値を比較
		return providedSecret === expectedSecret;
	} catch (error) {
		console.error("Error verifying origin header", {
			error: error instanceof Error ? error.message : String(error),
		});
		// エラー時は安全側に倒してアクセスを拒否
		return false;
	}
}

/**
 * Secrets ManagerからAPIシークレットを取得
 * Lambda実行環境の再利用時にキャッシュを使用してAPI呼び出しを削減
 *
 * @returns APIシークレット値
 */
async function getApiSecret(): Promise<string> {
	// キャッシュがあればそれを返す
	if (cachedSecret !== null) {
		return cachedSecret;
	}

	try {
		const command = new GetSecretValueCommand({
			SecretId: API_SECRET_ARN,
		});

		const response = await secretsClient.send(command);

		if (!response.SecretString) {
			throw new Error("Secret value is empty");
		}

		// キャッシュに保存
		cachedSecret = response.SecretString;
		return response.SecretString;
	} catch (error) {
		console.error("Error retrieving secret from Secrets Manager", {
			error: error instanceof Error ? error.message : String(error),
			secretArn: API_SECRET_ARN,
		});
		throw new Error("Failed to retrieve API secret");
	}
}

/**
 * Lambda ハンドラー関数
 * GET /memories?userId={userId}&date={date} リクエストを処理
 *
 * 要件: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 6.1, 6.2, 6.3, 6.4, 7.4
 */
export const handler = async (
	event: APIGatewayProxyEvent,
): Promise<APIGatewayProxyResult> => {
	try {
		// 要件 7.4: CloudFrontからのカスタムヘッダーを検証
		// セキュリティ: CloudFront経由のアクセスのみを許可
		const isValidOrigin = await verifyOriginHeader(event);
		if (!isValidOrigin) {
			console.warn("Invalid origin header detected", {
				ip: event.requestContext.identity?.sourceIp,
				userAgent: event.headers["user-agent"],
			});
			return createErrorResponse(403, "Forbidden: Invalid origin");
		}

		// 要件 5.1: クエリパラメータから userId と date を抽出
		const userId = event.queryStringParameters?.userId;
		const date = event.queryStringParameters?.date;

		// パラメータ検証
		if (!userId || !date) {
			console.error("Missing required parameters", { userId, date });
			return createErrorResponse(400, "userId and date are required");
		}

		console.log("Processing request", { userId, date });

		// 要件 5.2: DynamoDB から既存データを検索
		const existingMemory = await getMemoryFromDB(userId, date);

		if (existingMemory) {
			// 要件 5.3: 既存データが存在する場合は返却
			console.log("Found existing memory", { userId, date });
			return createSuccessResponse(existingMemory);
		}

		// 要件 5.4: データが存在しない場合は AI で生成
		console.log("No existing memory found, generating with AI", {
			userId,
			date,
		});
		const generatedMemory = await generateMemoryWithAI(date);

		// 要件 5.5: 生成されたデータを DynamoDB に保存
		await saveMemoryToDB(userId, date, generatedMemory);

		// 要件 5.6: 生成されたデータを返却
		console.log("Successfully generated and saved memory", { userId, date });
		return createSuccessResponse(generatedMemory);
	} catch (error) {
		// 要件 5.7, 8.5: エラーハンドリングとログ記録
		console.error("Error processing request", {
			error: error instanceof Error ? error.message : String(error),
			stack: error instanceof Error ? error.stack : undefined,
		});

		// エラーの種類に応じて適切なステータスコードを返却
		if (error instanceof Error) {
			if (error.message.includes("Database connection error")) {
				return createErrorResponse(500, "Database connection error");
			}
			if (error.message.includes("AI service error")) {
				return createErrorResponse(500, "AI service error");
			}
			if (error.message.includes("Failed to parse AI response")) {
				return createErrorResponse(500, "Failed to parse AI response");
			}
		}

		return createErrorResponse(500, "Internal server error");
	}
};

/**
 * DynamoDB からメモリデータを取得
 * 要件 5.2
 */
async function getMemoryFromDB(
	userId: string,
	date: string,
): Promise<MemoryData | null> {
	try {
		const command = new GetItemCommand({
			TableName: TABLE_NAME,
			Key: {
				userId: { S: userId },
				date: { S: date },
			},
		});

		const response = await dynamoClient.send(command);

		if (!response.Item) {
			return null;
		}

		return {
			title: response.Item.title?.S || "",
			content: response.Item.content?.S || "",
		};
	} catch (error) {
		console.error("DynamoDB error", {
			error: error instanceof Error ? error.message : String(error),
		});
		throw new Error("Database connection error");
	}
}

/**
 * AI を使用してメモリデータを生成
 * 要件 5.4, 6.1, 6.2, 6.3, 6.4
 */
async function generateMemoryWithAI(date: string): Promise<MemoryData> {
	try {
		// 要件 6.3: 日付を含むプロンプトを生成
		const prompt = `${date}の架空の日記を生成してください。タイトルと本文を含めてください。

以下の形式で出力してください:
タイトル: [ここにタイトル]

本文: [ここに本文]`;

		// 要件 6.1, 6.2: BedrockRuntimeClient を使用して Claude Haiku 4.5 を呼び出し
		const command = new InvokeModelCommand({
			modelId: MODEL_ID,
			contentType: "application/json",
			accept: "application/json",
			body: JSON.stringify({
				anthropic_version: "bedrock-2023-05-31",
				max_tokens: 1000,
				messages: [
					{
						role: "user",
						content: prompt,
					},
				],
			}),
		});

		const response = await bedrockClient.send(command);

		if (!response.body) {
			throw new Error("AI service error");
		}

		// レスポンスをパース
		const responseBody = JSON.parse(new TextDecoder().decode(response.body));

		// 要件 6.4: タイトルと本文を抽出
		const text = responseBody.content?.[0]?.text || "";
		const memory = parseAIResponse(text);

		return memory;
	} catch (error) {
		console.error("Bedrock error", {
			error: error instanceof Error ? error.message : String(error),
		});
		throw new Error("AI service error");
	}
}

/**
 * AI レスポンスからタイトルと本文を抽出
 * 要件 6.4
 */
function parseAIResponse(text: string): MemoryData {
	try {
		// タイトルと本文を抽出
		const titleMatch = text.match(/タイトル:\s*(.+?)(?:\n|$)/);
		const contentMatch = text.match(/本文:\s*(.+)/s);

		if (!titleMatch || !contentMatch) {
			throw new Error("Failed to parse AI response");
		}

		return {
			title: titleMatch[1].trim(),
			content: contentMatch[1].trim(),
		};
	} catch (error) {
		console.error("Parse error", {
			error: error instanceof Error ? error.message : String(error),
			text,
		});
		throw new Error("Failed to parse AI response");
	}
}

/**
 * メモリデータを DynamoDB に保存
 * 要件 5.5
 */
async function saveMemoryToDB(
	userId: string,
	date: string,
	memory: MemoryData,
): Promise<void> {
	try {
		const command = new PutItemCommand({
			TableName: TABLE_NAME,
			Item: {
				userId: { S: userId },
				date: { S: date },
				title: { S: memory.title },
				content: { S: memory.content },
				createdAt: { N: String(Date.now()) },
			},
		});

		await dynamoClient.send(command);
	} catch (error) {
		console.error("DynamoDB save error", {
			error: error instanceof Error ? error.message : String(error),
		});
		throw new Error("Database connection error");
	}
}

/**
 * 成功レスポンスを作成
 */
function createSuccessResponse(data: MemoryData): APIGatewayProxyResult {
	return {
		statusCode: 200,
		headers: {
			"Content-Type": "application/json",
			"Access-Control-Allow-Origin": "*",
		},
		body: JSON.stringify(data),
	};
}

/**
 * エラーレスポンスを作成
 */
function createErrorResponse(
	statusCode: number,
	message: string,
): APIGatewayProxyResult {
	return {
		statusCode,
		headers: {
			"Content-Type": "application/json",
			"Access-Control-Allow-Origin": "*",
		},
		body: JSON.stringify({ error: message }),
	};
}
