import { GetCallerIdentityCommand, STSClient } from "@aws-sdk/client-sts";
import { cache } from "@/core/utils/cache.ts";
import { readTextSetting } from "@/lib/core/settings.ts";

/**
 * Connecting an AWS account (PLAN §33.3): a CloudFormation template the user
 * runs in their account. It makes a role only our AWS identity can take, with
 * the connection's own external ID, that may change only machines tagged as
 * ours; and the role EventBridge Scheduler uses for power schedules.
 */

/**
 * Our AWS identity, which the user's role trusts: the admin setting
 * `AWS_ASSUMER_ARN`, else the account the control plane runs in (its
 * instance profile). Null when the control plane has no AWS identity: then
 * only access keys work.
 */
export const trustedPrincipal = cache(async (): Promise<string | null> => {
  const set = await readTextSetting("AWS_ASSUMER_ARN", "");
  if (set) return set;
  try {
    const me = await new STSClient({ region: "us-east-1" }).send(
      new GetCallerIdentityCommand({}),
    );
    return me.Account ? `arn:aws:iam::${me.Account}:root` : null;
  } catch {
    return null;
  }
}, 10 * 60_000);

/** The one-click link (CloudFormation reads templates only from S3: `AWS_CFN_TEMPLATE_URL`). */
export async function quickCreateUrl(
  connection: string,
  externalId: string,
  principal: string,
) {
  const templateUrl = await readTextSetting("AWS_CFN_TEMPLATE_URL", "");
  if (!templateUrl) return undefined;
  const q = new URLSearchParams({
    templateURL: templateUrl,
    stackName: `huruf-deploy-${connection}`,
    param_ConnectionId: connection,
    param_ExternalId: externalId,
    param_TrustedPrincipal: principal,
  });
  return `https://console.aws.amazon.com/cloudformation/home#/stacks/quickcreate?${q}`;
}

const instance = "arn:aws:ec2:*:*:instance/*";
const volume = "arn:aws:ec2:*:*:volume/*";

/** The template, the same for everyone; parameters make it the connection's. */
export const AWS_TEMPLATE = `AWSTemplateFormatVersion: "2010-09-09"
Description: >-
  Lets Huruf Deploy launch EC2 machines in this account and manage only the
  ones it tags (huruf-deploy:managed), and run their power schedules.

Parameters:
  ConnectionId:
    Type: String
    AllowedPattern: "^[a-f0-9]{24}$"
    Description: The connection in Huruf Deploy.
  ExternalId:
    Type: String
    MinLength: 16
    Description: The connection's external ID (shown in Huruf Deploy).
  TrustedPrincipal:
    Type: String
    Description: Huruf Deploy's AWS identity, which may take the role.

Resources:
  HurufDeployRole:
    Type: AWS::IAM::Role
    Properties:
      RoleName: !Sub "HurufDeploy-\${ConnectionId}"
      MaxSessionDuration: 3600
      AssumeRolePolicyDocument:
        Version: "2012-10-17"
        Statement:
          - Effect: Allow
            Principal: { AWS: !Ref TrustedPrincipal }
            Action: sts:AssumeRole
            Condition:
              StringEquals: { "sts:ExternalId": !Ref ExternalId }
      Policies:
        - PolicyName: huruf-deploy
          PolicyDocument:
            Version: "2012-10-17"
            Statement:
              - Sid: Read
                Effect: Allow
                Action:
                  - ec2:Describe*
                  - ec2:GetConsoleOutput
                  - pricing:GetProducts
                  - ssm:DescribeInstanceInformation
                  - scheduler:ListSchedules
                Resource: "*"
              - Sid: UbuntuImages
                Effect: Allow
                Action: ssm:GetParameter
                Resource: "arn:aws:ssm:*::parameter/aws/service/canonical/*"
              - Sid: LaunchTagged
                Effect: Allow
                Action: ec2:RunInstances
                Resource: ["${instance}", "${volume}"]
                Condition:
                  StringEquals: { "aws:RequestTag/huruf-deploy:managed": "true" }
              - Sid: LaunchWith
                Effect: Allow
                Action: ec2:RunInstances
                Resource:
                  - "arn:aws:ec2:*::image/*"
                  - "arn:aws:ec2:*:*:subnet/*"
                  - "arn:aws:ec2:*:*:security-group/*"
                  - "arn:aws:ec2:*:*:network-interface/*"
                  - "arn:aws:ec2:*:*:key-pair/*"
              - Sid: TagOnCreate
                Effect: Allow
                Action: ec2:CreateTags
                Resource: ["${instance}", "${volume}", "arn:aws:ec2:*:*:security-group/*"]
                Condition:
                  StringEquals: { "ec2:CreateAction": [RunInstances, CreateSecurityGroup] }
              - Sid: TagToLink
                Effect: Allow
                Action: ec2:CreateTags
                Resource: ["${instance}", "${volume}"]
                Condition:
                  "ForAllValues:StringEquals":
                    "aws:TagKeys": ["huruf-deploy:managed", "huruf-deploy:workspace", "huruf-deploy:server"]
              - Sid: ManageTagged
                Effect: Allow
                Action:
                  - ec2:StartInstances
                  - ec2:StopInstances
                  - ec2:RebootInstances
                  - ec2:TerminateInstances
                  - ec2:ModifyInstanceAttribute
                  - ec2:ModifyVolume
                Resource: ["${instance}", "${volume}"]
                Condition:
                  StringEquals: { "aws:ResourceTag/huruf-deploy:managed": "true" }
              - Sid: OurSecurityGroup
                Effect: Allow
                Action: ec2:CreateSecurityGroup
                Resource: "arn:aws:ec2:*:*:security-group/*"
                Condition:
                  StringEquals: { "aws:RequestTag/huruf-deploy:managed": "true" }
              - Sid: OurSecurityGroupVpc
                Effect: Allow
                Action: ec2:CreateSecurityGroup
                Resource: "arn:aws:ec2:*:*:vpc/*"
              - Sid: OurSecurityGroupPorts
                Effect: Allow
                Action: ec2:AuthorizeSecurityGroupIngress
                Resource: "arn:aws:ec2:*:*:security-group/*"
                Condition:
                  StringEquals: { "aws:ResourceTag/huruf-deploy:managed": "true" }
              - Sid: InstallWithSsm
                Effect: Allow
                Action: ssm:SendCommand
                Resource: "${instance}"
                Condition:
                  StringEquals: { "ssm:resourceTag/huruf-deploy:managed": "true" }
              - Sid: InstallWithSsmDocument
                Effect: Allow
                Action: ssm:SendCommand
                Resource: "arn:aws:ssm:*:*:document/AWS-RunShellScript"
              - Sid: PowerSchedules
                Effect: Allow
                Action:
                  - scheduler:CreateSchedule
                  - scheduler:DeleteSchedule
                  - scheduler:GetSchedule
                  - scheduler:CreateScheduleGroup
                  - scheduler:DeleteScheduleGroup
                Resource:
                  - !Sub "arn:aws:scheduler:*:\${AWS::AccountId}:schedule/huruf-*/*"
                  - !Sub "arn:aws:scheduler:*:\${AWS::AccountId}:schedule-group/huruf-*"
              - Sid: PassSchedulerRole
                Effect: Allow
                Action: iam:PassRole
                Resource: !GetAtt HurufDeploySchedulerRole.Arn
                Condition:
                  StringEquals: { "iam:PassedToService": scheduler.amazonaws.com }

  HurufDeploySchedulerRole:
    Type: AWS::IAM::Role
    Properties:
      RoleName: !Sub "HurufDeployScheduler-\${ConnectionId}"
      AssumeRolePolicyDocument:
        Version: "2012-10-17"
        Statement:
          - Effect: Allow
            Principal: { Service: scheduler.amazonaws.com }
            Action: sts:AssumeRole
            Condition:
              StringEquals: { "aws:SourceAccount": !Ref AWS::AccountId }
      Policies:
        - PolicyName: huruf-deploy-power
          PolicyDocument:
            Version: "2012-10-17"
            Statement:
              - Effect: Allow
                Action: [ec2:StartInstances, ec2:StopInstances]
                Resource: "${instance}"
                Condition:
                  StringEquals: { "aws:ResourceTag/huruf-deploy:managed": "true" }

Outputs:
  RoleArn:
    Description: Paste this into Huruf Deploy.
    Value: !GetAtt HurufDeployRole.Arn
`;
