import z from "zod";
import { mongodb } from "@/database.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";
import {
  $hostCheck,
  $inventory,
  $partitionSize,
  $resourceSummary,
} from "@/schemas/protocol/agent.ts";
import { $serverCloud } from "@/schemas/infrastructure/cloud.ts";

/**
 * A machine's prices (PLAN §30.3), cents per hour (fractions allowed): per
 * vCPU, GB of memory, GB of disk, and the whole machine (Dedicated). A month
 * is 730 hours. Traffic beyond the allowance: cents per GB.
 */
export const $rentPrices = z.object({
  vcpu: z.number().min(0).max(1_000),
  memGb: z.number().min(0).max(1_000),
  diskGb: z.number().min(0).max(100),
  /** 0 or absent: the sum of the parts (saved as absent). */
  whole: z.number().min(0).max(100_000).optional(),
  trafficGb: z.number().int().min(0).max(1_000).default(0),
});

/** A DNS label: lowercase letters, digits and inner hyphens. */
export const $dnsLabel = z.string().regex(
  /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/,
  "Lowercase letters, digits and hyphens, up to 40",
);

/** Cold server document (PLAN §6): agent polls never write it. */
export const $serverUpdate = z.object({
  name: z.string().min(1).max(60).meta({ canFilter: true }),
  labels: z.record(z.string().max(40), z.string().max(80)).default({}).meta({
    description: "Free-form key/value tags, e.g. region=eu, builder=true",
  }),
});

export const $server = $serverUpdate.extend({
  tenant: $objectId.meta({ ref: "tenants" }),
  /**
   * Unique in the workspace: its projects are also `<project>.<dnsName>.srv.internal`
   * (PLAN §8.3). Given from its name the first time its spec is made; set
   * with `PUT /servers/api/:id/dnsName`.
   */
  dnsName: $dnsLabel.optional(),
  /** Its folder on the Servers page (`POST /servers/api/moveToFolder`). */
  group: $objectId.meta({ ref: "serverGroups", canFilter: true }).optional(),
  status: z.enum(["pending", "active", "rejected"]).meta({ canFilter: true }),
  identity: z.object({
    signPublicKey: z.string(),
    boxPublicKey: z.string(),
    fingerprint: z.string(),
  }),
  pairingCode: z.string().optional(),
  pairingExpiresAt: z.date().optional(),
  installMethod: z.enum(["manual", "ssh", "cloud"]).default("manual").meta({
    canFilter: true,
  }),
  /**
   * PLAN §27: `machine`: where our agent runs as a host, with no projects of
   * its own. `partition`: one of a machine's partitions (`host`), where
   * projects run. `rented`: a partition on one of the platform's machines,
   * paid by `subscription` (§26, §28). `direct`: a machine that runs projects
   * itself, without Sysbox, and never hosts partitions; chosen at install
   * (§27.6).
   */
  provider: z.object({
    kind: z.enum(["machine", "partition", "rented", "direct"]),
    host: $objectId.meta({ ref: "servers", canFilter: true }).optional(),
    /** The partition's name on its machine (`p` + 11 hex). */
    partition: z.string().optional(),
    /** The machine's UDP port forwarded to its private-network port. */
    meshPort: z.number().int().min(1).max(65_535).optional(),
    // No ref: core resolves refs as modules, and subscriptions have none.
    subscription: $objectId.optional(),
  }).default({ kind: "machine" }),
  // The dashboard's list filters (the agent protocol schema stays as is).
  inventory: $inventory.extend({
    hostname: $inventory.shape.hostname.meta({ canFilter: true }),
    os: $inventory.shape.os.meta({ canFilter: true }),
    arch: $inventory.shape.arch.meta({ canFilter: true }),
    publicIp: $inventory.shape.publicIp.meta({ canFilter: true }),
    agentVersion: $inventory.shape.agentVersion.meta({ canFilter: true }),
  }),
  resources: $resourceSummary.extend({ reportedAt: z.date() }).optional(),
  /** Host preparation by `docker.ensure` (PLAN §16 Phase 2). */
  setup: z.object({
    status: z.enum(["pending", "ready", "failed"]),
    dockerVersion: z.string().optional(),
    checks: z.array($hostCheck).optional(),
    /** What setup did or left for later, e.g. "Docker settings reloaded". */
    notes: z.array(z.string()).optional(),
    error: z.string().optional(),
    updatedAt: z.date(),
  }).optional(),
  /** Private network membership (PLAN §8.2). */
  mesh: z.object({
    index: z.number().int().min(1),
    enabled: z.boolean().default(true),
    publicKey: z.string().optional(),
    /** host:port override when the public/private IP isn't how peers reach it. */
    endpoint: z.string().optional(),
    /** Reachability from this server: peer id → recent WireGuard handshake. */
    peers: z.record(z.string(), z.boolean()).optional(),
    error: z.string().optional(),
    reportedAt: z.date().optional(),
  }).optional(),
  /** Machines (PLAN §27.3): what host setup (`pool.ensure`) reported. */
  pool: z.object({
    status: z.enum(["pending", "ready", "failed"]),
    /** What partitions may use in all, after the machine's reserve. */
    allocatable: $partitionSize.optional(),
    error: z.string().optional(),
    updatedAt: z.date(),
    /** For rent in the market (PLAN §30.3), set by the machine's owner. */
    rent: z.object({
      enabled: z.boolean(),
      /** Requests start at once, without the owner. */
      autoAccept: z.boolean().default(false),
      prices: $rentPrices,
    }).optional(),
    /** Takes new rentals (false: drains, its rentals stay). */
    accepting: z.boolean().optional(),
    /** What the machine costs its owner a month (cents), for cost vs revenue. */
    monthlyCost: z.number().int().min(0).optional(),
    /** Sysbox here (PLAN §37): its release, and the latest update to it. */
    sysbox: z.object({
      version: z.string().max(20).optional().describe("0.7.2"),
      update: z.object({
        to: z.string().max(20),
        /** queued → updating → done or failed; queued ones stop when one fails. */
        status: z.enum(["queued", "updating", "done", "failed", "stopped"]),
        queuedAt: z.date(),
        startedAt: z.date().optional(),
        finishedAt: z.date().optional(),
        error: z.string().max(1_000).optional(),
        /** It failed and the release before it runs again. */
        rolledBack: z.boolean().optional(),
        by: $objectId.optional(),
        /** Started by the scheduled check (PLAN §37.4), not the owner. */
        auto: z.boolean().optional(),
      }).optional(),
      /** When updates may stop its partitions: an hour from `minute` on `day` (0 Sunday). */
      window: z.object({
        day: z.number().int().min(0).max(6),
        minute: z.number().int().min(0).max(1_439),
        timezone: z.string().max(64),
      }).optional(),
    }).optional(),
  }).optional(),
  /** What its agent's checks found (PLAN §36.3), written when it changes. */
  health: z.object({
    /** Can it start a container? */
    containers: z.object({
      ok: z.boolean(),
      error: z.string().max(500).optional(),
      at: z.date(),
    }).optional(),
  }).optional(),
  /** The country of its public address (PLAN §30.3), looked up, never typed. */
  region: z.object({
    /** Absent while the lookup fails (tried again monthly). */
    country: z.string().max(2).optional(),
    ip: z.string(),
    at: z.date(),
  }).optional(),
  /** Its machine in a cloud account (PLAN §33), when launched or linked there. */
  cloud: $serverCloud.optional(),
  /** Its reverse tunnel's port on every control plane instance (PLAN §14). */
  tunnelPort: z.number().int().min(1).max(65_535).optional(),
  acceptedBy: $objectId.meta({ ref: "users" }).optional(),
  acceptedAt: z.date().optional(),
  createdAt: z.date().meta({ canFilter: true }),
});

export type TServer = z.output<typeof $server>;

/**
 * The servers that take a plan slot (PLAN §27.2, §27.6): partitions and
 * direct servers, where projects run; machines and rentals don't.
 */
export const SLOT_SERVERS = {
  status: "active",
  "provider.kind": { $in: ["partition", "direct"] },
} as const;

/** Whether a server of this kind takes a plan slot. */
export const takesSlot = (kind?: string) =>
  kind === "partition" || kind === "direct";

export const serverModel = mongodb.db().collection<TServer>("servers");

/** One slot for the scheduled Sysbox check's piggybacked ticks (PLAN §37.4). */
export const sysboxJobSlotModel = mongodb.db().collection<
  { _id: number; nextRunAt: Date }
>("sysboxJobSlots");

/** Folders on the Servers page, as projects have (PLAN §5). */
export const $serverGroup = z.object({
  tenant: $objectId.meta({ ref: "tenants" }),
  name: z.string().min(1).max(80).meta({ canFilter: true }),
  description: z.string().max(500).optional().meta({ canFilter: true }),
});

export const serverGroupModel = mongodb.db().collection<
  z.output<typeof $serverGroup>
>("serverGroups");
