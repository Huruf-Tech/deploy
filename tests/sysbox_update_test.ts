import { assertEquals } from "@std/assert";
// First: loads the server, whose bootstrap patches zod before schemas exist.
import { testSession } from "./_session.ts";
import { ObjectId } from "mongodb";
import { ingestEvents } from "@/lib/agents/poll.ts";
import { SYSBOX_RELEASE } from "@/lib/pool/sysboxUpdate.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";
import { serverLeaseModel } from "@/schemas/infrastructure/serverLease.ts";
import { agentCommandModel } from "@/schemas/infrastructure/agentCommand.ts";

// Sysbox updates, one machine at a time (PLAN §37.3, Phase 26b).

Deno.test({
  name: "sysbox: machines update one at a time; a failure stops the rest",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const owner = await testSession("sysbox-owner");
    const tenant = owner.tenantId;
    const ids: ObjectId[] = [];

    const machine = async (version = "0.7.1") => {
      const _id = new ObjectId();
      ids.push(_id);
      await serverModel.insertOne({
        _id,
        tenant,
        name: `machine-${ids.length}`,
        status: "active",
        provider: { kind: "machine" },
        identity: {
          signPublicKey: "x",
          boxPublicKey: "x",
          fingerprint: `sbx-${_id}`,
        },
        pool: { status: "ready", updatedAt: new Date(), sysbox: { version } },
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
    const update = (id: ObjectId) =>
      owner.call("POST", `/servers/api/${id}/updateSysbox`);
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

    try {
      const [a, b, c] = [await machine(), await machine(), await machine()];

      await t.step("the first starts at once, the next waits", async () => {
        assertEquals((await update(a)).status, 200);
        assertEquals((await update(b)).status, 200);
        assertEquals((await state(a)).update!.status, "updating");
        assertEquals((await state(b)).update!.status, "queued");
        const command = (await sent(a))!;
        assertEquals(command.payload, {
          version: `v${SYSBOX_RELEASE}`,
          rentals: false,
        });
        assertEquals(await sent(b), null, "one machine at a time");
        assertEquals((await update(a)).status, 400, "already updating");
      });

      await t.step("a success moves on to the next", async () => {
        await answer(a, {
          ok: true,
          result: { from: "0.7.1", to: SYSBOX_RELEASE, partitions: ["p1"] },
        });
        const done = await state(a);
        assertEquals(done.update!.status, "done");
        assertEquals(done.version, SYSBOX_RELEASE);
        assertEquals((await state(b)).update!.status, "updating");
        assert(await sent(b));
        assertEquals((await update(a)).status, 400, "already on the release");
      });

      await t.step("a failure stops the machines still waiting", async () => {
        assertEquals((await update(c)).status, 200);
        assertEquals((await state(c)).update!.status, "queued");
        await answer(b, {
          ok: false,
          error: "Sysbox v0.7.2 failed, so 0.7.1 was put back",
          result: { from: "0.7.1", to: SYSBOX_RELEASE, rolledBack: true },
        });
        const failed = await state(b);
        assertEquals(failed.update!.status, "failed");
        assertEquals(failed.update!.rolledBack, true);
        assertEquals(failed.version, "0.7.1");
        assertEquals((await state(c)).update!.status, "stopped");
        assertEquals(await sent(c), null);
      });

      await t.step(
        "an update with no answer for 30 minutes fails",
        async () => {
          assertEquals(
            (await update(c)).status,
            200,
            "a stopped one can go again",
          );
          assertEquals((await state(c)).update!.status, "updating");
          await serverModel.updateOne({ _id: c }, {
            $set: {
              "pool.sysbox.update.startedAt": new Date(
                Date.now() - 31 * 60_000,
              ),
            },
          });
          // The next request settles it, then queues it again.
          assertEquals((await update(c)).status, 200);
          assertEquals((await state(c)).update!.status, "updating");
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
        } finally {
          await other.cleanup();
        }
      });
    } finally {
      await serverModel.deleteMany({ _id: { $in: ids } });
      await serverLeaseModel.deleteMany({ _id: { $in: ids } });
      await agentCommandModel.deleteMany({ server: { $in: ids } });
      await owner.cleanup();
    }
  },
});

function assert(value: unknown, message = "expected a value"): asserts value {
  if (!value) throw new Error(message);
}
