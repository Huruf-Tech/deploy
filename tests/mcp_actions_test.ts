import { assert, assertEquals, assertMatch } from "@std/assert";
import { ObjectId } from "mongodb";
import "@/serve.base.ts";
import { mongodb } from "@/database.ts";
import { testSession } from "./_session.ts";

// MCP tools that change things (PLAN §34.4, Phases 23c and 23d): tiers by
// scope, variables written but secrets never read back, deletes only with
// the person's confirmation token, and every change in the audit log.

Deno.test({
  name: "mcp: operate and manage tools, confirmation for deletes",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const owner = await testSession("mcp-actions");
    const db = mongodb.db();
    const tenant = owner.tenantId;
    const project = new ObjectId();
    const now = new Date();

    const keyWith = async (scopes: string[]) => {
      const secret = `mcp-${crypto.randomUUID()}`;
      const made = await owner.call("POST", "/apiKeys/api", {
        name: scopes.join(" "),
        secret,
        scopes,
        resourceGrant: { [owner.tenant]: scopes },
      });
      assertEquals(made.status, 200, JSON.stringify(made.json));
      return secret;
    };
    const rpc = (key: string, method: string, params: unknown = {}) =>
      owner.call("POST", "/mcp", { jsonrpc: "2.0", id: 1, method, params }, {
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
        "x-tenant-id": "",
        "x-api-key": key,
        cookie: "",
      });
    const call = async (key: string, name: string, args: object) => {
      const res = await rpc(key, "tools/call", { name, arguments: args });
      assertEquals(res.status, 200, JSON.stringify(res.json));
      const r = res.json.result;
      return {
        error: !!r?.isError,
        text: r?.content?.[0]?.text ?? JSON.stringify(res.json.error),
        json: (() => {
          try {
            return JSON.parse(r?.content?.[0]?.text);
          } catch {
            return undefined;
          }
        })(),
      };
    };

    try {
      await db.collection("projects").insertOne({
        _id: project,
        tenant,
        name: "mcp-act",
        slug: "mcp-act",
        kind: "app",
        source: { type: "image", image: "nginx" },
        build: {
          mode: "dockerfile",
          rootDir: "",
          dockerfilePath: "",
          composePath: "",
        },
        runtime: { port: 80 },
        servers: [],
        placedOn: [],
        replicasPerServer: 1,
        volumes: [],
        deployStrategy: "rolling",
        status: "running",
        createdBy: owner.user,
        createdAt: now,
        updatedAt: now,
      });

      let all = "";
      await t.step("each scope lists its own tools", async () => {
        const read = await keyWith(["mcp.read"]);
        const names = async (key: string) =>
          (await rpc(key, "tools/list")).json.result.tools.map((
            x: { name: string },
          ) => x.name) as string[];
        const r = await names(read);
        assert(!r.includes("stop_project") && !r.includes("set_variable"));
        all = await keyWith(["mcp.read", "mcp.operate", "mcp.manage"]);
        const a = await names(all);
        for (
          const name of [
            "deploy_project",
            "stop_project",
            "create_project",
            "set_variable",
            "delete_project",
          ]
        ) assert(a.includes(name), name);
        const listed = (await rpc(all, "tools/list")).json.result.tools;
        const del = listed.find((x: { name: string }) =>
          x.name === "delete_project"
        );
        assertEquals(del.annotations.destructiveHint, true);
        const create = listed.find((x: { name: string }) =>
          x.name === "create_project"
        );
        assert(create.inputSchema.properties.source, "the route's own schema");
      });

      await t.step("a read-only key can't change anything", async () => {
        const read = await keyWith(["mcp.read"]);
        const res = await rpc(read, "tools/call", {
          name: "stop_project",
          arguments: { project: String(project) },
        });
        // Not offered to it at all.
        assert(res.json.error || res.json.result?.isError);
      });

      await t.step("stop and start", async () => {
        const stopped = await call(all, "stop_project", {
          project: String(project),
        });
        assert(!stopped.error, stopped.text);
        assertEquals(
          (await db.collection("projects").findOne({ _id: project }))!.stopped,
          true,
        );
        const started = await call(all, "start_project", {
          project: String(project),
        });
        assert(!started.error, started.text);
      });

      await t.step(
        "variables: set, change, and secrets stay hidden",
        async () => {
          const made = await call(all, "set_variable", {
            project: String(project),
            key: "API_TOKEN",
            value: "tok-secret-123",
            secret: true,
          });
          assert(!made.error, made.text);
          assertEquals(made.json.created, true);
          const changed = await call(all, "set_variable", {
            project: String(project),
            key: "API_TOKEN",
            value: "tok-secret-456",
          });
          assertEquals(changed.json.updated, true);
          const listed = await call(all, "list_variables", {
            project: String(project),
          });
          assert(!listed.text.includes("tok-secret"), listed.text);
          assertMatch(listed.text, /\(secret\)/);
        },
      );

      await t.step(
        "internal addresses and alert rules",
        async () => {
          const got = await call(all, "get_project", {
            project: String(project),
          });
          assertEquals(got.json.internal.address, "mcp-act.internal:80");
          assertMatch(got.json.internal.howTo, /\$\{\{mcp-act\.KEY\}\}/);

          const made = await call(all, "create_alert_rule", {
            name: "Busy",
            target: { kind: "project", ref: String(project) },
            metric: "cpu",
            threshold: 85,
            channels: [{ type: "email", target: owner.email }],
          });
          assert(!made.error, made.text);
          const rule = made.json._id;

          // Only what's given changes: muted, the rest kept.
          const muted = await call(all, "update_alert_rule", {
            rule,
            enabled: false,
          });
          assert(!muted.error, muted.text);
          const [listed] = (await call(all, "list_alert_rules", {})).json;
          assertEquals(
            [listed.enabled, listed.threshold, listed.name, listed.channels],
            [false, 85, "Busy", [{ type: "email", target: owner.email }]],
          );

          const first = await call(all, "delete_alert_rule", { rule });
          assertEquals(first.json.wouldDelete.rule, "Busy");
          assertEquals(
            await db.collection("alertRules").countDocuments({ tenant }),
            1,
            "nothing deleted yet",
          );
          const done = await call(all, "delete_alert_rule", {
            rule,
            confirm: first.json.confirm,
          });
          assert(!done.error, done.text);
          assertEquals(
            await db.collection("alertRules").countDocuments({ tenant }),
            0,
          );
        },
      );

      await t.step("a status widget for the app it's working on", async () => {
        const made = await call(all, "create_status_widget", {
          project: String(project),
          shows: ["status", "uptime"],
        });
        assert(!made.error, made.text);
        assertMatch(made.json.embed, /^<iframe src=".+\/status\/embed\//);
        const [listed] = (await call(all, "list_status_widgets", {
          project: String(project),
        })).json;
        assertEquals(listed.shows, ["status", "uptime"]);
        const [up] = (await call(all, "get_uptime", {})).json;
        assertEquals([up.name, up.status, up.days], [
          "mcp-act",
          "up",
          undefined,
        ]);
      });

      await t.step("deleting needs the person's yes", async () => {
        const first = await call(all, "delete_variable", {
          project: String(project),
          key: "API_TOKEN",
        });
        assertEquals(first.json.confirmationRequired, true);
        assertEquals(first.json.wouldDelete.variable, "API_TOKEN");
        assertEquals(
          await db.collection("variables").countDocuments({
            project,
            key: "API_TOKEN",
          }),
          1,
          "nothing deleted yet",
        );
        const wrong = await call(all, "delete_variable", {
          project: String(project),
          key: "API_TOKEN",
          confirm: "nope",
        });
        assert(wrong.error);
        const done = await call(all, "delete_variable", {
          project: String(project),
          key: "API_TOKEN",
          confirm: first.json.confirm,
        });
        assert(!done.error, done.text);
        assertEquals(
          await db.collection("variables").countDocuments({
            project,
            key: "API_TOKEN",
          }),
          0,
        );

        // A token is bound to its target: it can't delete the project.
        const misuse = await call(all, "delete_project", {
          project: String(project),
          confirm: first.json.confirm,
        });
        assert(misuse.error);
        assert(await db.collection("projects").findOne({ _id: project }));

        const preview = await call(all, "delete_project", {
          project: String(project),
        });
        assertEquals(preview.json.wouldDelete.project, "mcp-act");
        const gone = await call(all, "delete_project", {
          project: String(project),
          confirm: preview.json.confirm,
        });
        assert(!gone.error, gone.text);
        assertEquals(
          await db.collection("projects").countDocuments({ _id: project }),
          0,
        );
      });

      await t.step(
        "changes are in the audit log, as the assistant's",
        async () => {
          await new Promise((r) => setTimeout(r, 150));
          // Stop and start call the same route; each carries its own tool.
          const tools = (await db.collection("auditEvents").find({
            tenant,
            action: "projects.setStoppedProject",
          }).toArray()).map((e) => `${e.via.kind}:${e.via.tool}`).sort();
          assertEquals(tools, ["mcp:start_project", "mcp:stop_project"]);
          const deleted = await db.collection("auditEvents").findOne({
            tenant,
            action: "projects.del",
          });
          assertEquals(deleted?.via.tool, "delete_project");
        },
      );
    } finally {
      await Promise.all([
        db.collection("projects").deleteMany({ tenant }),
        db.collection("variables").deleteMany({ tenant }),
        db.collection("alertRules").deleteMany({ tenant }),
        db.collection("statusWidgets").deleteMany({ tenant }),
        db.collection("auditEvents").deleteMany({ tenant }),
        db.collection("apiKeys").deleteMany({ createdBy: owner.user }),
      ]);
      await owner.cleanup();
    }
  },
});
