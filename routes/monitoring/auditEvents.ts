import z from "zod";
import type { Filter, ObjectId } from "mongodb";
import { Router } from "@/core/http/router.ts";
import { queryAsJson } from "@/core/http/utils.ts";
import { withAuthSession } from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import { accessIn } from "@/lib/access/access.ts";
import { auditFilter, listAudit } from "@/lib/audit/read.ts";
import { exportRange, exportResponse } from "@/lib/audit/export.ts";
import { assertFeature } from "@/lib/billing/features.ts";
import {
  $auditQuery,
  $auditView,
  type TAuditEvent,
} from "@/schemas/security/audit.ts";

/**
 * The audit log (PLAN §35.7, §35.9): the owner sees the whole workspace,
 * everyone else their own actions, on this page and on every history (a
 * project's, a server's). `account` lists the caller's own account entries.
 */
export default new Router("/api", function auditEvents(router) {
  const $query = $auditQuery.extend({
    account: z.enum(["true", "false"]).optional()
      .transform((v) => v === "true")
      .describe("Your own account's entries instead of the workspace's"),
  });

  /** What the caller may see (§35.7); filters only narrow it. */
  async function visible(
    req: Request,
    account: boolean,
  ): Promise<{ base: Filter<TAuditEvent>; tenant?: ObjectId }> {
    if (account) {
      const { user } = await withAuthSession(req);
      return {
        base: {
          user: user._id,
          tenant: { $exists: false },
          staff: { $ne: true },
        },
      };
    }
    const access = await accessIn(req);
    // A workspace's log is a plan feature; entries are recorded regardless.
    await assertFeature(access.tenant, "auditLog");
    return {
      tenant: access.tenant,
      base: access.owner
        ? { tenant: access.tenant }
        : { tenant: access.tenant, user: access.user },
    };
  }

  router.get("/", function list() {
    const $list = $query.extend({
      cursor: z.string().max(60).optional().describe(
        "The `next` of the previous page",
      ),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    });
    const $return = z.object({
      results: z.array($auditView),
      next: z.string().optional(),
    });

    return {
      shape: () => ({ query: $list, return: $return }),
      handler: async (req) => {
        const { account, cursor, limit, ...q } = $list.parse(queryAsJson(req));
        const { base, tenant } = await visible(req, account);
        return Response.json(
          await listAudit(auditFilter(base, q), { cursor, limit, tenant }),
        );
      },
    };
  });

  // CSV (PLAN §35.9, 24e): on every plan, what the caller may see, with the
  // page's filters; at most 31 days or 100,000 rows, streamed.
  router.get("/export", function exportCsv() {
    return {
      shape: () => ({ query: $query, return: z.string() }),
      handler: async (req) => {
        const { account, ...q } = $query.parse(queryAsJson(req));
        const { base } = await visible(req, account);
        const { user } = await withAuthSession(req);
        return await exportResponse(user, auditFilter(base, exportRange(q)));
      },
    };
  });
}).group("Monitoring");
