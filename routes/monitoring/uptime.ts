import z from "zod";
import { Response } from "@/core/http/response.ts";
import { Router } from "@/core/http/router.ts";
import { paramsAsJson } from "@/core/http/utils.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";
import { withTenant } from "@/plugins/Huruf-Tech/thunder-core/utils/withTenant.ts";
import { assertFeature } from "@/lib/billing/features.ts";
import {
  accessIn,
  projectFlags,
  projectIds,
  VIEW,
} from "@/lib/access/access.ts";
import {
  projectUptime,
  workspaceUptime,
} from "@/lib/monitoring/projectUptime.ts";

/**
 * Uptime (PLAN §39.5): each project's status, uptime over a day, week, month
 * and quarter, its last 90 days, incidents and usage. The plan's Alerts; a
 * member sees the projects they may see. Cached 60 s.
 */
export default new Router("/api", function uptime(router) {
  const $percent = z.number().nullable();
  const $usage = z.object({
    hour: z.string(),
    cpu: z.number().describe("Cores per replica (p95)"),
    mem: z.number().describe("Bytes per replica (p95)"),
    disk: z.number().describe("Bytes in its volumes"),
  });
  const $project = z.object({
    _id: z.string(),
    name: z.string(),
    slug: z.string(),
    status: z.enum(["up", "down", "stopped"]),
    down: z.object({
      since: z.string(),
      cause: z.enum(["replicas", "offline", "public"]),
      detail: z.string().optional(),
    }).optional(),
    uptime: z.object({
      day: $percent,
      week: $percent,
      month: $percent,
      quarter: $percent,
    }),
    days: z.array(z.object({ day: z.string(), uptime: $percent })).describe(
      "The last 90 days, oldest first; null before the project existed",
    ),
    incidents: z.array(z.object({
      from: z.string(),
      to: z.string().optional(),
      cause: z.enum(["replicas", "offline", "public"]),
      detail: z.string().optional(),
      ms: z.number(),
    })),
    responseMs: z.number().optional().describe(
      "Its public address's last answer time",
    ),
    checkedUrl: z.string().optional(),
    usage: $usage.optional().describe("The latest hour"),
    usage24h: z.array($usage),
    lastDeploy: z.object({ status: z.string(), at: z.string() }).optional(),
  });

  router.get("/", function list() {
    return {
      shape: () => ({ return: z.object({ projects: z.array($project) }) }),
      handler: async (req) => {
        const { tenant } = await withTenant(req);
        await assertFeature(tenant._id, "alerts");
        const only = projectIds(await accessIn(req));
        // A member who sees no project: none (an empty list isn't "all").
        if (only && !only.length) return Response.json({ projects: [] });
        return Response.json({
          projects: await workspaceUptime(
            String(tenant._id),
            only?.join(",") ?? "",
          ),
        });
      },
    };
  });

  router.get("/:id", function get() {
    const $params = z.object({ id: $objectId });
    return {
      shape: () => ({ params: $params, return: $project }),
      handler: async (req) => {
        const { id } = $params.parse(paramsAsJson(req));
        const { tenant } = await withTenant(req);
        await assertFeature(tenant._id, "alerts");
        if (!(projectFlags(await accessIn(req), id) & VIEW)) {
          throw Response.notFound("Unknown project");
        }
        const found = await projectUptime(String(tenant._id), String(id));
        if (!found) throw Response.notFound("Unknown project");
        return Response.json(found);
      },
    };
  });
}).group("Monitoring");
