import { assert, assertEquals } from "@std/assert";
import { decodeBase32 } from "@std/encoding/base32";
// First: loads the server, whose bootstrap patches zod before schemas exist.
import { type TCall, testSession } from "./_session.ts";
import handler from "@/serve.base.ts";
import { ObjectId } from "mongodb";
import { mongodb } from "@/database.ts";
import { Env } from "@/core/utils/env.ts";
import { setAttackMode } from "@/lib/security/attackMode.ts";
import { auditSettled } from "@/lib/audit/audit.ts";
import { Mailer } from "@/plugins/Huruf-Tech/thunder-core/lib/mailer.ts";
import { deployOnPush } from "@/lib/deploy/deployments.ts";
import { createState, SimAgent } from "@/tools/agent-sim/agent.ts";
import { joinAsPartition } from "./_partition.ts";

// Attack mode, tripwires and fresh 2FA (PLAN §31).

const db = mongodb.db();
const started = new Date();

// A role that grants `root` without being the platform admin role: what a
// future escalation bug would produce. Made at import, before the guard's
// 30 s role cache first fills, so the guard sees it.
const rootPolicy = await db.collection("accessControlPolicies").findOne({
  name: "root",
});
const fixtureRole = `tripwire-test-${Date.now()}`;
await db.collection("accessControls").insertOne({
  role: fixtureRole,
  policies: [rootPolicy!._id],
  subRoles: [],
  createdAt: new Date(),
  updatedAt: new Date(),
});

/** RFC 6238, as an authenticator app computes it. */
async function totp(uri: string) {
  const secret = new URL(uri).searchParams.get("secret")!;
  const padded = secret.padEnd(Math.ceil(secret.length / 8) * 8, "=");
  const key = await crypto.subtle.importKey(
    "raw",
    decodeBase32(padded),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const counter = new DataView(new ArrayBuffer(8));
  counter.setBigUint64(0, BigInt(Math.floor(Date.now() / 30_000)));
  const mac = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, counter.buffer),
  );
  const o = mac[19] & 0xf;
  const n = (((mac[o] & 0x7f) << 24) | (mac[o + 1] << 16) |
    (mac[o + 2] << 8) | mac[o + 3]) % 1_000_000;
  return String(n).padStart(6, "0");
}

const signIn = (call: TCall, email: string) =>
  call("POST", "/auth/api/sign-in/email", { email, password: "Passw0rd!long" });

const events = (kind: string) =>
  db.collection("securityEvents").find({ kind, at: { $gte: started } })
    .toArray();

Deno.test({
  name: "security: tripwires, attack mode and fresh 2FA",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const admin = await testSession("sec-admin");
    const owner = await testSession("sec-owner");
    const rooted = await testSession("sec-rooted");
    const platformAdmin = await testSession("sec-platform");
    const config = Env.getAll() as Record<string, string>;
    const previousAdmins = config.ATTACK_MODE_ADMINS;
    config.ATTACK_MODE_ADMINS = admin.user.toHexString();

    const agent = new SimAgent(await createState("security"), {
      baseUrl: "http://localhost",
      tenant: admin.tenant,
      send: (req) => Promise.resolve(handler(req)),
    });
    let server = "";
    let totpUri = "";

    try {
      server = (await joinAsPartition(agent, admin.tenantId, admin.user)).json
        .server;
      await agent.poll();

      await t.step(
        "root without being an admin is refused, and freezes the platform",
        async () => {
          await db.collection("users").updateOne({ _id: rooted.user }, {
            $set: { role: fixtureRole },
          });
          const res = await rooted.call("GET", "/servers/api");
          assertEquals(res.status, 403, JSON.stringify(res.json));
          assertEquals(res.json.code, "ROOT_REFUSED");
          assertEquals((await events("rootWithoutAdmin")).length, 1);
          const state = await db.collection("securityState").findOne({
            _id: "attackMode" as unknown as ObjectId,
          });
          assertEquals(state?.on, true);
          assertEquals(state?.by, "tripwire");
        },
      );

      await t.step(
        "attack mode: reads and apps go on, changes and secrets stop",
        async () => {
          // Everyone but the listed admin was signed out.
          const out = await owner.call("GET", "/projects/api");
          assertEquals(out.status, 403, JSON.stringify(out.json));
          const back = await signIn(owner.call, owner.email);
          assertEquals(back.status, 200, JSON.stringify(back.json));
          const read = await owner.call("GET", "/projects/api");
          assertEquals(read.status, 200, JSON.stringify(read.json));
          for (
            const [method, path] of [
              ["POST", "/projects/api"],
              ["GET", "/variables/api/export?scope=tenant"],
              ["POST", "/streams/api/terminal/host"],
              ["PUT", "/security/api/attackMode"],
            ]
          ) {
            const res = await owner.call(
              method,
              path,
              method === "GET" ? undefined : {},
            );
            assertEquals(
              res.status,
              423,
              `${method} ${path}: ${JSON.stringify(res.json)}`,
            );
            assertEquals(res.json.code, "ATTACK_MODE");
          }
          const signup = await owner.call("POST", "/auth/api/sign-up/email", {
            email: `sec-new-${Date.now()}@example.com`,
            password: "Passw0rd!long",
            name: "x",
          }, { cookie: "" });
          assertEquals(signup.status, 423, JSON.stringify(signup.json));
          // Agents keep polling; the listed admin keeps working.
          await agent.poll();
          const allowed = await admin.call("POST", "/projects/api", {});
          assert(allowed.status !== 423, JSON.stringify(allowed.json));
          const { json: state } = await owner.call(
            "GET",
            "/security/api/state",
          );
          assertEquals([state.on, state.canControl], [true, false]);
        },
      );

      await t.step("push deploys are refused and recorded", async () => {
        const integration = new ObjectId();
        const project = new ObjectId();
        await db.collection("projects").insertOne({
          _id: project,
          tenant: owner.tenantId,
          name: "pushed",
          slug: `pushed-${Date.now()}`,
          source: {
            type: "github",
            gitIntegration: integration,
            repo: "acme/app",
            branch: "main",
          },
          autoDeploy: true,
          servers: [],
          deployStrategy: "rolling",
        });
        const deployed = await deployOnPush(
          integration,
          owner.tenantId,
          {
            ref: "refs/heads/main",
            after: "a".repeat(40),
            repository: { full_name: "acme/app" },
          } as Parameters<typeof deployOnPush>[2],
        );
        assertEquals(deployed, 0);
        const refused = await db.collection("deployments").findOne({ project });
        assertEquals(refused?.status, "failed");
        assert(String(refused?.errorSummary).includes("Attack mode"));
      });

      await t.step("turning it off needs a fresh 2FA code", async () => {
        const off = await admin.call("PUT", "/security/api/attackMode", {
          on: false,
        });
        assertEquals(off.status, 403);
        assertEquals(
          [off.json.code, off.json.twoFactorEnabled],
          ["STEP_UP_REQUIRED", false],
        );
        const enabled = await admin.call(
          "POST",
          "/auth/api/two-factor/enable",
          {
            password: "Passw0rd!long",
          },
        );
        assertEquals(enabled.status, 200, JSON.stringify(enabled.json));
        totpUri = enabled.json.totpURI;
        const verified = await admin.call(
          "POST",
          "/auth/api/two-factor/verify-totp",
          { code: await totp(totpUri) },
        );
        assertEquals(verified.status, 200, JSON.stringify(verified.json));

        assertEquals(
          (await admin.call("POST", "/security/api/stepUp", { code: "000000" }))
            .status,
          400,
        );
        const confirmed = await admin.call("POST", "/security/api/stepUp", {
          code: await totp(totpUri),
        });
        assertEquals(confirmed.status, 200, JSON.stringify(confirmed.json));
        const done = await admin.call("PUT", "/security/api/attackMode", {
          on: false,
        });
        assertEquals(done.status, 200, JSON.stringify(done.json));
        assertEquals(done.json.on, false);
        assertEquals((await events("attackModeOff")).length, 1);
      });

      await t.step(
        "shells need a fresh code, and the owner hears of them",
        async () => {
          const refused = await owner.call(
            "POST",
            "/streams/api/terminal/host",
            {
              server,
            },
          );
          assertEquals(refused.status, 403, JSON.stringify(refused.json));
          assertEquals(refused.json.code, "STEP_UP_REQUIRED");

          const mails: { subject?: string }[] = [];
          Mailer.onSendMail = (mail) => void mails.push(mail);
          const open = () =>
            admin.call("POST", "/streams/api/terminal/host", { server });
          const first = await open();
          assertEquals(first.status, 200, JSON.stringify(first.json));
          // The plan allows one terminal at a time.
          await admin.call(
            "POST",
            `/streams/api/${first.json.session}/close`,
            {},
          );
          const second = await open();
          assertEquals(second.status, 200, JSON.stringify(second.json));
          // Audit entries now (PLAN §35.4), written after the response.
          await auditSettled();
          const shells = await db.collection("auditEvents").find({
            action: "streams.openHostTerminal",
            user: admin.user,
            at: { $gte: started },
          }).toArray();
          assertEquals(shells.length, 2);
          assertEquals(
            shells.filter((e) => e.notified).length,
            1,
            "one notice an hour",
          );
          assertEquals(String(shells[0].target.id), server);
          assertEquals(shells[0].detail, "opened a root shell on the host");
          Mailer.onSendMail = undefined;
          assertEquals(
            mails.filter((m) => m.subject?.startsWith("A shell was opened"))
              .length,
            1,
            "the owner is emailed once an hour",
          );
        },
      );

      await t.step(
        "impersonation and new platform admins are reported",
        async () => {
          await db.collection("users").updateOne({ _id: platformAdmin.user }, {
            $set: { role: "admin" },
          });
          // Signed out by attack mode, like everyone else.
          await signIn(platformAdmin.call, platformAdmin.email);
          const impersonate = await platformAdmin.call(
            "POST",
            "/auth/api/admin/impersonate-user",
            { userId: owner.user.toHexString() },
          );
          assertEquals(impersonate.status, 403);
          assertEquals((await events("impersonationAttempt")).length, 1);

          const created = await platformAdmin.call("POST", "/users/api", {
            email: `sec-made-admin-${Date.now()}@example.com`,
            password: "Passw0rd!long",
            name: "sec-made-admin",
            role: "admin",
          });
          assertEquals(created.status, 200, JSON.stringify(created.json));
          const [made] = await events("adminCreated");
          assertEquals(String(made?.user), created.json._id);
        },
      );
    } finally {
      await setAttackMode(false, { by: "test" });
      if (previousAdmins === undefined) delete config.ATTACK_MODE_ADMINS;
      else config.ATTACK_MODE_ADMINS = previousAdmins;
      const serverIds = server ? [new ObjectId(server)] : [];
      const tenants = [admin, owner, rooted, platformAdmin].map((s) =>
        s.tenantId
      );
      const made = await db.collection("users").find({
        name: "sec-made-admin",
      }).toArray();
      await Promise.all([
        db.collection("accessControls").deleteOne({ role: fixtureRole }),
        db.collection("securityEvents").deleteMany({ at: { $gte: started } }),
        db.collection("auditEvents").deleteMany({ at: { $gte: started } }),
        db.collection("twoFactors").deleteMany({ userId: admin.user }),
        db.collection("users").deleteMany({
          _id: { $in: made.map((u) => u._id) },
        }),
        db.collection("accounts").deleteMany({
          userId: { $in: made.map((u) => u._id) },
        }),
        ...[
          "projects",
          "deployments",
          "servers",
          "serverLeases",
          "agentCommands",
          "networks",
          "streamSessions",
        ].map((name) =>
          db.collection(name).deleteMany({ tenant: { $in: tenants } })
        ),
        db.collection("serverSpecs").deleteMany({ _id: { $in: serverIds } }),
        db.collection("agentEvents").deleteMany({ server: { $in: serverIds } }),
      ]);
      for (const s of [admin, owner, rooted, platformAdmin]) await s.cleanup();
    }
  },
});
