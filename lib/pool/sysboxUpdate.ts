import type { ObjectId } from "mongodb";
import { Response } from "@/core/http/response.ts";
import { Logger } from "@/core/utils/logger.ts";
import { issueCommand } from "@/lib/agents/commands.ts";
import { notifyOwner } from "@/lib/billing/notify.ts";
import { localTime } from "@/lib/access/schedule.ts";
import { PiggybackScheduler } from "@/lib/core/piggybackScheduler.ts";
import { sysboxReleases, targets } from "@/lib/pool/sysboxReleases.ts";
import {
  serverModel,
  sysboxJobSlotModel,
} from "@/schemas/infrastructure/server.ts";

/**
 * Sysbox updates (PLAN §37.3, §37.4): a workspace's machines update one at a
 * time, the next once the previous reported success; a failure stops the
 * rest and emails the owner. The owner starts them, or, for a patch release
 * a week old, the scheduled check in each machine's window. Every step runs
 * from a request or an agent's poll (D34).
 */

/** An update with no answer for this long counts as failed (its agent restarted). */
const STALE_MS = 30 * 60_000;
const DAY_MS = 24 * 3_600_000;

const UPDATE = "pool.sysbox.update";

/** Each machine's update window unless its owner set one: Sunday 03:00 UTC. */
export const DEFAULT_WINDOW = { day: 0, minute: 180, timezone: "UTC" };
/** How long a window stays open. */
const WINDOW_MINUTES = 60;

/** The release the owner's Update installs: the newest there is. */
export const latestSysbox = async () => (await sysboxReleases())[0].version;

/**
 * Queues these machines for `to` (the newest release by default) and starts
 * the first if none is updating. `auto`: the scheduled check, not the owner.
 */
export async function queueSysboxUpdate(
  tenant: ObjectId,
  machines: ObjectId[],
  by: ObjectId | undefined,
  opts: { to?: string; auto?: boolean } = {},
) {
  await advance(tenant); // a stale one fails first, so it can be queued again
  const to = opts.to ?? await latestSysbox();
  const docs = await serverModel.find(
    { _id: { $in: machines }, tenant, "provider.kind": "machine" },
    { projection: { name: 1, pool: 1 } },
  ).toArray();
  if (docs.length !== machines.length) {
    throw Response.notFound("Machine not found");
  }
  for (const doc of docs) {
    const sysbox = doc.pool?.sysbox;
    if (doc.pool?.status !== "ready") {
      throw Response.badRequest(`${doc.name} isn't set up for partitions`);
    }
    if (sysbox?.version === to) {
      throw Response.badRequest(`${doc.name} already runs Sysbox ${to}`);
    }
    if (
      sysbox?.update?.status === "queued" ||
      sysbox?.update?.status === "updating"
    ) throw Response.badRequest(`${doc.name} is already updating`);
  }
  const now = Date.now();
  await serverModel.bulkWrite(machines.map((_id, i) => ({
    updateOne: {
      filter: { _id, tenant },
      update: {
        $set: {
          [UPDATE]: {
            to,
            status: "queued" as const,
            // In the order given.
            queuedAt: new Date(now + i),
            ...(by ? { by } : {}),
            ...(opts.auto ? { auto: true } : {}),
          },
        },
      },
    },
  })));
  await advance(tenant);
}

/** Whether `at` falls in a machine's update window. */
export function inWindow(
  window: { day: number; minute: number; timezone: string } | undefined,
  at: Date,
) {
  const w = window ?? DEFAULT_WINDOW;
  const { day, minute } = localTime(at, w.timezone);
  const since = (day - w.day + 7) % 7 * 1_440 + minute - w.minute;
  return since >= 0 && since < WINDOW_MINUTES;
}

/**
 * The scheduled check (PLAN §37.4): machines whose window is open take the
 * newest patch of their minor once it's a week old. One machine of a
 * workspace goes first; the others follow in a later window, a day or more
 * after it succeeded. A release that failed on a machine isn't retried here.
 */
export async function autoUpdateSysbox(now = new Date()) {
  const releases = await sysboxReleases(now);
  const machines = await serverModel.find({
    "provider.kind": "machine",
    status: "active",
    "pool.status": "ready",
    "pool.sysbox.version": { $exists: true },
    [`${UPDATE}.status`]: { $nin: ["queued", "updating"] },
  }, {
    projection: { tenant: 1, name: 1, "pool.sysbox": 1 },
    sort: { name: 1 },
    limit: 2_000,
  }).toArray();

  const due = new Map<
    string,
    { tenant: ObjectId; to: string; ids: ObjectId[] }
  >();
  for (const m of machines) {
    const sysbox = m.pool!.sysbox!;
    const to = targets(releases, sysbox.version, now).auto;
    if (!to || !inWindow(sysbox.window, now)) continue;
    if (sysbox.update?.to === to && sysbox.update.status === "failed") continue;
    const key = `${m.tenant}:${to}`;
    const entry = due.get(key) ?? { tenant: m.tenant, to, ids: [] };
    entry.ids.push(m._id);
    due.set(key, entry);
  }

  for (const { tenant, to, ids } of due.values()) {
    const [first, proven] = await Promise.all([
      serverModel.countDocuments({ tenant, [`${UPDATE}.to`]: to }, {
        limit: 1,
      }),
      serverModel.countDocuments({
        tenant,
        [`${UPDATE}.to`]: to,
        [`${UPDATE}.status`]: "done",
        [`${UPDATE}.finishedAt`]: { $lte: new Date(now.getTime() - DAY_MS) },
      }, { limit: 1 }),
    ]);
    // None tried yet: one goes first. Tried but not proven a day: wait.
    const batch = !first ? ids.slice(0, 1) : proven ? ids : [];
    if (!batch.length) continue;
    await queueSysboxUpdate(tenant, batch, undefined, { to, auto: true })
      .catch((e) => Logger.warn(`[sysbox] auto update: ${e}`));
  }
}

/** Every 15 minutes from agents' polls: windows are an hour long. */
export const sysboxChecks = new PiggybackScheduler(
  sysboxJobSlotModel,
  { slotCount: 1, intervalMs: 15 * 60_000 },
  () => autoUpdateSysbox(),
);

/** Starts the next queued machine when none is updating. */
async function advance(tenant: ObjectId): Promise<void> {
  const busy = await serverModel.findOne(
    { tenant, [`${UPDATE}.status`]: "updating" },
    { projection: { [UPDATE]: 1 } },
  );
  if (busy) {
    const started = busy.pool?.sysbox?.update?.startedAt?.getTime() ?? 0;
    if (Date.now() - started < STALE_MS) return;
    return await finished(busy._id, {
      ok: false,
      error:
        "The machine didn't answer within 30 minutes (its agent may have restarted). Check its Sysbox version, then update it again.",
    });
  }
  // ponytail: two requests at the same instant could start two machines; a per-workspace lock if that ever matters.
  const next = await serverModel.findOneAndUpdate(
    { tenant, [`${UPDATE}.status`]: "queued" },
    {
      $set: {
        [`${UPDATE}.status`]: "updating",
        [`${UPDATE}.startedAt`]: new Date(),
      },
    },
    {
      sort: { [`${UPDATE}.queuedAt`]: 1 },
      returnDocument: "after",
      projection: { [UPDATE]: 1 },
    },
  );
  const update = next?.pool?.sysbox?.update;
  if (!next || !update) return;
  try {
    await issueCommand({
      server: next._id,
      tenant,
      type: "sysbox.update",
      payload: { version: `v${update.to}`, rentals: false },
      createdBy: update.by,
    });
  } catch (error) {
    await finished(next._id, {
      ok: false,
      error: error instanceof Response
        ? (await error.clone().json().catch(() => ({}))).message ??
          "The update couldn't be sent"
        : String(error),
    });
  }
}

/** A machine's `sysbox.update` result (or a stale one): record it, then go on or stop. */
export async function finished(
  server: ObjectId,
  outcome: { ok: boolean; result?: Record<string, unknown>; error?: string },
): Promise<void> {
  const result = outcome.result ?? {};
  const version = outcome.ok
    ? result.to
    : result.rolledBack === true
    ? result.from
    : undefined;
  const doc = await serverModel.findOneAndUpdate(
    { _id: server, [`${UPDATE}.status`]: "updating" },
    {
      $set: {
        [`${UPDATE}.status`]: outcome.ok ? "done" : "failed",
        [`${UPDATE}.finishedAt`]: new Date(),
        ...(outcome.error
          ? { [`${UPDATE}.error`]: outcome.error.slice(0, 1_000) }
          : {}),
        ...(result.rolledBack === true
          ? { [`${UPDATE}.rolledBack`]: true }
          : {}),
        ...(typeof version === "string"
          ? { "pool.sysbox.version": version.slice(0, 20) }
          : {}),
      },
    },
    { projection: { tenant: 1, name: 1, [UPDATE]: 1 } },
  );
  if (!doc) return; // already settled
  const update = doc.pool?.sysbox?.update;
  const to = update?.to ?? "?";
  if (outcome.ok) {
    // The owner didn't start it: say it happened (PLAN §37.4).
    if (update?.auto && result.unchanged !== true) {
      await notifyOwner(doc.tenant, {
        subject: `Sysbox ${to} installed on ${doc.name}`,
        text:
          `${doc.name} in {workspace} runs Sysbox ${to} now: a bug-fix release, installed in its update window. Its partitions ran again and could start containers.`,
      }).catch(() => {});
    }
    return await advance(doc.tenant);
  }

  const { modifiedCount } = await serverModel.updateMany(
    { tenant: doc.tenant, [`${UPDATE}.status`]: "queued" },
    { $set: { [`${UPDATE}.status`]: "stopped" } },
  );
  await notifyOwner(doc.tenant, {
    subject: `Sysbox ${to} failed on ${doc.name}`,
    text: [
      `Updating Sysbox to ${to} on ${doc.name} in {workspace} failed:`,
      "",
      outcome.error ?? "No error was reported.",
      "",
      result.rolledBack === true
        ? "The release before it was put back and its partitions run again."
        : "Check the machine's partitions on its page.",
      modifiedCount
        ? `The other machines waiting to update (${modifiedCount}) were not updated.`
        : "",
    ].filter((line, i, all) => line || all[i - 1]).join("\n"),
  }).catch(() => {});
}
