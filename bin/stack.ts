#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { RootStack } from '../lib/main_stack'; // main_stack.ts をインポート

const app = new cdk.App();

new RootStack(app, 'AWS-CDK-App-Root', {
  /* フロントエンドの ACM や WAF を CloudFront で使用するため、
   * リージョンを明示的に us-east-1 に指定 */
  env: { 
    account: process.env.CDK_DEFAULT_ACCOUNT, 
    region: 'us-east-1' 
  },
});