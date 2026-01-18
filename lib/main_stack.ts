import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import { BackendStackStack } from './backend_stack';
import { FrontendStackStack } from './frontend_stack';

export class RootStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
  super(scope, id, {
        ...props,
        crossRegionReferences: true,
      });

    // --- Context から値を取得 (コマンド引数 -c から読み込む) ---
    // 第2引数は、コマンドで指定しなかった場合のデフォルト値です
    const domainName = this.node.tryGetContext('domainName') || 'example.com';
    const regionVal = this.node.tryGetContext('region') || 'us-east-1';
    const bucketName = this.node.tryGetContext('bucketName') || 'sample-bucket-default';

    // --- 子スタックの定義 ---

    // 1. バックエンドスタック
    const backend = new BackendStackStack(this, 'BackendStack', {
      env: { region: 'ap-northeast-1' }, // バックエンドは東京
      crossRegionReferences: true,       // 追加
    });

    // 2. フロントエンドスタック
    const frontend = new FrontendStackStack(this, 'FrontendStack', {
      domainName: domainName, // パラメータオブジェクトではなく、ただの文字列として渡せる
      bucketName: bucketName,
      region: regionVal,
      restApiId: backend.restApiId,
      apiKeyValue: backend.apiKey,
      env: { region: 'us-east-1' },
      crossRegionReferences: true,
    });

    // 依存関係
    frontend.addDependency(backend);

    // --- Outputs (確認用にコンソールに表示) ---
    new cdk.CfnOutput(this, 'FinalDomainName', { value: domainName });
  }
}