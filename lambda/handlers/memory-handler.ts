import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from "@aws-sdk/client-bedrock-runtime";
import {
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
} from "@aws-sdk/client-dynamodb";
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";

// 環境変数の取得
const TABLE_NAME = process.env.TABLE_NAME || "";
const MODEL_ID =
  process.env.MODEL_ID || "anthropic.claude-haiku-4-5-20251001-v1:0";
const AWS_REGION = process.env.AWS_REGION || "us-east-1";

// セキュリティ警告: ハードコードされた認証値は本番環境では使用不可
// 推奨: Secrets Managerまたは環境変数から取得すること
// 現在の実装はGitHubに公開されると誰でもAPI Gatewayに直接アクセス可能
// TODO: process.env.ORIGIN_VERIFY_SECRET を使用するか、Secrets Managerを実装すること
const DEV_ORIGIN_VERIFY_HEADER = "dev-cloudfront-origin-verify-12345";

// クライアントの初期化
const dynamoClient = new DynamoDBClient({ region: AWS_REGION });
const bedrockClient = new BedrockRuntimeClient({ region: AWS_REGION });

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
 * 開発環境用: ハードコードされた値で検証
 *
 * @param event API Gateway イベント
 * @returns 検証結果（true: 有効, false: 無効）
 */
function verifyOriginHeader(event: APIGatewayProxyEvent): boolean {
  // カスタムヘッダー（x-origin-verify）を取得
  // API Gatewayはヘッダー名を小文字に変換するため、小文字でアクセス
  const providedSecret = event.headers["x-origin-verify"];

  if (!providedSecret) {
    console.warn("Missing x-origin-verify header");
    return false;
  }

  // ハードコードされた値と比較
  return providedSecret === DEV_ORIGIN_VERIFY_HEADER;
}

/**
 * Lambda ハンドラー関数
 * GET /memories?userId={userId}&date={date} リクエストを処理
 *
 * 要件: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 6.1, 6.2, 6.3, 6.4, 7.4
 */
export const handler = async (
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> => {
  try {
    // デバッグ用: イベント全体をログ出力
    console.log("Received event", {
      headers: event.headers,
      queryStringParameters: event.queryStringParameters,
      path: event.path,
      httpMethod: event.httpMethod,
    });

    // 要件 7.4: CloudFrontからのカスタムヘッダーを検証
    // セキュリティ: CloudFront経由のアクセスのみを許可
    const isValidOrigin = verifyOriginHeader(event);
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
  date: string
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

    // 要件 6.1, 6.2: BedrockRuntimeClient を使用してAmazon Nova Liteを呼び出し
    const command = new InvokeModelCommand({
      modelId: MODEL_ID,
      contentType: "application/json",
      accept: "application/json",
      body: JSON.stringify({
        messages: [
          {
            role: "user",
            content: [
              {
                text: prompt,
              },
            ],
          },
        ],
        inferenceConfig: {
          maxTokens: 1000,
          temperature: 0.7,
        },
      }),
    });

    const response = await bedrockClient.send(command);

    if (!response.body) {
      throw new Error("AI service error");
    }

    // レスポンスをパース
    const responseBody = JSON.parse(new TextDecoder().decode(response.body));

    // 要件 6.4: タイトルと本文を抽出
    // Amazon Novaのレスポンスフォーマット: output.message.content[0].text
    const text = responseBody.output?.message?.content?.[0]?.text || "";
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
  memory: MemoryData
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
 *
 * セキュリティ: CloudFrontが単一のオリジンとして機能するため、
 * CORSヘッダーは不要（CloudFrontがCORSを処理）
 * API Gatewayへの直接アクセスは x-origin-verify ヘッダーで防止
 */
function createSuccessResponse(data: MemoryData): APIGatewayProxyResult {
  return {
    statusCode: 200,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  };
}

/**
 * エラーレスポンスを作成
 *
 * セキュリティ: CloudFrontが単一のオリジンとして機能するため、
 * CORSヘッダーは不要（CloudFrontがCORSを処理）
 */
function createErrorResponse(
  statusCode: number,
  message: string
): APIGatewayProxyResult {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ error: message }),
  };
}
