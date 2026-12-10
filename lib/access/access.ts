import { ObjectId } from "mongodb";
import { Response } from "@/core/http/response.ts";
import { withTenant } from "@/plugins/Huruf-Tech/thunder-core/utils/withTenant.ts";
import { withCachedOnRequest } from "@/plugins/Huruf-Tech/thunder-core/utils/withCachedOnRequest.ts";
import { tenantMemberModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/tenantMember.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";
import { projectModel } from "@/schemas/applications/project.ts";
import { inSchedule } from "@/lib/access/schedule.ts";
import {
  accessGrantModel,
  memberAccessModel,
  SERVER_KINDS,
  type TAccessGrant,
  type TMemberAccess,
} from "@/schemas/security/access.ts";

/**
 * Access per server and project (PLAN §32). The owner has everything at no
 * cost; a member's access comes from their grants, expanded over folders and
 * machines, bounded by their lead's shareable access, and only while their
 * working hours are open. Worked out once per request, from data cached for
 * 10 seconds per member (a change applies within seconds).
 */

/** Server flags: see it, put projects on it, deploy its projects, shell. */
export const SEE = 1, USE = 2, DEPLOY = 4, SHELL = 8;
/** Internal: the server's Deploy reaches the projects on it (a grant's `projects`, default on). */
const PROJECTS = 16;
/** Project flags. */
export const VIEW = 1, P_DEPLOY = 2, SECRETS = 4;

export type TFlags = Map<string, number>;

type TResolved = {
  servers: TFlags;
  projects: TFlags;
};
/** With the projects denied, so working it out again (a lead's bound) can't give them back. */
type TExpanded = TResolved & { denied: Set<string> };

export type TMemberGrants = TResolved & {
  /** Cloud connections shared with a cloud operator (PLAN §33.8): POWER, LAUNCH. */
  clouds: TFlags;
  /** What a lead may pass on (grants with Can share). */
  share: TResolved;
  member: ObjectId;
  user: ObjectId;
  /** The member's lead, when someone other than the owner invited them. */
  lead?: ObjectId;
  canInvite: boolean;
  sharedVariables: "view" | "edit";
  schedules: TMemberAccess[];
};

export type TAccess =
  | { owner: true; tenant: ObjectId; user: ObjectId }
  | (TMemberGrants & {
    owner: false;
    tenant: ObjectId;
    open: boolean;
    /** When a closed schedule opens next. */
    nextOpen?: Date;
  });

const SERVER_LEVEL: Record<string, number> = {
  use: USE,
  view: SEE,
  deploy: SEE | USE | DEPLOY,
};
const PROJECT_LEVEL: Record<string, number> = {
  view: VIEW,
  deploy: VIEW | P_DEPLOY,
};
/** Cloud connection flags (§33.8); Launch includes Power. */
const CLOUD_LEVEL: Record<string, number> = { power: 1, launch: 3 };

/** The role whose members may hold cloud connections (§33.8). */
export const CLOUD_OPERATOR = "cloudOperator";

const add = (map: TFlags, id: ObjectId | string, flags: number) => {
  const key = String(id);
  map.set(key, (map.get(key) ?? 0) | flags);
};

type TServerRow = {
  _id: ObjectId;
  group?: ObjectId | null;
  provider?: { kind?: string; host?: ObjectId };
};
type TProjectRow = {
  _id: ObjectId;
  group?: ObjectId;
  servers: ObjectId[];
  placedOn: ObjectId[];
};

const sameId = (a?: ObjectId | null, b?: ObjectId) => !!a && !!b && a.equals(b);

/**
 * Grants → flags on every server and project they reach. A `deny` grant takes
 * its servers or projects away whatever else gives them (owner, 2026-12-07).
 */
export function expand(
  grants: Pick<
    TAccessGrant,
    "target" | "level" | "shell" | "secrets" | "projects"
  >[],
  servers: TServerRow[],
  projects: TProjectRow[],
): TExpanded {
  const out: TResolved = { servers: new Map(), projects: new Map() };
  const deny: TResolved = { servers: new Map(), projects: new Map() };
  const giveServer = (into: TResolved, s: TServerRow, flags: number) => {
    add(into.servers, s._id, flags);
    // A machine's grant covers its partitions, now and later (§32.3).
    if (s.provider?.kind !== "machine") return;
    for (const p of servers) {
      if (sameId(p.provider?.host, s._id)) add(into.servers, p._id, flags);
    }
  };

  for (const g of grants) {
    const { kind, id } = g.target;
    if (kind === "cloudConnection") continue; // not a server or project
    const into = g.level === "deny" ? deny : out;
    if (SERVER_KINDS.has(kind)) {
      const flags = g.level === "deny"
        ? SEE
        : SERVER_LEVEL[g.level] | (g.shell ? SHELL | SEE : 0) |
          (g.projects === false ? 0 : PROJECTS);
      for (const s of servers) {
        if (
          kind === "allServers" ||
          (kind === "server" && sameId(s._id, id)) ||
          (kind === "serverFolder" && sameId(s.group, id))
        ) giveServer(into, s, flags);
      }
    } else {
      const flags = g.level === "deny"
        ? VIEW
        : (PROJECT_LEVEL[g.level] ?? 0) | (g.secrets ? SECRETS | VIEW : 0);
      for (const p of projects) {
        if (
          kind === "allProjects" ||
          (kind === "project" && sameId(p._id, id)) ||
          (kind === "projectFolder" && sameId(p.group, id))
        ) add(into.projects, p._id, flags);
      }
    }
  }
  for (const k of deny.servers.keys()) out.servers.delete(k);
  for (const k of deny.projects.keys()) out.projects.delete(k);
  const denied = new Set(deny.projects.keys());
  derive(out, projects, denied);
  return { ...out, denied };
}

/**
 * Deploy on every server a project runs on covers the project, unless one of
 * those grants leaves the projects out; Shell on one of them gives its secrets
 * too (owner, 2026-12-04, §32.11 Q1). Denied projects never.
 */
function derive(out: TResolved, projects: TProjectRow[], denied: Set<string>) {
  for (const p of projects) {
    if (denied.has(String(p._id))) continue;
    const on = [...p.servers, ...p.placedOn].map(String);
    if (!on.length) continue;
    if (
      !on.every((s) =>
        ((out.servers.get(s) ?? 0) & (DEPLOY | PROJECTS)) ===
          (DEPLOY | PROJECTS)
      )
    ) continue;
    const shell = on.some((s) => (out.servers.get(s) ?? 0) & SHELL);
    add(out.projects, p._id, VIEW | P_DEPLOY | (shell ? SECRETS : 0));
  }
}

/** A team member's access never exceeds what their lead may share. */
function bound(own: TExpanded, lead: TExpanded, projects: TProjectRow[]) {
  const and = (a: TFlags, b: TFlags) =>
    new Map(
      [...a].map(([k, v]) => [k, v & (b.get(k) ?? 0)] as const).filter((
        [, v],
      ) => v),
    );
  const out = {
    servers: and(own.servers, lead.servers),
    projects: and(own.projects, lead.projects),
  };
  derive(out, projects, new Set([...own.denied, ...lead.denied]));
  return out;
}

const live = (g: TAccessGrant, now: number) =>
  !g.expiresAt || g.expiresAt.getTime() > now;

/** Who reports to whom: the membership that invited this one, unless it's the owner's. */
async function leadOf(tenant: ObjectId, invitedBy: ObjectId) {
  const inviter = await tenantMemberModel.findOne(
    { tenant, user: invitedBy },
    {
      projection: { isOwner: 1, user: 1, role: 1, createdBy: 1, expiresAt: 1 },
    },
  );
  return inviter?.isOwner ? undefined : inviter ?? null;
}

const CACHE_MS = 10_000;
const cached = new Map<string, { at: number; value: TMemberGrants | null }>();

/** Drops a workspace's cached access after a change (this instance; others follow within 10 s). */
export function forgetAccess(tenant: ObjectId) {
  for (const key of cached.keys()) {
    if (key.startsWith(`${tenant}:`)) cached.delete(key);
  }
}

/** A member's grants worked out, without the clock: cached. Null: no access at all. */
export async function memberGrants(
  tenant: ObjectId,
  member: { _id: ObjectId; user: ObjectId; role?: string; createdBy: ObjectId },
): Promise<TMemberGrants | null> {
  const key = `${tenant}:${member._id}`;
  const hit = cached.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;

  const value = await resolveMember(tenant, member);
  if (cached.size > 5_000) cached.clear(); // ponytail: crude bound; an LRU if it matters
  cached.set(key, { at: Date.now(), value });
  return value;
}

async function resolveMember(
  tenant: ObjectId,
  member: { _id: ObjectId; user: ObjectId; role?: string; createdBy: ObjectId },
): Promise<TMemberGrants | null> {
  const now = Date.now();
  const lead = await leadOf(tenant, member.createdBy);
  // The inviter is gone or expired: nothing (fail closed, §32.4).
  if (
    lead === null ||
    (lead?.expiresAt && lead.expiresAt.getTime() <= now)
  ) return null;

  const memberIds = lead ? [member._id, lead._id] : [member._id];
  const [grants, settings, servers, projects] = await Promise.all([
    accessGrantModel.find({ tenant, member: { $in: memberIds } }).toArray(),
    memberAccessModel.find({ _id: { $in: memberIds } }).toArray(),
    serverModel.find({ tenant }, {
      projection: { group: 1, provider: 1 },
      limit: 5_000,
    }).toArray() as Promise<TServerRow[]>,
    projectModel.find({ tenant }, {
      projection: { group: 1, servers: 1, placedOn: 1 },
      limit: 5_000,
    }).toArray() as Promise<TProjectRow[]>,
  ]);
  const of = (id: ObjectId) =>
    grants.filter((g) => g.member.equals(id) && live(g, now));

  const mine = of(member._id);
  // What's denied to someone is never theirs to share either.
  const shared = (g: TAccessGrant) => g.share || g.level === "deny";
  let own: TResolved = expand(mine, servers, projects);
  let share: TResolved = expand(mine.filter(shared), servers, projects);
  if (lead) {
    const leadShare = expand(of(lead._id).filter(shared), servers, projects);
    own = bound(own as TExpanded, leadShare, projects);
    // Members can't invite (one level), so they have nothing to share.
    share = { servers: new Map(), projects: new Map() };
  }

  // Cloud connections: a cloud operator's own grants, never a lead's (§33.8).
  const clouds: TFlags = new Map();
  if (member.role === CLOUD_OPERATOR) {
    for (const g of mine) {
      if (g.target.kind === "cloudConnection" && g.target.id) {
        add(clouds, g.target.id, CLOUD_LEVEL[g.level] ?? 0);
      }
    }
  }

  const mySettings = settings.find((s) => s._id.equals(member._id));
  return {
    servers: own.servers,
    projects: own.projects,
    clouds,
    share: { servers: share.servers, projects: share.projects },
    member: member._id,
    user: member.user,
    ...(lead ? { lead: lead._id } : {}),
    canInvite: !lead && member.role === "lead",
    sharedVariables: mySettings?.sharedVariables ?? "view",
    schedules: settings,
  };
}

/** The request's access in its workspace; undefined outside one. */
export const accessOf = (req: Request) =>
  withCachedOnRequest(req, "access", async (): Promise<TAccess | undefined> => {
    const ctx = await withTenant(req, true);
    if (!ctx) return undefined;
    const tenant = ctx.tenant._id;
    if (ctx.user._id.equals(ctx.owner._id)) {
      return { owner: true, tenant, user: ctx.user._id };
    }
    const grants = await memberGrants(tenant, ctx.member);
    if (!grants) {
      return {
        owner: false,
        tenant,
        open: false,
        servers: new Map(),
        projects: new Map(),
        clouds: new Map(),
        share: { servers: new Map(), projects: new Map() },
        member: ctx.member._id,
        user: ctx.user._id,
        canInvite: false,
        sharedVariables: "view",
        schedules: [],
      };
    }
    const now = new Date();
    const open = openNow(grants.schedules, now);
    return {
      owner: false,
      tenant,
      ...grants,
      open,
      ...(open ? {} : { nextOpen: nextOpening(grants.schedules, now) }),
    };
  });

// --- Working hours (§32.5) ---------------------------------------------------

export { inSchedule, localTime } from "@/lib/access/schedule.ts";

const isOpenFor = (s: TMemberAccess, at: Date) =>
  !s.schedule ||
  (!!s.overrideUntil && s.overrideUntil > at) ||
  inSchedule(s.schedule, at);

/** Every schedule (the member's and their lead's) is open, or allowed now. */
export const openNow = (schedules: TMemberAccess[], at = new Date()) =>
  schedules.every((s) => isOpenFor(s, at));

/** The next time every schedule is open, looking a week ahead in 15-minute steps. */
export function nextOpening(schedules: TMemberAccess[], from: Date) {
  const step = 15 * 60_000;
  const start = Math.ceil(from.getTime() / step) * step;
  for (let t = start; t < start + 8 * 86_400_000; t += step) {
    const at = new Date(t);
    if (schedules.every((s) => isOpenFor(s, at))) return at;
  }
  return undefined;
}

// --- Checks ------------------------------------------------------------------

export const serverFlags = (access: TAccess, id: ObjectId | string) =>
  access.owner
    ? SEE | USE | DEPLOY | SHELL
    : access.servers.get(String(id)) ?? 0;

export const projectFlags = (access: TAccess, id: ObjectId | string) =>
  access.owner
    ? VIEW | P_DEPLOY | SECRETS
    : access.projects.get(String(id)) ?? 0;

/** Servers a member sees (`SEE`) or may put projects on (`USE`); undefined: all. */
export function serverIds(access: TAccess, flag = SEE) {
  if (access.owner) return undefined;
  return [...access.servers].filter(([, v]) => v & flag).map(([k]) => k);
}

/** Projects a member sees; undefined: all. */
export function projectIds(access: TAccess, flag = VIEW) {
  if (access.owner) return undefined;
  return [...access.projects].filter(([, v]) => v & flag).map(([k]) => k);
}

const NAMES: Record<number, string> = {
  [SEE]: "see this server",
  [USE]: "put projects on this server",
  [DEPLOY]: "deploy on this server",
  [SHELL]: "open shells on this server",
};
const PROJECT_NAMES: Record<number, string> = {
  [VIEW]: "see this project",
  [P_DEPLOY]: "change this project",
  [SECRETS]: "read this project's secrets",
};

/** Throws 404 when the member has nothing on it (ids don't leak), 403 when not enough. */
export function assertServer(
  access: TAccess,
  id: ObjectId | string,
  need: number,
) {
  const flags = serverFlags(access, id);
  if (!flags) throw Response.notFound("Server not found");
  if ((flags & need) !== need) {
    throw Response.forbidden(
      `You don't have access to ${NAMES[need] ?? "this"}`,
    );
  }
}

export function assertProject(
  access: TAccess,
  id: ObjectId | string,
  need: number,
) {
  const flags = projectFlags(access, id);
  if (!flags) throw Response.notFound("Project not found");
  if ((flags & need) !== need) {
    throw Response.forbidden(
      `You don't have access to ${PROJECT_NAMES[need] ?? "this"}`,
    );
  }
}

/** A filter on `_id` for the ids a member may see; nothing for the owner. */
export const onlyIds = (ids?: string[]) =>
  ids ? { _id: { $in: ids.map((i) => new ObjectId(i)) } } : {};

/** Folders that hold something the member sees (read-only for them); undefined: all. */
export async function folderIds(access: TAccess, kind: "servers" | "projects") {
  const ids = kind === "servers" ? serverIds(access) : projectIds(access);
  if (!ids) return undefined;
  const model = kind === "servers" ? serverModel : projectModel;
  const groups = await (model as typeof serverModel).distinct("group", {
    tenant: access.tenant,
    ...onlyIds(ids),
  });
  return groups.filter(Boolean).map(String);
}

/** The request's access, which every workspace route has (the hook ran first). */
export async function accessIn(req: Request) {
  const access = await accessOf(req);
  if (!access) throw Response.forbidden("Pick a workspace first");
  return access;
}
