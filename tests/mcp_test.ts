import { assert, assertEquals, assertMatch } from "@std/assert";
import { ObjectId } from "mongodb";
import "@/serve.base.ts";
import { mongodb } from "@/database.ts";
import { testSession } from "./_session.ts";
import { maskSecrets } from "@/lib/mcp/debug.ts";
import { Mailer } from "@/plugins/Huruf-Tech/thunder-core/lib/mailer.ts";

// The MCP server (PLAN §34, Phase 23a): discovery, who may connect, the read
// tools, a member's narrower view, and one audit entry per tool call.

type TSession = Awaited<ReturnType<typeof testSession>>;

Deno.test("mcp: secret values are masked in what tools return", () => {
  const secrets = [
    { key: "DATABASE_URL", value: "postgres://app:hunter22@db/app" },
    { key: "DB_PASSWORD", value: "hunter22" },
  ];
  assertEquals(
    maskSecrets(
      "connecting to postgres://app:hunter22@db/app as hunter22",
      secrets,
    ),
    "connecting to [secret DATABASE_URL] as [secret DB_PASSWORD]",
  );
});

Deno.test({
  name: "mcp: sign-in, read tools, a member's view, the audit log",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const owner = await testSession("mcp-owner");
    const plain = await testSession("mcp-member");
    const db = mongodb.db();
    const tenant = owner.tenantId;
    const keys: string[] = [];
    const mails: { to?: string; subject?: string }[] = [];
    Mailer.onSendMail = (mail) => void mails.push(mail);

    const rpc = async (
      who: TSession,
      key: string | null,
      method: string,
      params: unknown = {},
      extra: Record<string, string> = {},
    ) =>
      await who.call("POST", "/mcp", {
        jsonrpc: "2.0",
        id: 1,
        method,
        params,
      }, {
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
        "x-tenant-id": "",
        ...(key ? { "x-api-key": key, cookie: "" } : {}),
        ...extra,
      });
    const makeKey = async (
      who: TSession,
      scopes: string[],
      grantTenant = tenant,
    ) => {
      const secret = `mcp-${crypto.randomUUID()}`;
      const made = await who.call("POST", "/apiKeys/api", {
        name: `mcp ${scopes.join(" ")}`,
        secret,
        scopes,
        resourceGrant: { [String(grantTenant)]: scopes },
      }, { "x-tenant-id": owner.tenant });
      assertEquals(made.status, 200, JSON.stringify(made.json));
      keys.push(secret);
      return secret;
    };
    const tool = (
      res: {
        json: { result?: { content?: { text: string }[]; isError?: boolean } };
      },
    ) => ({
      error: !!res.json.result?.isError,
      text: res.json.result?.content?.[0]?.text ?? "",
    });

    const [shown, hidden] = [new ObjectId(), new ObjectId()];
    const now = new Date();
    const project = (_id: ObjectId, slug: string) => ({
      _id,
      tenant,
      name: slug,
      slug,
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

    try {
      await db.collection("projects").insertMany([
        project(shown, "mcp-shop"),
        project(hidden, "mcp-secret-app"),
      ]);

      await t.step("discovery: a 401 that points to sign-in", async () => {
        const res = await rpc(owner, null, "tools/list", {}, { cookie: "" });
        assertEquals(res.status, 401);
        assertMatch(
          res.headers.get("www-authenticate") ?? "",
          /resource_metadata=".*\/\.well-known\/oauth-protected-resource\/mcp"/,
        );
        const meta = await owner.call(
          "GET",
          "/.well-known/oauth-protected-resource/mcp",
        );
        assertEquals(meta.status, 200);
        assertMatch(meta.json.resource, /\/mcp$/);
        for (const scope of ["mcp.read", "mcp.manage", "mcp.shell"]) {
          assert(meta.json.scopes_supported.includes(scope), scope);
        }
      });

      await t.step("the dashboard's cookie isn't accepted", async () => {
        const res = await rpc(owner, null, "tools/list");
        assertEquals(res.status, 403);
      });

      await t.step("a key without mcp scopes is refused", async () => {
        const key = await makeKey(owner, ["variableApi"]);
        const res = await rpc(owner, key, "tools/list");
        // Refused by RBAC before the tools: the key's scopes don't include mcp.
        assertEquals(res.status, 403);
      });

      let readKey = "";
      await t.step("mcp.read: the read tools, and only those", async () => {
        readKey = await makeKey(owner, ["mcp.read"]);
        const init = await rpc(owner, readKey, "initialize", {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "test", version: "1" },
        });
        assertEquals(init.status, 200, JSON.stringify(init.json));
        assertEquals(init.json.result.serverInfo.name, "huruf-deploy");

        const listed = await rpc(owner, readKey, "tools/list");
        assertEquals(listed.status, 200, JSON.stringify(listed.json));
        const names = listed.json.result.tools.map((x: { name: string }) =>
          x.name
        );
        assert(names.includes("overview"));
        assert(names.includes("list_projects"));
        assert(!names.includes("deploy_project"));
        const overview = listed.json.result.tools.find((
          x: { name: string },
        ) => x.name === "overview");
        assertEquals(overview.annotations.readOnlyHint, true);
      });

      await t.step("tools call the routes as the user", async () => {
        const res = tool(
          await rpc(owner, readKey, "tools/call", {
            name: "list_projects",
            arguments: { workspace: owner.tenant },
          }),
        );
        assert(!res.error, res.text);
        assertMatch(res.text, /mcp-shop/);
        assertMatch(res.text, /mcp-secret-app/);

        // With one workspace, it can be left out.
        const again = tool(
          await rpc(owner, readKey, "tools/call", {
            name: "overview",
            arguments: {},
          }),
        );
        assert(!again.error, again.text);
        assertMatch(again.text, /"projects": 2/);
      });

      await t.step(
        "debugging: diagnose, and logs without containers",
        async () => {
          const diagnosis = tool(
            await rpc(owner, readKey, "tools/call", {
              name: "diagnose_project",
              arguments: { project: String(shown) },
            }),
          );
          assert(!diagnosis.error, diagnosis.text);
          const parsed = JSON.parse(diagnosis.text);
          assertEquals(parsed.project.name, "mcp-shop");
          assertEquals(parsed.recentDeployments, []);
          assert("reach" in parsed);

          const logs = tool(
            await rpc(owner, readKey, "tools/call", {
              name: "get_logs",
              arguments: { project: String(shown) },
            }),
          );
          assert(logs.error);
          assertMatch(logs.text, /No running containers/);
        },
      );

      await t.step(
        "a member's assistant sees what the member may",
        async () => {
          const invite = await owner.call("POST", "/tenantInvites/api", {
            email: plain.email,
            role: "member",
            url: "http://localhost/invite/{{_id}}",
          });
          assertEquals(invite.status, 200, JSON.stringify(invite.json));
          await plain.call("POST", "/tenantMembers/api", {
            invite: invite.json._id,
          });
          const member = await db.collection("tenantMembers").findOne({
            tenant,
            user: plain.user,
          });
          await owner.call(
            "POST",
            `/access/api/members/${member!._id}/grants`,
            {
              targets: [{ kind: "project", id: String(shown) }],
              level: "view",
            },
          );
          const key = await makeKey(plain, ["mcp.read"]);
          const res = tool(
            await rpc(plain, key, "tools/call", {
              name: "list_projects",
              arguments: { workspace: owner.tenant },
            }),
          );
          assert(!res.error, res.text);
          assertMatch(res.text, /mcp-shop/);
          assert(!res.text.includes("mcp-secret-app"), res.text);

          const refused = tool(
            await rpc(plain, key, "tools/call", {
              name: "get_project",
              arguments: { workspace: owner.tenant, project: String(hidden) },
            }),
          );
          assert(refused.error);
          assertMatch(refused.text, /not found/i);
        },
      );

      await t.step("each tool call is in the audit log", async () => {
        await new Promise((r) => setTimeout(r, 100));
        const entry = await db.collection("auditEvents").findOne({
          tenant,
          action: "mcp.list_projects",
          user: owner.user,
        });
        assert(entry, "recorded");
        assertEquals(entry.via.kind, "mcp");
        assertEquals(entry.via.tool, "list_projects");
        assert(entry.via.id, "with the key that made it");

        // Many calls with the same key: one email saying it connected.
        const told = mails.filter((m) =>
          m.to === owner.email &&
          /connected as your AI assistant/.test(m.subject ?? "")
        );
        assertEquals(told.length, 1);
        assertMatch(told[0].subject!, /API key "mcp mcp.read"/);
        const diagnosed = await db.collection("auditEvents").findOne({
          tenant,
          action: "mcp.diagnose_project",
        });
        assertEquals(String(diagnosed?.target?.id), String(shown));
      });
    } finally {
      Mailer.onSendMail = undefined;
      await Promise.all([
        db.collection("projects").deleteMany({ tenant }),
        db.collection("accessGrants").deleteMany({ tenant }),
        db.collection("auditEvents").deleteMany({
          $or: [{ tenant }, { user: { $in: [owner.user, plain.user] } }],
        }),
        db.collection("apiKeys").deleteMany({
          createdBy: { $in: [owner.user, plain.user] },
        }),
      ]);
      for (const s of [owner, plain]) await s.cleanup();
    }
  },
});
