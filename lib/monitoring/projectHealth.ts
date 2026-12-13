import { ObjectId } from "mongodb";
import type z from "zod";
import { isDuplicateKeyError } from "@/database.ts";
import { hasFeature } from "@/lib/billing/features.ts";
import { PiggybackScheduler } from "@/lib/core/piggybackScheduler.ts";
import { reachProbe } from "@/lib/domains/reach.ts";
import {
  offlineGraceSec,
  openEvent,
  resolveEvents,
  rulesFor,
} from "@/lib/monitoring/alerts.ts";
import { domainModel } from "@/schemas/applications/domain.ts";
import { projectModel, type TProject } from "@/schemas/applications/project.ts";
import { serverLeaseModel } from "@/schemas/infrastructure/serverLease.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";
import { alertRuleModel, type TAlertRule } from "@/schemas/monitoring/alert.ts";
import {
  alertDefaultsModel,
  projectOutageModel,
  projectUsageModel,
  uptimeJobSlotModel,
} from "@/schemas/monitoring/uptime.ts";
import type {
  $usageHourEvent,
  $workloadHealthEvent,
} from "@/schemas/protocol/agent.ts";
import { tenantModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/tenant.ts";
import { userModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/user.ts";

/**
 * Project health and uptime (PLAN §39.4), for workspaces whose plan includes
 * Alerts. Two sources, both writing only when something changes: each
 * server's agent checks its replicas (`workload.health`), and the control
 * plane checks each active domain once a minute. A project is down when its
 * public address fails, or when every server it runs on is offline or has
 * no healthy replica; a server with no report yet (an older agent) counts
 * as up. Each down spell is an outage (uptime) and fires `projectDown`.
 */

const DAY_MS = 86_400_000;
const KEEP_OUTAGES_MS = 120 * DAY_MS;
const KEEP_USAGE_MS = 90 * DAY_MS;
// Public checks: each domain once a minute, a failure counts on the second.
const PUBLIC_EVERY_MS = 60_000;
const PUBLIC_IDLE_MS = 10 * 60_000;
const PUBLIC_FAILURES = 2;
const PUBLIC_TIMEOUT_MS = 10_000;
// ponytail: 30 domains per 10 s claim is 180 a minute; raise it (or add slots) past that.
const PUBLIC_PER_RUN = 30;

const isId = (hex?: string): hex is string =>
  !!hex && /^[a-f0-9]{24}$/.test(hex);

type TDown = {
  cause: "replicas" | "offline" | "public";
  detail?: string;
};

/** Whether it's down now, and why. */
async function downNow(
  project: Pick<TProject, "placedOn" | "stopped" | "health"> & {
    _id: ObjectId;
  },
  now: Date,
): Promise<TDown | null> {
  // Stopped on purpose, or nowhere to run: not an outage.
  if (project.stopped || !project.placedOn.length) return null;

  const domains = await domainModel.find({
    project: project._id,
    status: "active",
    "uptime.at": { $exists: true },
  }, { projection: { hostname: 1, uptime: 1 }, limit: 20 }).toArray();
  if (domains.length && domains.every((d) => !d.uptime!.ok)) {
    return {
      cause: "public",
      detail: `${domains[0].hostname}: ${
        domains[0].uptime!.detail ?? "no answer"
      }`,
    };
  }

  const leases = await serverLeaseModel.find(
    { _id: { $in: project.placedOn } },
    { projection: { aliveUntil: 1 } },
  ).toArray();
  const states = project.placedOn.map((server) => {
    const lease = leases.find((l) => l._id.equals(server));
    if (lease && lease.aliveUntil < now) return { state: "offline" };
    const failing = project.health?.replicas?.find((r) =>
      r.server.equals(server) && !r.ok
    );
    return failing
      ? { state: "replicas", detail: `${failing.workload}: ${failing.detail}` }
      : { state: "up" };
  });
  if (states.some((s) => s.state === "up")) return null;
  const replicas = states.find((s) => s.state === "replicas");
  return replicas
    ? { cause: "replicas", detail: replicas.detail }
    : { cause: "offline", detail: "Its servers are offline" };
}

/**
 * Looks again after a change: opens or closes its outage and its
 * `projectDown` alerts. Each transition is a conditional write, so two
 * instances evaluating at once change it once.
 */
export async function evaluate(id: ObjectId, now = new Date()) {
  const project = await projectModel.findOne({ _id: id }, {
    projection: { tenant: 1, placedOn: 1, stopped: 1, health: 1 },
  });
  if (!project) return;
  const down = await downNow(project, now);
  if (!!down === !!project.health?.down) return;

  if (down) {
    const { modifiedCount } = await projectModel.updateOne(
      { _id: id, "health.down": { $exists: false } },
      { $set: { "health.down": { since: now, ...down } } },
    );
    if (!modifiedCount) return;
    await projectOutageModel.insertOne({
      tenant: project.tenant,
      project: id,
      from: now,
      ...down,
      // Open: expires only once it's closed.
      expiresAt: new Date(now.getTime() + 10 * 365 * DAY_MS),
    });
    for (const rule of await rulesFor([project.tenant], "projectDown")) {
      if (!rule.target.ref || rule.target.ref.equals(id)) {
        await openEvent(rule, { project: id }, {
          firedAt: new Date(now.getTime() + rule.forSec * 1000),
          detail: down.detail,
        });
      }
    }
  } else {
    const { modifiedCount } = await projectModel.updateOne(
      { _id: id, "health.down": { $exists: true } },
      { $unset: { "health.down": "" } },
    );
    if (!modifiedCount) return;
    await projectOutageModel.updateMany(
      { project: id, to: { $exists: false } },
      {
        $set: { to: now, expiresAt: new Date(now.getTime() + KEEP_OUTAGES_MS) },
      },
    );
    await resolveEvents({ project: id, metric: "projectDown" });
  }
}

/** `workload.health` from an agent: recorded when it changed, then evaluated. */
export async function onWorkloadHealth(
  server: ObjectId,
  data: z.output<typeof $workloadHealthEvent>["data"],
) {
  if (!isId(data.project)) return;
  const id = new ObjectId(data.project);
  const project = await projectModel.findOne({ _id: id, placedOn: server }, {
    projection: { tenant: 1, "health.replicas": 1 },
  });
  if (!project || !await hasFeature(project.tenant, "alerts")) return;
  const before = project.health?.replicas?.find((r) =>
    r.server.equals(server) && r.workload === data.workload
  );
  // An agent that restarted sends every state again.
  if (before?.ok === data.ok) return;
  const at = new Date(data.at);
  await projectModel.updateOne({ _id: id }, {
    $pull: { "health.replicas": { server, workload: data.workload } },
  });
  await projectModel.updateOne({ _id: id }, {
    $push: {
      "health.replicas": {
        server,
        workload: data.workload,
        ok: data.ok,
        at: isNaN(at.getTime()) ? new Date() : at,
        ...(data.detail ? { detail: data.detail.slice(0, 500) } : {}),
      },
    },
  });
  await evaluate(id);
}

/** Servers went offline or came back: their projects may have changed. */
export async function onServersChanged(servers: ObjectId[]) {
  if (!servers.length) return;
  const projects = await projectModel.find({ placedOn: { $in: servers } }, {
    projection: { tenant: 1 },
    limit: 2_000,
  }).toArray();
  for (const project of projects) {
    if (await hasFeature(project.tenant, "alerts")) await evaluate(project._id);
  }
}

/** One domain's public check; the domain was claimed for this minute. */
async function checkDomain(
  domain: {
    _id: ObjectId;
    tenant: ObjectId;
    project: ObjectId;
    hostname: string;
    uptime?: { ok: boolean; failures: number };
  },
) {
  if (!await hasFeature(domain.tenant, "alerts")) {
    await domainModel.updateOne({ _id: domain._id }, {
      $set: { uptimeAt: new Date(Date.now() + PUBLIC_IDLE_MS) },
      $unset: { uptime: "" },
    });
    return;
  }
  const project = await projectModel.findOne({ _id: domain.project }, {
    projection: { "runtime.healthcheckPath": 1, stopped: 1 },
  });
  if (!project || project.stopped) return;
  const path = project.runtime.healthcheckPath || "/";
  const started = Date.now();
  let ok = false;
  let detail: string | undefined;
  try {
    const res = await reachProbe.fetch(`https://${domain.hostname}${path}`, {
      timeoutMs: PUBLIC_TIMEOUT_MS,
    });
    await res.body?.cancel();
    // A login in front of it (401) answers; a health path must say healthy.
    ok = res.status === 401 ||
      (project.runtime.healthcheckPath ? res.status < 400 : res.status < 500);
    if (!ok) detail = `HTTP ${res.status}`;
  } catch (error) {
    detail = String((error as Error)?.message ?? error).slice(0, 200);
  }
  const failures = ok ? 0 : (domain.uptime?.failures ?? 0) + 1;
  const was = domain.uptime?.ok ?? true;
  // One failure is a blip: the state turns on the second.
  const state = ok || failures >= PUBLIC_FAILURES ? ok : was;
  await domainModel.updateOne({ _id: domain._id }, {
    $set: {
      uptime: {
        ok: state,
        failures,
        ms: Date.now() - started,
        ...(detail ? { detail } : {}),
        at: new Date(),
      },
    },
  });
  if (state !== was) await evaluate(domain.project);
}

/** Domains due for their public check, each claimed by one instance. */
export async function checkPublicDue(now = new Date()) {
  const due = await domainModel.find({
    status: "active",
    $or: [{ uptimeAt: { $exists: false } }, { uptimeAt: { $lte: now } }],
  }, {
    projection: { tenant: 1, project: 1, hostname: 1, uptimeAt: 1, uptime: 1 },
    sort: { uptimeAt: 1 },
    limit: PUBLIC_PER_RUN,
  }).toArray();
  await Promise.all(due.map(async (domain) => {
    const { modifiedCount } = await domainModel.updateOne({
      _id: domain._id,
      uptimeAt: domain.uptimeAt ?? { $exists: false },
    }, { $set: { uptimeAt: new Date(now.getTime() + PUBLIC_EVERY_MS) } });
    if (modifiedCount) await checkDomain(domain);
  }));
}

/**
 * Piggybacked on agent polls (no cron, D34): one claim every 10 s, and the
 * checks run after the poll answers, so a slow site never holds a poll.
 */
export const uptimeChecks = new PiggybackScheduler(
  uptimeJobSlotModel,
  { slotCount: 1, intervalMs: 10_000 },
  () => checkPublicDue(),
);

/** `usage.hour` (PLAN §39.5): a project's services summed, per server. */
export async function onUsageHour(
  server: ObjectId,
  data: z.output<typeof $usageHourEvent>["data"],
) {
  const doc = await serverModel.findOne({ _id: server }, {
    projection: { tenant: 1 },
  });
  if (!doc) return;
  const ids = [
    ...new Set([
      ...data.workloads.map((w) => w.project),
      ...Object.keys(data.volumes ?? {}),
    ]),
  ].filter(isId);
  const projects = await projectModel.find({
    _id: { $in: ids.map((id) => new ObjectId(id)) },
    tenant: doc.tenant,
  }, { projection: { _id: 1 } }).toArray();
  if (!projects.length) return;
  const hour = new Date(data.hour * 3_600_000);
  const expiresAt = new Date(hour.getTime() + KEEP_USAGE_MS);
  await projectUsageModel.bulkWrite(projects.map(({ _id }) => {
    const mine = data.workloads.filter((w) => w.project === String(_id));
    const disk = data.volumes?.[String(_id)];
    return {
      updateOne: {
        filter: { project: _id, server, hour },
        update: {
          $set: {
            tenant: doc.tenant,
            cpu: mine.reduce((sum, w) => sum + w.cpu, 0),
            mem: mine.reduce((sum, w) => sum + w.mem, 0),
            ...(disk !== undefined ? { disk } : {}),
            expiresAt,
          },
        },
        upsert: true,
      },
    };
  }));
}

/** Workspaces known to have their defaults: no lookup on every spec. */
const defaulted = new Set<string>();

/**
 * The workspace's default rules (PLAN §39.4), once: servers above 90% CPU,
 * memory or disk, servers offline, projects down and deploys failing. They
 * watch every server and project, new ones included, and email the owner.
 * Editable and mutable like any rule; deleted, they aren't made again.
 */
export async function ensureDefaultRules(tenant: ObjectId) {
  if (defaulted.has(String(tenant))) return;
  try {
    await alertDefaultsModel.insertOne({ _id: tenant, at: new Date() });
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    defaulted.add(String(tenant));
    return;
  }
  defaulted.add(String(tenant));
  const workspace = await tenantModel.findOne({ _id: tenant }, {
    projection: { createdBy: 1 },
  });
  const owner = workspace?.createdBy &&
    await userModel.findOne({ _id: workspace.createdBy }, {
      projection: { email: 1 },
    });
  if (!owner?.email) return;
  const now = new Date();
  const rule = (
    name: string,
    kind: "server" | "project",
    metric: TAlertRule["metric"],
    threshold: number,
    forSec: number,
  ): TAlertRule => ({
    tenant,
    name,
    target: { kind },
    metric,
    threshold,
    forSec,
    channels: [{ type: "email", target: owner.email!.toLowerCase() }],
    enabled: true,
    builtIn: true,
    createdBy: workspace!.createdBy!,
    createdAt: now,
    updatedAt: now,
  });
  await alertRuleModel.insertMany([
    rule("Server CPU above 90%", "server", "cpu", 90, 300),
    rule("Server memory above 90%", "server", "memory", 90, 300),
    rule("Server disk above 90%", "server", "disk", 90, 0),
    rule(
      "Server offline",
      "server",
      "agentOffline",
      0,
      await offlineGraceSec(),
    ),
    rule("Project down", "project", "projectDown", 0, 60),
    rule("Deploy failed", "project", "deployFailed", 0, 0),
  ]);
}
