#!/usr/bin/env node
import * as cdk from "aws-cdk-lib";
import { BackendStack } from "../lib/stacks/backend-stack";
import { FrontendStack } from "../lib/stacks/frontend-stack";

const app = new cdk.App();

// BackendStackのインスタンス化
const backendStack = new BackendStack(app, "AIDiaryBackendStack", {
  // 削除保護を無効化 (要件 10.5)
  terminationProtection: false,
  description: "AI Diary Backend Stack - DynamoDB, Lambda, API Gateway",
  env: {
    region: process.env.CDK_DEFAULT_REGION || "ap-northeast-1",
    account: process.env.CDK_DEFAULT_ACCOUNT,
  },
});

// FrontendStackのインスタンス化
new FrontendStack(app, "AIDiaryFrontendStack", {
  // 削除保護を無効化 (要件 10.5)
  terminationProtection: false,
  description: "AI Diary Frontend Stack - S3, CloudFront",
  // BackendStackからAPI Gatewayとシークレットを渡す
  httpApi: backendStack.api.httpApi,
  apiSecret: backendStack.api.apiSecret,
  env: {
    region: process.env.CDK_DEFAULT_REGION || "ap-northeast-1",
    account: process.env.CDK_DEFAULT_ACCOUNT,
  },
});
