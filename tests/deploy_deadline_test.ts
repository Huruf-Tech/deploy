import { assertEquals, assertMatch } from "@std/assert";
import { ObjectId } from "mongodb";
import "@/serve.base.ts";
import { mongodb } from "@/database.ts";
import { settling, sweepShard } from "@/lib/agents/sweep.ts";
import { testSession } from "./_session.ts";

// A hung build fails at its deadline from the sweep, not only when someone
// opens its project.

Deno.test({
  name: "deploy: a build past its deadline fails without anyone looking",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async () => {
    const session = await testSession("deadline");
    const { tenantId, user } = session;
    const d = mongodb.db();
    const project = new ObjectId();
    const deployment = new ObjectId();
    try {
      await d.collection("projects").insertOne({
        _id: project,
        tenant: tenantId,
        name: "Hung",
        slug: "hung",
        kind: "app",
        source: { type: "image", image: "nginx" },
        runtime: { port: 80 },
        servers: [],
        placedOn: [],
        status: "deploying",
        createdBy: user,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await d.collection("deployments").insertOne({
        _id: deployment,
        tenant: tenantId,
        project,
        trigger: "push",
        strategy: "rolling",
        status: "building",
        active: true,
        servers: [],
        createdAt: new Date(Date.now() - 40 * 60_000),
        deadlineAt: new Date(Date.now() - 60_000),
      });

      await sweepShard(0);

      const after = await d.collection("deployments").findOne({
        _id: deployment,
      });
      assertEquals(after?.status, "failed");
      assertMatch(after?.errorSummary, /didn't finish in time/);
      assertEquals(
        (await d.collection("projects").findOne({ _id: project }))?.status,
        "failed",
        "never ran: the project shows it failed, not deploying",
      );
    } finally {
      await d.collection("deployments").deleteMany({ tenant: tenantId });
      await d.collection("projects").deleteMany({ tenant: tenantId });
      await session.cleanup();
    }
  },
});

// Right after a deploy, agents are still backing off: no "Server offline".
Deno.test({
  name: "sweep: a fresh control plane waits out the agents' backoff",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async () => {
    assertEquals(await settling(), true, "just started");
    assertEquals(await settling(Date.now() + 10 * 60_000), false, "settled");
  },
});
