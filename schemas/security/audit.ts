import z from "zod";
import { mongodb } from "@/database.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";

/** How a request came in (PLAN §35.3). */
export const $auditVia = z.object({
  /** `ssh`: a tunnel opened or closed through the SSH gateway (PLAN §38). */
  kind: z.enum(["dashboard", "apiKey", "oauth", "mcp", "ssh"]),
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

/** Filters of the audit log's page and export (PLAN §35.9). */
export const $auditQuery = z.object({
  user: $objectId.optional().describe("A person (the owner's view)"),
  ref: $objectId.optional().describe(
    "A project, server, connection… and everything that touched it",
  ),
  area: z.string().regex(/^[a-zA-Z]{1,40}$/).optional().describe(
    "Every action of a router, e.g. projects",
  ),
  action: z.string().regex(/^[a-zA-Z]{1,40}\.[a-zA-Z]{0,60}$/).optional(),
  via: $auditVia.shape.kind.optional(),
  outcome: z.enum(["done", "refused", "failed"]).optional(),
  within: z.enum(["24h", "7d", "30d"]).optional().describe(
    "The last day, week or month (instead of since)",
  ),
  since: z.coerce.date().optional(),
  until: z.coerce.date().optional(),
});

export type TAuditQuery = z.output<typeof $auditQuery>;

/** An entry as the dashboard reads it, with names looked up for the page. */
export const $auditView = $auditEvent.omit({
  tenant: true,
  user: true,
  refs: true,
  via: true,
  target: true,
  expiresAt: true,
  notified: true,
}).extend({
  _id: z.string(),
  user: z.string(),
  userName: z.string().optional(),
  userEmail: z.string().optional(),
  /** The account is gone: the page says "Deleted user". */
  userDeleted: z.boolean().optional(),
  via: $auditVia.omit({ id: true }).extend({
    id: z.string().optional(),
    name: z.string().optional(),
  }),
  target: $auditTarget.omit({ id: true }).extend({
    id: z.string().optional(),
    /** Whether a server or project still exists, for the link. */
    exists: z.boolean().optional(),
  }).optional(),
});
