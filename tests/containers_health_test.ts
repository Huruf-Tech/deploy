import { assert, assertEquals, assertRejects } from "@std/assert";
// First: loads the server, whose bootstrap patches zod before schemas exist.
import { testSession } from "./_session.ts";
import { ObjectId } from "mongodb";
import { onContainersHealth } from "@/lib/monitoring/alerts.ts";
import { createRule } from "@/lib/monitoring/rules.ts";
import { deploy } from "@/lib/deploy/deployments.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";
import { projectModel } from "@/schemas/applications/project.ts";
import { alertEventModel, alertRuleModel } from "@/schemas/monitoring/alert.ts";

// The container check on the control plane (PLAN §36.3, Phase 25b).

Deno.test({
  name: "containers: a broken server is recorded, alerts, and takes no deploys",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const session = await testSession("containers");
    const tenant = session.tenantId;
    const server = new ObjectId();
    const project = new ObjectId();
    await serverModel.insertOne({
      _id: server,
      tenant,
      name: "broken-1",
      status: "active",
      identity: {
        signPublicKey: "x",
        boxPublicKey: "x",
        fingerprint: `ch-${server}`,
      },
      // deno-lint-ignore no-explicit-any
    } as any);
    await projectModel.insertOne({
      _id: project,
      tenant,
      name: "app",
      servers: [server],
      // deno-lint-ignore no-explicit-any
    } as any);
    const health = async () =>
      (await serverModel.findOne({ _id: server }))!.health?.containers;
    const open = () =>
      alertEventModel.countDocuments({
        server,
        metric: "containersBroken",
        open: true,
      });
    const error =
      "failed to mount /tmp/containerd-mount: function not implemented";

    try {
      await t.step("a report is recorded on the server", async () => {
        await onContainersHealth(server, {
          ok: true,
          at: new Date().toISOString(),
        });
        assertEquals((await health())!.ok, true);
      });

      await t.step(
        "broken: its rule fires after one check's grace",
        async () => {
          await createRule(tenant, session.user, {
            name: "containers",
            target: { kind: "server" },
            metric: "containersBroken",
            channels: [],
            enabled: true,
          });
          await onContainersHealth(server, {
            ok: false,
            error,
            at: new Date().toISOString(),
          });
          const h = (await health())!;
          assertEquals(h.ok, false);
          assertEquals(h.error, error);
          const event = await alertEventModel.findOne({
            server,
            metric: "containersBroken",
            open: true,
          });
          assert(event, "an episode opens");
          assert(
            event.delivery.nextAttemptAt.getTime() > Date.now() + 640_000,
            "its notice waits past the next check (10 min + 30 s)",
          );
          // The same result again changes nothing.
          await onContainersHealth(server, {
            ok: false,
            error,
            at: new Date().toISOString(),
          });
          assertEquals(await open(), 1);
        },
      );

      await t.step("a deploy to it is refused, naming it", async () => {
        const refused = await assertRejects(() =>
          deploy({ tenant, project, trigger: "manual" })
        ) as Response;
        assertEquals(refused.status, 400);
        assert(
          (await refused.text()).includes("broken-1 can't start containers"),
        );
      });

      await t.step("fixed: the episode resolves", async () => {
        await onContainersHealth(server, {
          ok: true,
          at: new Date().toISOString(),
        });
        assertEquals((await health())!.ok, true);
        assertEquals(await open(), 0);
      });
    } finally {
      await alertEventModel.deleteMany({ server });
      await alertRuleModel.deleteMany({ tenant });
      await projectModel.deleteOne({ _id: project });
      await serverModel.deleteOne({ _id: server });
      await session.cleanup();
    }
  },
});
