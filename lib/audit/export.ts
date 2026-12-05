import type { Filter } from "mongodb";
import { Response } from "@/core/http/response.ts";
import { userModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/user.ts";
import { HIDDEN, ids, SORT } from "@/lib/audit/read.ts";
import { rateLimiter } from "@/lib/services.ts";
import {
  auditEventModel,
  type TAuditEvent,
  type TAuditQuery,
} from "@/schemas/security/audit.ts";

/**
 * CSV export of the audit log (PLAN §35.9, 24e): what the caller may see,
 * with the page's filters, at most 31 days or 100,000 rows, streamed.
 */

const EXPORT_DAYS = 31, EXPORT_ROWS = 100_000, BATCH = 500;
const COLUMNS = [
  "time",
  "user",
  "email",
  "role",
  "via",
  "tool",
  "action",
  "target",
  "target id",
  "target name",
  "status",
  "code",
  "count",
  "fields",
  "detail",
  "ip",
  "user agent",
];

/** A CSV cell: quoted when needed, and never read as a formula by a spreadsheet. */
function cell(value: unknown) {
  let s = value === undefined || value === null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** The time range of an export: at most 31 days, ending now by default (§35.9). */
export function exportRange(q: TAuditQuery) {
  // The last day, week or month: within the bound already.
  if (q.within) return q;
  const until = q.until ?? new Date();
  const since = q.since ?? new Date(until.getTime() - EXPORT_DAYS * 86_400_000);
  if (until.getTime() - since.getTime() > EXPORT_DAYS * 86_400_000) {
    throw Response.badRequest(`Export at most ${EXPORT_DAYS} days at a time`);
  }
  return { ...q, since, until };
}

/** Streams the entries as CSV, newest first, at most 100,000 rows. */
export function exportAudit(filter: Filter<TAuditEvent>) {
  const cursor = auditEventModel.find(filter, {
    sort: SORT,
    limit: EXPORT_ROWS,
    projection: HIDDEN,
  });
  const people = new Map<string, { name?: string; email?: string }>();
  const encoder = new TextEncoder();
  let header = true;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (header) {
        header = false;
        controller.enqueue(encoder.encode(COLUMNS.join(",") + "\r\n"));
      }
      const batch: TAuditEvent[] = [];
      while (batch.length < BATCH) {
        const doc = await cursor.next();
        if (!doc) break;
        batch.push(doc);
      }
      const unknown = ids(batch.map((d) => d.user)).filter((id) =>
        !people.has(String(id))
      );
      if (unknown.length) {
        const found = await userModel.find({ _id: { $in: unknown } }, {
          projection: { name: 1, email: 1 },
        }).toArray();
        for (const id of unknown) people.set(String(id), {});
        for (const u of found) people.set(String(u._id), u);
      }
      const lines = batch.map((e) => {
        const who = people.get(String(e.user));
        return [
          e.at.toISOString(),
          who?.name ?? String(e.user),
          who?.email,
          e.role,
          e.via.kind,
          e.via.tool,
          e.action,
          e.target?.kind,
          e.target?.id,
          e.target?.name,
          e.status,
          e.code,
          e.count,
          e.fields?.join(" "),
          e.detail,
          e.ip,
          e.userAgent,
        ].map(cell).join(",");
      });
      if (lines.length) {
        controller.enqueue(encoder.encode(lines.join("\r\n") + "\r\n"));
      }
      if (batch.length < BATCH) {
        controller.close();
        await cursor.close();
      }
    },
    async cancel() {
      await cursor.close();
    },
  });
}

const EXPORTS_PER_HOUR = 10;

/** The CSV as a download, rate-limited per user (§35.9). */
export async function exportResponse(
  user: { _id: unknown },
  filter: Filter<TAuditEvent>,
) {
  if (
    !await rateLimiter.hit(
      `auditExport:${user._id}`,
      EXPORTS_PER_HOUR,
      3_600,
    )
  ) {
    throw Response.json({
      message: `At most ${EXPORTS_PER_HOUR} exports an hour: try again later`,
    }, { status: 429 });
  }
  const day = new Date().toISOString().slice(0, 10);
  return new Response(exportAudit(filter), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="audit-log-${day}.csv"`,
      "cache-control": "no-store",
    },
  });
}
