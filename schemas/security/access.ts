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
 * (both, plus the projects running only on such servers). Projects: `view` or
 * `deploy`. Shell (servers) also gives the secrets of the projects there.
 * Cloud connections (cloud operators only, §33.8): `power` (start, stop and
 * reboot its machines they see) or `launch` (also add machines with it).
 */
export const $grantInput = z.object({
  target: $grantTarget,
  level: z.enum(["use", "view", "deploy", "power", "launch"]),
  shell: z.boolean().optional(),
  secrets: z.boolean().optional(),
  share: z.boolean().optional().describe("A lead may pass it on to their team"),
  expiresAt: z.coerce.date().optional(),
}).refine(
  (g) =>
    g.target.kind === "cloudConnection"
      ? (g.level === "power" || g.level === "launch") &&
        !g.shell && !g.secrets && !g.share
      : SERVER_KINDS.has(g.target.kind)
      ? !g.secrets && ["use", "view", "deploy"].includes(g.level)
      : (g.level === "view" || g.level === "deploy") && !g.shell,
  "Servers take Use, View or Deploy and Shell; projects View or Deploy and Secrets; cloud connections Power or Launch",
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
  updatedAt: Date;
};

export const memberAccessModel = mongodb.db().collection<TMemberAccess>(
  "memberAccess",
);
