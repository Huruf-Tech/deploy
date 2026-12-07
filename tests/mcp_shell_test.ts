import { assert, assertEquals, assertMatch } from "@std/assert";
import { ObjectId } from "mongodb";
import "@/serve.base.ts";
import { symmetricEncrypt } from "better-auth/crypto";
import { createOTP } from "@better-auth/utils/otp";
import { mongodb } from "@/database.ts";
import { auth } from "@/plugins/Huruf-Tech/thunder-core/lib/auth.ts";
import { auditSettled } from "@/lib/audit/audit.ts";
import { testSession } from "./_session.ts";

// The MCP shell (PLAN §34.10): its tools only with the mcp.shell scope (never
// from `*`), a server's shell locked for a key until its person's 2FA code
// unlocks it for that key alone, and the dashboard's own rule unchanged.

type TSession = Awaited<ReturnType<typeof testSession>>;

Deno.test({
  name: "mcp shell: scope, 2FA unlock per key and server, dashboard unchanged",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const owner = await testSession("mcp-shell-owner");
    const db = mongodb.db();
    const tenant = owner.tenantId;
    const server = new ObjectId();

    const rpc = async (key: string, method: string, params: unknown = {}) =>
      await owner.call("POST", "/mcp", {
        jsonrpc: "2.0",
        id: 1,
        method,
        params,
      }, {
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
        "x-tenant-id": "",
        "x-api-key": key,
        cookie: "",
      });
    const callTool = async (
      key: string,
      name: string,
      args: Record<string, unknown>,
    ) => {
      const res = await rpc(key, "tools/call", {
        name,
        arguments: { workspace: owner.tenant, ...args },
      });
      return {
        error: !!res.json.result?.isError,
        text: String(res.json.result?.content?.[0]?.text ?? ""),
      };
    };
    const makeKey = async (scopes: string[]) => {
      const secret = `mcp-${crypto.randomUUID()}`;
      const made = await owner.call("POST", "/apiKeys/api", {
        name: `shell ${scopes.join(" ")}`,
        secret,
        scopes,
        resourceGrant: { [String(tenant)]: scopes },
      }, { "x-tenant-id": owner.tenant });
      assertEquals(made.status, 200, JSON.stringify(made.json));
      return secret;
    };
    const asKey = (who: TSession, key: string, path: string, body: unknown) =>
      who.call("POST", path, body, {
        "x-api-key": key,
        cookie: "",
        "x-tenant-id": owner.tenant,
      });

    // A real authenticator secret, stored as better-auth stores it.
    const ctx = await auth.$context;
    const totp = "JBSWY3DPEHPK3PXP";
    const otp = createOTP(totp, { period: 30, digits: 6 });

    try {
      await db.collection("users").updateOne({ _id: owner.user }, {
        $set: { twoFactorEnabled: true },
      });
      await ctx.adapter.create({
        model: "twoFactor",
        data: {
          userId: String(owner.user),
          secret: await symmetricEncrypt({ key: ctx.secretConfig, data: totp }),
          backupCodes: "[]",
          verified: true,
        },
      });
      await db.collection("servers").insertOne({
        _id: server,
        tenant,
        name: "shell-box",
        status: "active",
        identity: { fingerprint: String(server) },
        inventory: { hostname: "shell-box" },
        createdAt: new Date(),
      });

      const shellKey = await makeKey(["mcp.read", "mcp.shell"]);
      const otherKey = await makeKey(["mcp.read", "mcp.shell"]);
      const allKey = await makeKey(["*"]);

      await t.step("the shell tools need mcp.shell by name", async () => {
        const names = async (key: string) =>
          (await rpc(key, "tools/list")).json.result.tools.map((
            x: { name: string },
          ) => x.name);
        const withShell = await names(shellKey);
        assert(withShell.includes("unlock_shell"));
        assert(withShell.includes("run_command"));
        assert(withShell.includes("run_in_container"));
        assert(!(await names(allKey)).includes("run_command"), "not from *");
      });

      await t.step("locked until a right code", async () => {
        const locked = await callTool(shellKey, "run_command", {
          server: String(server),
          command: "uptime",
        });
        assert(locked.error);
        assertMatch(locked.text, /unlock_shell/);

        const wrong = await callTool(shellKey, "unlock_shell", {
          server: String(server),
          code: (Number(await otp.totp()) + 1).toString().padStart(6, "0")
            .slice(-6),
        });
        assert(wrong.error);
        assertMatch(wrong.text, /isn't right/);

        const right = await callTool(shellKey, "unlock_shell", {
          server: String(server),
          code: await otp.totp(),
        });
        assert(!right.error, right.text);
        assertMatch(right.text, /unlockedUntil/);
      });

      await t.step("unlocked for that key and server only", async () => {
        const open = (key: string, on = server) =>
          asKey(owner, key, "/streams/api/terminal/host", {
            server: String(on),
          });
        assert((await open(shellKey)).status !== 403, "unlocked key opens");
        const other = await open(otherKey);
        assertEquals(other.status, 403);
        assertEquals(other.json.code, "SHELL_LOCKED");
        const elsewhere = await open(shellKey, new ObjectId());
        assertEquals(elsewhere.status, 403);
        // A key needed nothing before (§34.10): any key needs its unlock now.
        assertEquals((await open(allKey)).json.code, "SHELL_LOCKED");
      });

      await t.step("the dashboard still needs its own fresh 2FA", async () => {
        const res = await owner.call("POST", "/streams/api/terminal/host", {
          server: String(server),
        }, { "x-tenant-id": owner.tenant });
        assertEquals(res.status, 403);
        assertEquals(res.json.code, "STEP_UP_REQUIRED");
      });

      await t.step("the unlock is in the audit log", async () => {
        await auditSettled();
        const entry = await db.collection("auditEvents").findOne({
          tenant,
          action: "security.unlockServerShell",
          status: 200,
        });
        assert(entry, "unlock recorded");
        assertEquals(entry.via?.kind, "mcp");
        assertEquals(String(entry.target?.id), String(server));
      });
    } finally {
      await Promise.all([
        db.collection("servers").deleteMany({ tenant }),
        db.collection("streamSessions").deleteMany({ tenant }),
        db.collection("shellUnlocks").deleteMany({ user: owner.user }),
        db.collection("twoFactor").deleteMany({
          userId: { $in: [owner.user, String(owner.user)] },
        }),
        db.collection("auditEvents").deleteMany({ tenant }),
      ]);
      await owner.cleanup();
    }
  },
});
