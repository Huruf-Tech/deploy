import { assert, assertEquals, assertMatch } from "@std/assert";
import { ObjectId } from "mongodb";
import handler from "@/serve.base.ts";
import { mongodb } from "@/database.ts";
import { reachProbe } from "@/lib/domains/reach.ts";
import {
  checkPublicDue,
  onServersChanged,
} from "@/lib/monitoring/projectHealth.ts";
import { createState, SimAgent } from "@/tools/agent-sim/agent.ts";
import { joinAsPartition } from "./_partition.ts";
import { testSession } from "./_session.ts";

// Monitoring by default and project health (PLAN §39.4, Phase 28b).

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

Deno.test({
  name: "project health: default rules, replica and public checks, outages",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const session = await testSession("health");
    const { tenant, tenantId, user, email } = session;
    const d = mongodb.db();
    const agent = new SimAgent(await createState("health-a"), {
      baseUrl: "http://localhost",
      tenant,
      send: (req) => Promise.resolve(handler(req)),
    });
    const poll = async () => {
      await sleep(110);
      return await agent.poll();
    };
    const project = new ObjectId();
    let server = new ObjectId();
    let seq = 0;
    const health = (ok: boolean, detail?: string) =>
      agent.sendEvents([{
        id: `wh-${++seq}`,
        type: "workload.health" as const,
        data: {
          project: String(project),
          workload: "shop",
          ok,
          ...(detail ? { detail } : {}),
          at: Date.now(),
        },
      }]);
    const doc = () => d.collection("projects").findOne({ _id: project });
    const outages = () =>
      d.collection("projectOutages").find({ project }).sort({ from: 1 })
        .toArray();
    const openAlerts = () =>
      d.collection("alertEvents").find({
        project,
        metric: "projectDown",
        open: true,
      }).toArray();
    const realFetch = reachProbe.fetch;

    try {
      await t.step("a server joins: checks on, default rules", async () => {
        server = new ObjectId(
          (await joinAsPartition(agent, tenantId, user)).json.server,
        );
        // Its spec, as a deploy would build it.
        const { refreshSpecs } = await import("@/lib/deploy/specs.ts");
        await refreshSpecs([server]);
        await poll();
        assertEquals(agent.spec?.healthChecks, true);
        const rules = await d.collection("alertRules").find({
          tenant: tenantId,
          builtIn: true,
        }).toArray();
        assertEquals(rules.map((r) => r.metric).sort(), [
          "agentOffline",
          "cpu",
          "deployFailed",
          "disk",
          "memory",
          "projectDown",
        ]);
        assert(rules.every((r) => r.channels[0].target === email));
        assert(rules.every((r) => !r.target.ref), "every server and project");
        // Defaults don't use the plan's rule limit.
        const extra = await session.call("POST", "/alertRules/api", {
          name: "Mine",
          target: { kind: "server" },
          metric: "cpu",
          channels: [{ type: "email", target: email }],
        });
        assertEquals(extra.status, 200, JSON.stringify(extra.json));
      });

      await t.step("deleted defaults aren't made again", async () => {
        await d.collection("alertRules").deleteOne({
          tenant: tenantId,
          metric: "disk",
          builtIn: true,
        });
        await d.collection("servers").updateOne({ _id: server }, {
          $set: { name: "renamed" },
        });
        const { refreshSpecs } = await import("@/lib/deploy/specs.ts");
        await refreshSpecs([server]);
        assertEquals(
          await d.collection("alertRules").countDocuments({
            tenant: tenantId,
            metric: "disk",
            builtIn: true,
          }),
          0,
        );
      });

      await t.step("replicas down: an outage and an alert", async () => {
        const now = new Date();
        await d.collection("projects").insertOne({
          _id: project,
          tenant: tenantId,
          name: "shop",
          slug: "shop",
          kind: "app",
          source: { type: "image", image: "nginx" },
          build: {
            mode: "dockerfile",
            rootDir: "",
            dockerfilePath: "",
            composePath: "",
          },
          runtime: { port: 80 },
          servers: [server],
          placedOn: [server],
          replicasPerServer: 1,
          volumes: [],
          deployStrategy: "rolling",
          status: "running",
          createdBy: user,
          createdAt: now,
          updatedAt: now,
        });
        await health(true);
        assertEquals((await doc())!.health.down, undefined);

        await health(false, "GET / returned 502");
        const down = (await doc())!.health.down;
        assertEquals(down.cause, "replicas");
        assertMatch(down.detail, /shop: GET \/ returned 502/);
        const [outage] = await outages();
        assertEquals([outage.cause, outage.to], ["replicas", undefined]);
        const [alert] = await openAlerts();
        assert(alert.firedAt > new Date(), "the notice waits out a minute");

        // An agent that restarted sends the same state again: nothing new.
        await health(false, "GET / returned 502");
        assertEquals((await outages()).length, 1);

        await health(true);
        assertEquals((await doc())!.health.down, undefined);
        assert((await outages())[0].to, "closed");
        assertEquals((await openAlerts()).length, 0);
      });

      await t.step("the server offline: down until it's back", async () => {
        await d.collection("serverLeases").updateOne({ _id: server }, {
          $set: { aliveUntil: new Date(Date.now() - 60_000) },
        });
        await onServersChanged([server]);
        assertEquals((await doc())!.health.down.cause, "offline");
        await d.collection("serverLeases").updateOne({ _id: server }, {
          $set: { aliveUntil: new Date(Date.now() + 60_000) },
        });
        await onServersChanged([server]);
        assertEquals((await doc())!.health.down, undefined);
        assertEquals((await outages()).length, 2);
      });

      await t.step("public check: down on the second failure", async () => {
        const domain = new ObjectId();
        await d.collection("domains").insertOne({
          _id: domain,
          tenant: tenantId,
          project,
          hostname: "shop.example.com",
          token: "t",
          status: "active",
          createdBy: user,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        let status = 502;
        const urls: string[] = [];
        reachProbe.fetch = (url) => {
          urls.push(url);
          return Promise.resolve(new Response("", { status }));
        };
        const later = (minutes: number) =>
          new Date(Date.now() + minutes * 60_000);

        await checkPublicDue(later(1));
        assertEquals(urls, ["https://shop.example.com/"]);
        assertEquals((await doc())!.health.down, undefined, "a blip");
        // Not due again within the minute.
        await checkPublicDue(later(1));
        assertEquals(urls.length, 1);

        await checkPublicDue(later(3));
        const down = (await doc())!.health.down;
        assertEquals(down.cause, "public");
        assertMatch(down.detail, /shop.example.com: HTTP 502/);

        status = 401; // a login in front of it answers
        await checkPublicDue(later(5));
        assertEquals((await doc())!.health.down, undefined);
        const checked = await d.collection("domains").findOne({ _id: domain });
        assertEquals(checked!.uptime.ok, true);
        assert(typeof checked!.uptime.ms === "number");
      });

      await t.step("an hour's usage is kept per server", async () => {
        const hour = Math.floor(Date.now() / 3_600_000) - 1;
        await agent.sendEvents([{
          id: `uh-${hour}`,
          type: "usage.hour" as const,
          data: {
            hour,
            workloads: [
              {
                project: String(project),
                workload: "shop",
                cpu: 0.25,
                mem: 100,
              },
              {
                project: String(new ObjectId()), // not this workspace's
                workload: "x",
                cpu: 1,
                mem: 1,
              },
            ],
            volumes: { [String(project)]: 5_000 },
          },
        }]);
        const rows = await d.collection("projectUsage").find({
          tenant: tenantId,
        }).toArray();
        assertEquals(
          rows.map((r) => [String(r.project), r.cpu, r.mem, r.disk]),
          [[String(project), 0.25, 100, 5_000]],
        );
      });
    } finally {
      reachProbe.fetch = realFetch;
      await Promise.all([
        ...[
          "projects",
          "domains",
          "servers",
          "serverLeases",
          "alertRules",
          "alertEvents",
          "projectOutages",
          "projectUsage",
          "agentCommands",
          "networks",
        ].map((name) => d.collection(name).deleteMany({ tenant: tenantId })),
        d.collection("alertDefaults").deleteOne({ _id: tenantId }),
        d.collection("serverSpecs").deleteMany({ _id: server }),
      ]);
      await session.cleanup();
    }
  },
});
