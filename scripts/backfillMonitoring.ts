import { hasFeature } from "@/lib/billing/features.ts";
import { refreshSpecs } from "@/lib/deploy/specs.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";

/**
 * Monitoring by default (PLAN §39.4) for workspaces that already have
 * servers: their specs are rebuilt, which gives a workspace whose plan
 * includes Alerts its default rules and turns its agents' health checks on.
 * Idempotent: a workspace gets its defaults once.
 */
export async function backfillMonitoring() {
  const tenants = await serverModel.distinct("tenant", { status: "active" });
  let refreshed = 0;
  for (const tenant of tenants) {
    if (!await hasFeature(tenant, "alerts")) continue;
    const servers = await serverModel.find({ tenant, status: "active" }, {
      projection: { _id: 1 },
      limit: 500,
    }).toArray();
    await refreshSpecs(servers.map((s) => s._id));
    refreshed++;
  }
  return refreshed;
}

if (import.meta.main) {
  console.log("Workspaces monitored:", await backfillMonitoring());
  Deno.exit();
}
