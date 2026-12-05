import "@/serve.base.ts";
import { assert, assertEquals } from "@std/assert";
import { ObjectId } from "mongodb";
import { Env } from "@/core/utils/env.ts";
import { mongodb } from "@/database.ts";
import { loadRouters } from "@/core/http/routes.ts";
import { auditSettled } from "@/lib/audit/audit.ts";
import {
  ACCOUNT,
  SENSITIVE,
  SKIP,
  SKIP_SCOPES,
  STAFF_SCOPES,
} from "@/hooks/audit.ts";
import { testSession } from "./_session.ts";

// The audit log (PLAN §35): one entry per change, a short list of sensitive
// reads folded hourly, refusals with their status, never a value.

type TSession = Awaited<ReturnType<typeof testSession>>;

const CAP = 10;
// Read once through the cached Settings: set before the first audit entry.
(Env.getAll() as Record<string, string>).SAFETY_AUDIT_PER_TENANT_PER_HOUR =
  String(CAP);

const db = mongodb.db();
const audit = db.collection("auditEvents");

async function entries(filter: Record<string, unknown>) {
  await auditSettled();
  return await audit.find(filter, { sort: { at: 1, _id: 1 } }).toArray();
}

/** Joins `owner`'s workspace, invited by `by` (the owner, or a lead in it). */
async function join(
  who: TSession,
  owner: TSession,
  role: string,
  by: TSession = owner,
) {
  const invite = await by.call("POST", "/tenantInvites/api", {
    email: who.email,
    role,
    url: "http://localhost/invite/{{_id}}",
  }, { "x-tenant-id": owner.tenant });
  assertEquals(invite.status, 200, JSON.stringify(invite.json));
  const joined = await who.call("POST", "/tenantMembers/api", {
    invite: invite.json._id,
  });
  assertEquals(joined.status, 200, JSON.stringify(joined.json));
  return (method: string, path: string, body?: unknown) =>
    who.call(method, path, body, { "x-tenant-id": owner.tenant });
}

Deno.test({
  name: "audit: writes, refusals, sensitive reads, folding, never a value",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const owner = await testSession("audit-owner");
    const member = await testSession("audit-member");
    const busy = await testSession("audit-busy");
    const secret = `s3cret-${crypto.randomUUID()}`;
    const keySecret = crypto.randomUUID();
    const tenant = owner.tenantId;

    try {
      let variable = "";
      await t.step(
        "a write leaves one entry: who, via, action, target",
        async () => {
          const created = await owner.call("POST", "/variables/api", {
            scope: "tenant",
            key: "DB_PASSWORD",
            value: "first",
            isSecret: true,
          });
          assertEquals(created.status, 200, JSON.stringify(created.json));
          variable = created.json._id;
          const updated = await owner.call(
            "PATCH",
            `/variables/api/${variable}`,
            { scope: "tenant", value: secret },
          );
          assertEquals(updated.status, 200, JSON.stringify(updated.json));

          const [create, update] = await entries({
            tenant,
            action: { $in: ["variables.create", "variables.update"] },
          });
          assertEquals(create.action, "variables.create");
          assertEquals(String(create.user), String(owner.user));
          assertEquals(create.role, "owner");
          assertEquals(create.via, { kind: "dashboard" });
          assertEquals(create.status, 200);
          assertEquals(create.target, {
            kind: "variable",
            id: new ObjectId(variable),
          });
          assertEquals(create.fields.sort(), [
            "isSecret",
            "key",
            "scope",
            "value",
          ]);
          assertEquals(update.action, "variables.update");
          assertEquals(String(update.target.id), variable);
          assertEquals(update.fields.sort(), ["scope", "value"]);
          assertEquals(update.count, undefined);
          assert(update.expiresAt > update.at);
        },
      );

      await t.step(
        "ordinary reads and skip-listed handlers leave nothing",
        async () => {
          const before = (await entries({ tenant })).length;
          const list = await owner.call("GET", "/variables/api?scope=tenant");
          assertEquals(list.status, 200);
          // A skip-listed write, which would otherwise be recorded.
          const close = await owner.call(
            "POST",
            `/streams/api/${new ObjectId()}/close`,
            {},
          );
          assertEquals(close.status, 200, JSON.stringify(close.json));
          // No user: an agent's poll.
          await owner.call("POST", "/agents/api/poll", {}, { cookie: "" });
          assertEquals((await entries({ tenant })).length, before);
        },
      );

      await t.step("sensitive reads are recorded and fold hourly", async () => {
        await owner.stepUp();
        for (let i = 0; i < 2; i++) {
          const revealed = await owner.call(
            "POST",
            `/variables/api/${variable}/reveal`,
            { scope: "tenant" },
          );
          assertEquals(revealed.status, 200, JSON.stringify(revealed.json));
          assertEquals(revealed.json.value, secret);
        }
        const created = await owner.call("POST", "/apiKeys/api", {
          name: "ci",
          secret: keySecret,
          scopes: ["variableApi"],
          resourceGrant: { [owner.tenant]: ["variableApi"] },
        });
        assertEquals(created.status, 200, JSON.stringify(created.json));
        for (let i = 0; i < 3; i++) {
          const resolved = await owner.call(
            "GET",
            "/variables/api/resolve?stage=runtime",
            undefined,
            { "x-api-key": keySecret, cookie: "" },
          );
          assertEquals(resolved.status, 200, JSON.stringify(resolved.json));
        }

        const [reveal] = await entries({ tenant, action: "variables.reveal" });
        assertEquals(reveal.count, 2);
        assertEquals(String(reveal.target.id), variable);
        const resolves = await entries({ tenant, action: "variables.resolve" });
        assertEquals(resolves.length, 1);
        assertEquals(resolves[0].count, 3);
        assertEquals(resolves[0].via.kind, "apiKey");

        // An API key is the user's own: an account entry, not the workspace's.
        const [key] = await entries({
          user: owner.user,
          action: "apiKeys.create",
        });
        assertEquals(key.tenant, undefined);
      });

      await t.step("refusals are recorded with their status", async () => {
        const as = await join(member, owner, "member");
        const server = new ObjectId();
        const refused = await as("DELETE", `/servers/api/${server}`);
        assertEquals(refused.status, 403, JSON.stringify(refused.json));
        const [entry] = await entries({ tenant, action: "servers.del" });
        assertEquals(String(entry.user), String(member.user));
        assertEquals(entry.role, "member");
        assertEquals(entry.status, 403);
        assertEquals(entry.target, { kind: "server", id: server });
        assert(entry.refs.some((r: ObjectId) => r.equals(server)));

        // Noise isn't: a validation failure.
        const invalid = await owner.call("POST", "/variables/api", {
          scope: "tenant",
        });
        assertEquals(invalid.status, 400);
        assertEquals(
          (await entries({ tenant, action: "variables.create" })).length,
          1,
        );
      });

      await t.step("no value is ever stored", async () => {
        const docs = await entries({
          $or: [{ tenant }, { user: { $in: [owner.user, member.user] } }],
        });
        assert(docs.length >= 6, String(docs.length));
        const stored = JSON.stringify(docs);
        for (const value of [secret, keySecret, "first", "DB_PASSWORD"]) {
          assert(!stored.includes(value), `${value} stored in the audit log`);
        }
      });

      await t.step("a delete keeps the name of what's gone", async () => {
        const gone = await owner.call(
          "DELETE",
          `/variables/api/${variable}?scope=tenant`,
        );
        assertEquals(gone.status, 200, JSON.stringify(gone.json));
        const [entry] = await entries({ tenant, action: "variables.del" });
        assertEquals(entry.target, {
          kind: "variable",
          id: new ObjectId(variable),
          name: "DB_PASSWORD",
        });
      });

      await t.step(
        "past the hourly cap, a workspace's writes fold",
        async () => {
          const created = await busy.call("POST", "/variables/api", {
            scope: "tenant",
            key: "BUSY",
            value: "x",
          });
          assertEquals(created.status, 200, JSON.stringify(created.json));
          for (let i = 0; i < CAP + 1; i++) {
            const res = await busy.call(
              "PATCH",
              `/variables/api/${created.json._id}`,
              { scope: "tenant", value: `v${i}` },
            );
            assertEquals(res.status, 200);
          }
          const docs = await entries({ tenant: busy.tenantId });
          // Up to the cap one each, then the rest of the hour in one entry.
          assertEquals(docs.length, CAP + 1);
          assertEquals(docs.at(-1)!.count, 2);
        },
      );

      await t.step("the skip list names only handlers that exist", async () => {
        const handlers = new Set<string>();
        const scopes = new Set<string>();
        for (const { router } of await loadRouters("./**/*.ts")) {
          scopes.add(router.name);
          const registry = (router as unknown as {
            registry: Map<
              string,
              { methods: Record<string, { name: string }> }
            >;
          }).registry;
          for (const route of registry.values()) {
            for (const h of Object.values(route.methods)) {
              handlers.add(`${router.name}.${h.name}`);
            }
          }
        }
        for (const key of [...Object.keys(SKIP), ...SENSITIVE]) {
          assert(handlers.has(key), `${key} is not a handler`);
        }
        for (const key of [...Object.keys(SKIP_SCOPES), ...STAFF_SCOPES]) {
          assert(scopes.has(key), `${key} is not a router`);
        }
        for (const key of ACCOUNT) {
          assert(
            key.includes(".") ? handlers.has(key) : scopes.has(key),
            `${key} is neither a router nor a handler`,
          );
        }
      });
    } finally {
      await auditSettled();
      const tenants = [owner, member, busy].map((s) => s.tenantId);
      const users = [owner, member, busy].map((s) => s.user);
      await Promise.all([
        audit.deleteMany({
          $or: [{ tenant: { $in: tenants } }, { user: { $in: users } }],
        }),
        db.collection("variables").deleteMany({ tenant: { $in: tenants } }),
        db.collection("tenantInvites").deleteMany({ tenant: { $in: tenants } }),
      ]);
      for (const s of [owner, member, busy]) await s.cleanup();
    }
  },
});

Deno.test({
  name: "audit: the owner sees everyone, everyone else their own (§35.7)",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const owner = await testSession("auditv-owner");
    const lead = await testSession("auditv-lead");
    const member = await testSession("auditv-member");
    const operator = await testSession("auditv-operator");
    const sessions = [owner, lead, member, operator];
    const tenant = owner.tenantId;
    const project = new ObjectId();
    const now = new Date();

    try {
      await db.collection("projects").insertOne({
        _id: project,
        tenant,
        name: "shop",
        slug: "shop",
        kind: "app",
        source: { type: "image", image: "nginx" },
        servers: [],
        placedOn: [],
        createdBy: owner.user,
        createdAt: now,
        updatedAt: now,
      });
      const asLead = await join(lead, owner, "lead");
      // The lead's own team: still not theirs to watch.
      const asMember = await join(member, owner, "member", lead);
      const asOperator = await join(operator, owner, "cloudOperator");
      const asOwner = (m: string, path: string, body?: unknown) =>
        owner.call(m, path, body);
      const callers = [asOwner, asLead, asMember, asOperator];

      // Everyone tries the same change on the project (refused or not found).
      for (const call of callers) {
        const res = await call("PATCH", `/variables/api/${new ObjectId()}`, {
          scope: "project",
          project: String(project),
          value: "x",
        });
        assert([403, 404].includes(res.status), JSON.stringify(res.json));
      }
      await auditSettled();
      const users = (res: { json: { results: { user: string }[] } }) =>
        res.json.results.map((e) => e.user).sort();
      const history = `/auditEvents/api?ref=${project}`;

      await t.step("the owner sees every member's activity", async () => {
        const res = await asOwner("GET", history);
        assertEquals(res.status, 200, JSON.stringify(res.json));
        assertEquals(
          users(res),
          sessions.map((s) => String(s.user)).sort(),
        );
        const mine = res.json.results.find((e: { user: string }) =>
          e.user === String(owner.user)
        );
        assertEquals(mine.userEmail, owner.email);
        assertEquals(mine.action, "variables.update");
      });

      await t.step(
        "a lead, a member and a cloud operator see their own",
        async () => {
          for (
            const [call, who] of [
              [asLead, lead],
              [asMember, member],
              [asOperator, operator],
            ] as const
          ) {
            const res = await call("GET", history);
            assertEquals(res.status, 200, JSON.stringify(res.json));
            assertEquals(users(res), [String(who.user)]);
            const page = await call("GET", "/auditEvents/api");
            assert(
              users(page).every((u) => u === String(who.user)),
              JSON.stringify(page.json),
            );
            // Asking for someone else's narrows to nothing, never widens.
            const other = await call(
              "GET",
              `/auditEvents/api?user=${owner.user}`,
            );
            assertEquals(other.json.results, []);
          }
        },
      );

      await t.step("account entries are the user's alone", async () => {
        const res = await member.call("GET", "/auditEvents/api?account=true");
        assertEquals(res.status, 200, JSON.stringify(res.json));
        assert(res.json.results.length >= 1);
        assertEquals(users(res).every((u) => u === String(member.user)), true);
        assert(
          res.json.results.some((e: { action: string }) =>
            e.action === "tenantMembers.create"
          ),
        );
      });

      await t.step(
        "CSV export: what the caller may see, bounded (24e)",
        async () => {
          const csv = await asOwner(
            "GET",
            `/auditEvents/api/export?ref=${project}`,
          );
          assertEquals(csv.status, 200, String(csv.json));
          assert(csv.headers.get("content-type")?.startsWith("text/csv"));
          const lines = String(csv.json).trim().split("\r\n");
          assert(lines[0].startsWith("time,user,email,role,via"));
          assertEquals(lines.length, 1 + sessions.length);
          for (const s of sessions) assert(csv.json.includes(s.email));

          const theirs = await asMember(
            "GET",
            `/auditEvents/api/export?ref=${project}`,
          );
          assertEquals(theirs.status, 200);
          const rows = String(theirs.json).trim().split("\r\n").slice(1);
          assertEquals(rows.length, 1);
          assert(rows[0].includes(member.email));

          // At most 31 days at a time.
          const since = new Date(Date.now() - 40 * 86_400_000).toISOString();
          const wide = await asOwner(
            "GET",
            `/auditEvents/api/export?since=${since}`,
          );
          assertEquals(wide.status, 400);

          // Rate-limited: ten an hour.
          let status = 200;
          for (let i = 0; i < 10 && status === 200; i++) {
            status = (await asMember("GET", "/auditEvents/api/export")).status;
          }
          assertEquals(status, 429);
        },
      );

      await t.step("pages are keyset, newest first", async () => {
        const first = await asOwner("GET", "/auditEvents/api?limit=2");
        assertEquals(first.json.results.length, 2);
        assert(first.json.next);
        const second = await asOwner(
          "GET",
          `/auditEvents/api?limit=2&cursor=${first.json.next}`,
        );
        const seen = new Set(
          first.json.results.map((e: { _id: string }) => e._id),
        );
        assert(second.json.results.length >= 1);
        assert(
          second.json.results.every((e: { _id: string }) => !seen.has(e._id)),
        );
        assert(
          new Date(first.json.results[1].at) >=
            new Date(second.json.results[0].at),
        );
      });
    } finally {
      await auditSettled();
      await Promise.all([
        audit.deleteMany({
          $or: [
            { tenant: { $in: sessions.map((s) => s.tenantId) } },
            { user: { $in: sessions.map((s) => s.user) } },
          ],
        }),
        db.collection("projects").deleteOne({ _id: project }),
        db.collection("tenantInvites").deleteMany({ tenant }),
      ]);
      for (const s of sessions) await s.cleanup();
    }
  },
});

Deno.test({
  name: "audit: staff actions are on Admin → Audit log only (§35.7)",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async () => {
    const staff = await testSession("audits-staff");
    const user = await testSession("audits-user");
    const key = `AUDIT_TEST_${Date.now()}`;
    try {
      await db.collection("users").updateOne({ _id: staff.user }, {
        $set: { role: "admin" },
      });
      const created = await staff.call("POST", "/envs/api", {
        key,
        value: "staff-only-value",
      });
      assertEquals(created.status, 200, JSON.stringify(created.json));

      const [entry] = await entries({
        user: staff.user,
        action: "envs.create",
      });
      assertEquals(entry.staff, true);
      // Never in a workspace's log, even with a workspace open.
      assertEquals(entry.tenant, undefined);
      assertEquals(entry.fields.sort(), ["key", "value"]);
      assert(!JSON.stringify(entry).includes("staff-only-value"));

      const admin = await staff.call("GET", "/auditAdmin/api?area=envs");
      assertEquals(admin.status, 200, JSON.stringify(admin.json));
      assert(
        admin.json.results.some((e: { _id: string }) =>
          e._id === String(entry._id)
        ),
      );
      // Nor on the admin's own account page.
      const mine = await staff.call("GET", "/auditEvents/api?account=true");
      assert(
        mine.json.results.every((e: { _id: string }) =>
          e._id !== String(entry._id)
        ),
      );
      // Customers can't read it.
      assertEquals((await user.call("GET", "/auditAdmin/api")).status, 403);
    } finally {
      await auditSettled();
      await Promise.all([
        audit.deleteMany({ user: { $in: [staff.user, user.user] } }),
        db.collection("envs").deleteMany({ key }),
      ]);
      for (const s of [staff, user]) await s.cleanup();
    }
  },
});
