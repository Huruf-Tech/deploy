import { hasFeature } from "@/lib/billing/features.ts";
import { ensureDefaultRules } from "@/lib/monitoring/projectHealth.ts";
import { ObjectId, type WithId } from "mongodb";
import { createHashSync, SupportedHashAlg } from "@/core/utils/hash.ts";
import { isDuplicateKeyError } from "@/database.ts";
import { entitlements, keyring } from "@/lib/services.ts";
import { readNumberSetting } from "@/lib/core/settings.ts";
import { sealTo } from "@/lib/agents/sealing.ts";
import { PROJECT_NETWORK } from "@/lib/agents/commands.ts";
import { builtinRegistry, meshSpecFor } from "@/lib/network/mesh.ts";
import { ingressSpecFor } from "@/lib/domains/tunnels.ts";
import {
  internalName,
  projectModel,
  workloadName,
} from "@/schemas/applications/project.ts";
import {
  deploymentModel,
  releaseModel,
  type TDeployment,
  type TRelease,
  type TServiceSpec,
} from "@/schemas/applications/deployment.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";
import { MESH_PORT } from "@/schemas/infrastructure/network.ts";
import { storageModel } from "@/schemas/infrastructure/storage.ts";
import { AGENT_METRICS, alertRuleModel } from "@/schemas/monitoring/alert.ts";
import { serverLeaseModel } from "@/schemas/infrastructure/serverLease.ts";
import {
  registryModel,
  serverSpecModel,
} from "@/schemas/infrastructure/serverSpec.ts";
import { serverWakeups } from "@/lib/agents/wakeups.ts";
import { ensureDnsName } from "@/lib/agents/serverNames.ts";
import type {
  TAlertSpec,
  TDesiredSpec,
  TPortForward,
  TScheduleSpec,
  TWorkload,
  TWorkloadRelease,
} from "@/schemas/protocol/agent.ts";

/** rclone's names for each provider (its `s3-provider` option). */
const S3_PROVIDERS = {
  aws: "AWS",
  cloudflare: "Cloudflare",
  minio: "Minio",
  other: "Other",
} as const;

/** Release specs carry variables: encrypted with the tenant key, bound to the release. */
export const sealReleaseSpec = (
  tenant: ObjectId,
  release: ObjectId,
  services: TServiceSpec[],
) =>
  keyring.encrypt(
    { kind: "tenant", ref: tenant },
    JSON.stringify(services),
    `release:${release}`,
  );

export const openReleaseSpec = async (release: WithId<TRelease>) =>
  JSON.parse(
    await keyring.decrypt(
      { kind: "tenant", ref: release.tenant },
      release.specEnc,
      `release:${release._id}`,
    ),
  ) as TServiceSpec[];

const has = (list: ObjectId[] | undefined, id: ObjectId) =>
  !!list?.some((x) => x.equals(id));

type TEntry = { release: WithId<TRelease>; routed: boolean };

/**
 * Which releases of a project this server runs, from the rollout state
 * (PLAN §10). Rolling and stop-first replace one server at a time; all at
 * once first starts the new set unrouted everywhere, then switches.
 */
function entriesFor(
  server: ObjectId,
  active: WithId<TRelease> | undefined,
  deployment: WithId<TDeployment> | undefined,
  next: WithId<TRelease> | undefined,
): TEntry[] {
  const current = active ? [{ release: active, routed: true }] : [];
  const step = deployment?.rollout?.servers.find((s) =>
    s.server.equals(server)
  );
  if (!deployment?.rollout || !next || !step) return current;

  const started = step.state === "applying" || step.state === "healthy";
  switch (deployment.rollout.phase) {
    case "rolling":
      return started ? [{ release: next, routed: true }] : current;
    case "prepare":
      return started
        ? [...current.filter((e) => !e.release._id.equals(next._id)), {
          release: next,
          routed: false,
        }]
        : current;
    case "switch":
      return [{ release: next, routed: true }];
  }
}

/** The first agent release with the timer (PLAN §10.1); older ones ignore `schedules`. */
const SCHEDULES_SINCE = [0, 1, 22];

/** Whether an agent of this version runs scheduled jobs; builds without a release number (dev) do. */
export function runsSchedules(agentVersion?: string) {
  const parts = agentVersion?.replace(/^v/, "").split(".").map(Number);
  if (!parts || parts.length !== 3 || parts.some(Number.isNaN)) return true;
  const i = parts.findIndex((n, i) => n !== SCHEDULES_SINCE[i]);
  return i === -1 || parts[i] > SCHEDULES_SINCE[i];
}

/** A scheduled restart's job id; its results name the project by it. */
export const restartJobId = (project: ObjectId, workload: string) =>
  `restart:${project}:${workload}`;

/** Everything one server should run, without its version (PLAN §4.4). */
export async function computeSpec(
  server: ObjectId,
): Promise<Omit<TDesiredSpec, "version">> {
  const serverDoc = await serverModel.findOne({ _id: server });
  const deployments = await deploymentModel.find(
    { servers: server, status: "deploying" },
    {
      projection: { project: 1, release: 1, rollout: 1, strategy: 1 },
      limit: 500,
    },
  ).toArray();
  const projects = await projectModel.find(
    {
      $or: [{ placedOn: server }, {
        _id: { $in: deployments.map((d) => d.project) },
      }],
    },
    { projection: { deployKeyEnc: 0 }, limit: 500 },
  ).toArray();

  const releaseIds = [
    ...projects.flatMap((p) =>
      p.activeRelease && has(p.placedOn, server) ? [p.activeRelease] : []
    ),
    ...deployments.flatMap((d) => d.release ? [d.release] : []),
  ];
  const releases = await releaseModel.find({ _id: { $in: releaseIds } })
    .toArray();
  const specs = new Map(
    await Promise.all(
      releases.map(async (r) =>
        [r._id.toHexString(), await openReleaseSpec(r)] as const
      ),
    ),
  );
  const byId = (id?: ObjectId) => id && releases.find((r) => r._id.equals(id));

  const registryIds = releases.flatMap((r) =>
    r.registry && !has(r.builtOn, server) ? [r.registry] : []
  );
  const registries = new Map(
    await Promise.all(
      (await registryModel.find({ _id: { $in: registryIds } }).toArray()).map(
        async (r) =>
          [r._id.toHexString(), {
            registry: r.kind === "dockerhub" ? "docker.io" : r.url!,
            username: r.username,
            password: await keyring.decrypt(
              { kind: "tenant", ref: r.tenant },
              r.secretEnc,
              `registry:${r._id}`,
            ),
          }] as const,
      ),
    ),
  );

  // S3 volumes (PLAN §11): credentials go into the sealed spec, never the release.
  const storageIds = [
    ...new Set(
      [...specs.values()].flat().flatMap((s) =>
        s.volumes.flatMap((v) => v.storage ? [String(v.storage)] : [])
      ),
    ),
  ];
  const storages = new Map(
    await Promise.all(
      (await storageModel.find({
        _id: { $in: storageIds.map((id) => new ObjectId(id)) },
        ...(serverDoc ? { tenant: serverDoc.tenant } : {}),
      }).toArray()).map(async (s) =>
        [s._id.toHexString(), {
          provider: S3_PROVIDERS[s.provider],
          ...(s.endpoint ? { endpoint: s.endpoint } : {}),
          region: s.region,
          bucket: s.bucket,
          accessKeyId: s.accessKeyId,
          secretAccessKey: await keyring.decrypt(
            { kind: "tenant", ref: s.tenant },
            s.secretEnc,
            `storage:${s._id}`,
          ),
        }] as const
      ),
    ),
  );

  // Built-in registry pulls (PLAN §8.4), over the mesh.
  const builtin = serverDoc && releases.some((r) => r.builtinRegistry)
    ? await builtinRegistry(serverDoc.tenant)
    : undefined;

  const workloads: TWorkload[] = [];
  const schedules: TScheduleSpec[] = [];
  // This server's own names for its replicas (PLAN §8.3): only it answers
  // them, and peers ask it, so they reach this server's copy from anywhere.
  const dnsName = serverDoc ? await ensureDnsName(serverDoc) : undefined;
  for (const project of projects) {
    const deployment = deployments.find((d) => d.project.equals(project._id));
    const active = has(project.placedOn, server)
      ? byId(project.activeRelease)
      : undefined;
    const entries = entriesFor(
      server,
      active,
      deployment,
      byId(deployment?.release),
    );
    if (!entries.length) continue;

    const services = specs.get(entries.at(-1)!.release._id.toHexString())!;
    const primary = services.find((s) => s.port) ?? services[0];
    // The plan's features (PLAN §22): what it doesn't include, servers don't run.
    const { features } = await entitlements.resolve(project.tenant);
    // Scheduled restarts (PLAN §10.1) on the servers it runs on, or the chosen ones.
    const restart = features.schedules ? project.restartSchedule : undefined;
    const restarts = !!active && !!restart && !project.stopped &&
      (!restart.servers.length || has(restart.servers, server));
    for (const service of services) {
      const name = workloadName(project.slug, services.length, service.name);
      if (restarts) {
        schedules.push({
          id: restartJobId(project._id, name),
          cron: restart.cron,
          timezone: restart.timezone,
          restart: { workload: name },
        });
      }
      workloads.push({
        project: project._id.toHexString(),
        name,
        dnsNames: [
          internalName(project.slug, services.length, service.name),
          ...(dnsName
            ? [
              internalName(
                project.slug,
                services.length,
                service.name,
                dnsName,
              ),
            ]
            : []),
        ],
        strategy: deployment?.strategy ?? project.deployStrategy,
        ...(project.publicPort && service === primary
          ? { publicPort: project.publicPort }
          : {}),
        // Custom domains reach the primary service through the tunnel (PLAN §14).
        ...(service === primary && service.port ? { ingress: true } : {}),
        reserve: {
          cpu: project.runtime.cpuReserve,
          memMb: project.runtime.memReserveMb,
        },
        base: {
          cpu: project.runtime.cpuLimit || project.runtime.cpuReserve || 1,
          memMb: project.runtime.memLimitMb || project.runtime.memReserveMb ||
            512,
        },
        ...(project.autoscale && features.autoscale && !project.stopped
          ? {
            autoscale: {
              min: project.autoscale.min,
              max: project.autoscale.max,
              ...(project.autoscale.cpuPercent
                ? { cpuPercent: project.autoscale.cpuPercent }
                : {}),
              ...(project.autoscale.memPercent
                ? { memPercent: project.autoscale.memPercent }
                : {}),
              cooldownSec: project.autoscale.cooldownSec,
            },
          }
          : {}),
        releases: entries.flatMap(({ release, routed }): TWorkloadRelease[] => {
          const spec = specs.get(release._id.toHexString())!.find((s) =>
            s.name === service.name
          );
          if (!spec) return [];
          const local = has(release.builtOn, server) || !release.pushedImage;
          const pull = local
            ? undefined
            : release.builtinRegistry && builtin
            ? {
              registry: builtin.host,
              username: builtin.username,
              password: builtin.password,
            }
            : release.registry
            ? registries.get(release.registry.toHexString())
            : undefined;
          return [{
            release: release.number,
            image: local ? spec.image : release.pushedImage!,
            routed,
            // Stopped: the workload stays (its images, volumes), with no replicas.
            replicas: project.stopped ? 0 : project.replicasPerServer,
            env: spec.env,
            files: spec.files,
            ...(spec.command ? { command: spec.command } : {}),
            ...(spec.port ? { port: spec.port } : {}),
            healthcheck: {
              ...(spec.healthcheckPath ? { path: spec.healthcheckPath } : {}),
              ...(spec.healthcheckCommand
                ? { command: spec.healthcheckCommand }
                : {}),
              timeoutSec: project.runtime.healthTimeoutSec,
            },
            ...(project.runtime.cpuLimit
              ? { cpus: project.runtime.cpuLimit }
              : {}),
            ...(project.runtime.memLimitMb
              ? { memoryMb: project.runtime.memLimitMb }
              : {}),
            volumes: spec.volumes.flatMap(
              ({ name, mountPath, storage, path }) => {
                if (!storage) return [{ name, mountPath }];
                const s3 = storages.get(String(storage));
                // A deleted connection leaves the volume out rather than local.
                return s3
                  ? [{ name, mountPath, s3: { ...s3, path: path! } }]
                  : [];
              },
            ),
            ...(pull ? { pull } : {}),
          }];
        }),
      });
    }
  }

  // Built images of every kept release stay on the server for rollbacks (PLAN §9.3).
  const kept = await releaseModel.find(
    {
      project: { $in: projects.map((p) => p._id) },
      $or: [{ image: { $exists: true } }, { pushedImage: { $exists: true } }],
    },
    { projection: { image: 1, pushedImage: 1 }, limit: 5_000 },
  ).toArray();

  // Health checks, usage and default rules come with the plan's Alerts (PLAN §39).
  const alerting = !!serverDoc && await hasFeature(serverDoc.tenant, "alerts");
  if (alerting) await ensureDefaultRules(serverDoc!.tenant);
  return {
    network: PROJECT_NETWORK,
    drainMs: await readNumberSetting("AGENT_DRAIN_MS", 3_000),
    workloads: workloads.sort((a, b) => a.name.localeCompare(b.name)),
    // Both names: the builder's local tag and the copy others pulled.
    keepImages: [
      ...new Set(kept.flatMap((r) => [r.image, r.pushedImage].filter(Boolean))),
    ].sort() as string[],
    alerts: serverDoc
      ? await alertSpecsFor(serverDoc, [
        ...new Set(workloads.map((w) => w.project)),
      ])
      : [],
    ...(alerting ? { healthChecks: true } : {}),
    forwards: serverDoc ? await forwardsFor(serverDoc._id) : [],
    // Only when there are any: other servers' specs stay as they were.
    ...(schedules.length ? { schedules } : {}),
    ...(serverDoc ? await meshSpecFor(serverDoc) : {}),
    ...(serverDoc ? await ingressSpecFor(serverDoc) : {}),
  };
}

/**
 * A machine's ports forwarded into its partitions (PLAN §27.3): each
 * partition's private-network port, and the public ports of the projects on
 * them. Empty for anything that isn't a machine.
 */
async function forwardsFor(machine: ObjectId): Promise<TPortForward[]> {
  const partitions = await serverModel.find({
    "provider.host": machine,
    "provider.partition": { $exists: true },
    status: "active",
  }, { projection: { provider: 1 }, limit: 200 }).toArray();
  if (!partitions.length) return [];
  const projects = await projectModel.find({
    servers: { $in: partitions.map((p) => p._id) },
    publicPort: { $exists: true },
  }, { projection: { servers: 1, publicPort: 1 }, limit: 2_000 }).toArray();
  const forwards: TPortForward[] = [];
  for (const p of partitions) {
    const partition = p.provider.partition!;
    if (p.provider.meshPort) {
      forwards.push({
        protocol: "udp",
        port: p.provider.meshPort,
        partition,
        to: MESH_PORT,
      });
    }
    for (const project of projects) {
      if (project.servers.some((s) => s.equals(p._id))) {
        const port = project.publicPort!;
        forwards.push({ protocol: "tcp", port, partition, to: port });
      }
    }
  }
  return forwards.sort((a, b) =>
    a.protocol.localeCompare(b.protocol) || a.port - b.port
  );
}

/**
 * Metric rules this server's agent evaluates (PLAN §13). A project rule for
 * every project is expanded per project here, as `rule:project`.
 */
async function alertSpecsFor(
  server: WithId<{ tenant: ObjectId }>,
  projects: string[],
): Promise<TAlertSpec[]> {
  const rules = await alertRuleModel.find({
    tenant: server.tenant,
    enabled: true,
    metric: { $in: [...AGENT_METRICS] },
  }, { limit: 200 }).toArray();
  return rules.flatMap((rule): TAlertSpec[] => {
    const base = {
      metric: rule.metric as TAlertSpec["metric"],
      threshold: rule.threshold,
      forSec: rule.forSec,
    };
    const id = rule._id.toHexString();
    if (rule.target.kind === "server") {
      return !rule.target.ref || rule.target.ref.equals(server._id)
        ? [{ rule: id, ...base }]
        : [];
    }
    if (rule.target.ref) {
      const project = rule.target.ref.toHexString();
      return projects.includes(project) ? [{ rule: id, project, ...base }] : [];
    }
    return projects.map((project) => ({
      rule: `${id}:${project}`,
      project,
      ...base,
    }));
  }).sort((a, b) => a.rule.localeCompare(b.rule));
}

/**
 * Recomputes and seals the specs of these servers, bumping `desiredVersion`
 * only when a spec changed. Returns each server's current version.
 */
export async function refreshSpecs(servers: ObjectId[]) {
  const versions = new Map<string, number>();
  // A partition's projects and private network change its machine's forwards.
  const hosts = await serverModel.find({
    _id: { $in: servers },
    "provider.host": { $exists: true },
  }, { projection: { "provider.host": 1 } }).toArray();
  const unique = [
    ...new Map(
      [...servers, ...hosts.map((h) => h.provider.host!)]
        .map((s) => [s.toHexString(), s]),
    ).values(),
  ];

  // One read each for every server's key and stored spec; specs are
  // computed a few servers at a time (PLAN §20).
  const [docs, stored] = await Promise.all([
    serverModel.find({ _id: { $in: unique }, status: "active" }, {
      projection: { tenant: 1, "identity.boxPublicKey": 1 },
    }).toArray(),
    serverSpecModel.find({ _id: { $in: unique } }, {
      projection: { hash: 1, version: 1 },
    }).toArray(),
  ]);
  const refresh = async (doc: (typeof docs)[number]) => {
    const server = doc._id;
    const spec = await computeSpec(server);
    const hash = createHashSync(SupportedHashAlg.SHA_1, JSON.stringify(spec));
    const current = stored.find((s) => s._id.equals(server));
    if (current?.hash === hash) {
      versions.set(server.toHexString(), current.version);
      return;
    }

    const lease = await serverLeaseModel.findOneAndUpdate(
      { _id: server },
      // The agent picks it up on its next poll; keep that poll fast.
      {
        $inc: { desiredVersion: 1 },
        $set: { fastPollUntil: new Date(Date.now() + 60_000) },
      },
      { returnDocument: "after", projection: { desiredVersion: 1 } },
    );
    if (!lease) return;
    const version = lease.desiredVersion;
    const sealed = await sealTo(
      doc.identity.boxPublicKey,
      JSON.stringify({ version, ...spec }),
    );

    try {
      // Concurrent refreshes: only a newer version may replace the stored one.
      await serverSpecModel.updateOne(
        { _id: server, version: { $lt: version } },
        {
          $set: {
            tenant: doc.tenant,
            version,
            sealed,
            hash,
            updatedAt: new Date(),
          },
        },
        { upsert: true },
      );
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
    }
    serverWakeups.wake(server.toHexString()); // its held poll, if here
    versions.set(server.toHexString(), version);
  };
  for (let i = 0; i < docs.length; i += SPEC_CONCURRENCY) {
    await Promise.all(docs.slice(i, i + SPEC_CONCURRENCY).map(refresh));
  }
  return versions;
}

/** Servers whose specs are computed at once in a refresh. */
const SPEC_CONCURRENCY = 8;
