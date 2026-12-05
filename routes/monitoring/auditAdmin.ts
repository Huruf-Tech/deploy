import z from "zod";
import { Router } from "@/core/http/router.ts";
import { queryAsJson } from "@/core/http/utils.ts";
import { withAuthSession } from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import { auditFilter, listAudit } from "@/lib/audit/read.ts";
import { exportRange, exportResponse } from "@/lib/audit/export.ts";
import { $auditQuery, $auditView } from "@/schemas/security/audit.ts";

/**
 * Admin → Audit log (PLAN §35.7): the platform's admin routes (plans,
 * billing and rentals admin, envs, users, access control), recorded as
 * staff entries and never shown in a customer's log. Root only: no member
 * policy grants this router. Admins don't browse customers' logs.
 */
export default new Router("/api", function auditAdmin(router) {
  router.get("/", function list() {
    const $list = $auditQuery.extend({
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
        const { cursor, limit, ...q } = $list.parse(queryAsJson(req));
        return Response.json(
          await listAudit(auditFilter({ staff: true }, q), { cursor, limit }),
        );
      },
    };
  });

  router.get("/export", function exportCsv() {
    return {
      shape: () => ({ query: $auditQuery, return: z.string() }),
      handler: async (req) => {
        const q = exportRange($auditQuery.parse(queryAsJson(req)));
        const { user } = await withAuthSession(req);
        return await exportResponse(user, auditFilter({ staff: true }, q));
      },
    };
  });
}).group("Admin");
