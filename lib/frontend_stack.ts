import * as cdk from 'aws-cdk-lib';
import * as certificatemanager from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as wafv2 from 'aws-cdk-lib/aws-wafv2';
import { Construct } from 'constructs';

export interface FrontendStackStackProps extends cdk.StackProps {
  /**
   * The main domain name for the application (e.g., example.com).
   */
  readonly domainName: string;
  /**
   * The name of the S3 bucket for the frontend assets.
   */
  readonly bucketName: string;
  /**
   * The ID of the backend API Gateway REST API.
   */
  readonly restApiId: string;
  /**
   * The value of the API Key for the backend API.
   */
  readonly apiKeyValue: string;
  /**
   * The region of the backend resources.
   */
  readonly region: string;
}

/**
 * Frontend stack with CloudFront, S3, WAF, ACM, and Route 53. IMPORTANT: This stack creates ACM and WAF resources that are used by CloudFront, and therefore MUST be deployed in the us-east-1 region.
 */
export class FrontendStackStack extends cdk.Stack {
  /**
   * The ID of the CloudFront distribution.
   */
  public readonly distributionId;
  /**
   * The domain name of the CloudFront distribution.
   */
  public readonly distributionDomainName;
  /**
   * The name of the S3 bucket.
   */
  public readonly bucketName;

  public constructor(scope: Construct, id: string, props: FrontendStackStackProps) {
    super(scope, id, props);

    // Resources
    const certificate = new certificatemanager.CfnCertificate(this, 'Certificate', {
      domainName: props.domainName!,
      subjectAlternativeNames: [
        `*.${props.domainName!}`,
      ],
      validationMethod: 'DNS',
      tags: [
        {
          key: 'Name',
          value: `Certificate for ${props.domainName!}`,
        },
      ],
    });

    const frontendBucket = new s3.CfnBucket(this, 'FrontendBucket', {
      bucketName: props.bucketName!,
      publicAccessBlockConfiguration: {
        blockPublicAcls: true,
        blockPublicPolicy: true,
        ignorePublicAcls: true,
        restrictPublicBuckets: true,
      },
      ownershipControls: {
        rules: [
          {
            objectOwnership: 'BucketOwnerEnforced',
          },
        ],
      },
    });

    const frontendWaf = new wafv2.CfnWebACL(this, 'FrontendWAF', {
      name: 'frontend-waf',
      scope: 'CLOUDFRONT',
      description: 'WAF for frontend distribution',
      defaultAction: {
        allow: {
        },
      },
      rules: [
        {
          name: 'AWSManagedRulesCommonRuleSetRule',
          priority: 1,
          statement: {
            managedRuleGroupStatement: {
              vendorName: 'AWS',
              name: 'AWSManagedRulesCommonRuleSet',
            },
          },
          overrideAction: {
            none: {
            },
          },
          visibilityConfig: {
            sampledRequestsEnabled: true,
            cloudWatchMetricsEnabled: true,
            metricName: 'AWSManagedRulesCommonRuleSetRuleMetric',
          },
        },
      ],
      visibilityConfig: {
        sampledRequestsEnabled: true,
        cloudWatchMetricsEnabled: true,
        metricName: 'FrontendWebAcl',
      },
    });

    const frontendBucketPolicy = new s3.CfnBucketPolicy(this, 'FrontendBucketPolicy', {
      bucket: frontendBucket.ref,
      policyDocument: {
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Principal: {
              Service: 'cloudfront.amazonaws.com',
            },
            Action: 's3:GetObject',
            Resource: `arn:aws:s3:::${frontendBucket.ref}/*`,
          },
        ],
      },
    });

    const frontendOac = new cloudfront.CfnOriginAccessControl(this, 'FrontendOAC', {
      originAccessControlConfig: {
        name: `oac-${frontendBucket.ref}`,
        originAccessControlOriginType: 's3',
        signingBehavior: 'always',
        signingProtocol: 'sigv4',
      },
    });

    const s3Distribution = new cloudfront.CfnDistribution(this, 'S3Distribution', {
      distributionConfig: {
        enabled: true,
        aliases: [
          props.domainName!,
          `www.${props.domainName!}`,
        ],
        defaultRootObject: 'index.html',
        origins: [
          {
            id: `S3-${props.bucketName!}`,
            domainName: frontendBucket.attrRegionalDomainName,
            s3OriginConfig: {
              originAccessIdentity: '',
            },
            originAccessControlId: frontendOac.ref,
          },
          {
            id: 'api-gateway-origin',
            domainName: `${props.restApiId!}.execute-api.ap-northeast-1.amazonaws.com`,
            originPath: '/prod',
            customOriginConfig: {
              httpPort: 80,
              httpsPort: 443,
              originProtocolPolicy: 'https-only',
              originSslProtocols: [
                'TLSv1.2',
              ],
              originReadTimeout: 60,
              originKeepaliveTimeout: 5,
            },
            originCustomHeaders: [
              {
                headerName: 'x-api-key',
                headerValue: props.apiKeyValue!,
              },
            ],
          },
        ],
        defaultCacheBehavior: {
          targetOriginId: `S3-${props.bucketName!}`,
          allowedMethods: [
            'GET',
            'HEAD',
          ],
          cachedMethods: [
            'GET',
            'HEAD',
          ],
          viewerProtocolPolicy: 'redirect-to-https',
          compress: true,
          cachePolicyId: '658327ea-f89d-4fab-a63d-7e88639e58f6',
        },
        cacheBehaviors: [
          {
            pathPattern: '/data',
            targetOriginId: 'api-gateway-origin',
            viewerProtocolPolicy: 'redirect-to-https',
            allowedMethods: [
              'GET',
              'HEAD',
              'OPTIONS',
              'POST',
              'PUT',
              'PATCH',
              'DELETE',
            ],
            cachedMethods: [
              'GET',
              'HEAD',
            ],
            compress: true,
            cachePolicyId: '4135ea2d-6df8-44a3-9df3-4b5a84be39ad',
            originRequestPolicyId: 'b689b0a8-53d0-40ab-baf2-68738e2966ac',
          },
          {
            pathPattern: '/data/*',
            targetOriginId: 'api-gateway-origin',
            viewerProtocolPolicy: 'redirect-to-https',
            allowedMethods: [
              'GET',
              'HEAD',
              'OPTIONS',
              'POST',
              'PUT',
              'PATCH',
              'DELETE',
            ],
            cachedMethods: [
              'GET',
              'HEAD',
            ],
            compress: true,
            cachePolicyId: '4135ea2d-6df8-44a3-9df3-4b5a84be39ad',
            originRequestPolicyId: 'b689b0a8-53d0-40ab-baf2-68738e2966ac',
          },
        ],
        restrictions: {
          geoRestriction: {
            restrictionType: 'whitelist',
            locations: [
              'JP',
            ],
          },
        },
        viewerCertificate: {
          acmCertificateArn: certificate.ref,
          sslSupportMethod: 'sni-only',
          minimumProtocolVersion: 'TLSv1.2_2021',
        },
        webAclId: frontendWaf.attrArn,
      },
    });
    s3Distribution.addDependency(frontendBucketPolicy);

    const dnsRecords = new route53.CfnRecordSetGroup(this, 'DnsRecords', {
      hostedZoneName: `${props.domainName!}.`,
      recordSets: [
        {
          name: props.domainName!,
          type: 'A',
          aliasTarget: {
            hostedZoneId: 'Z2FDTNDATAQYW2',
            dnsName: s3Distribution.attrDomainName,
            evaluateTargetHealth: false,
          },
        },
        {
          name: `www.${props.domainName!}`,
          type: 'A',
          aliasTarget: {
            hostedZoneId: 'Z2FDTNDATAQYW2',
            dnsName: s3Distribution.attrDomainName,
            evaluateTargetHealth: false,
          },
        },
      ],
    });

    // Outputs
    this.distributionId = s3Distribution.ref;
    new cdk.CfnOutput(this, 'CfnOutputDistributionId', {
      key: 'DistributionId',
      description: 'The ID of the CloudFront distribution.',
      value: this.distributionId!.toString(),
    });
    this.distributionDomainName = s3Distribution.attrDomainName;
    new cdk.CfnOutput(this, 'CfnOutputDistributionDomainName', {
      key: 'DistributionDomainName',
      description: 'The domain name of the CloudFront distribution.',
      value: this.distributionDomainName!.toString(),
    });
    this.bucketName = frontendBucket.ref;
    new cdk.CfnOutput(this, 'CfnOutputBucketName', {
      key: 'BucketName',
      description: 'The name of the S3 bucket.',
      value: this.bucketName!.toString(),
    });
  }
}
