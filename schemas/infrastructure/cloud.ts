import z from "zod";
import { mongodb } from "@/database.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";
import { $accessSchedule } from "@/schemas/security/access.ts";

/**
 * Cloud connections (PLAN §33): a user's own cloud accounts, several per user
 * and of any provider. A connection keeps its sign-in apart from the settings
 * of each Huruf Deploy feature that uses it (`features.servers` for now).
 */
export const $cloudProvider = z.enum(["aws"]);
export type TCloudProvider = z.output<typeof $cloudProvider>;

const $name = z.string().min(1).max(60);
const $tag = z.string().max(128);

/** What the Servers feature launches with, unless the launch says otherwise (§33.5). */
export const $serverDefaults = z.object({
  region: z.string().max(40).optional(),
  instanceType: z.string().max(40).optional(),
  arch: z.enum(["amd64", "arm64"]).default("amd64"),
  diskGb: z.number().int().min(10).max(16_384).default(40),
  subnetId: z.string().max(40).optional(),
  securityGroupId: z.string().max(40).optional(),
  keyName: z.string().max(255).optional(),
  ubuntu: z.enum(["24.04", "22.04"]).default("24.04"),
  /** A pinned image instead of AWS's current Ubuntu image. */
  imageId: z.string().regex(/^ami-[0-9a-f]{8,17}$/).optional(),
  tags: z.record($tag, $tag).default({}),
  /** Only these, when set: what cloud operators may launch (§33.8). */
  allowedRegions: z.array(z.string().max(40)).max(40).optional(),
  allowedTypes: z.array(z.string().max(40)).max(100).optional(),
});
export type TServerDefaults = z.output<typeof $serverDefaults>;

export const $roleArn = z.string().regex(
  /^arn:aws:iam::\d{12}:role\/[\w+=,.@/-]{1,64}$/,
  "An IAM role ARN, e.g. arn:aws:iam::123456789012:role/HurufDeploy-…",
);

/** How we sign in (§33.3): a role with our external ID, or access keys. */
export const $cloudAuth = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("role"),
    externalId: z.string(),
    /** Absent until the user pastes it back from CloudFormation. */
    roleArn: $roleArn.optional(),
  }),
  z.object({
    mode: z.literal("keys"),
    accessKeyId: z.string().min(16).max(128),
    secretEnc: z.string(),
    /** For power schedules; the template makes it (`HurufDeployScheduler-<id>`). */
    schedulerRoleArn: $roleArn.optional(),
  }),
]);

export const $cloudConnection = z.object({
  user: $objectId.meta({ ref: "users" }),
  name: $name,
  provider: $cloudProvider,
  auth: $cloudAuth,
  /** The account the sign-in reaches, once verified. */
  accountId: z.string().optional(),
  verifiedAt: z.date().optional(),
  error: z.string().optional(),
  /** One section per Huruf Deploy feature (§33.5). */
  features: z.object({
    servers: z.object({
      enabled: z.boolean().default(true),
      defaults: $serverDefaults.default($serverDefaults.parse({})),
    }).default({
      enabled: true,
      defaults: $serverDefaults.parse({}),
    }),
  }),
  createdAt: z.date(),
  updatedAt: z.date(),
});
export type TCloudConnection = z.output<typeof $cloudConnection>;

export const cloudConnectionModel = mongodb.db().collection<TCloudConnection>(
  "cloudConnections",
);

/** A server's machine in a cloud (PLAN §33.2), beside `provider.kind`. */
export const $serverCloud = z.object({
  connection: $objectId.meta({ ref: "cloudConnections" }),
  provider: $cloudProvider,
  region: z.string(),
  instanceId: z.string(),
  instanceType: z.string(),
  arch: z.enum(["amd64", "arm64"]),
  /** Launched from the dashboard, rather than linked afterwards. */
  launchedByUs: z.boolean(),
  /** When it runs (§33.6); stopped outside it. */
  schedule: $accessSchedule.optional(),
  /** "Keep running until…": the schedule's stops wait till then. */
  keepUntil: z.date().optional(),
  /** Stopped from the dashboard: offline is expected, not an outage. */
  poweredOff: z.date().optional(),
});
export type TServerCloud = z.output<typeof $serverCloud>;
