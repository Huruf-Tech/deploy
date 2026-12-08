import { assert, assertEquals } from "@std/assert";
import { ObjectId } from "mongodb";
import handler from "@/serve.base.ts";
import { mongodb } from "@/database.ts";
import { createState, SimAgent } from "@/tools/agent-sim/agent.ts";
import { joinAsPartition } from "./_partition.ts";
import { testSession } from "./_session.ts";

// Stop and start (PLAN §10): no replicas while stopped, nothing deleted.

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

Deno.test({
  name: "projects: stop and start without deleting",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const session = await testSession("stop");
    const { call, tenant, tenantId, user } = session;
    const d = mongodb.db();
    const agent = new SimAgent(await createState("stop-a"), {
      baseUrl: "http://localhost",
      tenant,
      send: (req) => Promise.resolve(handler(req)),
    });
    const poll = async () => {
      await sleep(110);
      return await agent.poll();
    };
    const replicas = () =>
      agent.spec!.workloads.find((w) => w.name === "web")?.releases.at(-1)
        ?.replicas;
    const setStopped = (stopped: boolean) =>
      call("PUT", `/projects/api/${web}/stopped`, { stopped });
    let server = "";
    let web = "";

    try {
      await t.step("a deployed project runs its replicas", async () => {
        server = (await joinAsPartition(agent, tenantId, user)).json.server;
        await poll();
        const created = await call("POST", "/projects/api", {
          name: "web",
          slug: "web",
          source: { type: "image", image: "nginx:1.27" },
          runtime: { port: 80, memReserveMb: 64 },
          servers: [server],
          replicasPerServer: 2,
        });
        assertEquals(created.status, 200, JSON.stringify(created.json));
        web = created.json._id;
        await call("POST", `/projects/api/${web}/deploy`, {});
        for (let i = 0; i < 8; i++) {
          await poll();
          const { json } = await call(
            "GET",
            `/projects/api/${web}/deployments`,
          );
          if (json[0]?.status === "healthy") break;
        }
        assertEquals(replicas(), 2);
      });

      await t.step(
        "stopped: no replicas, no containers, no deploys",
        async () => {
          assertEquals((await setStopped(true)).status, 200);
          await poll();
          assertEquals(replicas(), 0, "the workload stays, empty");
          const { json: project } = await call("GET", `/projects/api/${web}`);
          assert(project.stopped);
          assertEquals(project.replicasPerServer, 2, "its count is kept");
          assertEquals(project.containers, []);
          const { json: list } = await call("GET", "/projects/api");
          const listed = list.find((p: { _id: string }) => p._id === web);
          assert(listed.stopped);
          assertEquals(listed.serverNames.length, 1, "where it runs, by name");
          const deploy = await call("POST", `/projects/api/${web}/deploy`, {});
          assertEquals(deploy.status, 400);
          const restart = await call("POST", `/projects/api/${web}/restart`);
          assertEquals(restart.status, 400);
        },
      );

      await t.step("started: back to its replicas", async () => {
        assertEquals((await setStopped(false)).status, 200);
        await poll();
        assertEquals(replicas(), 2);
        const { json: project } = await call("GET", `/projects/api/${web}`);
        assertEquals(project.stopped, undefined);
        assertEquals(project.containers.length, 2);
      });

      await t.step("another workspace's project can't be stopped", async () => {
        const other = await call(
          "PUT",
          `/projects/api/${new ObjectId()}/stopped`,
          { stopped: true },
        );
        assertEquals(other.status, 404);
      });
    } finally {
      const serverIds = server ? [new ObjectId(server)] : [];
      await Promise.all([
        ...[
          "projects",
          "releases",
          "deployments",
          "variables",
          "servers",
          "serverLeases",
          "agentCommands",
          "networks",
        ].map((name) => d.collection(name).deleteMany({ tenant: tenantId })),
        d.collection("serverSpecs").deleteMany({ _id: { $in: serverIds } }),
        d.collection("agentEvents").deleteMany({ server: { $in: serverIds } }),
      ]);
      await session.cleanup();
    }
  },
});
