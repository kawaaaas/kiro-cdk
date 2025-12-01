# Implementation Plan

- [ ] 1. Set up CDK project structure and dependencies

  - Install required CDK libraries (@aws-cdk/aws-s3, @aws-cdk/aws-cloudfront, @aws-cdk/aws-apigateway, @aws-cdk/aws-lambda, @aws-cdk/aws-dynamodb)
  - Install AWS SDK v3 packages for Lambda (@aws-sdk/client-dynamodb, @aws-sdk/lib-dynamodb, @aws-sdk/client-bedrock-runtime)
  - Configure TypeScript for both CDK and Lambda code
  - Set up testing framework (Jest) and fast-check for property-based testing
  - _Requirements: 8.1, 8.3, 8.5_

- [ ] 2. Implement DynamoDB table in CDK Stack

  - Create DynamoDB table with userId (partition key) and date (sort key)
  - Configure on-demand billing mode
  - Enable encryption at rest
  - Add optional TTL configuration
  - Export table name as environment variable for Lambda
  - _Requirements: 6.1, 6.2, 6.3, 6.5_

- [ ] 2.1 Write unit tests for DynamoDB table configuration

  - Verify table has correct partition key (userId, String)
  - Verify table has correct sort key (date, String)
  - Verify billing mode is on-demand
  - _Requirements: 6.1, 6.2, 6.3_

- [ ] 3. Implement Lambda function for memory retrieval and generation

  - Create Lambda function handler with TypeScript
  - Implement query parameter parsing (userId, date)
  - Implement input validation (check required parameters, validate date format YYYY-MM-DD)
  - Implement DynamoDB GetItem operation
  - Implement conditional logic: if data exists, return it; if not, proceed to AI generation
  - _Requirements: 3.1, 3.2, 4.1, 4.2, 4.3_

- [ ] 3.1 Write property test for query parameter parsing

  - **Property 2: Query parameter parsing**
  - **Validates: Requirements 3.1**

- [ ] 3.2 Write property test for invalid input rejection

  - **Property 3: Invalid input rejection**
  - **Validates: Requirements 3.2**

- [ ] 3.3 Write property test for DynamoDB query key usage

  - **Property 6: DynamoDB query key usage**
  - **Validates: Requirements 4.1**

- [ ] 3.4 Write unit tests for Lambda handler edge cases

  - Test with missing userId parameter
  - Test with missing date parameter
  - Test with invalid date format (e.g., "2024/01/01", "01-01-2024")
  - Test with empty string parameters
  - _Requirements: 3.2_

- [ ] 4. Implement Amazon Bedrock integration for AI generation

  - Create Bedrock client using AWS SDK v3
  - Implement prompt construction with date parameter
  - Invoke Bedrock InvokeModel API with Claude 3 Sonnet model
  - Parse Bedrock response to extract title and content
  - Handle Bedrock API errors gracefully
  - _Requirements: 5.1, 5.2, 5.3_

- [ ] 4.1 Write property test for Bedrock prompt includes date

  - **Property 10: Bedrock prompt includes date**
  - **Validates: Requirements 5.2**

- [ ] 4.2 Write property test for AI response parsing

  - **Property 11: AI response parsing**
  - **Validates: Requirements 5.3**

- [ ] 4.3 Write unit tests for Bedrock integration

  - Test successful AI generation with mocked Bedrock response
  - Test prompt construction with various dates
  - Test error handling for Bedrock API failures
  - Test response parsing with different AI output formats
  - _Requirements: 5.1, 5.2, 5.3_

- [ ] 5. Implement memory persistence after AI generation

  - Implement DynamoDB PutItem operation for generated memories
  - Include all required fields: userId, date, title, content, createdAt
  - Handle DynamoDB write errors
  - Return generated memory to client even if save fails (log error)
  - _Requirements: 5.4, 5.5, 6.4_

- [ ] 5.1 Write property test for generated memory persistence

  - **Property 12: Generated memory persistence**
  - **Validates: Requirements 5.4, 5.5**

- [ ] 5.2 Write property test for stored data structure

  - **Property 8: Stored data structure**
  - **Validates: Requirements 6.4**

- [ ] 6. Implement comprehensive error handling and logging

  - Add try-catch blocks for all AWS SDK operations
  - Implement structured logging with context (userId, date, requestId)
  - Return appropriate HTTP status codes (400 for client errors, 500 for server errors)
  - Include error messages in response body
  - Log full error details to CloudWatch for debugging
  - _Requirements: 3.5, 4.4_

- [ ] 6.1 Write property test for error handling and logging

  - **Property 5: Error handling and logging**
  - **Validates: Requirements 3.5, 4.4**

- [ ] 6.2 Write property test for successful response format

  - **Property 4: Successful response format**
  - **Validates: Requirements 3.4, 4.3, 5.5**

- [ ] 6.3 Write unit tests for error scenarios

  - Test DynamoDB GetItem error handling
  - Test Bedrock invocation error handling
  - Test DynamoDB PutItem error handling
  - Verify error logging occurs
  - Verify appropriate HTTP status codes are returned
  - _Requirements: 3.5, 4.4_

- [ ] 7. Configure Lambda function in CDK Stack

  - Create Lambda function construct with Node.js 18+ runtime
  - Set memory to 512 MB and timeout to 30 seconds
  - Configure environment variables (TABLE_NAME, BEDROCK_MODEL_ID, AWS_REGION)
  - Create IAM execution role with least privilege permissions
  - Grant DynamoDB read/write permissions to Lambda
  - Grant Bedrock InvokeModel permission to Lambda
  - _Requirements: 3.3, 7.2_

- [ ] 7.1 Write unit tests for Lambda IAM permissions

  - Verify Lambda role has DynamoDB GetItem permission
  - Verify Lambda role has DynamoDB PutItem permission
  - Verify Lambda role has Bedrock InvokeModel permission
  - Verify no wildcard permissions are used
  - _Requirements: 3.3, 7.2_

- [ ] 8. Implement API Gateway REST API in CDK Stack

  - Create REST API construct
  - Configure CORS with appropriate origins
  - Create /memories resource
  - Create GET method with Lambda proxy integration
  - Enable request validation for query parameters
  - Configure throttling settings
  - Export API endpoint URL as stack output
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 7.3_

- [ ] 8.1 Write unit tests for API Gateway configuration

  - Verify REST API has CORS enabled
  - Verify /memories resource exists
  - Verify GET method is configured
  - Verify Lambda integration is configured
  - Verify request validation is enabled
  - _Requirements: 2.1, 2.2, 2.3, 7.3_

- [ ] 9. Implement S3 bucket for frontend hosting in CDK Stack

  - Create S3 bucket with auto-generated name
  - Block all public access
  - Enable encryption at rest (AES256)
  - Configure bucket for static website hosting
  - _Requirements: 1.1, 7.1_

- [ ] 9.1 Write unit tests for S3 bucket configuration

  - Verify bucket has public access blocked
  - Verify bucket has encryption enabled
  - Verify bucket is configured for static website hosting
  - _Requirements: 1.1, 7.1_

- [ ] 10. Implement CloudFront distribution in CDK Stack

  - Create Origin Access Control (OAC) for S3 access
  - Configure S3 bucket policy to allow CloudFront OAC access only
  - Create CloudFront distribution with S3 as origin
  - Set default root object to index.html
  - Configure viewer protocol policy to redirect HTTP to HTTPS
  - Add security headers (CSP, X-Frame-Options, etc.)
  - Configure cache behaviors (cache static assets, no-cache for index.html)
  - Configure error responses for SPA routing (404 → index.html)
  - Export CloudFront URL as stack output
  - _Requirements: 1.2, 1.3, 1.5, 7.4_

- [ ] 10.1 Write unit tests for CloudFront configuration

  - Verify CloudFront has S3 origin with OAC
  - Verify viewer protocol policy is HTTPS only
  - Verify security headers are configured
  - Verify default root object is index.html
  - Verify error responses are configured for SPA routing
  - _Requirements: 1.2, 1.3, 7.4_

- [ ] 10.2 Write unit tests for S3 bucket policy

  - Verify bucket policy allows CloudFront OAC access
  - Verify bucket policy denies public access
  - _Requirements: 1.2_

- [ ] 11. Add resource naming, tagging, and dependencies in CDK Stack

  - Use descriptive names with project prefix for all resources
  - Add tags for cost allocation (Project, Environment, etc.)
  - Explicitly define resource dependencies where needed
  - Ensure proper dependency order (DynamoDB → Lambda → API Gateway)
  - _Requirements: 8.2, 8.4_

- [ ] 11.1 Write unit tests for resource naming and tagging

  - Verify resources have descriptive names
  - Verify resources have appropriate tags
  - _Requirements: 8.2_

- [ ] 11.2 Write unit tests for resource dependencies

  - Verify Lambda depends on DynamoDB table
  - Verify API Gateway depends on Lambda function
  - Verify CloudFront depends on S3 bucket
  - _Requirements: 8.4_

- [ ] 12. Checkpoint - Ensure all tests pass

  - Ensure all tests pass, ask the user if questions arise.

- [ ] 13. Write property test for CDK synthesis

  - **Property 1: CDK synthesis produces valid CloudFormation**
  - **Validates: Requirements 8.5**

- [ ] 14. Create deployment documentation
  - Document prerequisites (AWS CLI, Node.js, CDK CLI)
  - Document bootstrap command for first-time setup
  - Document synthesis command (cdk synth)
  - Document deployment command (cdk deploy)
  - Document post-deployment steps (upload frontend files, test API)
  - Document cleanup command (cdk destroy)
  - _Requirements: 8.1, 8.5_
