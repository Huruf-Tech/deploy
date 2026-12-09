import type { ObjectId } from "mongodb";
import { Response } from "@/core/http/response.ts";
import { issueCommand } from "@/lib/agents/commands.ts";
import { notifyOwner } from "@/lib/billing/notify.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";

/**
 * Sysbox updates (PLAN §37.3): a workspace's machines update one at a time,
 * the next once the previous reported success; a failure stops the rest and
 * emails the owner. Driven by the owner's request and each machine's result,
 * never a timer (D34).
 */

/** The release machines update to. 26c makes it the weekly check's choice. */
export const SYSBOX_RELEASE = "0.7.2";

/** An update with no answer for this long counts as failed (its agent restarted). */
const STALE_MS = 30 * 60_000;

const UPDATE = "pool.sysbox.update";

/** Queues these machines and starts the first if none is updating. */
export async function queueSysboxUpdate(
  tenant: ObjectId,
  machines: ObjectId[],
  by: ObjectId,
) {
  await advance(tenant); // a stale one fails first, so it can be queued again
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
    if (sysbox?.version === SYSBOX_RELEASE) {
      throw Response.badRequest(
        `${doc.name} already runs Sysbox ${SYSBOX_RELEASE}`,
      );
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
            to: SYSBOX_RELEASE,
            status: "queued" as const,
            // In the order given.
            queuedAt: new Date(now + i),
            by,
          },
        },
      },
    },
  })));
  await advance(tenant);
}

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
  if (outcome.ok) return await advance(doc.tenant);

  const { modifiedCount } = await serverModel.updateMany(
    { tenant: doc.tenant, [`${UPDATE}.status`]: "queued" },
    { $set: { [`${UPDATE}.status`]: "stopped" } },
  );
  const to = doc.pool?.sysbox?.update?.to ?? SYSBOX_RELEASE;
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
