import type { ObjectId } from "mongodb";
import { Response } from "@/core/http/response.ts";
import { entitlements } from "@/lib/services.ts";
import type { $planFeatures } from "@/schemas/billing/plan.ts";
import type z from "zod";

/**
 * Plan features (PLAN §22): what a workspace's plan turns on. Every gated
 * feature checks here, so a refusal always reads the same and names it.
 */

export type TFeature = keyof z.output<typeof $planFeatures>;

/** How a refusal names each feature. */
const NAMES: Partial<Record<TFeature, string>> = {
  mcp: "AI access (MCP)",
  shell: "shells and terminals",
  auditLog: "the audit log",
  alerts: "alerts",
  schedules: "scheduled restarts",
  autoscale: "autoscale",
  privateNetwork: "the private network",
  tunnels: "tunnels",
  aiAssistant: "the AI assistant",
  cloudMachines: "cloud machines",
};

export async function hasFeature(tenant: ObjectId, feature: TFeature) {
  return !!(await entitlements.resolve(tenant)).features[feature];
}

export const featureRefusal = (feature: TFeature) =>
  `This workspace's plan doesn't include ${
    NAMES[feature] ?? feature
  }: upgrade it on the Billing page`;

/** A 403 (code `PLAN_FEATURE`) when the plan doesn't include it. */
export async function assertFeature(tenant: ObjectId, feature: TFeature) {
  if (await hasFeature(tenant, feature)) return;
  throw Response.json(
    { message: featureRefusal(feature), code: "PLAN_FEATURE", feature },
    { status: 403 },
  );
}
