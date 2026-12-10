import z from "zod";
import type { ObjectId } from "mongodb";
import { mongodb } from "@/database.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";
import { isTimeZone } from "@/schemas/applications/schedule.ts";

/**
 * Access per server and project (PLAN §32): members see and act only on what
 * they're given. A grant is on one thing, or a folder of them, or all of them.
 */
export const $grantKind = z.enum([
  "server",
  "serverFolder",
  "allServers",
  "project",
  "projectFolder",
  "allProjects",
  /** A user's cloud connection, shared with a cloud operator (PLAN §33.8). */
  "cloudConnection",
]);
export type TGrantKind = z.output<typeof $grantKind>;

export const SERVER_KINDS = new Set<TGrantKind>([
  "server",
  "serverFolder",
  "allServers",
]);

export const $grantTarget = z.object({
  kind: $grantKind,
  id: $objectId.optional().describe(
    "The server, project or folder; none for all",
  ),
}).refine(
  (t) => t.kind.startsWith("all") ? !t.id : !!t.id,
  "A server, project or folder, or none for all",
);

/**
 * Servers: `use` (put projects on it, name only), `view` (see it) or `deploy`
 * (both, plus the projects running only on such servers, unless `projects` is
 * false). Projects: `view` or `deploy`. Shell (servers) also gives the secrets
 * of the projects there. Cloud connections (cloud operators only, §33.8):
 * `power` (start, stop and reboot its machines they see) or `launch` (also add
 * machines with it). `deny` (a server, project or folder): none of it, whatever
 * else gives it; a denied server's projects aren't reached through it.
 */
export const $grantLevel = z.enum([
  "use",
  "view",
  "deploy",
  "power",
  "launch",
  "deny",
]);
const $grantFields = {
  level: $grantLevel,
  shell: z.boolean().optional(),
  secrets: z.boolean().optional(),
  share: z.boolean().optional().describe("A lead may pass it on to their team"),
  projects: z.boolean().optional().describe(
    "Servers: false gives the server without the projects on it (default: with them)",
  ),
  expiresAt: z.coerce.date().optional(),
};
const DENIABLE = new Set<TGrantKind>([
  "server",
  "serverFolder",
  "project",
  "projectFolder",
]);
const validGrant = (g: {
  target: { kind: TGrantKind };
  level: string;
  shell?: boolean;
  secrets?: boolean;
  share?: boolean;
  projects?: boolean;
}) =>
  g.level === "deny"
    ? DENIABLE.has(g.target.kind) && !g.shell && !g.secrets && !g.share &&
      g.projects === undefined
    : g.target.kind === "cloudConnection"
    ? (g.level === "power" || g.level === "launch") &&
      !g.shell && !g.secrets && !g.share && g.projects === undefined
    : SERVER_KINDS.has(g.target.kind)
    ? !g.secrets && ["use", "view", "deploy"].includes(g.level)
    : (g.level === "view" || g.level === "deploy") && !g.shell &&
      g.projects === undefined;
const GRANT_RULE =
  "Servers take Use, View or Deploy, Shell and Projects; projects View or Deploy and Secrets; cloud connections Power or Launch; Deny a server, project or folder";

export const $grantInput = z.object({ target: $grantTarget, ...$grantFields })
  .refine(validGrant, GRANT_RULE);
/** The same, on several targets at once (the dashboard's multi-select). */
export const $grantsInput = z.object({
  targets: z.array($grantTarget).min(1).max(100),
  ...$grantFields,
}).refine(
  (g) => g.targets.every((target) => validGrant({ ...g, target })),
  GRANT_RULE,
);
export type TGrantInput = z.output<typeof $grantInput>;

export type TAccessGrant = Omit<TGrantInput, "target"> & {
  target: { kind: TGrantKind; id?: ObjectId };
  tenant: ObjectId;
  /** The tenantMember it belongs to. */
  member: ObjectId;
  user: ObjectId;
  grantedBy: ObjectId;
  createdAt: Date;
};

export const accessGrantModel = mongodb.db().collection<TAccessGrant>(
  "accessGrants",
);

const $hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM");

/** Working hours: weekly windows in a time zone (overnight when `to` ≤ `from`). */
export const $accessSchedule = z.object({
  timezone: z.string().max(64).refine(isTimeZone, "Unknown time zone"),
  windows: z.array(z.object({
    /** 0 is Sunday. */
    days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    from: $hhmm,
    to: $hhmm,
  })).min(1).max(14),
});
export type TAccessSchedule = z.output<typeof $accessSchedule>;

/** One per member (`_id` is the tenantMember id): what isn't a grant. */
export type TMemberAccess = {
  _id: ObjectId;
  tenant: ObjectId;
  user: ObjectId;
  /** None: any time. */
  schedule?: TAccessSchedule;
  /** "Allow now": access outside the schedule until then. */
  overrideUntil?: Date;
  /** Shared workspace variables: read the non-secret ones, or also change them. */
  sharedVariables?: "view" | "edit";
  /** May open tunnels (PLAN §38.4), as the owner always may. */
  tunnels?: boolean;
  /** A lead may let the members they invited open tunnels (the owner decides). */
  teamTunnels?: boolean;
  updatedAt: Date;
};

export const memberAccessModel = mongodb.db().collection<TMemberAccess>(
  "memberAccess",
);
