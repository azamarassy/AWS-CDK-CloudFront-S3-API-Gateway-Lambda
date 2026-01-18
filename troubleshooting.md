## CDK記述時のトラブル解決まとめ

| フェーズ | 発生した現象 (Error) | 直接的な原因 | 解消方法・正解の設定 |
| --- | --- | --- | --- |
| **1. ネットワーク** | `403 Forbidden` (初期) | **APIパスの不足** | API GatewayのURL末尾に `/prod/data` というパスを追加して叩く必要があった。 |
| **2. オリジン接続** | `502 ERROR` | **リージョンの不一致** | CloudFrontがバージニア(`us-east-1`)のAPIを探していたが、実体は東京(`ap-northeast-1`)にあったためドメイン名を修正。 |
| **3. API認証** | `403 Forbidden` | **APIキー「ID」の誤用** | APIキーの「ID」ではなく、隠されていた「値 (長い文字列)」をヘッダーに設定した。 |
| **4. ヘッダー名** | `403 Forbidden` | **大文字小文字の区別** | CloudFrontのカスタムヘッダー名を `X-API-Key` から、標準的な `x-api-key` に変更。 |
| **5. デプロイ反映** | `403 Forbidden` | **L1の反映タイミング** | `CfnDeployment` は作成後に手動デプロイ、または論理IDの変更を行わないと設定変更が反映されない。 |
| **6. プログラム実行** | `500 Internal Error` | **ハンドラー名の不一致** | インラインコード(zipFile)の場合、ファイル名は `index.py` になるため、`index.lambda_handler` に修正。 |

---

## 特に重要な 3 つのポイント

### ① API Gateway L1 Construct

CDKで `CfnRestApi` などの `Cfn`（L1）リソースを使う場合、AWSコンソールで設定するのとほぼ同じレベルの細かさ（デプロイとステージの明示的な紐付けなど）が求められます。

> **対策:** 手動デプロイで切り分けるか、L2 Construct (`RestApi` クラス) を使うと自動化が容易になります。

### ② ID と Value の違い

AWS CloudFormationやCDKの `CfnApiKey` で取得できる `.ref` は、多くの場合「ID」を返します。しかし、認証で実際に必要なのは「値（シークレット）」です。

> **対策:** スタック間で値を渡す際は、コンソールで「表示」した値をコピーするか、Secrets Managerなどを使うのが確実です。

### ③ CloudFront からのヘッダー転送

CloudFrontはデフォルトでセキュリティのためにヘッダーを削ぎ落とします。

> **対策:** `OriginRequestPolicy` に `AllViewerExceptHostHeader` を設定し、かつオリジンカスタムヘッダーに正しい名前（`x-api-key`）を設定することが疎通の絶対条件です。

