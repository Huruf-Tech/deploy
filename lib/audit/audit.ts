import { ObjectId } from "mongodb";
import { Logger } from "@/core/utils/logger.ts";
import { createHashSync, SupportedHashAlg } from "@/core/utils/hash.ts";
import { BoundedCache } from "@/lib/core/boundedCache.ts";
import { safetyLimit } from "@/lib/limits/safety.ts";
import { entitlements } from "@/lib/services.ts";
import { requestInfo } from "@/lib/security/events.ts";
import { isApiKey } from "@/lib/security/stepUp.ts";
import type { TAuthSession } from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import type { TTenantDetails } from "@/plugins/Huruf-Tech/thunder-core/utils/withTenant.ts";
import {
  auditEventModel,
  type TAuditEvent,
  type TAuditVia,
} from "@/schemas/security/audit.ts";

/**
 * The audit log (PLAN §35): `AuditLog` of §23.2. One entry per action, written
 * by `hooks/audit.ts` without the response waiting for it.
 */

export type TAuditEntry = Omit<
  TAuditEvent,
  "at" | "expiresAt" | "lastAt" | "count"
>;

export type TAuditNote = {
  target?: { kind: string; id?: ObjectId | string; name?: string };
  detail?: string;
  refs?: (ObjectId | string)[];
};

const notes = new WeakMap<Request, TAuditNote>();

/**
 * What a handler adds to its request's entry, where the hook can't infer it:
 * a name before it's gone, a grant's detail, a stream's server (§35.5).
 */
export function auditNote(req: Request, note: TAuditNote) {
  const was = notes.get(req);
  notes.set(req, {
    ...was,
    ...note,
    refs: [...was?.refs ?? [], ...note.refs ?? []],
  });
}
export const auditNoteOf = (req: Request) => notes.get(req);

const vias = new WeakMap<Request, TAuditVia>();
/**
 * The MCP layer (PLAN §35.8) tags the inner request it makes with the app and
 * the tool: never a header, which a caller could send.
 */
export const tagAuditVia = (req: Request, via: TAuditVia) => vias.set(req, via);

/** How a request was tagged, if it was (an MCP tool's inner call, §35.8). */
export const taggedVia = (req: Request) => vias.get(req);

const asId = (v: unknown) =>
  typeof v === "string" && /^[a-f0-9]{24}$/.test(v)
    ? new ObjectId(v)
    : v instanceof ObjectId
    ? v
    : undefined;

/** dashboard, apiKey, oauth, or what the MCP layer tagged (§35.3). */
export function auditVia(req: Request, session: TAuthSession): TAuditVia {
  const tagged = vias.get(req);
  if (tagged) return tagged;
  // Which key or app, once thunder-core says (§35.10); until then the kind.
  const named = session as TAuthSession & {
    apiKey?: { _id?: unknown };
    oauthClient?: { _id?: unknown };
  };
  if (isApiKey(session)) {
    const id = asId(named.apiKey?._id);
    return { kind: "apiKey", ...(id ? { id } : {}) };
  }
  if (session.scopes) {
    const id = asId(named.oauthClient?._id);
    return { kind: "oauth", ...(id ? { id } : {}) };
  }
  return { kind: "dashboard" };
}

/** Who, how and from where (§35.3); the workspace's when `ctx` is given. */
export function auditWho(
  req: Request,
  session: TAuthSession,
  ctx?: TTenantDetails,
) {
  const impersonatedBy = (session.session as { impersonatedBy?: unknown })
    ?.impersonatedBy;
  return {
    ...(ctx ? { tenant: ctx.tenant._id } : {}),
    user: session.user._id,
    ...(ctx
      ? {
        role: ctx.user._id.equals(ctx.owner._id)
          ? "owner"
          : ctx.member.role ?? "member",
      }
      : {}),
    ...(impersonatedBy ? { impersonatedBy: String(impersonatedBy) } : {}),
    via: auditVia(req, session),
    ...requestInfo(req),
  };
}

const DAY = 86_400_000, HOUR = 3_600_000;

/** The workspace plan's `auditLogDays` (§35.6); account entries 90 days. */
async function keepDays(tenant?: ObjectId) {
  if (!tenant) return 90;
  const days = (await entitlements.resolve(tenant)).limits.auditLogDays;
  return Math.min(400, Math.max(7, days ?? 90));
}

/** Entries per workspace this hour, on this instance (§35.5, §20.4). */
const volume = new BoundedCache<string, number>({
  maxEntries: 20_000,
  ttlMs: HOUR,
});

/** Past the hourly cap, a workspace's writes fold too: a runaway script can't fill the database. */
export async function overVolume(tenant?: ObjectId) {
  if (!tenant) return false;
  const key = `${tenant}:${Math.floor(Date.now() / HOUR)}`;
  const n = (volume.get(key) ?? 0) + 1;
  volume.set(key, n);
  return n > await safetyLimit("SAFETY_AUDIT_PER_TENANT_PER_HOUR");
}

const foldId = (entry: TAuditEntry, at: Date) =>
  new ObjectId(
    createHashSync(
      SupportedHashAlg.SHA_256,
      JSON.stringify([
        entry.tenant,
        entry.user,
        entry.via,
        entry.action,
        entry.target?.id ?? entry.target?.kind,
        entry.status,
        Math.floor(at.getTime() / HOUR),
      ]),
    ).slice(0, 24),
  );

/**
 * Writes one entry. A folded one (§35.1) is one per person, way in, action,
 * target and outcome an hour, with a count: still one operation.
 */
export async function recordAudit(
  entry: TAuditEntry,
  opts: { fold?: boolean } = {},
) {
  const at = new Date();
  const doc = {
    ...entry,
    at,
    expiresAt: new Date(at.getTime() + await keepDays(entry.tenant) * DAY),
  };
  if (!opts.fold) {
    return (await auditEventModel.insertOne(doc)).insertedId;
  }
  const _id = foldId(entry, at);
  const fold = () =>
    auditEventModel.updateOne({ _id }, {
      $setOnInsert: doc,
      $set: { lastAt: at },
      $inc: { count: 1 },
    }, { upsert: true });
  // Two first upserts at once: one inserts, the other retries as an update.
  await fold().catch((e) => e?.code === 11000 ? fold() : Promise.reject(e));
  return _id;
}

const pending = new Set<Promise<unknown>>();

/** Runs audit work after the response; a failure is logged, never returned (§35.5). */
export function auditLater(work: () => Promise<unknown>) {
  const p: Promise<unknown> = work()
    .catch((error) => Logger.error(`[audit] not recorded: ${error}`))
    .finally(() => pending.delete(p));
  pending.add(p);
}

/** For tests: wait for the entries still being written. */
export const auditSettled = async () => {
  while (pending.size) await Promise.allSettled([...pending]);
};
