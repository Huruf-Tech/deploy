import { ObjectId } from "mongodb";
import { Response } from "@/core/http/response.ts";
import { BoundedCache } from "@/lib/core/boundedCache.ts";
import { entitlements } from "@/lib/services.ts";
import { safetyLimit } from "@/lib/limits/safety.ts";
import { issueCommand } from "@/lib/agents/commands.ts";
import type { TAgentIdentity } from "@/lib/agents/agentAuth.ts";
import {
  streamChunkModel,
  streamInputModel,
  streamSessionModel,
  type TStreamSession,
} from "@/schemas/infrastructure/stream.ts";
import type {
  $streamChunkEvent,
  $terminalInput,
} from "@/schemas/protocol/agent.ts";
import { serverLeaseModel } from "@/schemas/infrastructure/serverLease.ts";
import { serverWakeups, sessionWakeups } from "@/lib/agents/wakeups.ts";
import type z from "zod";

const SESSION_MAX_MS = 60 * 60_000;
const CHUNK_TTL_MS = 2 * 60_000;
/** A closed session lingers as long as its last chunks, then TTL removes both (PLAN §3.5). */
const closedExpiry = () => new Date(Date.now() + CHUNK_TTL_MS);
const READ_LIMIT = 500;
const TOUCH_EVERY_MS = 10_000;

/** Session owners never change, so reads skip the session lookup (PLAN §20.4). */
const owners = new BoundedCache<
  string,
  { tenant: string; server: string; kind: TStreamSession["kind"] }
>({
  maxEntries: 20_000,
  ttlMs: 10 * 60_000,
});

/** Sessions a read found closed; readers reopen them (PLAN §20.4 bounded). */
const closedSessions = new BoundedCache<string, true>({
  maxEntries: 20_000,
  ttlMs: 10 * 60_000,
});

const INPUT_TTL_MS = 2 * 60_000;
const TERMINAL_PACE_MS = 2 * 60_000;
/** Last terminal-activity write per session: keystrokes arrive every ~50 ms, we write every 30 s. */
const typed = new BoundedCache<string, number>({
  maxEntries: 20_000,
  ttlMs: 2 * 60_000,
});

/** Keeps the server polling at terminal pace (~300 ms) while a terminal is in use. */
const keepTerminalPace = (server: ObjectId) =>
  serverLeaseModel.updateOne({ _id: server }, {
    $set: { terminalUntil: new Date(Date.now() + TERMINAL_PACE_MS) },
  });

const ownerOf = async (session: ObjectId) => {
  const key = session.toHexString();
  let owner = owners.get(key);
  if (!owner) {
    const doc = await streamSessionModel.findOne(
      { _id: session },
      { projection: { tenant: 1, server: 1, kind: 1 } },
    );
    if (!doc) throw Response.notFound("Unknown stream");
    owner = {
      tenant: doc.tenant.toHexString(),
      server: doc.server.toHexString(),
      kind: doc.kind,
    };
    owners.set(key, owner);
  }
  return owner;
};

/**
 * `POST /streams/api/:id/input`: keystrokes and resizes from the browser, one
 * insert per batch. Each input carries its server, so an agent can only ever
 * receive input for its own terminals.
 */
export const writeTerminalInput = async (
  session: ObjectId,
  tenant: ObjectId,
  items: z.output<typeof $terminalInput>[],
) => {
  const owner = await ownerOf(session);
  if (owner.tenant !== tenant.toHexString() || owner.kind !== "terminal") {
    throw Response.notFound("Unknown terminal");
  }

  const server = ObjectId.createFromHexString(owner.server);
  const expiresAt = new Date(Date.now() + INPUT_TTL_MS);
  await streamInputModel.insertMany(
    items.map((item) => ({ session, server, ...item, expiresAt })),
    { ordered: false },
  ).catch((error) => {
    // A retried batch hits the unique (session, seq) index: already stored.
    if (error?.code !== 11000 && !error?.writeErrors) throw error;
  });
  serverWakeups.wake(owner.server); // the agent's held poll, if here

  const key = session.toHexString();
  const now = Date.now();
  if (now - (typed.get(key) ?? 0) > 30_000) {
    typed.set(key, now);
    await Promise.all([
      streamSessionModel.updateOne({ _id: session }, {
        $set: { lastInputAt: new Date(now) },
      }),
      keepTerminalPace(server),
    ]);
  }
};

/** For the poll handler: new input for this server's open terminals, one query. */
export const pendingTerminalInput = async (
  server: ObjectId,
  cursors: Record<string, number>,
) => {
  const sessions = Object.entries(cursors).filter(([id]) =>
    ObjectId.isValid(id)
  );
  if (!sessions.length) return undefined;

  const inputs = await streamInputModel
    .find({
      server,
      $or: sessions.map(([id, seq]) => ({
        session: ObjectId.createFromHexString(id),
        seq: { $gt: seq },
      })),
    }, {
      sort: { seq: 1 },
      limit: 500,
      projection: { _id: 0, session: 1, seq: 1, data: 1, cols: 1, rows: 1 },
    })
    .toArray();
  if (!inputs.length) return undefined;

  const grouped: Record<string, z.output<typeof $terminalInput>[]> = {};
  for (const { session, ...input } of inputs) {
    (grouped[session.toHexString()] ??= []).push(input);
  }
  return grouped;
};
/** Last `lastReadAt` write per session: readers poll every second, we write every 10 s. */
const touched = new BoundedCache<string, number>({
  maxEntries: 20_000,
  ttlMs: 60_000,
});

export const openStream = async (opts: {
  tenant: ObjectId;
  server: ObjectId;
  user: ObjectId;
  kind: TStreamSession["kind"];
  params: Record<string, unknown>;
}) => {
  const now = new Date();
  const idleMs = (await safetyLimit("SAFETY_STREAM_IDLE_SEC")) * 1000;
  const terminal = opts.kind === "terminal";

  // Terminals have their own, smaller quota: they keep the server at terminal pace.
  const { limits } = await entitlements.resolve(opts.tenant);
  const limit = terminal
    ? limits.concurrentTerminals
    : limits.concurrentStreams;
  const open = await streamSessionModel.countDocuments({
    tenant: opts.tenant,
    status: "open",
    kind: terminal ? "terminal" : { $ne: "terminal" },
    lastReadAt: { $gt: new Date(now.getTime() - idleMs) },
  });
  if (open >= limit) {
    throw Response.forbidden(
      terminal
        ? `Your plan allows ${limit} open terminal(s) at a time; close one first`
        : `Your plan allows ${limit} live views at a time; close one first`,
    );
  }

  const maxMs = terminal
    ? (await safetyLimit("SAFETY_TERMINAL_MAX_HOURS")) * 60 * 60_000
    : SESSION_MAX_MS;
  const { insertedId } = await streamSessionModel.insertOne({
    tenant: opts.tenant,
    server: opts.server,
    kind: opts.kind,
    params: opts.params,
    status: "open",
    createdBy: opts.user,
    createdAt: now,
    lastReadAt: now,
    ...(terminal ? { lastInputAt: now } : {}),
    expiresAt: new Date(now.getTime() + maxMs),
  });
  if (terminal) await keepTerminalPace(opts.server);

  await issueCommand({
    server: opts.server,
    tenant: opts.tenant,
    type: "stream.open",
    createdBy: opts.user,
    payload: {
      session: insertedId.toHexString(),
      kind: opts.kind,
      params: opts.params,
      maxBytesPerSec: await safetyLimit("SAFETY_STREAM_BYTES_PER_SEC"),
    },
  });

  return insertedId;
};

/** How long a read with `wait` may be held: well under SAFETY_STREAM_IDLE_SEC. */
export const READ_WAIT_MS = 15_000;

/**
 * `GET /streams/api/:id/chunks?after=` — one indexed range read in the common
 * case. With `wait` (PLAN Phase 13), a read that finds nothing new is held
 * until output arrives (up to READ_WAIT_MS), then read once more.
 */
export const readStream = async (
  session: ObjectId,
  tenant: ObjectId,
  after: number,
  wait = false,
) => {
  const key = session.toHexString();
  const owner = await ownerOf(session);
  if (owner.tenant !== tenant.toHexString()) {
    throw Response.notFound("Unknown stream");
  }
  // Registered before reading, so output landing in between isn't missed.
  const waiter = wait ? sessionWakeups.register(key) : undefined;
  try {
    const result = await read(session, key, after, waiter);
    return { ...result, heldMs: waiter?.heldMs ?? 0 };
  } finally {
    waiter?.cancel();
  }
};

const read = async (
  session: ObjectId,
  key: string,
  after: number,
  waiter?: ReturnType<typeof sessionWakeups.register>,
) => {
  // The periodic lastReadAt write doubles as the liveness check: it only
  // matches an open session, so no match means the server closed it (idle,
  // e.g. while the tab was hidden) and the reader should reopen.
  const now = Date.now();
  if (now - (touched.get(key) ?? 0) > TOUCH_EVERY_MS) {
    touched.set(key, now);
    const { matchedCount } = await streamSessionModel.updateOne(
      { _id: session, status: "open" },
      { $set: { lastReadAt: new Date(now) } },
    );
    if (!matchedCount) closedSessions.set(key, true);
  }

  const fetch = () =>
    streamChunkModel
      .find({ session, seq: { $gt: after } }, {
        sort: { seq: 1 },
        limit: READ_LIMIT,
        projection: { _id: 0, seq: 1, data: 1, done: 1, error: 1 },
      })
      .toArray();
  let chunks = await fetch();
  if (!chunks.length && waiter && !closedSessions.get(key)) {
    if (await waiter.wait(READ_WAIT_MS)) chunks = await fetch();
  }

  return closedSessions.get(key) ? { chunks, closed: true } : { chunks };
};

/** Attack mode (PLAN §31.1): every open session, shells and logs alike; agents stop them on their next poll. */
export const closeAllStreams = (reason: string) =>
  streamSessionModel.updateMany({ status: "open" }, {
    $set: { status: "closed", closedReason: reason, expiresAt: closedExpiry() },
  });

export const closeStream = async (session: ObjectId, tenant: ObjectId) => {
  const doc = await streamSessionModel.findOneAndUpdate(
    { _id: session, tenant, status: "open" },
    {
      $set: {
        status: "closed",
        closedReason: "closed",
        expiresAt: closedExpiry(),
      },
    },
    { projection: { server: 1, kind: 1 } },
  );
  if (!doc) return;

  await issueCommand({
    server: doc.server,
    tenant,
    type: "stream.close",
    payload: { session: session.toHexString() },
  }).catch(() => {}); // An offline server stops the stream on its own when it reconnects.

  // The last terminal on a server closed: back to the normal pace right away,
  // instead of polling every ~300 ms until terminalUntil runs out.
  if (doc.kind === "terminal") {
    const others = await streamSessionModel.countDocuments({
      server: doc.server,
      kind: "terminal",
      status: "open",
    });
    if (!others) {
      await serverLeaseModel.updateOne({ _id: doc.server }, {
        $unset: { terminalUntil: "" },
      });
    }
  }
};

/**
 * Stores chunks from an agent and tells it which sessions to stop: closed,
 * unwatched for SAFETY_STREAM_IDLE_SEC, or not its own.
 */
export const ingestChunks = async (
  identity: TAgentIdentity,
  events: z.output<typeof $streamChunkEvent>[],
) => {
  if (!events.length) return { applied: 0, close: [] as string[] };

  const now = new Date();
  const idleMs = (await safetyLimit("SAFETY_STREAM_IDLE_SEC")) * 1000;
  const ids = [...new Set(events.map((e) => e.data.session))]
    .filter(ObjectId.isValid)
    .map((id) => ObjectId.createFromHexString(id));

  const terminalIdleMs = (await safetyLimit("SAFETY_TERMINAL_IDLE_MIN")) *
    60_000;

  const sessions = await streamSessionModel
    .find({ _id: { $in: ids } }, {
      projection: { server: 1, status: 1, lastReadAt: 1, lastInputAt: 1 },
    })
    .toArray();
  // Unread views close after SAFETY_STREAM_IDLE_SEC; a terminal also closes
  // when nobody has typed for SAFETY_TERMINAL_IDLE_MIN, even if its tab is open.
  const live = new Set(
    sessions
      .filter((s) =>
        s.server.equals(identity.server) && s.status === "open" &&
        now.getTime() - s.lastReadAt.getTime() < idleMs &&
        (!s.lastInputAt ||
          now.getTime() - s.lastInputAt.getTime() < terminalIdleMs)
      )
      .map((s) => s._id.toHexString()),
  );

  const accepted = events.filter((e) => live.has(e.data.session));
  // Keepalives (empty, from silent streams) only prove liveness; they are not stored.
  const stored = accepted.filter((e) =>
    e.data.data || e.data.done || e.data.error
  );
  if (stored.length) {
    await streamChunkModel.insertMany(
      stored.map((e) => ({
        session: ObjectId.createFromHexString(e.data.session),
        seq: e.data.seq,
        data: e.data.data,
        ...(e.data.done ? { done: true } : {}),
        ...(e.data.error ? { error: e.data.error } : {}),
        expiresAt: new Date(now.getTime() + CHUNK_TTL_MS),
      })),
      { ordered: false },
    ).catch((error) => {
      // Retried batches hit the unique (session, seq) index: already stored.
      if (error?.code !== 11000 && !error?.writeErrors) throw error;
    });
    // Browser reads held here; others hear it from their change stream.
    for (const id of new Set(stored.map((e) => e.data.session))) {
      sessionWakeups.wake(id);
    }
  }

  const finished = accepted.filter((e) => e.data.done).map((e) =>
    e.data.session
  );
  const stop = ids
    .map((id) => id.toHexString())
    .filter((id) => !live.has(id) || finished.includes(id));

  const idle = sessions
    .filter((s) => s.status === "open" && !live.has(s._id.toHexString()))
    .map((s) => s._id);
  if (idle.length || finished.length) {
    await streamSessionModel.bulkWrite([
      ...idle.map((_id) => ({
        updateOne: {
          filter: { _id, status: "open" as const },
          update: {
            $set: {
              status: "closed" as const,
              closedReason: "idle",
              expiresAt: closedExpiry(),
            },
          },
        },
      })),
      ...finished.map((id) => ({
        updateOne: {
          filter: {
            _id: ObjectId.createFromHexString(id),
            status: "open" as const,
          },
          update: {
            $set: {
              status: "closed" as const,
              closedReason: "done",
              expiresAt: closedExpiry(),
            },
          },
        },
      })),
    ], { ordered: false });
  }

  return { applied: accepted.length, close: stop };
};
