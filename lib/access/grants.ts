import { ObjectId } from "mongodb";
import { Response } from "@/core/http/response.ts";
import { Logger } from "@/core/utils/logger.ts";
import { Mailer } from "@/plugins/Huruf-Tech/thunder-core/lib/mailer.ts";
import { userModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/user.ts";
import { tenantModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/tenant.ts";
import { tenantMemberModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/tenantMember.ts";
import { BoundedCache } from "@/lib/core/boundedCache.ts";
import { withAuthSession } from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import { withTenant } from "@/plugins/Huruf-Tech/thunder-core/utils/withTenant.ts";
import {
  auditLater,
  auditNote,
  auditWho,
  recordAudit,
} from "@/lib/audit/audit.ts";
import {
  serverGroupModel,
  serverModel,
} from "@/schemas/infrastructure/server.ts";
import {
  projectGroupModel,
  projectModel,
} from "@/schemas/applications/project.ts";
import {
  accessGrantModel,
  memberAccessModel,
  SERVER_KINDS,
  type TAccessGrant,
  type TAccessSchedule,
  type TGrantInput,
} from "@/schemas/security/access.ts";
import { cloudConnectionModel } from "@/schemas/infrastructure/cloud.ts";
import {
  CLOUD_OPERATOR,
  expand,
  forgetAccess,
  type TAccess,
} from "./access.ts";

/**
 * Giving and taking back access (PLAN §32): the owner manages every member,
 * a lead only the members they invited and only within what they may share.
 * Every change is a note on its audit entry; Shell or Secrets given by a
 * lead emails the owner.
 */

type TManager = TAccess;

/** The members this caller manages: everyone for the owner, their own invitees for a lead. */
export async function managedMembers(access: TManager) {
  if (!access.owner && !access.canInvite) return [];
  return await tenantMemberModel.find({
    tenant: access.tenant,
    isOwner: { $ne: true },
    ...(access.owner ? {} : { createdBy: access.user }),
  }, { limit: 1_000 }).toArray();
}

/** One managed member, or 404 (ids don't leak). */
export async function managedMember(access: TManager, member: ObjectId) {
  const doc = await tenantMemberModel.findOne({
    _id: member,
    tenant: access.tenant,
    isOwner: { $ne: true },
  });
  const mine = doc && (access.owner ||
    (access.canInvite && doc.createdBy.equals(access.user)));
  if (!mine) throw Response.notFound("Member not found");
  return doc;
}

/** The target exists in this workspace (a cloud connection: the caller's own). */
async function assertTarget(access: TManager, target: TGrantInput["target"]) {
  if (!target.id) return;
  const _id = target.id;
  const tenant = access.tenant;
  const found = await ({
    cloudConnection: () =>
      cloudConnectionModel.countDocuments({ _id, user: access.user }),
    server: () => serverModel.countDocuments({ _id, tenant }),
    serverFolder: () => serverGroupModel.countDocuments({ _id, tenant }),
    project: () => projectModel.countDocuments({ _id, tenant }),
    projectFolder: () => projectGroupModel.countDocuments({ _id, tenant }),
    allServers: () => Promise.resolve(1),
    allProjects: () => Promise.resolve(1),
  })[target.kind]();
  if (!found) throw Response.notFound("Nothing to give access to");
}

/** A lead passes on only what they may share: every server and project it reaches, no more (§32.4). */
async function assertWithinShare(access: TManager, input: TGrantInput) {
  // Taking something away is always within what they may do.
  if (access.owner || input.level === "deny") return;
  if (input.share) {
    throw Response.forbidden("Only the owner lets someone share access");
  }
  const [servers, projects] = await Promise.all([
    serverModel.find({ tenant: access.tenant }, {
      projection: { group: 1, provider: 1 },
    }).toArray(),
    projectModel.find({ tenant: access.tenant }, {
      projection: { group: 1, servers: 1, placedOn: 1 },
    }).toArray(),
  ]);
  const wanted = expand([input], servers, projects);
  const over = (mine: Map<string, number>, theirs: Map<string, number>) =>
    [...mine].some(([k, v]) => (v & (theirs.get(k) ?? 0)) !== v);
  if (
    over(wanted.servers, access.share.servers) ||
    (!SERVER_KINDS.has(input.target.kind) &&
      over(wanted.projects, access.share.projects))
  ) {
    throw Response.forbidden("That's more than you may share");
  }
}

const describeGrant = (g: TGrantInput) =>
  `${g.level === "deny" ? "no access" : g.level} on ${g.target.kind}${
    g.target.id ? ` ${g.target.id}` : ""
  }${g.shell ? " with shell" : ""}${g.secrets ? " with secrets" : ""}${
    g.projects === false ? ", without its projects" : ""
  }${g.share ? ", can share" : ""}${
    g.expiresAt ? ` until ${g.expiresAt.toISOString()}` : ""
  }`;

/** The change is a note on the request's audit entry (PLAN §35.4). */
function audit(
  req: Request,
  access: TManager,
  member: { _id: ObjectId; user: ObjectId },
  detail: string,
  on?: ObjectId | (ObjectId | undefined)[],
) {
  forgetAccess(access.tenant);
  auditNote(req, {
    target: { kind: "member", id: member._id },
    detail,
    refs: [member.user, ...[on].flat().filter((x) => !!x) as ObjectId[]],
  });
}

/**
 * Gives (or changes, or denies) access on each target: one grant per member
 * and target, so a deny replaces an allow on the same thing and back. Every
 * target is checked before any is written.
 */
export async function grant(
  req: Request,
  access: TManager,
  memberId: ObjectId,
  inputs: TGrantInput[],
) {
  const member = await managedMember(access, memberId);
  for (const input of inputs) {
    if (input.target.kind === "cloudConnection") {
      // The owner shares their own connections, with cloud operators only (§33.8).
      if (!access.owner) {
        throw Response.forbidden("Only the owner shares cloud connections");
      }
      if (member.role !== CLOUD_OPERATOR) {
        throw Response.badRequest(
          "Cloud connections are shared with cloud operators only",
        );
      }
    }
    await assertTarget(access, input.target);
    await assertWithinShare(access, input);
  }
  const details: string[] = [];
  const targets: (ObjectId | undefined)[] = [];
  for (const input of inputs) {
    const target = {
      kind: input.target.kind,
      ...(input.target.id ? { id: new ObjectId(input.target.id) } : {}),
    };
    const doc: Omit<TAccessGrant, "createdAt"> = {
      tenant: access.tenant,
      member: member._id,
      user: member.user,
      target,
      level: input.level,
      ...(input.shell ? { shell: true } : {}),
      ...(input.secrets ? { secrets: true } : {}),
      ...(input.share ? { share: true } : {}),
      ...(input.projects === false ? { projects: false } : {}),
      ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}),
      grantedBy: access.user,
    };
    await accessGrantModel.replaceOne(
      { tenant: access.tenant, member: member._id, target },
      { ...doc, createdAt: new Date() },
      { upsert: true },
    );
    details.push(
      `${input.level === "deny" ? "Denied" : "Gave"} ${describeGrant(input)}`,
    );
    targets.push(target.id);
  }
  // One entry for the request, naming every target.
  audit(req, access, member, details.join("; "), targets);
  const risky = inputs.filter((i) => i.shell || i.secrets);
  if (!access.owner && risky.length) {
    await tellOwner(access, member.user, risky.map(describeGrant).join("; "));
  }
}

export async function revoke(
  req: Request,
  access: TManager,
  grantId: ObjectId,
) {
  const doc = await accessGrantModel.findOne({
    _id: grantId,
    tenant: access.tenant,
  });
  if (!doc) throw Response.notFound("Access not found");
  const member = await managedMember(access, doc.member);
  await accessGrantModel.deleteOne({ _id: grantId });
  audit(
    req,
    access,
    member,
    `Took back ${
      describeGrant({
        ...doc,
        target: { ...doc.target, id: doc.target.id?.toHexString() },
      } as TGrantInput)
    }`,
    doc.target.id,
  );
}

async function settings(
  req: Request,
  access: TManager,
  memberId: ObjectId,
  set: Record<string, unknown>,
  unset: Record<string, "">,
  detail: string,
) {
  const member = await managedMember(access, memberId);
  await memberAccessModel.updateOne({ _id: member._id }, {
    $set: {
      tenant: access.tenant,
      user: member.user,
      updatedAt: new Date(),
      ...set,
    },
    ...(Object.keys(unset).length ? { $unset: unset } : {}),
  }, { upsert: true });
  audit(req, access, member, detail);
}

export const setSchedule = (
  req: Request,
  access: TManager,
  member: ObjectId,
  schedule: TAccessSchedule | null,
) =>
  schedule
    ? settings(
      req,
      access,
      member,
      { schedule },
      {},
      `Working hours set (${schedule.timezone})`,
    )
    : settings(
      req,
      access,
      member,
      {},
      { schedule: "" },
      "Working hours removed: any time",
    );

/** "Allow now for N hours" outside the schedule; 0 ends it (§32.5). */
export const allowNow = (
  req: Request,
  access: TManager,
  member: ObjectId,
  hours: number,
) =>
  hours > 0
    ? settings(
      req,
      access,
      member,
      {
        overrideUntil: new Date(Date.now() + hours * 3_600_000),
      },
      {},
      `Allowed outside working hours for ${hours} h`,
    )
    : settings(
      req,
      access,
      member,
      {},
      { overrideUntil: "" },
      "Allowance outside working hours ended",
    );

export const setSharedVariables = (
  req: Request,
  access: TManager,
  member: ObjectId,
  mode: "view" | "edit",
) =>
  settings(
    req,
    access,
    member,
    { sharedVariables: mode },
    {},
    `Shared variables: ${mode}`,
  );

/** May open tunnels (PLAN §38.4); taking it away closes theirs at the gateway's next report. */
export const setTunnels = (
  req: Request,
  access: TManager,
  member: ObjectId,
  allowed: boolean,
) =>
  settings(
    req,
    access,
    member,
    allowed ? { tunnels: true } : {},
    allowed ? {} : { tunnels: "" },
    allowed ? "May open tunnels" : "May not open tunnels",
  );

/** A lead may allow their team to open tunnels (the owner decides, §38.4). */
export const setTeamTunnels = (
  req: Request,
  access: TManager,
  member: ObjectId,
  allowed: boolean,
) =>
  settings(
    req,
    access,
    member,
    allowed ? { teamTunnels: true } : {},
    allowed ? {} : { teamTunnels: "" },
    allowed
      ? "May allow their team to open tunnels"
      : "May not allow their team to open tunnels",
  );

/**
 * A member made a project: they get Deploy on it, and their lead (who bounds
 * them) gets it too, shareable, or the member couldn't see their own project.
 */
export async function onProjectCreated(
  access: Extract<TAccess, { owner: false }>,
  project: string,
) {
  if (!/^[a-f0-9]{24}$/.test(project)) return;
  const target = { kind: "project" as const, id: new ObjectId(project) };
  const now = new Date();
  const holders = [{ member: access.member, user: access.user, share: false }];
  if (access.lead) {
    const lead = await tenantMemberModel.findOne({ _id: access.lead }, {
      projection: { user: 1 },
    });
    if (lead) holders.push({ member: lead._id, user: lead.user, share: true });
  }
  for (const h of holders) {
    await accessGrantModel.updateOne(
      { tenant: access.tenant, member: h.member, target },
      {
        $setOnInsert: {
          tenant: access.tenant,
          member: h.member,
          user: h.user,
          target,
          level: "deploy",
          ...(h.share ? { share: true } : {}),
          grantedBy: access.user,
          createdAt: now,
        },
      },
      { upsert: true },
    );
  }
  forgetAccess(access.tenant);
}

/**
 * A cloud operator launched a machine (PLAN §33.8): they get Deploy on it, as
 * a member does on a project they make. The owner needs nothing.
 */
export async function onCloudMachineJoined(
  tenant: ObjectId,
  launchedBy: ObjectId,
  server: ObjectId,
) {
  const member = await tenantMemberModel.findOne({
    tenant,
    user: launchedBy,
    isOwner: { $ne: true },
  }, { projection: { _id: 1, user: 1 } });
  if (!member) return;
  const target = { kind: "server" as const, id: server };
  await accessGrantModel.updateOne(
    { tenant, member: member._id, target },
    {
      $setOnInsert: {
        tenant,
        member: member._id,
        user: member.user,
        target,
        level: "deploy",
        grantedBy: launchedBy,
        createdAt: new Date(),
      },
    },
    { upsert: true },
  );
  forgetAccess(tenant);
}

/** One record per member an hour (per instance): a closed dashboard keeps asking. */
const refusedOutside = new BoundedCache<string, true>({
  maxEntries: 10_000,
  ttlMs: 60 * 60_000,
});

export async function onOutsideSchedule(
  req: Request,
  access: Extract<TAccess, { owner: false }>,
  action: string,
) {
  const key = access.member.toHexString();
  if (refusedOutside.get(key)) return;
  refusedOutside.set(key, true);
  const session = await withAuthSession(req, true);
  if (!session) return;
  const ctx = await withTenant(req, true).catch(() => undefined);
  // An audit entry (PLAN §35.4); the hook leaves these refusals to this one.
  auditLater(() =>
    recordAudit({
      ...auditWho(req, session, ctx),
      tenant: access.tenant,
      action,
      status: 403,
      code: "OUTSIDE_SCHEDULE",
      detail: `${req.method} ${new URL(req.url).pathname}`.slice(0, 200),
    })
  );
}

/** A lead gave Shell or Secrets: the owner hears of it. */
async function tellOwner(access: TManager, to: ObjectId, what: string) {
  try {
    const [tenant, by, member] = await Promise.all([
      tenantModel.findOne({ _id: access.tenant }, {
        projection: { createdBy: 1, name: 1 },
      }),
      userModel.findOne({ _id: access.user }, {
        projection: { name: 1, email: 1 },
      }),
      userModel.findOne({ _id: to }, { projection: { name: 1, email: 1 } }),
    ]);
    const owner = tenant &&
      await userModel.findOne({ _id: tenant.createdBy }, {
        projection: { email: 1 },
      });
    if (!owner?.email) return;
    await Mailer.send({
      to: owner.email,
      subject: `${by?.name ?? "A lead"} gave shell or secrets access in ${
        tenant!.name
      }`,
      text: [
        `${by?.name ?? "A lead"} (${by?.email ?? access.user}) gave ${
          member?.name ?? "a member"
        } (${member?.email ?? to}) ${what}.`,
        "You can see and take back everyone's access under Members and access.",
      ].join("\n\n"),
    });
  } catch (error) {
    Logger.error(`[access] owner not told: ${error}`);
  }
}
