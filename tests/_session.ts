import { assertEquals } from "@std/assert";
import { ObjectId } from "mongodb";
import handler from "@/serve.base.ts";
import { Env } from "@/core/utils/env.ts";
import { mongodb } from "@/database.ts";
import { entitlements } from "@/lib/services.ts";
import { $planFeatures, $planLimits } from "@/schemas/billing/plan.ts";

/** What a test workspace's plan includes unless a test says otherwise. */
const TEST_FEATURES = {
  mcp: true,
  shell: true,
  auditLog: true,
  alerts: true,
  schedules: true,
};

/**
 * A plan for the workspace, as a paid period would give it (PLAN §22): the
 * test features plus `features` and `limits`. Replaces the one set before.
 */
export async function planWith(
  tenant: ObjectId,
  features: Record<string, unknown> = {},
  limits: Record<string, unknown> = {},
) {
  await mongodb.db().collection("subscriptionPeriods").updateOne(
    { tenant, test: "plan" },
    {
      $set: {
        tenant,
        test: "plan",
        plan: new ObjectId(),
        periodStart: new Date(Date.now() - 60_000),
        periodEnd: new Date(Date.now() + 86_400_000),
        limitsSnapshot: { ...$planLimits.parse({}), ...limits },
        featuresSnapshot: {
          ...$planFeatures.parse({}),
          ...TEST_FEATURES,
          ...features,
        },
      },
    },
    { upsert: true },
  );
  entitlements.invalidate(tenant);
}

export type TCall = (
  method: string,
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
) => Promise<{
  status: number;
  // deno-lint-ignore no-explicit-any
  json: any;
  headers: Headers;
}>;

/**
 * A signed-up user with their own tenant, calling the real handler in process.
 * The tenant has a saved card (a stand-in record, no gateway) so the card gate
 * (PLAN §25.10) lets it add servers and projects; `{ card: false }` leaves it out.
 * It is on a plan with the gated features (see `planWith`); `{ plan: false }`
 * leaves it on Free.
 *
 * `call` sends the session cookie and tenant header; `headers` override them
 * (`{ cookie: "" }` calls without a session, `"x-tenant-id"` switches tenant). `cleanup` removes the user, the
 * tenant and their keys.
 */
export async function testSession(
  name: string,
  opts: { card?: boolean; plan?: boolean } = {},
) {
  const origin = Env.getSync("BASE_URL");
  let cookie = "";
  let tenant = "";

  const call: TCall = async (method, path, body, headers = {}) => {
    const res = await handler(
      new Request(`http://localhost${path}`, {
        method,
        // Empty values drop a default header.
        headers: Object.fromEntries(
          Object.entries({
            "content-type": "application/json",
            origin,
            "x-tenant-id": tenant,
            cookie,
            ...headers,
          }).filter(([, value]) => value),
        ),
        body: body ? JSON.stringify(body) : undefined,
        redirect: "manual",
      }),
    );
    const set = res.headers.getSetCookie();
    if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, json, headers: res.headers };
  };

  const email = `${name}-${Date.now()}@example.com`;
  const signup = await call("POST", "/auth/api/sign-up/email", {
    email,
    password: "Passw0rd!long",
    name,
  });
  assertEquals(signup.status, 200, JSON.stringify(signup.json));
  const user = new ObjectId(signup.json.user.id);
  // Invites need a verified email (thunder-core); nothing is mailed in tests.
  await mongodb.db().collection("users").updateOne({ _id: user }, {
    $set: { emailVerified: true },
  });
  tenant = (await call("POST", "/tenants/api", { name })).json.tenantId;
  const tenantId = new ObjectId(tenant);
  if (opts.card !== false) {
    await mongodb.db().collection("paymentCards").insertOne({
      tenant: tenantId,
      gateway: "stripe",
      providerRef: `pm_test_${tenant}`,
      brand: "visa",
      last4: "4242",
      expMonth: 12,
      expYear: new Date().getUTCFullYear() + 5,
      isDefault: true,
      createdAt: new Date(),
    });
  }
  if (opts.plan !== false) await planWith(tenantId);

  /**
   * Stands in for a 2FA code on this user's sessions (PLAN §31.3), so shells
   * and reveals open; tests/security_test.ts enters real codes.
   */
  const stepUp = async () => {
    const sessions = await mongodb.db().collection("sessions").find({
      userId: user,
    }, { projection: { _id: 1 } }).toArray();
    const expiresAt = new Date(Date.now() + 10 * 60_000);
    await Promise.all(
      sessions.map((s) =>
        mongodb.db().collection("stepUps").updateOne({ _id: s._id }, {
          $set: { expiresAt },
        }, { upsert: true })
      ),
    );
  };

  const cleanup = async () => {
    const db = mongodb.db();
    await Promise.all([
      db.collection("keyring").deleteMany({
        "owner.ref": { $in: [user, tenantId] },
      }),
      db.collection("tenantUsage").deleteMany({ tenant: tenantId }),
      db.collection("paymentCards").deleteMany({ tenant: tenantId }),
      db.collection("subscriptionPeriods").deleteMany({
        tenant: tenantId,
        test: "plan",
      }),
      db.collection("billingAccounts").deleteMany({ tenant: tenantId }),
      db.collection("tenantMembers").deleteMany({ tenant: tenantId }),
      db.collection("tenants").deleteMany({ _id: tenantId }),
      db.collection("apiKeys").deleteMany({ createdBy: user }),
      db.collection("sessions").deleteMany({ userId: user }),
      db.collection("accounts").deleteMany({ userId: user }),
      db.collection("users").deleteMany({ _id: user }),
    ]);
  };

  return { call, email, user, tenant, tenantId, stepUp, cleanup };
}
