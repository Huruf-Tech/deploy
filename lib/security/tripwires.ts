import { ObjectId } from "mongodb";
import { Logger } from "@/core/utils/logger.ts";
import { Mailer } from "@/plugins/Huruf-Tech/thunder-core/lib/mailer.ts";
import { userModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/user.ts";
import { tenantModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/tenant.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";
import { streamSessionModel } from "@/schemas/infrastructure/stream.ts";
import { auditEventModel } from "@/schemas/security/audit.ts";
import { recordAudit, type TAuditEntry } from "@/lib/audit/audit.ts";
import { BoundedCache } from "@/lib/core/boundedCache.ts";
import { recordSecurityEvent, requestInfo } from "./events.ts";
import { setAttackMode } from "./attackMode.ts";

/**
 * Tripwires (PLAN §31.2): things that should never happen, refused or
 * reported, instead of looking for unusual behaviour.
 */

/** Platform roles that may hold `root`; better-auth's admin role. */
const PLATFORM_ADMIN = new Set(["admin"]);

/** The root check: `*` reached by someone who isn't a platform admin, however it happened. */
export const isRootWithoutAdmin = (
  role: string | undefined,
  policies: { name: string; permissions: string[] }[],
) =>
  !PLATFORM_ADMIN.has(role ?? "") &&
  policies.some((p) => p.name === "root" || p.permissions.includes("*"));

export async function onRootWithoutAdmin(
  req: Request,
  user: ObjectId,
  detail: string,
) {
  await recordSecurityEvent({
    kind: "rootWithoutAdmin",
    severity: "critical",
    user,
    detail,
  }, req);
  await setAttackMode(true, {
    by: "tripwire",
    reason: `root reached by ${user} (${detail})`,
    req,
  });
}

/** One report per member an hour, per instance: the same refused request repeats. */
const refusedMembers = new BoundedCache<string, true>({
  maxEntries: 10_000,
  ttlMs: 60 * 60_000,
});

export async function onMemberRoleRefused(
  req: Request,
  member: { _id: ObjectId; user: ObjectId; tenant: ObjectId; role?: string },
) {
  const key = member._id.toHexString();
  if (refusedMembers.get(key)) return;
  refusedMembers.set(key, true);
  await recordSecurityEvent({
    kind: "memberRoleRefused",
    severity: "high",
    user: member.user,
    tenant: member.tenant,
    detail: `member record role "${member.role ?? ""}" can't be granted`,
  }, req);
}

/** After a user was created or changed: one that is now a platform admin is reported. */
export async function onUserChanged(req: Request, id: string, by?: ObjectId) {
  if (!/^[a-f0-9]{24}$/.test(id)) return;
  const user = await userModel.findOne({ _id: new ObjectId(id) }, {
    projection: { role: 1, email: 1 },
  });
  if (!user || !PLATFORM_ADMIN.has(user.role ?? "")) return;
  await recordSecurityEvent({
    kind: "adminCreated",
    severity: "critical",
    user: user._id,
    detail: `${user.email} is a platform admin${by ? `, set by ${by}` : ""}`,
  }, req);
}

export const onImpersonation = (
  req: Request,
  user: ObjectId | undefined,
  status: number,
) =>
  recordSecurityEvent({
    kind: "impersonationAttempt",
    severity: "critical",
    ...(user ? { user } : {}),
    detail: status < 300
      ? `impersonation started (${status})`
      : `refused (${status})`,
  }, req);

const NOTICE_MS = 60 * 60_000;
const noticed = new BoundedCache<string, true>({
  maxEntries: 10_000,
  ttlMs: NOTICE_MS,
});

/**
 * A shell was opened: its audit entry is written here (PLAN §35.4), and the
 * workspace's owner emailed at most once per user and server an hour, so
 * they'd notice one they didn't open.
 */
export async function onShellOpened(
  req: Request,
  entry: TAuditEntry,
  stream: string,
) {
  const doc = await streamSessionModel.findOne({ _id: new ObjectId(stream) }, {
    projection: { tenant: 1, server: 1, createdBy: 1, kind: 1, params: 1 },
  });
  if (!doc) return await recordAudit(entry);
  const container = typeof doc.params.container === "string"
    ? doc.params.container
    : undefined;
  const what = doc.kind === "exec"
    ? `ran a command in ${container}`
    : container
    ? `opened a shell in ${container}`
    : "opened a root shell on the host";
  // This instance's own notices first: entries are written after the response.
  const key = `${doc.createdBy}:${doc.server}`;
  const noticedHere = !!noticed.get(key);
  if (!noticedHere) noticed.set(key, true);
  const [recent, server] = await Promise.all([
    noticedHere || auditEventModel.findOne({
      tenant: doc.tenant,
      refs: doc.server,
      user: doc.createdBy,
      notified: true,
      at: { $gt: new Date(Date.now() - NOTICE_MS) },
    }, { projection: { _id: 1 } }),
    serverModel.findOne({ _id: doc.server }, { projection: { name: 1 } }),
  ]);

  await recordAudit({
    ...entry,
    target: {
      kind: "server",
      id: doc.server,
      ...(server ? { name: server.name } : {}),
    },
    refs: [
      doc.server,
      ...(entry.refs ?? []).filter((r) => !r.equals(doc.server)),
    ],
    detail: what,
    ...(recent ? {} : { notified: true }),
  });
  if (recent) return;

  const [tenant, opener] = await Promise.all([
    tenantModel.findOne({ _id: doc.tenant }, {
      projection: { createdBy: 1, name: 1 },
    }),
    userModel.findOne({ _id: doc.createdBy }, {
      projection: { name: 1, email: 1 },
    }),
  ]);
  if (!tenant) return;
  const owner = await userModel.findOne({ _id: tenant.createdBy }, {
    projection: { email: 1 },
  });
  if (!owner?.email) return;
  const { ip } = requestInfo(req);
  const text = [
    `${opener?.name ?? "Someone"} (${
      opener?.email ?? doc.createdBy
    }) ${what} on ${server?.name ?? doc.server} in ${tenant.name}${
      ip ? `, from ${ip}` : ""
    }.`,
    "If you didn't expect this, turn off their access in the workspace's members and tell us.",
  ].join("\n\n");
  await Mailer.send({
    to: owner.email,
    subject: `A shell was opened on ${server?.name ?? "a server"}`,
    text,
  }).catch((error) =>
    Logger.error(`[security] shell notice not sent: ${error}`)
  );
}
