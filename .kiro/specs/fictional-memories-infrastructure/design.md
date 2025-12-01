# Design Document

## Overview

本設計では、「架空の記憶」Web アプリケーションのインフラストラクチャとバックエンド API を AWS CDK (TypeScript) で実装します。フロントエンドは S3 + CloudFront で配信し、バックエンドは API Gateway + Lambda + DynamoDB のサーバーレス構成とします。日記データが存在しない場合は Amazon Bedrock を使用して AI が生成します。

## Architecture

### High-Level Architecture

```
┌─────────────┐
│   User      │
└──────┬──────┘
       │ HTTPS
       ▼
┌─────────────────┐
│  CloudFront     │ (CDN)
└────┬────────────┘
     │
     ├─────────────────┐
     │                 │
     ▼                 ▼
┌─────────┐      ┌──────────────┐
│   S3    │      │ API Gateway  │
│ (Static)│      │  (REST API)  │
└─────────┘      └──────┬───────┘
                        │
                        ▼
                 ┌──────────────┐
                 │   Lambda     │
                 │  (Node.js)   │
                 └──┬────────┬──┘
                    │        │
         ┌──────────┘        └──────────┐
         ▼                              ▼
    ┌─────────┐                  ┌──────────┐
    │DynamoDB │                  │ Bedrock  │
    │ (Table) │                  │ (Claude) │
    └─────────┘                  └──────────┘
```

### Component Responsibilities

- **CloudFront**: HTTPS 配信、キャッシング、OAC による S3 保護
- **S3**: 静的ファイルストレージ
- **API Gateway**: HTTPS エンドポイント、CORS、リクエストルーティング
- **Lambda**: ビジネスロジック実行、DynamoDB/Bedrock 連携
- **DynamoDB**: 日記データの永続化
- **Bedrock**: AI 日記生成

## Components and Interfaces

### 1. CDK Stack Structure

```typescript
// Main Stack
class FictionalMemoriesStack extends cdk.Stack {
  // Frontend resources
  private frontendBucket: s3.Bucket;
  private distribution: cloudfront.Distribution;

  // Backend resources
  private memoryTable: dynamodb.Table;
  private memoryFunction: lambda.Function;
  private api: apigateway.RestApi;
}
```

### 2. Frontend Infrastructure

#### S3 Bucket Configuration

- Bucket name: Auto-generated or parameterized
- Public access: Blocked
- Encryption: AES256 (default)
- Versioning: Optional
- Access: CloudFront OAC only

#### CloudFront Distribution

- Origin: S3 bucket with OAC
- Default root object: `index.html`
- Viewer protocol policy: Redirect HTTP to HTTPS
- Cache behavior: Cache static assets, no-cache for index.html
- Error responses: SPA routing (404 → index.html)

### 3. Backend API

#### API Gateway REST API

- Endpoint type: Regional
- CORS: Enabled for frontend domain
- Resource: `/memories`
- Method: GET
- Integration: Lambda proxy integration
- Request validation: Query parameters required

#### Lambda Function

- Runtime: Node.js 18.x or later
- Handler: `index.handler`
- Memory: 512 MB (adjustable)
- Timeout: 30 seconds
- Environment variables:
  - `TABLE_NAME`: DynamoDB table name
  - `BEDROCK_MODEL_ID`: Claude model identifier (e.g., `anthropic.claude-3-sonnet-20240229-v1:0`)
  - `AWS_REGION`: Deployment region

#### IAM Permissions

Lambda execution role requires:

- `dynamodb:GetItem` on memory table
- `dynamodb:PutItem` on memory table
- `bedrock:InvokeModel` on specified model
- CloudWatch Logs write permissions

### 4. Data Storage

#### DynamoDB Table Schema

```
Table: MemoryEntries
- Partition Key: userId (String)
- Sort Key: date (String, format: YYYY-MM-DD)
- Attributes:
  - title (String)
  - content (String)
  - createdAt (Number, timestamp)
  - ttl (Number, optional, Unix timestamp)
- Billing: On-demand
- Point-in-time recovery: Enabled (optional)
```

## Data Models

### API Request Model

```typescript
// GET /memories?userId={userId}&date={date}
interface MemoryRequest {
  userId: string; // Required, user identifier
  date: string; // Required, format: YYYY-MM-DD
}
```

### API Response Model

```typescript
interface MemoryResponse {
  userId: string;
  date: string;
  title: string;
  content: string;
  source: "database" | "generated";
}
```

### DynamoDB Item Model

```typescript
interface MemoryItem {
  userId: string; // Partition key
  date: string; // Sort key (YYYY-MM-DD)
  title: string;
  content: string;
  createdAt: number; // Unix timestamp
  ttl?: number; // Optional, Unix timestamp for expiration
}
```

### Bedrock Request/Response

```typescript
// Bedrock InvokeModel request body
interface BedrockRequest {
  anthropic_version: string;
  max_tokens: number;
  messages: Array<{
    role: "user";
    content: string;
  }>;
}

// Bedrock response
interface BedrockResponse {
  content: Array<{
    type: "text";
    text: string;
  }>;
  // ... other fields
}
```

## Correctness Properties

_A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees._

### Infrastructure Properties

Property 1: CDK synthesis produces valid CloudFormation
_For any_ CDK Stack configuration, running `cdk synth` should complete without errors and produce a valid CloudFormation template
**Validates: Requirements 8.5**

### Lambda Function Properties

Property 2: Query parameter parsing
_For any_ valid API Gateway event with userId and date query parameters, the Lambda function should successfully parse and extract both values
**Validates: Requirements 3.1**

Property 3: Invalid input rejection
_For any_ API Gateway event with missing or invalid query parameters (missing userId, missing date, or invalid date format), the Lambda function should return HTTP status 400 with an error message
**Validates: Requirements 3.2**

Property 4: Successful response format
_For any_ valid request that completes successfully (either from database or AI generation), the Lambda function should return HTTP status 200 with a JSON response containing userId, date, title, content, and source fields
**Validates: Requirements 3.4, 4.3, 5.5**

Property 5: Error handling and logging
_For any_ error condition (database error, Bedrock error, or unexpected error), the Lambda function should log the error details and return an appropriate HTTP error status (4xx or 5xx) with an error message
**Validates: Requirements 3.5, 4.4**

### Database Interaction Properties

Property 6: DynamoDB query key usage
_For any_ valid userId and date combination, the Lambda function should query DynamoDB using userId as the partition key and date as the sort key
**Validates: Requirements 4.1**

Property 7: Retrieved data completeness
_For any_ memory entry that exists in DynamoDB, the retrieved item should contain title and content fields, and these should be included in the response
**Validates: Requirements 4.2, 4.3**

Property 8: Stored data structure
_For any_ memory entry saved to DynamoDB (whether generated or not), the item should include userId, date, title, content, and createdAt fields
**Validates: Requirements 6.4**

### AI Generation Properties

Property 9: Bedrock invocation on missing data
_For any_ userId and date combination where no DynamoDB entry exists, the Lambda function should invoke Amazon Bedrock to generate a fictional diary entry
**Validates: Requirements 5.1**

Property 10: Bedrock prompt includes date
_For any_ Bedrock invocation, the prompt sent to the model should include the requested date in a format that instructs the AI to generate a diary entry for that specific date
**Validates: Requirements 5.2**

Property 11: AI response parsing
_For any_ valid Bedrock response, the Lambda function should successfully parse and extract title and content from the generated text
**Validates: Requirements 5.3**

Property 12: Generated memory persistence
_For any_ successfully generated memory entry, the Lambda function should save it to DynamoDB with the correct userId and date keys before returning the response
**Validates: Requirements 5.4, 5.5**

## Error Handling

### Lambda Function Error Scenarios

1. **Missing Query Parameters**

   - Status: 400 Bad Request
   - Response: `{ "error": "Missing required parameter: userId or date" }`

2. **Invalid Date Format**

   - Status: 400 Bad Request
   - Response: `{ "error": "Invalid date format. Expected YYYY-MM-DD" }`

3. **DynamoDB Error**

   - Status: 500 Internal Server Error
   - Response: `{ "error": "Database error occurred" }`
   - Action: Log full error details to CloudWatch

4. **Bedrock Invocation Error**

   - Status: 500 Internal Server Error
   - Response: `{ "error": "AI generation failed" }`
   - Action: Log full error details to CloudWatch

5. **Bedrock Response Parsing Error**

   - Status: 500 Internal Server Error
   - Response: `{ "error": "Failed to parse AI response" }`
   - Action: Log response content for debugging

6. **DynamoDB Put Error (after generation)**
   - Status: 500 Internal Server Error
   - Response: `{ "error": "Failed to save generated memory" }`
   - Action: Log error but still return generated content to user

### CDK Deployment Error Handling

- Use CDK context values for environment-specific configuration
- Validate required parameters before synthesis
- Use CloudFormation rollback on deployment failure
- Implement proper error messages in custom resources if used

## Testing Strategy

### Unit Testing

Unit tests will verify specific behaviors and edge cases:

1. **Lambda Handler Tests**

   - Test with valid query parameters
   - Test with missing userId
   - Test with missing date
   - Test with invalid date format (e.g., "2024/01/01", "01-01-2024")
   - Test with empty string parameters

2. **DynamoDB Integration Tests**

   - Test successful retrieval of existing memory
   - Test handling of non-existent memory
   - Test error handling for DynamoDB failures

3. **Bedrock Integration Tests**

   - Test successful AI generation
   - Test prompt construction with various dates
   - Test response parsing with different AI outputs
   - Test error handling for Bedrock failures

4. **CDK Infrastructure Tests**
   - Test CloudFormation template synthesis
   - Verify S3 bucket has public access blocked
   - Verify CloudFront has HTTPS enforcement
   - Verify API Gateway has CORS enabled
   - Verify Lambda has correct IAM permissions
   - Verify DynamoDB table has correct key schema

### Property-Based Testing

Property-based tests will verify universal behaviors across many inputs using **fast-check** library for TypeScript/Node.js. Each property test should run a minimum of 100 iterations.

1. **Property 2: Query parameter parsing**

   - Generate random valid userId (alphanumeric strings) and date (YYYY-MM-DD format)
   - Verify Lambda successfully parses both values
   - **Feature: fictional-memories-infrastructure, Property 2: Query parameter parsing**

2. **Property 3: Invalid input rejection**

   - Generate random invalid inputs (missing fields, wrong date formats)
   - Verify Lambda returns 400 status
   - **Feature: fictional-memories-infrastructure, Property 3: Invalid input rejection**

3. **Property 4: Successful response format**

   - Generate random valid requests
   - Verify response has 200 status and contains all required fields
   - **Feature: fictional-memories-infrastructure, Property 4: Successful response format**

4. **Property 6: DynamoDB query key usage**

   - Generate random userId and date combinations
   - Verify DynamoDB query uses correct partition and sort keys
   - **Feature: fictional-memories-infrastructure, Property 6: DynamoDB query key usage**

5. **Property 8: Stored data structure**

   - Generate random memory entries
   - Verify saved items contain all required fields
   - **Feature: fictional-memories-infrastructure, Property 8: Stored data structure**

6. **Property 10: Bedrock prompt includes date**
   - Generate random dates
   - Verify Bedrock prompts contain the requested date
   - **Feature: fictional-memories-infrastructure, Property 10: Bedrock prompt includes date**

### Testing Tools

- **Jest**: Unit testing framework
- **fast-check**: Property-based testing library
- **aws-cdk-lib/assertions**: CDK infrastructure testing
- **AWS SDK Mock**: Mock AWS services for unit tests

### Test Execution Strategy

1. Run unit tests first to verify specific examples and edge cases
2. Run property-based tests to verify general correctness across many inputs
3. Run CDK synthesis tests to verify infrastructure configuration
4. Use mocks for AWS services in unit tests to avoid actual API calls
5. Consider integration tests in a separate test environment for end-to-end validation

## Implementation Notes

### CDK Best Practices

1. **Use L2/L3 Constructs**: Prefer higher-level constructs like `aws-s3.Bucket` over L1 `CfnBucket`
2. **Resource Naming**: Use logical names with project prefix
3. **Tagging**: Add tags for cost allocation and resource management
4. **Outputs**: Export important values (URLs, ARNs) as stack outputs
5. **Environment Variables**: Use CDK context or environment variables for configuration

### Lambda Implementation

1. **Handler Structure**: Separate handler from business logic for testability
2. **Error Handling**: Use try-catch blocks and return proper HTTP responses
3. **Logging**: Use structured logging with context (userId, date, requestId)
4. **AWS SDK v3**: Use modular AWS SDK v3 for smaller bundle size
5. **Environment Variables**: Read configuration from environment at startup

### Bedrock Prompt Design

Example prompt structure:

```
You are a creative writer. Generate a fictional diary entry for the date {date}.

Requirements:
- Write in first person
- Include a title (one line)
- Write 2-3 paragraphs of content
- Make it believable but creative

Format your response as:
Title: [title here]
Content: [content here]
```

### DynamoDB Access Patterns

- **Primary Access**: Get item by userId and date (GetItem)
- **Write Pattern**: Put item with userId, date, title, content, createdAt
- **Optional**: Add GSI for querying by date across users (if needed in future)

### Security Considerations

1. **S3 Bucket**: Block public access, use OAC for CloudFront
2. **API Gateway**: Enable CORS with specific origins, add throttling
3. **Lambda**: Least privilege IAM, encrypt environment variables
4. **DynamoDB**: Encryption at rest enabled by default
5. **CloudFront**: HTTPS only, security headers (CSP, X-Frame-Options)

### Cost Optimization

1. **DynamoDB**: On-demand billing for unpredictable traffic
2. **Lambda**: Right-size memory allocation (512MB starting point)
3. **CloudFront**: Use appropriate cache TTLs
4. **S3**: Use lifecycle policies if needed
5. **Bedrock**: Cache generated memories to reduce API calls

## Deployment Process

1. **Prerequisites**:

   - AWS CLI configured with appropriate credentials
   - Node.js 18+ installed
   - AWS CDK CLI installed (`npm install -g aws-cdk`)

2. **Bootstrap** (first time only):

   ```bash
   cdk bootstrap aws://ACCOUNT-ID/REGION
   ```

3. **Synthesize**:

   ```bash
   cdk synth
   ```

4. **Deploy**:

   ```bash
   cdk deploy
   ```

5. **Post-Deployment**:

   - Note the CloudFront URL from stack outputs
   - Note the API Gateway URL from stack outputs
   - Upload frontend files to S3 bucket
   - Test API endpoint

6. **Cleanup**:
   ```bash
   cdk destroy
   ```
