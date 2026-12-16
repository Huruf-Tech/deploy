import { onServersChanged } from "@/lib/monitoring/projectHealth.ts";
import type { ObjectId } from "mongodb";
import { PiggybackScheduler } from "@/lib/core/piggybackScheduler.ts";
import { serverLeaseModel } from "@/schemas/infrastructure/serverLease.ts";
import { sweepShardModel } from "@/schemas/infrastructure/agentCommand.ts";
import { onServersOffline } from "@/lib/monitoring/alerts.ts";
import { expireStale } from "@/lib/deploy/deployments.ts";
import { getAgentConfig } from "@/lib/agents/config.ts";

export const SHARD_COUNT = 64;
const SWEEP_LIMIT = 200;

export const shardOf = (server: ObjectId) =>
  parseInt(server.toHexString().slice(-4), 16) % SHARD_COUNT;

/** Flags expired leases in one shard as offline. Bounded: at most 200 per run. */
export const sweepShard = async (shard: number) => {
  // Deadlines too, or a hung build stays "building" until someone opens it.
  // ponytail: on shard 0 (every 5 s), 20 a run; its own slot if that's short.
  if (shard === 0) {
    await expireStale().catch((e) => console.warn("[deploy] deadlines:", e));
  }
  const now = new Date();
  const expired = {
    shard,
    status: "active" as const,
    offline: false,
    aliveUntil: { $lt: now },
  };

  const dead = await serverLeaseModel
    .find(expired, { projection: { _id: 1 }, limit: SWEEP_LIMIT })
    .toArray();
  if (!dead.length) return;

  await serverLeaseModel.bulkWrite(
    dead.map(({ _id }) => ({
      updateOne: {
        filter: { ...expired, _id },
        update: { $set: { offline: true, offlineSince: now } },
      },
    })),
    { ordered: false },
  );
  // agentOffline alerts go to the outbox; each waits out its rule's grace.
  await onServersOffline(dead.map((d) => d._id), now);
  // Their projects may be down now (PLAN §39.4).
  await onServersChanged(dead.map((d) => d._id));
};

const startedAt = Date.now();

/**
 * Agents back off up to `maxBackoffMs` while the control plane is down, so
 * right after a deploy every lease looks expired (2026-12-15: "Server
 * offline", resolved a minute later). A fresh instance gives them that long.
 * ponytail: per instance; an outage without a restart still alerts.
 */
export const settling = async (now = Date.now()) => {
  const { config, leaseMs } = await getAgentConfig();
  return now - startedAt < config.maxBackoffMs + leaseMs;
};

export const offlineSweep = new PiggybackScheduler(
  sweepShardModel,
  { slotCount: SHARD_COUNT, intervalMs: 5_000 },
  async function sweep(shard: number) {
    if (!await settling()) await sweepShard(shard);
  },
);
