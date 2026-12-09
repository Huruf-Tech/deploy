import { assertEquals } from "@std/assert";
// First: loads the server, whose bootstrap patches zod before schemas exist.
import { testSession } from "./_session.ts";
import { ObjectId } from "mongodb";
import { ingestEvents } from "@/lib/agents/poll.ts";
import { autoUpdateSysbox, inWindow } from "@/lib/pool/sysboxUpdate.ts";
import { sysboxReleaseModel, targets } from "@/lib/pool/sysboxReleases.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";
import { serverLeaseModel } from "@/schemas/infrastructure/serverLease.ts";
import { agentCommandModel } from "@/schemas/infrastructure/agentCommand.ts";

// Sysbox updates, one machine at a time (PLAN §37.3, Phase 26b), and the
// scheduled check (§37.4, Phase 26c).

const DAY = 24 * 3_600_000;

/** The release list as if just read from GitHub: no network in tests. */
const releases = (list: { version: string; publishedAt: Date }[]) =>
  sysboxReleaseModel.updateOne({ _id: "nestybox" }, {
    $set: { releases: list, checkedAt: new Date() },
  }, { upsert: true });

function assert(value: unknown, message = "expected a value"): asserts value {
  if (!value) throw new Error(message);
}

/** Machines of one workspace, and how to drive their updates. */
async function workspace(name: string) {
  const owner = await testSession(name);
  const tenant = owner.tenantId;
  const ids: ObjectId[] = [];
  const now = new Date();
  // Their window is open now (an hour from a minute ago, UTC).
  const window = {
    day: now.getUTCDay(),
    minute: Math.max(0, now.getUTCHours() * 60 + now.getUTCMinutes() - 1),
    timezone: "UTC",
  };
  const machine = async (version = "0.7.1") => {
    const _id = new ObjectId();
    ids.push(_id);
    await serverModel.insertOne({
      _id,
      tenant,
      name: `${name}-${ids.length}`,
      status: "active",
      provider: { kind: "machine" },
      identity: {
        signPublicKey: "x",
        boxPublicKey: "x",
        fingerprint: `sbx-${_id}`,
      },
      pool: {
        status: "ready",
        updatedAt: new Date(),
        sysbox: { version, window },
      },
      // deno-lint-ignore no-explicit-any
    } as any);
    await serverLeaseModel.insertOne({
      _id,
      tenant,
      status: "active",
      aliveUntil: new Date(),
      offline: false,
      shard: 0,
      desiredVersion: 0,
      commandSeq: 0,
      deliveredSeq: 0,
    });
    return _id;
  };
  const state = async (id: ObjectId) =>
    (await serverModel.findOne({ _id: id }))!.pool!.sysbox!;
  const sent = (id: ObjectId) =>
    agentCommandModel.findOne({ server: id, type: "sysbox.update" });
  const answer = async (
    id: ObjectId,
    data: { ok: boolean; result?: Record<string, unknown>; error?: string },
  ) => {
    const command = (await sent(id))!;
    await ingestEvents({ server: id, tenant } as never, [{
      id: `result-${command.seq}`,
      type: "command.result",
      data: { seq: command.seq, ...data },
    }]);
  };
  const cleanup = async () => {
    await serverModel.deleteMany({ _id: { $in: ids } });
    await serverLeaseModel.deleteMany({ _id: { $in: ids } });
    await agentCommandModel.deleteMany({ server: { $in: ids } });
    await owner.cleanup();
  };
  return { owner, machine, state, sent, answer, cleanup };
}

Deno.test("sysbox: patch releases a week old install on their own, minors wait", () => {
  const now = new Date("2026-12-20T03:10:00Z"); // a Sunday
  const list = [
    { version: "0.8.0", publishedAt: new Date(now.getTime() - 30 * DAY) },
    { version: "0.7.4", publishedAt: new Date(now.getTime() - 2 * DAY) },
    { version: "0.7.3", publishedAt: new Date(now.getTime() - 8 * DAY) },
    { version: "0.7.2", publishedAt: new Date(now.getTime() - 40 * DAY) },
  ];
  assertEquals(targets(list, "0.7.2", now), { latest: "0.8.0", auto: "0.7.3" });
  assertEquals(targets(list, "0.7.3", now), { latest: "0.8.0" });
  assertEquals(targets(list, "0.8.0", now), { latest: undefined });

  assertEquals(inWindow(undefined, now), true, "Sunday 03:00 UTC, an hour");
  assertEquals(inWindow(undefined, new Date("2026-12-20T04:10:00Z")), false);
  assertEquals(
    inWindow(
      { day: 6, minute: 1_410, timezone: "UTC" },
      new Date("2026-12-20T00:10:00Z"),
    ),
    true,
    "a window past midnight runs into the next day",
  );
  assertEquals(
    inWindow({ day: 0, minute: 180, timezone: "Asia/Karachi" }, now),
    false,
    "03:10 UTC is 08:10 in Karachi",
  );
});

Deno.test({
  name: "sysbox: machines update one at a time; a failure stops the rest",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const saved = await sysboxReleaseModel.findOne({ _id: "nestybox" });
    await releases([]); // only the release we tested: 0.7.2
    const w = await workspace("sysbox-owner");
    const update = (id: ObjectId) =>
      w.owner.call("POST", `/servers/api/${id}/updateSysbox`);

    try {
      const [a, b, c] = [
        await w.machine(),
        await w.machine(),
        await w.machine(),
      ];

      await t.step("the first starts at once, the next waits", async () => {
        assertEquals((await update(a)).status, 200);
        assertEquals((await update(b)).status, 200);
        assertEquals((await w.state(a)).update!.status, "updating");
        assertEquals((await w.state(b)).update!.status, "queued");
        assertEquals((await w.sent(a))!.payload, {
          version: "v0.7.2",
          rentals: false,
        });
        assertEquals(await w.sent(b), null, "one machine at a time");
        assertEquals((await update(a)).status, 400, "already updating");
      });

      await t.step("a success moves on to the next", async () => {
        await w.answer(a, {
          ok: true,
          result: { from: "0.7.1", to: "0.7.2", partitions: ["p1"] },
        });
        const done = await w.state(a);
        assertEquals(done.update!.status, "done");
        assertEquals(done.version, "0.7.2");
        assertEquals((await w.state(b)).update!.status, "updating");
        assert(await w.sent(b));
        assertEquals((await update(a)).status, 400, "already on the release");
      });

      await t.step("a failure stops the machines still waiting", async () => {
        assertEquals((await update(c)).status, 200);
        assertEquals((await w.state(c)).update!.status, "queued");
        await w.answer(b, {
          ok: false,
          error: "Sysbox v0.7.2 failed, so 0.7.1 was put back",
          result: { from: "0.7.1", to: "0.7.2", rolledBack: true },
        });
        const failed = await w.state(b);
        assertEquals(failed.update!.status, "failed");
        assertEquals(failed.update!.rolledBack, true);
        assertEquals(failed.version, "0.7.1");
        assertEquals((await w.state(c)).update!.status, "stopped");
        assertEquals(await w.sent(c), null);
      });

      await t.step(
        "an update with no answer for 30 minutes fails",
        async () => {
          assertEquals(
            (await update(c)).status,
            200,
            "a stopped one can go again",
          );
          assertEquals((await w.state(c)).update!.status, "updating");
          await serverModel.updateOne({ _id: c }, {
            $set: {
              "pool.sysbox.update.startedAt": new Date(
                Date.now() - 31 * 60_000,
              ),
            },
          });
          // The next request settles it, then queues it again.
          assertEquals((await update(c)).status, 200);
          assertEquals((await w.state(c)).update!.status, "updating");
        },
      );

      await t.step("members can't", async () => {
        const other = await testSession("sysbox-other");
        try {
          const res = await other.call(
            "POST",
            `/servers/api/${a}/updateSysbox`,
          );
          assert(res.status >= 400, String(res.status));
          const window = await other.call(
            "PATCH",
            `/servers/api/${a}/sysboxWindow`,
            { day: 1, minute: 60, timezone: "UTC" },
          );
          assert(window.status >= 400, String(window.status));
        } finally {
          await other.cleanup();
        }
      });

      await t.step("the owner sets a machine's window", async () => {
        const bad = await w.owner.call(
          "PATCH",
          `/servers/api/${a}/sysboxWindow`,
          {
            day: 1,
            minute: 60,
            timezone: "Mars/Olympus",
          },
        );
        assertEquals(bad.status, 400);
        const ok = await w.owner.call(
          "PATCH",
          `/servers/api/${a}/sysboxWindow`,
          {
            day: 3,
            minute: 120,
            timezone: "Asia/Karachi",
          },
        );
        assertEquals(ok.status, 200);
        assertEquals((await w.state(a)).window, {
          day: 3,
          minute: 120,
          timezone: "Asia/Karachi",
        });
      });
    } finally {
      await w.cleanup();
      if (saved) {
        await sysboxReleaseModel.replaceOne({ _id: "nestybox" }, saved);
      } else await sysboxReleaseModel.deleteOne({ _id: "nestybox" });
    }
  },
});

Deno.test({
  name:
    "sysbox: the scheduled check updates one machine first, the rest a day later",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const saved = await sysboxReleaseModel.findOne({ _id: "nestybox" });
    const now = Date.now();
    await releases([
      { version: "0.8.0", publishedAt: new Date(now - 30 * DAY) },
      { version: "0.7.3", publishedAt: new Date(now - 8 * DAY) },
    ]);
    const w = await workspace("sysbox-auto");

    try {
      const [d, e] = [await w.machine("0.7.2"), await w.machine("0.7.2")];

      await t.step("a week-old patch: one machine goes first", async () => {
        await autoUpdateSysbox();
        const first = await w.state(d);
        assertEquals(first.update!.status, "updating");
        assertEquals(
          first.update!.to,
          "0.7.3",
          "the patch, never the new minor",
        );
        assertEquals(first.update!.auto, true);
        assertEquals((await w.sent(d))!.payload, {
          version: "v0.7.3",
          rentals: false,
        });
        assertEquals((await w.state(e)).update, undefined, "the rest wait");
      });

      await t.step("the rest wait a day after it succeeded", async () => {
        await w.answer(d, { ok: true, result: { from: "0.7.2", to: "0.7.3" } });
        assertEquals((await w.state(d)).version, "0.7.3");
        await autoUpdateSysbox();
        assertEquals(
          (await w.state(e)).update,
          undefined,
          "not proven a day yet",
        );
        await serverModel.updateOne({ _id: d }, {
          $set: {
            "pool.sysbox.update.finishedAt": new Date(now - 25 * 3_600_000),
          },
        });
        await autoUpdateSysbox();
        assertEquals((await w.state(e)).update!.status, "updating");
      });

      await t.step(
        "a release that failed on a machine isn't retried",
        async () => {
          await w.answer(e, {
            ok: false,
            error: "it didn't start",
            result: { from: "0.7.2", to: "0.7.3", rolledBack: true },
          });
          await autoUpdateSysbox();
          assertEquals((await w.state(e)).update!.status, "failed");
        },
      );
    } finally {
      await w.cleanup();
      if (saved) {
        await sysboxReleaseModel.replaceOne({ _id: "nestybox" }, saved);
      } else await sysboxReleaseModel.deleteOne({ _id: "nestybox" });
    }
  },
});
