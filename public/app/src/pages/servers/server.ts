import z from "zod"
import { ThunderSDK } from "thunder-sdk"

/**
 * The fields the servers pages read; also their projection. Optional fields
 * are nullish: documents can hold `null` where a value is absent.
 */
export const serverSchema = z.object({
  _id: z.string(),
  name: z.string(),
  status: z.enum(["pending", "active", "rejected"]),
  pairingExpiresAt: z.coerce.date().nullish(),
  inventory: z.object({
    hostname: z.string(),
    os: z.string(),
    arch: z.string(),
    cpuCores: z.number(),
    memory: z.number(),
    disk: z.number(),
    agentVersion: z.string(),
    agentSha256: z.string().nullish(),
  }),
  labels: z.record(z.string(), z.string()).nullish(),
  /**
   * PLAN §27: a `machine` hosts partitions, where projects run (`partition`,
   * or `rented` on one of Huruf's machines, §26).
   */
  /** Its folder on the Servers page. */
  group: z.string().nullish(),
  /** `<project>.<dnsName>.srv.internal` reaches this server's replicas. */
  dnsName: z.string().nullish(),
  provider: z
    .object({
      kind: z.enum(["machine", "partition", "rented", "direct"]),
      host: z.string().nullish(),
      partition: z.string().nullish(),
      subscription: z.string().nullish(),
    })
    .nullish(),
  /** Its machine in a cloud account (PLAN §33), when launched or linked there. */
  cloud: z
    .object({
      provider: z.string(),
      region: z.string(),
      instanceId: z.string(),
      instanceType: z.string(),
    })
    .nullish(),
  resources: z
    .object({
      cpu: z.number(),
      memFree: z.number(),
      diskFree: z.number(),
      /** Machines: their partitions (PLAN §27.2). */
      partitions: z
        .array(
          z.object({
            name: z.string(),
            state: z.string(),
            size: z.object({
              cpus: z.number(),
              memMb: z.number(),
              diskGb: z.number(),
            }),
            memUsed: z.number(),
            diskUsed: z.number(),
            rxBytes: z.number(),
            txBytes: z.number(),
          })
        )
        .nullish(),
    })
    .nullish(),
  /** Machines' host setup (PLAN §27); `rent` puts the machine up for rent (§30.3). */
  pool: z
    .object({
      status: z.enum(["pending", "ready", "failed"]),
      allocatable: z
        .object({ cpus: z.number(), memMb: z.number(), diskGb: z.number() })
        .nullish(),
      error: z.string().nullish(),
      rent: z.object({ enabled: z.boolean() }).nullish(),
      accepting: z.boolean().nullish(),
      monthlyCost: z.number().nullish(),
      /** Sysbox's release and its latest update (PLAN §37). */
      sysbox: z
        .object({
          version: z.string().nullish(),
          update: z
            .object({
              to: z.string(),
              status: z.enum(["queued", "updating", "done", "failed", "stopped"]),
              error: z.string().nullish(),
              rolledBack: z.boolean().nullish(),
            })
            .nullish(),
          window: z
            .object({
              day: z.number(),
              minute: z.number(),
              timezone: z.string(),
            })
            .nullish(),
        })
        .nullish(),
    })
    .nullish(),
  /** The agent's container check (PLAN §36.3). */
  health: z
    .object({
      containers: z
        .object({ ok: z.boolean(), error: z.string().nullish() })
        .nullish(),
    })
    .nullish(),
  setup: z
    .object({
      status: z.enum(["pending", "ready", "failed"]),
      dockerVersion: z.string().nullish(),
      checks: z
        .array(
          z.object({ name: z.string(), ok: z.boolean(), detail: z.string() })
        )
        .nullish(),
      notes: z.array(z.string()).nullish(),
      error: z.string().nullish(),
      // When setup started (pending) or finished.
      updatedAt: z.coerce.date().nullish(),
    })
    .nullish(),
})

export type TServer = z.infer<typeof serverSchema>
export type TLiveness = Awaited<
  ReturnType<typeof ThunderSDK.servers.liveness>
>[number]
/** `stopped` and `scheduled`: a cloud machine off on purpose (PLAN §33.6), not an outage. */
export type TServerState =
  | "pending"
  | "online"
  | "offline"
  | "stopped"
  | "scheduled"
  | "rejected"

export const stateOf = (server: TServer, live?: TLiveness): TServerState =>
  server.status === "active"
    ? live?.online
      ? "online"
      : live?.expectedOff === "stopped"
        ? "stopped"
        : live?.expectedOff === "schedule"
          ? "scheduled"
          : "offline"
    : server.status

/** Hosts partitions, runs no projects itself (PLAN §27.2). */
export const isMachine = (server: Pick<TServer, "provider">) =>
  server.provider?.kind === "machine"

/** A machine chosen at install to run projects itself (PLAN §27.6). */
export const isDirect = (server: Pick<TServer, "provider">) =>
  server.provider?.kind === "direct"

/** A partition: its own (on the tenant's machine) or rented in the market. */
export const isPartition = (server: Pick<TServer, "provider">) =>
  server.provider?.kind === "partition" || server.provider?.kind === "rented"

/**
 * Each machine followed by its own partitions (PLAN §27), so the list reads
 * as machines and what runs on them. Rented partitions (their machine is
 * Huruf's) and anything else keep their place.
 */
export const grouped = (servers: TServer[]) => {
  const machines = new Set(servers.filter(isMachine).map((s) => s._id))
  const under = (s: TServer) =>
    s.provider?.kind === "partition" &&
    !!s.provider.host &&
    machines.has(s.provider.host)
  return servers.flatMap((s) =>
    under(s)
      ? []
      : [
          s,
          ...(isMachine(s)
            ? servers.filter((p) => under(p) && p.provider?.host === s._id)
            : []),
        ]
  )
}

/** The machine a partition in this list belongs to, if it's listed. */
export const machineOf = (server: TServer, servers: TServer[]) =>
  server.provider?.kind === "partition"
    ? servers.find((s) => s._id === server.provider?.host && isMachine(s))
    : undefined
