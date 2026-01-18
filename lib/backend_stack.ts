import * as cdk from 'aws-cdk-lib';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';

export interface BackendStackStackProps extends cdk.StackProps {
}

/**
 * Backend stack with API Gateway and Lambda for the application.
 */
export class BackendStackStack extends cdk.Stack {
  /**
   * The ID of the API Gateway REST API.
   */
  public readonly restApiId;
  /**
   * The API Gateway API Key value to use for authentication.
   */
  public readonly apiKey;
  /**
   * The URL of the API Gateway Stage.
   */
  public readonly apiGatewayUrl;
  /**
   * The ARN of the Lambda function.
   */
  public readonly lambdaFunctionArn;
  /**
   * The CloudWatch Logs group name for the Lambda function.
   */
  public readonly lambdaLogGroup;

  public constructor(scope: Construct, id: string, props: BackendStackStackProps = {}) {
    super(scope, id, props);

    // Resources
    const api = new apigateway.CfnRestApi(this, 'Api', {
      name: 'my-backend-api',
      description: 'Backend REST API for the application',
      endpointConfiguration: {
        types: [
          'REGIONAL',
        ],
      },
    });

    const apiKey = new apigateway.CfnApiKey(this, 'ApiKey', {
      name: 'backend-api-key',
      enabled: true,
    });

    const lambdaRole = new iam.CfnRole(this, 'LambdaRole', {
      roleName: 'backend-lambda-role',
      assumeRolePolicyDocument: {
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Principal: {
              Service: [
                'lambda.amazonaws.com',
              ],
            },
            Action: [
              'sts:AssumeRole',
            ],
          },
        ],
      },
      managedPolicyArns: [
        'arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole',
      ],
    });

    const backendLambda = new lambda.CfnFunction(this, 'BackendLambda', {
      functionName: 'backend-lambda',
      handler: 'index.lambda_handler',
      role: lambdaRole.attrArn,
      runtime: 'python3.9',
      timeout: 30,
      code: {
        zipFile: 'import json\n\ndef lambda_handler(event, context):\n    \"\"\"\n    This is a placeholder Lambda function.\n    \"\"\"\n    print(f\"Received event: {json.dumps(event)}\")\n    \n    return {\n        \'statusCode\': 200,\n        \'headers\': {\n            \'Content-Type\': \'application/json\'\n        },\n        \'body\': json.dumps({\n            \'message\': \'Hello from Lambda!\',\n            \'data\': \'This is some sample data.\'\n        })\n    }\n',
      },
      environment: {
        variables: {
          'LOG_LEVEL': 'INFO',
        },
      },
    });

    const dataResource = new apigateway.CfnResource(this, 'DataResource', {
      restApiId: api.ref,
      parentId: api.attrRootResourceId,
      pathPart: 'data',
    });

    const apiGatewayInvokePermission = new lambda.CfnPermission(this, 'ApiGatewayInvokePermission', {
      action: 'lambda:InvokeFunction',
      functionName: backendLambda.attrArn,
      principal: 'apigateway.amazonaws.com',
      sourceArn: `arn:aws:execute-api:${this.region}:${this.account}:${api.ref}/*/*/*`,
    });

    const dataGetMethod = new apigateway.CfnMethod(this, 'DataGetMethod', {
      restApiId: api.ref,
      resourceId: dataResource.ref,
      httpMethod: 'GET',
      authorizationType: 'NONE',
      apiKeyRequired: true,
      integration: {
        type: 'AWS_PROXY',
        integrationHttpMethod: 'POST',
        uri: `arn:aws:apigateway:${this.region}:lambda:path/2015-03-31/functions/${backendLambda.attrArn}/invocations`,
      },
    });

    const apiDeployment = new apigateway.CfnDeployment(this, 'ApiDeployment', {
      restApiId: api.ref,
      description: `Deployment triggered at ${this.stackName}-${this.region}-${api.ref}`,
    });
    apiDeployment.addDependency(dataGetMethod);

    const prodStage = new apigateway.CfnStage(this, 'ProdStage', {
      stageName: 'prod',
      restApiId: api.ref,
      deploymentId: apiDeployment.ref,
    });

    const usagePlan = new apigateway.CfnUsagePlan(this, 'UsagePlan', {
      usagePlanName: 'prod-usage-plan',
      description: 'Usage plan for production stage',
      throttle: {
        rateLimit: 100,
        burstLimit: 200,
      },
      apiStages: [
        {
          apiId: api.ref,
          stage: prodStage.ref,
          throttle: {
            '/data/GET': {
              rateLimit: 100,
              burstLimit: 200,
            },
          },
        },
      ],
    });
    usagePlan.addDependency(prodStage);

    const usagePlanKey = new apigateway.CfnUsagePlanKey(this, 'UsagePlanKey', {
      keyId: apiKey.ref,
      keyType: 'API_KEY',
      usagePlanId: usagePlan.ref,
    });

    // Outputs
    this.restApiId = api.ref;
    new cdk.CfnOutput(this, 'CfnOutputRestApiId', {
      key: 'RestApiId',
      description: 'The ID of the API Gateway REST API.',
      value: this.restApiId!.toString(),
    });
    this.apiKey = apiKey.ref;
    new cdk.CfnOutput(this, 'CfnOutputApiKey', {
      key: 'ApiKey',
      description: 'The API Gateway API Key value to use for authentication.',
      exportName: `${this.stackName}-ApiKey`,
      value: this.apiKey!.toString(),
    });
    this.apiGatewayUrl = `https://${api.ref}.execute-api.${this.region}.amazonaws.com/prod`;
    new cdk.CfnOutput(this, 'CfnOutputApiGatewayUrl', {
      key: 'ApiGatewayUrl',
      description: 'The URL of the API Gateway Stage.',
      value: this.apiGatewayUrl!.toString(),
    });
    this.lambdaFunctionArn = backendLambda.attrArn;
    new cdk.CfnOutput(this, 'CfnOutputLambdaFunctionArn', {
      key: 'LambdaFunctionArn',
      description: 'The ARN of the Lambda function.',
      value: this.lambdaFunctionArn!.toString(),
    });
    this.lambdaLogGroup = `/aws/lambda/${backendLambda.ref}`;
    new cdk.CfnOutput(this, 'CfnOutputLambdaLogGroup', {
      key: 'LambdaLogGroup',
      description: 'The CloudWatch Logs group name for the Lambda function.',
      value: this.lambdaLogGroup!.toString(),
    });
  }
}
