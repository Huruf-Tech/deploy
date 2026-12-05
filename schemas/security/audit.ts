import z from "zod";
import { mongodb } from "@/database.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";

/** How a request came in (PLAN §35.3). */
export const $auditVia = z.object({
  kind: z.enum(["dashboard", "apiKey", "oauth", "mcp"]),
  /** The API key or OAuth client, when thunder-core says which (§35.10). */
  id: $objectId.optional(),
  /** The MCP tool (§35.8). */
  tool: z.string().optional(),
});

export const $auditTarget = z.object({
  kind: z.string(),
  id: $objectId.optional(),
  /** Copied, so a deleted project still reads "shop". */
  name: z.string().optional(),
});

/**
 * One action by a person or a program (PLAN §35.3). Never a value: body
 * fields are names only, and `detail` is written by a handler, never a secret.
 */
export const $auditEvent = z.object({
  /** None: an account entry (the user's own things, or staff's). */
  tenant: $objectId.meta({ ref: "tenants" }).optional(),
  /** A platform admin route (§35.7): shown on Admin → Audit log only. */
  staff: z.boolean().optional(),
  user: $objectId.meta({ ref: "users" }),
  /** owner, lead, member, cloudOperator… at the time. */
  role: z.string().optional(),
  impersonatedBy: z.string().optional(),
  via: $auditVia,
  /** `scope.handler`, e.g. `projects.deployProject`. */
  action: z.string(),
  target: $auditTarget.optional(),
  /** Every id the action touches: a project's or server's history is one query. */
  refs: z.array($objectId).optional(),
  fields: z.array(z.string()).optional(),
  detail: z.string().max(200).optional(),
  status: z.number().int(),
  code: z.string().optional(),
  ip: z.string().optional(),
  userAgent: z.string().optional(),
  /** A shell whose workspace owner was emailed (one per user and server an hour). */
  notified: z.boolean().optional(),
  at: z.date(),
  /** Folded entries (§35.1): the last time, and how many. */
  lastAt: z.date().optional(),
  count: z.number().int().optional(),
  expiresAt: z.date(),
});

export type TAuditEvent = z.output<typeof $auditEvent>;
export type TAuditVia = z.output<typeof $auditVia>;

export const auditEventModel = mongodb.db().collection<TAuditEvent>(
  "auditEvents",
);
