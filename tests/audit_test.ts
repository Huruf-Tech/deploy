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

export async function join(who: TSession, owner: TSession, role: string) {
  const invite = await owner.call("POST", "/tenantInvites/api", {
    email: who.email,
    role,
    url: "http://localhost/invite/{{_id}}",
  });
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
