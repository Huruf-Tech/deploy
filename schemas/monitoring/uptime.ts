import z from "zod";
import type { ObjectId } from "mongodb";
import { mongodb } from "@/database.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";
import type { TSchedulerSlot } from "@/lib/core/piggybackScheduler.ts";

/**
 * A time a project was down (PLAN §39.4): open (no `to`) while it is. Kept
 * 120 days after it ends (TTL on `expiresAt`), for uptime over 90.
 */
export const $projectOutage = z.object({
  tenant: $objectId.meta({ ref: "tenants" }),
  project: $objectId.meta({ ref: "projects" }),
  from: z.date(),
  to: z.date().optional(),
  cause: z.enum(["replicas", "offline", "public"]),
  detail: z.string().optional(),
  expiresAt: z.date(),
});
export type TProjectOutage = z.output<typeof $projectOutage>;
export const projectOutageModel = mongodb.db().collection<TProjectOutage>(
  "projectOutages",
);

/**
 * An hour of a project's usage on one server (PLAN §39.5), from its agent's
 * hourly rollup: per replica, the hour's p95. Kept 90 days.
 */
export const $projectUsage = z.object({
  tenant: $objectId.meta({ ref: "tenants" }),
  project: $objectId.meta({ ref: "projects" }),
  server: $objectId.meta({ ref: "servers" }),
  hour: z.date(),
  cpu: z.number().describe("Cores"),
  mem: z.number().int().describe("Bytes"),
  disk: z.number().int().optional().describe("Bytes in its volumes"),
  expiresAt: z.date(),
});
export type TProjectUsage = z.output<typeof $projectUsage>;
export const projectUsageModel = mongodb.db().collection<TProjectUsage>(
  "projectUsage",
);

/** Workspaces given the default alert rules once (PLAN §39.4); never again. */
export const alertDefaultsModel = mongodb.db().collection<
  { _id: ObjectId; at: Date }
>("alertDefaults");

/** The public checks' piggyback slot (PLAN §39.4). */
export const uptimeJobSlotModel = mongodb.db().collection<TSchedulerSlot>(
  "uptimeJobSlots",
);
