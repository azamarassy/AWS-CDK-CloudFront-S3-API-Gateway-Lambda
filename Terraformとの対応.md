# CDK アーキテクチャ解説

本環境はTerraformで構築したサーバーレスアーキテクチャをAWS CDKで再構成したものです。  
Terraformの詳細な内容は下記リンクを参照してください。  
[Terraform ver](https://github.com/azamarassy/AWS-Terraform-CloudFront-S3-API-Gateway-Lambda)

---

## 1. 基礎インフラ・証明書（Route 53 / ACM）

Terraformでは証明書の検証（DNS Record作成）を明示的に記述する必要がありますが、CDK（L2 Construct）ではこれらが抽象化され、非常に短く書けるのが特徴です。
今回のコードはL1 Constructを用いており、terraformに近い記述となっています。

| 構成要素 | Terraform (resource名) | CDK (FrontendStack / RootStack) |
| --- | --- | --- |
| **ホストゾーン参照** | `data.aws_route53_zone.primary` | `route53.HostedZone.fromLookup` 等 |
| **ACM証明書** | `aws_acm_certificate` | `new certificatemanager.CfnCertificate` (L1) |
| **DNS検証待機** | `aws_acm_certificate_validation` | CDKでは `DnsValidatedCertificate` (L2) 等で自動化可能 |
| **Aレコード(Alias)** | `aws_route53_record` | `new route53.CfnRecordSetGroup` |

---

## 2. 静的配信（S3 / CloudFront / OAC）

CloudFrontからS3へのアクセス制限（OAC）と、WAFの紐付けに関する対応です。

| 構成要素 | Terraform (resource名) | CDK (FrontendStack) |
| --- | --- | --- |
| **S3バケット** | `aws_s3_bucket` | `new s3.CfnBucket` |
| **パブリックアクセス拒否** | `aws_s3_bucket_public_access_block` | `publicAccessBlockConfiguration` プロパティ |
| **OAC設定** | `aws_cloudfront_origin_access_control` | `new cloudfront.CfnOriginAccessControl` |
| **バケットポリシー** | `aws_s3_bucket_policy` | `new s3.CfnBucketPolicy` |
| **CloudFront分布** | `aws_cloudfront_distribution` | `new cloudfront.CfnDistribution` |
| **WAF Web ACL** | `aws_wafv2_web_acl` | `new wafv2.CfnWebACL` |

---

## 3. バックエンド（API Gateway / Lambda）

Terraformではリソースを一つずつ繋ぎますが、CDKではこれらを一つのクラス（Stack）にまとめ、依存関係を「オブジェクトの参照」で解決します。

| 構成要素 | Terraform (resource名) | CDK (BackendStack) |
| --- | --- | --- |
| **REST API本体** | `aws_api_gateway_rest_api` | `new apigateway.RestApi` (L2) 等 |
| **APIリソース・メソッド** | `aws_api_gateway_resource` / `_method` | `api.root.addResource('data').addMethod(...)` |
| **Lambda関数** | `aws_lambda_function` | `new lambda.Function` |
| **APIキー / 利用プラン** | `aws_api_gateway_api_key` / `_usage_plan` | `api.addApiKey(...)` / `usagePlan` プロパティ |
| **デプロイメント / ステージ** | `aws_api_gateway_deployment` / `_stage` | CDK L2では `deployOptions` で自動管理 |
| **Lambda権限** | `aws_lambda_permission` | `lambda.addPermission(...)` |

---

## 特筆すべき「記述思想」の違い

### ① 依存関係の解決

* **Terraform:** `aws_api_gateway_integration.data_get_integration` のように、各リソースのIDを引数として渡して「線」で結びます。
* **CDK:** `restApiId: backend.restApiId` のように、**スタック間でオブジェクトのプロパティを渡す**ことで、背後で自動的に `Export / ImportValue`（CloudFormationの機能）が生成されます。

### ② 明示的デプロイ（Triggers）

Terraformでは `aws_api_gateway_deployment` の `triggers` セクションにハッシュ値を書くことで再デプロイを制御していました。
CDK（特にL1の `CfnDeployment` を使う場合）も同様の挙動が必要ですが、L2 Constructを利用すると、コードの変更を検知して論理IDを自動更新し、再デプロイしてくれる機能があります。

### ③ カスタムヘッダーの渡し方

Terraformでの以下の記述：

```hcl
custom_header {
  name  = "X-API-Key"
  value = aws_api_gateway_api_key.api_key.value
}
```

これはCDKの `FrontendStack` 内の `originCustomHeaders` プロパティに相当します。CDK側で `props.apiKeyValue` を受け取っていたのは、まさにこのTerraformの `value` を渡しているのと同じ動作です。

---

## 結論

Terraformで書かれた構成をCDKで再現する場合、**Terraformの「1リソース」がCDKの「1つのnewクラス」または「プロパティ1行」に対応している**ことがわかります。

Terraformに慣れている場合、まずはCDKの **L1 Construct（`Cfn`から始まるクラス）** を使うと、プロパティ名がTerraformのリソース引数とほぼ1対1で対応するため、理解がスムーズになります。
