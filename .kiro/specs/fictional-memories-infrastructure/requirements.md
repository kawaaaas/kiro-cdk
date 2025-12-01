# Requirements Document

## Introduction

「架空の記憶」は、ユーザーが指定した日付の架空の日記を生成 AI で作成し、閲覧できる Web アプリケーションです。本要件定義では、既に実装済みのフロントエンド（SPA）を配信するための AWS インフラストラクチャと、日記データの取得・生成を行うサーバーレスバックエンド API の構築要件を定義します。AWS CDK (TypeScript) を使用して Infrastructure as Code として実装します。

## Glossary

- **Frontend Application**: 静的ファイル（HTML, CSS, JavaScript）で構成されたシングルページアプリケーション
- **CDK Stack**: AWS Cloud Development Kit で定義されるインフラストラクチャのコード単位
- **Memory Entry**: ユーザー ID と日付に紐づく日記データ（タイトルと本文を含む）
- **AI Model**: Amazon Bedrock で提供される生成 AI モデル（Claude 3 Sonnet 等）
- **Origin Access Control (OAC)**: CloudFront から S3 への安全なアクセスを制御するメカニズム

## Requirements

### Requirement 1

**User Story:** As a system administrator, I want to deploy the frontend application to AWS, so that users can access the application via HTTPS with low latency globally.

#### Acceptance Criteria

1. WHEN the CDK Stack is deployed THEN the system SHALL create an S3 bucket configured for static website hosting
2. WHEN the S3 bucket is created THEN the system SHALL configure bucket policies to allow access only from CloudFront using Origin Access Control
3. WHEN the CloudFront distribution is created THEN the system SHALL configure it with the S3 bucket as the origin and enable HTTPS-only access
4. WHEN a user requests the application URL THEN the system SHALL serve the frontend files through CloudFront with appropriate caching headers
5. WHEN the CDK Stack outputs are generated THEN the system SHALL include the CloudFront distribution URL for frontend access

### Requirement 2

**User Story:** As a frontend developer, I want the API endpoint to be accessible from the frontend, so that the application can retrieve memory entries.

#### Acceptance Criteria

1. WHEN the CDK Stack is deployed THEN the system SHALL create an API Gateway REST API with CORS enabled
2. WHEN the API Gateway is configured THEN the system SHALL define a GET endpoint at `/memories` path
3. WHEN the API Gateway receives a request THEN the system SHALL forward it to the Lambda function for processing
4. WHEN the CDK Stack outputs are generated THEN the system SHALL include the API Gateway endpoint URL

### Requirement 3

**User Story:** As a backend developer, I want to implement Lambda functions that handle memory retrieval logic, so that the system can respond to API requests correctly.

#### Acceptance Criteria

1. WHEN the Lambda function is invoked THEN the system SHALL parse query parameters `userId` and `date` from the API Gateway event
2. WHEN query parameters are missing or invalid THEN the system SHALL return an error response with HTTP status 400
3. WHEN the Lambda function processes a request THEN the system SHALL have permissions to access DynamoDB and Amazon Bedrock
4. WHEN the Lambda function completes successfully THEN the system SHALL return a JSON response with HTTP status 200
5. WHEN the Lambda function encounters an error THEN the system SHALL log the error and return an appropriate error response

### Requirement 4

**User Story:** As a user, I want to retrieve existing memory entries from the database, so that I can view previously generated memories.

#### Acceptance Criteria

1. WHEN the Lambda function receives a valid request THEN the system SHALL query DynamoDB using `userId` as partition key and `date` as sort key
2. WHEN a matching memory entry exists in DynamoDB THEN the system SHALL retrieve the title and content fields
3. WHEN a memory entry is retrieved THEN the system SHALL return it as a JSON object containing `title` and `content` fields
4. WHEN the DynamoDB query completes THEN the system SHALL handle any database errors gracefully

### Requirement 5

**User Story:** As a user, I want the system to generate new memory entries when none exist, so that I can always get a memory for any requested date.

#### Acceptance Criteria

1. WHEN no memory entry exists for the given userId and date THEN the system SHALL invoke Amazon Bedrock to generate a fictional diary entry
2. WHEN invoking Amazon Bedrock THEN the system SHALL use the Claude 3 Sonnet model with appropriate prompt including the requested date
3. WHEN the AI model generates content THEN the system SHALL parse the response to extract title and content
4. WHEN AI generation completes successfully THEN the system SHALL save the generated memory entry to DynamoDB with userId and date as keys
5. WHEN the generated memory is saved THEN the system SHALL return it as a JSON response to the client

### Requirement 6

**User Story:** As a system architect, I want the DynamoDB table to be properly designed, so that data can be efficiently queried and stored.

#### Acceptance Criteria

1. WHEN the CDK Stack is deployed THEN the system SHALL create a DynamoDB table with `userId` as partition key (string type)
2. WHEN the DynamoDB table is created THEN the system SHALL configure `date` as sort key (string type)
3. WHEN the DynamoDB table is configured THEN the system SHALL use on-demand billing mode for cost optimization
4. WHEN memory entries are stored THEN the system SHALL include fields for `userId`, `date`, `title`, and `content`
5. WHERE TTL is configured THEN the system SHALL add a TTL attribute to automatically expire old entries

### Requirement 7

**User Story:** As a security engineer, I want all AWS resources to follow security best practices, so that the application is protected against common vulnerabilities.

#### Acceptance Criteria

1. WHEN the S3 bucket is created THEN the system SHALL block all public access by default
2. WHEN the Lambda function is created THEN the system SHALL use the principle of least privilege for IAM permissions
3. WHEN the API Gateway is configured THEN the system SHALL enable request validation and throttling
4. WHEN CloudFront is configured THEN the system SHALL enforce HTTPS and use security headers
5. WHEN environment variables contain sensitive data THEN the system SHALL encrypt them at rest

### Requirement 8

**User Story:** As a DevOps engineer, I want the CDK code to be well-structured and maintainable, so that the infrastructure can be easily updated and extended.

#### Acceptance Criteria

1. WHEN the CDK Stack is defined THEN the system SHALL use L2 or L3 constructs where available
2. WHEN resources are created THEN the system SHALL use descriptive names and tags for identification
3. WHEN the CDK code is written THEN the system SHALL follow TypeScript best practices and type safety
4. WHEN dependencies exist between resources THEN the system SHALL explicitly define them in the CDK code
5. WHEN the Stack is synthesized THEN the system SHALL produce valid CloudFormation templates without errors
