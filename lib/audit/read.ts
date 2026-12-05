import { type Filter, ObjectId } from "mongodb";
import { Response } from "@/core/http/response.ts";
import { userModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/user.ts";
import { apiKeyModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/apiKey.ts";
import { oauthClientModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/oauthClient.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";
import { projectModel } from "@/schemas/applications/project.ts";
import {
  auditEventModel,
  type TAuditEvent,
  type TAuditQuery,
} from "@/schemas/security/audit.ts";

/**
 * Reading the audit log (PLAN §35.5): keyset pages by time and id, never
 * `skip`, within what the caller may see (`base`, decided by the route).
 */

export const SORT = { at: -1, _id: -1 } as const;
export const HIDDEN = { tenant: 0, expiresAt: 0, notified: 0 } as const;

const WITHIN_MS = {
  "24h": 86_400_000,
  "7d": 7 * 86_400_000,
  "30d": 30 * 86_400_000,
};

/** `base` is the caller's visibility; the query narrows it, never widens it. */
export function auditFilter(
  base: Filter<TAuditEvent>,
  q: TAuditQuery,
): Filter<TAuditEvent> {
  const and: Filter<TAuditEvent>[] = [base];
  if (q.user) and.push({ user: new ObjectId(q.user) });
  if (q.ref) and.push({ refs: new ObjectId(q.ref) });
  if (q.action) and.push({ action: q.action });
  else if (q.area) and.push({ action: { $regex: `^${q.area}\\.` } });
  if (q.via) and.push({ "via.kind": q.via });
  if (q.outcome) {
    and.push({
      status: q.outcome === "done"
        ? { $lt: 400 }
        : q.outcome === "refused"
        ? { $gte: 400, $lt: 500 }
        : { $gte: 500 },
    });
  }
  const since = q.within ? new Date(Date.now() - WITHIN_MS[q.within]) : q.since;
  if (since || q.until) {
    and.push({
      at: {
        ...(since ? { $gte: since } : {}),
        ...(q.until ? { $lt: q.until } : {}),
      },
    });
  }
  return and.length === 1 ? base : { $and: and };
}

/** A cursor is the last entry's time and id: `<ms>_<id>`. */
const cursorOf = (e: { at: Date; _id: ObjectId }) =>
  `${e.at.getTime()}_${e._id}`;
function afterCursor(cursor?: string): Filter<TAuditEvent> | undefined {
  const m = cursor?.match(/^(\d{1,15})_([a-f0-9]{24})$/);
  if (!cursor) return;
  if (!m) throw Response.badRequest("Invalid cursor");
  const at = new Date(Number(m[1])), _id = new ObjectId(m[2]);
  return { $or: [{ at: { $lt: at } }, { at, _id: { $lt: _id } }] };
}

export const ids = (list: (ObjectId | undefined)[]) => [
  ...new Map(
    list.filter((id): id is ObjectId => !!id).map((id) => [String(id), id]),
  ).values(),
];

/** People, keys, apps and whether targets still exist: one `$in` read each. */
async function names(docs: TAuditEvent[], tenant?: ObjectId) {
  const byKind = (kind: string) =>
    ids(docs.filter((d) => d.via.kind === kind).map((d) => d.via.id));
  const targets = (kind: string) =>
    ids(docs.filter((d) => d.target?.kind === kind).map((d) => d.target?.id));
  const servers = targets("server"), projects = targets("project");
  const [users, keys, apps, liveServers, liveProjects] = await Promise.all([
    userModel.find({ _id: { $in: ids(docs.map((d) => d.user)) } }, {
      projection: { name: 1, email: 1 },
    }).toArray(),
    byKind("apiKey").length
      ? apiKeyModel.find({ _id: { $in: byKind("apiKey") } }, {
        projection: { name: 1 },
      }).toArray()
      : [],
    byKind("oauth").length || byKind("mcp").length
      ? oauthClientModel.find({
        _id: { $in: [...byKind("oauth"), ...byKind("mcp")] },
      }, { projection: { name: 1 } }).toArray()
      : [],
    tenant && servers.length
      ? serverModel.find({ _id: { $in: servers }, tenant }, {
        projection: { _id: 1 },
      }).toArray()
      : [],
    tenant && projects.length
      ? projectModel.find({ _id: { $in: projects }, tenant }, {
        projection: { _id: 1 },
      }).toArray()
      : [],
  ]);
  const map = <T extends { _id: ObjectId }>(rows: T[]) =>
    new Map(rows.map((r) => [String(r._id), r]));
  return {
    users: map(users),
    vias: new Map(
      [...keys, ...apps].map((r) => [String(r._id), String(r.name ?? "")]),
    ),
    live: new Set([...liveServers, ...liveProjects].map((r) => String(r._id))),
  };
}

export async function listAudit(
  filter: Filter<TAuditEvent>,
  opts: { cursor?: string; limit: number; tenant?: ObjectId },
) {
  const after = afterCursor(opts.cursor);
  const docs = await auditEventModel.find(
    after ? { $and: [filter, after] } : filter,
    { sort: SORT, limit: opts.limit + 1, projection: HIDDEN },
  ).toArray() as (TAuditEvent & { _id: ObjectId })[];
  const page = docs.slice(0, opts.limit);
  const known = await names(page, opts.tenant);
  const results = page.map(({ refs: _, ...e }) => {
    const user = known.users.get(String(e.user));
    const via = e.via.id ? known.vias.get(String(e.via.id)) : undefined;
    const kind = e.target?.kind;
    return {
      ...e,
      _id: String(e._id),
      user: String(e.user),
      ...(user
        ? {
          ...(user.name ? { userName: user.name } : {}),
          ...(user.email ? { userEmail: user.email } : {}),
        }
        : { userDeleted: true }),
      via: {
        ...e.via,
        id: e.via.id ? String(e.via.id) : undefined,
        ...(via ? { name: via } : {}),
      },
      target: e.target && {
        ...e.target,
        id: e.target.id ? String(e.target.id) : undefined,
        ...(kind === "server" || kind === "project"
          ? { exists: known.live.has(String(e.target.id)) }
          : {}),
      },
    };
  });
  return {
    results,
    ...(docs.length > opts.limit ? { next: cursorOf(page.at(-1)!) } : {}),
  };
}
