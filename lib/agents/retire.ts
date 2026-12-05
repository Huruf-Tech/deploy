import type { ObjectId } from "mongodb";
import { Response } from "@/core/http/response.ts";
import {
  LIVE_RENTAL,
  subscriptionModel,
} from "@/schemas/billing/subscription.ts";
import { releaseServer } from "@/lib/agents/servers.ts";
import { detachServer } from "@/lib/deploy/projects.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";

/**
 * A server is gone for good (PLAN §27.4): its projects go with it (or drop
 * it), its plan slot and lease are freed, and its record is deleted.
 */
export async function retireServer(tenant: ObjectId, server: ObjectId) {
  await detachServer(tenant, server);
  await releaseServer(server, tenant);
  await serverModel.deleteOne({ _id: server, tenant });
}

/**
 * A rented partition goes when its rental is canceled (PLAN §26.9), and a
 * machine only once no rental lives on it (draining, PLAN §26.7, §28).
 */
export async function assertRemovable(id: ObjectId, tenant: ObjectId) {
  const doc = await serverModel.findOne({ _id: id, tenant }, {
    projection: { "provider.kind": 1, "pool.status": 1 },
  });
  if (doc?.provider?.kind === "rented") {
    throw Response.badRequest(
      "This is a rented server: cancel the rental on its page instead",
    );
  }
  const rented = doc?.pool && await subscriptionModel.countDocuments({
    kind: "server",
    status: { $in: [...LIVE_RENTAL] },
    $or: [{ "rental.host": id }, { "rental.move.to": id }],
  });
  if (rented) {
    throw Response.badRequest(
      `${rented} rented partition${
        rented === 1 ? "" : "s"
      } live on this machine: stop renting them out (each ends after its term and paid month) or move them to other machines first`,
    );
  }
}
