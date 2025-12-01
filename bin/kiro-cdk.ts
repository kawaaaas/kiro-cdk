#!/usr/bin/env node
import * as cdk from "aws-cdk-lib";
import { BackendStack } from "../lib/stacks/backend-stack";

const app = new cdk.App();

// BackendStackのインスタンス化
new BackendStack(app, "AIDiaryBackendStack", {
	// 削除保護を無効化 (要件 10.5)
	terminationProtection: false,
	description: "AI Diary Backend Stack - DynamoDB, Lambda, API Gateway",
});
