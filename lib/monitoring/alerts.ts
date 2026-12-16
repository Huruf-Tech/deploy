import { type Filter, ObjectId, type WithId } from "mongodb";
import { safetyLimit } from "@/lib/limits/safety.ts";
import type z from "zod";
import { Logger } from "@/core/utils/logger.ts";
import { isDuplicateKeyError } from "@/database.ts";
import { keyring } from "@/lib/services.ts";
import { send, type TNotice } from "@/lib/monitoring/channels.ts";
import {
  alertEventModel,
  alertRuleModel,
  PLATFORM_OWNER,
  type TAlertEvent,
  type TAlertRule,
} from "@/schemas/monitoring/alert.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";
import { offOnPurpose } from "@/lib/cloud/power.ts";
import { notifyOwner } from "@/lib/billing/notify.ts";
import { hasFeature } from "@/lib/billing/features.ts";
import { projectModel } from "@/schemas/applications/project.ts";
import type {
  $alertEvent as $agentAlertEvent,
  $autoscaleEvent,
  $scheduleRanEvent,
} from "@/schemas/protocol/agent.ts";

const MAX_ATTEMPTS = 8;
const CLAIM_MS = 60_000;
/** With nothing due, each instance looks again after this long (PLAN §3.4). */
const IDLE_CHECK_MS = 5_000;

const log = (text: string) => Logger.warn(`[alerts] ${text}`);

/** A channel secret's encryption context: bound to its rule. */
export const channelContext = (rule: ObjectId) => `alert:${rule}`;

type TSubject = { server?: ObjectId; project?: ObjectId; instance?: string };

const keyOf = (rule: ObjectId, subject: TSubject) =>
  [rule, subject.server, subject.project, subject.instance].filter(Boolean)
    .join(":");

const isId = (hex?: string): hex is string =>
  !!hex && /^[a-f0-9]{24}$/.test(hex);

let nextCheckAt = 0;

/** Opens an episode; a repeat while one is open is ignored (dedupe). */
export async function openEvent(
  rule: WithId<TAlertRule>,
  subject: TSubject,
  opts: { firedAt?: Date; value?: number; detail?: string },
) {
  const firedAt = opts.firedAt ?? new Date();
  // A workspace's rules alert only while its plan includes alerts (PLAN
  // §22); the control plane's own rules always do.
  if (
    !rule.tenant.equals(PLATFORM_OWNER) &&
    !await hasFeature(rule.tenant, "alerts")
  ) return;
  try {
    await alertEventModel.insertOne({
      tenant: rule.tenant,
      rule: rule._id,
      ruleName: rule.name,
      metric: rule.metric,
      threshold: rule.threshold,
      ...subject,
      key: keyOf(rule._id, subject),
      open: true,
      firedAt,
      ...(opts.value !== undefined ? { value: opts.value } : {}),
      ...(opts.detail ? { detail: opts.detail.slice(0, 500) } : {}),
      deliveredChannels: [],
      delivery: {
        notice: "fired",
        status: "pending",
        attempts: 0,
        nextAttemptAt: firedAt,
      },
    });
    nextCheckAt = 0;
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
  }
}

/**
 * Resolves open episodes and queues their resolve notices. One whose fired
 * notice is still waiting out its grace period was a blip: it's dropped.
 * `notify: false` closes them quietly (the rule was removed or disabled).
 */
export async function resolveEvents(
  filter: Filter<TAlertEvent>,
  opts: { notify?: boolean } = {},
) {
  const now = new Date();
  const open = await alertEventModel.find({ ...filter, open: true }, {
    projection: { delivery: 1 },
    limit: 500,
  }).toArray();
  for (const event of open) {
    const blip = event.delivery.notice === "fired" &&
      event.delivery.attempts === 0 && event.delivery.nextAttemptAt > now;
    if (blip) {
      await alertEventModel.deleteOne({ _id: event._id, open: true });
    } else if (opts.notify === false) {
      await alertEventModel.updateOne({ _id: event._id, open: true }, {
        $set: { resolvedAt: now },
        $unset: { open: "" },
      });
    } else {
      await alertEventModel.updateOne({ _id: event._id, open: true }, {
        $set: {
          resolvedAt: now,
          deliveredChannels: [],
          delivery: {
            notice: "resolved",
            status: "pending",
            attempts: 0,
            nextAttemptAt: now,
          },
        },
        $unset: { open: "" },
      });
    }
  }
  if (open.length) nextCheckAt = 0;
}

/** `alert.fired` / `alert.resolved` from an agent (PLAN §13). */
export async function onAgentAlert(
  server: ObjectId,
  event: z.output<typeof $agentAlertEvent>,
) {
  const [ruleId, projectId] = event.data.rule.split(":");
  if (!isId(ruleId)) return;
  const doc = await serverModel.findOne({ _id: server }, {
    projection: { tenant: 1 },
  });
  const rule = doc && await alertRuleModel.findOne({
    _id: new ObjectId(ruleId),
    tenant: doc.tenant,
  });
  if (!rule) return;
  const project = isId(projectId)
    ? new ObjectId(projectId)
    : rule.target.kind === "project"
    ? rule.target.ref
    : undefined;
  const subject = { server, ...(project ? { project } : {}) };

  if (event.type === "alert.fired") {
    if (rule.enabled) {
      await openEvent(rule, subject, { value: event.data.value });
    }
  } else await resolveEvents({ key: keyOf(rule._id, subject) });
}

export const rulesFor = (
  tenants: ObjectId[],
  metric: TAlertRule["metric"],
) =>
  alertRuleModel.find({ tenant: { $in: tenants }, enabled: true, metric }, {
    limit: 500,
  }).toArray();

/**
 * From the offline sweep (PLAN §3.4): the fired notice waits out the rule's
 * grace (`forSec`), so a server that comes back sooner never alerts.
 */
export async function onServersOffline(servers: ObjectId[], since: Date) {
  // Cloud machines stopped on purpose, and their partitions, aren't outages (PLAN §33.6).
  const [found, off] = await Promise.all([
    serverModel.find({ _id: { $in: servers } }, {
      projection: { tenant: 1, "provider.host": 1 },
    }).toArray(),
    offOnPurpose({
      $or: [
        { _id: { $in: servers } },
        { _id: { $in: await hostsOf(servers) } },
      ],
    }),
  ]);
  const docs = found.filter((d) => !off.has(String(d._id)));
  if (!docs.length) return;
  const rules = await rulesFor(docs.map((d) => d.tenant), "agentOffline");
  for (const server of docs) {
    for (const rule of rules) {
      const applies = rule.tenant.equals(server.tenant) &&
        (!rule.target.ref || rule.target.ref.equals(server._id));
      if (applies) {
        await openEvent(rule, { server: server._id }, {
          firedAt: new Date(since.getTime() + rule.forSec * 1000),
        });
      }
    }
  }
}

const hostsOf = (servers: ObjectId[]) =>
  serverModel.distinct("provider.host", {
    _id: { $in: servers },
    "provider.host": { $exists: true },
  });

/** A poll from a server the sweep marked offline: back on, whoever started it. */
export const onServerBack = async (server: ObjectId) => {
  await serverModel.updateOne(
    { _id: server, "cloud.poweredOff": { $exists: true } },
    { $unset: { "cloud.poweredOff": "" } },
  );
  await resolveEvents({ server, metric: "agentOffline" });
};

/**
 * The container check changed (PLAN §36.3): recorded on the server; its
 * rules fire after one check's grace, or, with none, the owner is emailed
 * once when it breaks and once when it's fixed. A first report that all is
 * well says nothing.
 */
export async function onContainersHealth(
  server: ObjectId,
  health: { ok: boolean; error?: string; at: string },
) {
  const at = new Date(health.at);
  const before = await serverModel.findOneAndUpdate({ _id: server }, {
    $set: {
      "health.containers": {
        ok: health.ok,
        ...(health.error ? { error: health.error.slice(0, 500) } : {}),
        at: isNaN(at.getTime()) ? new Date() : at,
      },
    },
  }, {
    returnDocument: "before",
    projection: { tenant: 1, name: 1, "health.containers.ok": 1 },
  });
  if (!before) return;
  const was = before.health?.containers?.ok ?? true;
  if (was === health.ok) return;

  const rules = (await rulesFor([before.tenant], "containersBroken"))
    .filter((r) => !r.target.ref || r.target.ref.equals(server));
  if (health.ok) {
    await resolveEvents({ server, metric: "containersBroken" });
  } else {
    for (const rule of rules) {
      // The next check is 10 min away and takes up to 30 s: a minute's slack
      // so one slow check (Server 2, 2026-12-16) stays a blip.
      const graceSec = rule.forSec && rule.forSec + 60;
      await openEvent(rule, { server }, {
        firedAt: new Date(Date.now() + graceSec * 1000),
        detail: health.error,
      });
    }
  }
  if (rules.length) return;
  await notifyOwner(
    before.tenant,
    health.ok
      ? {
        subject: `${before.name} can start containers again`,
        text:
          `${before.name} in {workspace} can start containers again: deploys and restarts work there.`,
      }
      : {
        subject: `${before.name} can't start containers`,
        text: [
          `${before.name} in {workspace} can't start containers. Apps already running keep running, but nothing new starts there: deploys, restarts and a crashed app restarting.`,
          "",
          `Docker said: ${health.error ?? "(no error)"}`,
          "",
          "A partition is restarted by its machine on its own. Otherwise, restart the server from its page.",
        ].join("\n"),
      },
  ).catch((e) => log(`containers notice: ${e}`));
}

/** From the rollout state machine (PLAN §13); open until a deploy succeeds. */
export async function onDeployFailed(
  deployment: { tenant: ObjectId; project: ObjectId },
  error: string,
) {
  const rules = await rulesFor([deployment.tenant], "deployFailed");
  for (const rule of rules) {
    if (!rule.target.ref || rule.target.ref.equals(deployment.project)) {
      await openEvent(rule, { project: deployment.project }, {
        detail: error,
      });
    }
  }
}

export const onDeploySucceeded = (project: ObjectId) =>
  resolveEvents({ project, metric: "deployFailed" });

/** `autoscale.changed`: the latest count per server, shown on the project. */
export async function onAutoscale(
  server: ObjectId,
  data: z.output<typeof $autoscaleEvent>["data"],
) {
  if (!isId(data.project)) return;
  const filter = { _id: new ObjectId(data.project), placedOn: server };
  await projectModel.updateOne(filter, { $pull: { autoscaled: { server } } });
  await projectModel.updateOne(filter, {
    $push: {
      autoscaled: {
        server,
        replicas: data.to,
        reason: data.reason,
        at: new Date(),
      },
    },
  });
}

/**
 * `schedule.ran` (PLAN §10.1): a scheduled restart's result, the latest per
 * server, shown on the project. Only for a project the server runs.
 */
export async function onScheduleRan(
  server: ObjectId,
  data: z.output<typeof $scheduleRanEvent>["data"],
) {
  const [kind, project] = data.job.split(":");
  if (kind !== "restart" || !isId(project)) return;
  const filter = { _id: new ObjectId(project), placedOn: server };
  await projectModel.updateOne(filter, { $pull: { restarts: { server } } });
  await projectModel.updateOne(filter, {
    $push: {
      restarts: {
        server,
        at: new Date(data.startedAt),
        status: data.status,
        ...(data.message ? { message: data.message.slice(0, 500) } : {}),
      },
    },
  });
}

/**
 * A security event (PLAN §31.2): one notice to each of the platform's
 * `security` rules, closed at once since nothing resolves it. False when no
 * such rule exists, so the caller can email someone instead.
 */
export async function onSecurityEvent(id: ObjectId, detail: string) {
  const rules = await rulesFor([PLATFORM_OWNER], "security");
  for (const rule of rules) {
    const subject = { instance: id.toHexString() };
    await openEvent(rule, subject, { detail });
    await alertEventModel.updateOne(
      { key: keyOf(rule._id, subject), open: true },
      { $set: { resolvedAt: new Date() }, $unset: { open: "" } },
    );
  }
  if (rules.length) deliverInBackground();
  return rules.length > 0;
}

const percentMetrics = [
  "cpu",
  "memory",
  "disk",
  "cpCpu",
  "cpMemory",
  "cpErrorRate",
  "cpPollsMissing",
];
const LABEL: Record<TAlertRule["metric"], string> = {
  cpu: "CPU",
  memory: "Memory",
  disk: "Disk",
  room: "Memory room",
  agentOffline: "Server offline",
  deployFailed: "Deploy failed",
  projectDown: "Project down",
  containersBroken: "Can't start containers",
  cpCpu: "Control plane CPU",
  cpMemory: "Control plane host memory",
  cpPollLatency: "Agent poll time (p95)",
  cpErrorRate: "Control plane errors",
  cpPollsMissing: "Agent polls arriving",
  security: "Security",
};

const time = (d: Date) =>
  d.toISOString().slice(0, 16).replace("T", " ") + " UTC";

/** The text and webhook payload of an event's current notice. */
export function noticeOf(
  event: WithId<TAlertEvent>,
  names: { server?: string; project?: string },
): TNotice {
  const subject = event.metric === "security"
    ? "the control plane"
    : event.instance
    ? event.instance === "all"
      ? "the control plane"
      : `control plane instance ${event.instance}`
    : [names.project, names.server && `on ${names.server}`]
      .filter(Boolean).join(" ") || "your tenant";
  const resolved = event.delivery.notice === "resolved";
  const value = event.value === undefined
    ? ""
    : event.metric === "cpPollsMissing"
    ? `${event.value}% of the expected polls (fires below ${event.threshold}%)`
    : percentMetrics.includes(event.metric)
    ? `${event.value}% (threshold ${event.threshold}%)`
    : event.metric === "cpPollLatency"
    ? `${event.value} ms (threshold ${event.threshold} ms)`
    : `${event.value} MiB (threshold ${event.threshold} MiB)`;
  const what = event.metric === "security"
    ? `Security: ${event.detail ?? "an event"}`
    : event.metric === "agentOffline"
    ? `${names.server ?? "A server"} stopped reporting`
    : event.metric === "containersBroken"
    ? `${names.server ?? "A server"} can't start containers${
      event.detail ? `: ${event.detail}` : ""
    }`
    : event.metric === "deployFailed"
    ? `A deploy of ${names.project ?? "a project"} failed${
      event.detail ? `: ${event.detail}` : ""
    }`
    : event.metric === "projectDown"
    ? `${names.project ?? "A project"} is down${
      event.detail ? `: ${event.detail}` : ""
    }`
    : `${LABEL[event.metric]} ${subject}: ${value}`;
  const text = resolved
    ? `✅ Resolved: ${event.ruleName}. ${what}, since ${time(event.firedAt)}.`
    : `🔴 ${event.ruleName}. ${what}.`;

  return {
    subject: `${resolved ? "Resolved" : "Alert"}: ${event.ruleName} (${
      LABEL[event.metric]
    }, ${subject})`,
    text,
    payload: {
      event: resolved ? "alert.resolved" : "alert.fired",
      rule: { id: event.rule, name: event.ruleName, metric: event.metric },
      threshold: event.threshold,
      value: event.value,
      server: event.server && { id: event.server, name: names.server },
      project: event.project && { id: event.project, name: names.project },
      instance: event.instance,
      detail: event.detail,
      firedAt: event.firedAt,
      resolvedAt: event.resolvedAt,
    },
  };
}

/**
 * The outbox (PLAN §3.4): claims the most overdue notice and delivers it to
 * the channels it hasn't reached yet, retrying with backoff. Piggybacked on
 * dashboard requests and event ingestion, never on polls; with nothing due an
 * instance checks at most every 5 s.
 */
export async function deliverDueAlerts(opts: { force?: boolean } = {}) {
  if (!opts.force && Date.now() < nextCheckAt) return false;
  nextCheckAt = Date.now() + IDLE_CHECK_MS;
  const now = new Date();
  const claimedUntil = new Date(now.getTime() + CLAIM_MS);
  const event = await alertEventModel.findOneAndUpdate(
    {
      "delivery.status": "pending",
      "delivery.nextAttemptAt": { $lte: now },
      $or: [
        { "delivery.claimedUntil": { $exists: false } },
        { "delivery.claimedUntil": { $lt: now } },
      ],
    },
    { $set: { "delivery.claimedUntil": claimedUntil } },
    { sort: { "delivery.nextAttemptAt": 1 }, returnDocument: "after" },
  );
  if (!event) return false;
  nextCheckAt = 0; // there may be more

  const rule = await alertRuleModel.findOne({ _id: event.rule });
  const [server, project] = await Promise.all([
    event.server &&
    serverModel.findOne({ _id: event.server }, { projection: { name: 1 } }),
    event.project &&
    projectModel.findOne({ _id: event.project }, { projection: { name: 1 } }),
  ]);
  const notice = noticeOf(event, {
    server: server?.name,
    project: project?.name,
  });

  const delivered = [...event.deliveredChannels];
  const errors: string[] = [];
  await Promise.all((rule?.channels ?? []).map(async (channel, index) => {
    if (delivered.includes(index)) return;
    try {
      const target = channel.secretEnc
        ? await keyring.decrypt(
          { kind: "tenant", ref: event.tenant },
          channel.secretEnc,
          channelContext(event.rule),
        )
        : channel.target;
      await send({ type: channel.type, target }, notice);
      delivered.push(index);
    } catch (error) {
      errors.push(`${channel.type}: ${(error as Error).message}`);
    }
  }));

  const attempts = event.delivery.attempts + 1;
  const done = !!rule && !errors.length;
  const status = done
    ? "sent"
    : !rule || attempts >= MAX_ATTEMPTS
    ? "failed"
    : "pending";
  if (errors.length) log(`${event._id}: ${errors.join("; ")}`);
  // Only the notice we claimed: a resolve may have replaced it meanwhile.
  await alertEventModel.updateOne(
    {
      _id: event._id,
      "delivery.notice": event.delivery.notice,
      "delivery.claimedUntil": claimedUntil,
    },
    {
      $set: {
        deliveredChannels: delivered.sort(),
        "delivery.status": status,
        "delivery.attempts": attempts,
        "delivery.nextAttemptAt": new Date(
          Date.now() + Math.min(30_000 * 2 ** attempts, 3_600_000),
        ),
        ...(rule
          ? errors.length
            ? { "delivery.error": errors.join("; ").slice(0, 500) }
            : {}
          : { "delivery.error": "The rule was deleted" }),
      },
      $unset: {
        "delivery.claimedUntil": "",
        ...(done ? { "delivery.error": "" } : {}),
      },
    },
  );
  return true;
}

/** Runs the outbox without holding up the request it rides on. */
export const deliverInBackground = () => {
  if (Date.now() < nextCheckAt) return;
  deliverDueAlerts().catch((error) => log(`delivery failed: ${error}`));
};

/** Default grace for `agentOffline` rules (PLAN §3.4). */
export const offlineGraceSec = () =>
  safetyLimit("ALERT_AGENT_OFFLINE_GRACE_SEC");
