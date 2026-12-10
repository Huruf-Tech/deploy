import { assert, assertEquals, assertMatch, assertRejects } from "@std/assert";
// First: loads the server, whose bootstrap patches zod before schemas exist.
import { planWith, testSession } from "./_session.ts";
import { ObjectId } from "mongodb";
import { Env } from "@/core/utils/env.ts";
import {
  openTunnel,
  parsePublicKey,
  tunnelEnded,
  tunnelHeartbeat,
  tunnelRoutes,
} from "@/lib/tunnels/tunnels.ts";
import {
  sshKeyModel,
  tunnelCodeModel,
  tunnelModel,
} from "@/schemas/tunnels/tunnel.ts";
import { memberAccessModel } from "@/schemas/security/access.ts";
import { tenantMemberModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/tenantMember.ts";

// Tunnels on the control plane (PLAN §38, Phase 27b); the gateway itself is
// tested in tunnels/gateway_test.go.

const KEY =
  "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAILBL8XiwIxbBmD9jcwdvWAYCl3PEsIaXxKV30WuRGOb4 test@x";
// As `ssh-keygen -lf` prints it for KEY.
const FINGERPRINT = "SHA256:BfPLoHf4Aoe+ocJN7pMqRXLuUx9h123BDR5F6bMkpWc";

Deno.test("tunnels: a public key's fingerprint is ssh-keygen's", async () => {
  const key = await parsePublicKey(KEY);
  assertEquals(key.fingerprint, FINGERPRINT);
  assertEquals(key.publicKey, KEY.replace(" test@x", ""));
  await assertRejects(() => parsePublicKey("ssh-ed25519 not-base64!"));
  await assertRejects(() => parsePublicKey("hello"));
});

Deno.test({
  name: "tunnels: codes, keys, limits, routes and closing",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const config = Env.getAll<Record<string, string>>();
    const previous = config.TUNNEL_DOMAIN;
    config.TUNNEL_DOMAIN = "tunnel.test-huruf.site";
    const owner = await testSession("tunnels-owner");
    const member = await testSession("tunnels-member");
    const tenant = owner.tenantId;
    const code = async (session = owner, body: Record<string, unknown> = {}) =>
      await session.call("POST", "/tunnels/api/code", { port: 3000, ...body });
    const routes = async () => {
      const config = { routers: {}, services: {}, middlewares: {} } as Record<
        string,
        Record<string, Record<string, unknown>>
      >;
      await tunnelRoutes(config as never);
      return config;
    };
    let memberId: ObjectId | undefined;

    try {
      await t.step("only on a plan that includes tunnels", async () => {
        const refused = await code(owner, { port: 3000 });
        assertEquals(refused.status, 403);
        assertMatch(String(refused.json), /plan doesn't include tunnels/);
        const { json: info } = await owner.call("GET", "/tunnels/api/info");
        assertEquals([info.plan, info.may], [false, false]);
        await planWith(tenant, { tunnels: true }, { tunnelsPerMember: 3 });
        const { json: after } = await owner.call("GET", "/tunnels/api/info");
        assertEquals([after.plan, after.may, after.limit], [true, true, 3]);
      });

      await t.step("New tunnel: a one-time code and the command", async () => {
        const made = await code(owner, { name: "shop-demo", password: true });
        assertEquals(made.status, 200, JSON.stringify(made.json));
        assertMatch(made.json.code, /^c[a-z2-7]{26}$/);
        assertEquals(
          made.json.command,
          `ssh -p 2200 -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -R 80:localhost:3000 ${made.json.code}@tunnel.test-huruf.site`,
        );
        assertEquals(made.json.url, "https://shop-demo.tunnel.test-huruf.site");
        assertEquals(made.json.login.username, "visitor");
        // Only its hash is kept.
        assertEquals(
          await tunnelCodeModel.countDocuments({ _id: made.json.code }),
          0,
        );

        // The gateway opens it once.
        const opened = await openTunnel({ code: made.json.code, port: 40001 });
        assertEquals(opened.url, "https://shop-demo.tunnel.test-huruf.site");
        assertEquals(opened.protected, true);
        const again = await assertRejects(() =>
          openTunnel({ code: made.json.code, port: 40002 })
        ) as Response;
        assertEquals(again.status, 403, "a code works once");

        // Traefik routes it to its port, behind the password.
        const config = await routes();
        const router = config.routers[`t-${opened.id}`];
        assertEquals(router.rule, "Host(`shop-demo.tunnel.test-huruf.site`)");
        assertEquals(router.middlewares, [`t-${opened.id}-auth`]);
        assertEquals(
          (config.services[`t-${opened.id}`].loadBalancer as {
            servers: { url: string }[];
          }).servers[0].url,
          "http://tunnels:40001",
        );
      });

      await t.step(
        "a visitor password of their own, or a generated one",
        async () => {
          const own = await code(owner, {
            password: true,
            visitorPassword: "my-demo-pass",
          });
          assertEquals(own.status, 200, JSON.stringify(own.json));
          assertEquals(own.json.login.password, "my-demo-pass");
          const bad = await code(owner, { visitorPassword: "a:b c" });
          assertEquals(bad.status, 400, "no colons or spaces, 8 or more");
          // Kept only as Traefik's SHA-1, like custom domains' logins.
          const stored = await tunnelCodeModel.find({ tenant }).toArray();
          assert(!JSON.stringify(stored).includes("my-demo-pass"));
        },
      );

      await t.step(
        "an open name is taken; reserved names are refused",
        async () => {
          assertEquals((await code(owner, { name: "shop-demo" })).status, 400);
          assertEquals((await code(owner, { name: "admin" })).status, 400);
          assertEquals((await code(owner, { name: "Bad Name" })).status, 400);
        },
      );

      await t.step("members need the owner's permission", async () => {
        const invite = await owner.call("POST", "/tenantInvites/api", {
          email: member.email,
          role: "member",
        });
        if (invite.status !== 200) {
          // Without the invite flow here, add the member directly.
          await tenantMemberModel.insertOne({
            tenant,
            user: member.user,
            role: "member",
            createdBy: owner.user,
            createdAt: new Date(),
            // deno-lint-ignore no-explicit-any
          } as any);
        }
        memberId = (await tenantMemberModel.findOne({
          tenant,
          user: member.user,
        }))?._id;
        assert(memberId, "the member is in the workspace");
        const asMember = { "x-tenant-id": tenant.toHexString() };
        const refused = await member.call(
          "POST",
          "/tunnels/api/code",
          { port: 8080 },
          asMember,
        );
        assertEquals(refused.status, 403, JSON.stringify(refused.json));

        const allow = await owner.call(
          "PUT",
          `/access/api/members/${memberId}/tunnels`,
          { allowed: true },
        );
        assertEquals(allow.status, 200, JSON.stringify(allow.json));
        const made = await member.call(
          "POST",
          "/tunnels/api/code",
          { port: 8080 },
          asMember,
        );
        assertEquals(made.status, 200, JSON.stringify(made.json));
        const opened = await openTunnel({ code: made.json.code, port: 40003 });
        assertMatch(
          opened.url,
          /^https:\/\/[a-z0-9-]+\.tunnel\.test-huruf\.site$/,
        );

        // Taking it away closes theirs at the gateway's next report.
        await owner.call("PUT", `/access/api/members/${memberId}/tunnels`, {
          allowed: false,
        });
        const { close } = await tunnelHeartbeat([
          { id: opened.id, bytesIn: 10, bytesOut: 20 },
        ]);
        assertEquals(close, [opened.id]);
        assertEquals(
          (await tunnelModel.findOne({ _id: new ObjectId(opened.id) }))!.status,
          "closed",
        );
      });

      await t.step("at most 3 open per member", async () => {
        for (let i = 0; i < 2; i++) {
          const made = await code();
          await openTunnel({ code: made.json.code, port: 40010 + i });
        }
        const fourth = await code();
        const refused = await assertRejects(() =>
          openTunnel({ code: fourth.json.code, port: 40020 })
        ) as Response;
        assertEquals(refused.status, 403);
      });

      await t.step("a registered key opens one without a code", async () => {
        const added = await owner.call("POST", "/tunnels/api/keys", {
          name: "laptop",
          publicKey: KEY,
        });
        assertEquals(added.status, 200, JSON.stringify(added.json));
        assertEquals(added.json.fingerprint, FINGERPRINT);
        assertEquals(
          (await owner.call("POST", "/tunnels/api/keys", {
            name: "again",
            publicKey: KEY,
          })).status,
          400,
          "a key names one member",
        );
        // The owner is at the limit: close one from the dashboard first.
        const { json: list } = await owner.call("GET", "/tunnels/api");
        const first = list.find((x: { status: string }) => x.status === "open");
        assertEquals(
          (await owner.call("POST", `/tunnels/api/${first._id}/close`)).status,
          200,
        );
        const { close } = await tunnelHeartbeat([
          { id: first._id, bytesIn: 0, bytesOut: 0 },
        ]);
        assertEquals(close, [first._id], "the gateway is told to drop it");

        const opened = await openTunnel({
          key: FINGERPRINT,
          name: "laptop-api",
          port: 40030,
        });
        assertEquals(opened.url, "https://laptop-api.tunnel.test-huruf.site");
        // Removing the key closes what it opened.
        await owner.call("DELETE", `/tunnels/api/keys/${added.json._id}`);
        assertEquals(
          (await tunnelModel.findOne({ _id: new ObjectId(opened.id) }))!.status,
          "closed",
        );
      });

      await t.step("a disconnect closes it, with its traffic", async () => {
        const made = await code();
        const opened = await openTunnel({ code: made.json.code, port: 40040 });
        await tunnelEnded({ id: opened.id, bytesIn: 1_000, bytesOut: 5_000 });
        const doc =
          (await tunnelModel.findOne({ _id: new ObjectId(opened.id) }))!;
        assertEquals([doc.status, doc.bytesIn, doc.bytesOut], [
          "closed",
          1_000,
          5_000,
        ]);
        assert(
          !(await routes()).routers[`t-${opened.id}`],
          "a closed tunnel has no route",
        );
      });

      await t.step("a plan without tunnels closes the open ones", async () => {
        const made = await code();
        const opened = await openTunnel({ code: made.json.code, port: 40060 });
        await planWith(tenant, { tunnels: false });
        const { close } = await tunnelHeartbeat([
          { id: opened.id, bytesIn: 0, bytesOut: 0 },
        ]);
        assertEquals(close, [opened.id]);
        const doc =
          (await tunnelModel.findOne({ _id: new ObjectId(opened.id) }))!;
        assertEquals(
          doc.reason,
          "The workspace's plan no longer includes tunnels",
        );
        await planWith(tenant, { tunnels: true }, { tunnelsPerMember: 3 });
      });

      await t.step(
        "a member sees their own; the owner everyone's",
        async () => {
          const { json: mine } = await member.call(
            "GET",
            "/tunnels/api",
            undefined,
            {
              "x-tenant-id": tenant.toHexString(),
            },
          );
          assert(mine.every((x: { mine: boolean }) => x.mine));
          const { json: all } = await owner.call("GET", "/tunnels/api");
          assert(all.some((x: { mine: boolean }) => !x.mine));
        },
      );
    } finally {
      if (previous === undefined) delete config.TUNNEL_DOMAIN;
      else config.TUNNEL_DOMAIN = previous;
      await tunnelModel.deleteMany({ tenant });
      await tunnelCodeModel.deleteMany({ tenant });
      await sshKeyModel.deleteMany({ tenant });
      if (memberId) await memberAccessModel.deleteOne({ _id: memberId });
      await tenantMemberModel.deleteMany({ tenant, user: member.user });
      await member.cleanup();
      await owner.cleanup();
    }
  },
});

Deno.test({
  name: "tunnels: a team lead allows their members and sees their tunnels",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const config = Env.getAll<Record<string, string>>();
    const previous = config.TUNNEL_DOMAIN;
    config.TUNNEL_DOMAIN = "tunnel.test-huruf.site";
    const owner = await testSession("tunnels-lead-owner");
    const lead = await testSession("tunnels-lead");
    const mate = await testSession("tunnels-mate");
    const other = await testSession("tunnels-other");
    const tenant = owner.tenantId;
    const as = { "x-tenant-id": tenant.toHexString() };
    const join = async (user: ObjectId, role: string, createdBy: ObjectId) =>
      (await tenantMemberModel.insertOne({
        tenant,
        user,
        role,
        createdBy,
        createdAt: new Date(),
        // deno-lint-ignore no-explicit-any
      } as any)).insertedId;
    const leadId = await join(lead.user, "lead", owner.user);
    const mateId = await join(mate.user, "member", lead.user);
    const otherId = await join(other.user, "member", owner.user);
    await planWith(tenant, { tunnels: true });
    const allow = (session: typeof owner, member: ObjectId, allowed = true) =>
      session.call(
        "PUT",
        `/access/api/members/${member}/tunnels`,
        { allowed },
        as,
      );

    try {
      await t.step(
        "a lead who may not open tunnels can't allow others",
        async () => {
          assertEquals((await allow(lead, mateId)).status, 403);
        },
      );

      await t.step(
        "allowed, a lead allows their own members only",
        async () => {
          assertEquals((await allow(owner, leadId)).status, 200);
          // Tunnels of their own don't let a lead allow their team: the owner does.
          assertEquals((await allow(lead, mateId)).status, 403);
          const team = (session: typeof owner, member: ObjectId) =>
            session.call(
              "PUT",
              `/access/api/members/${member}/teamTunnels`,
              { allowed: true },
              as,
            );
          assertEquals((await team(lead, leadId)).status, 403, "owner only");
          assertEquals((await team(owner, otherId)).status, 400, "no team");
          assertEquals((await team(owner, leadId)).status, 200);
          const { json: info } = await lead.call(
            "GET",
            "/tunnels/api/info",
            undefined,
            as,
          );
          assertEquals(info.allowTeam, true);
          assertEquals((await allow(lead, mateId)).status, 200);
          assertEquals(
            (await allow(lead, otherId)).status,
            404,
            "someone the lead didn't invite",
          );
        },
      );

      await t.step(
        "the lead sees and closes their member's tunnel",
        async () => {
          const made = await mate.call("POST", "/tunnels/api/code", {
            port: 5173,
          }, as);
          assertEquals(made.status, 200, JSON.stringify(made.json));
          const opened = await openTunnel({
            code: made.json.code,
            port: 40050,
          });
          const { json: list } = await lead.call(
            "GET",
            "/tunnels/api",
            undefined,
            as,
          );
          const row = list.find((x: { _id: string }) => x._id === opened.id);
          assert(row && !row.mine, "the lead sees it");
          const closed = await lead.call(
            "POST",
            `/tunnels/api/${opened.id}/close`,
            undefined,
            as,
          );
          assertEquals(closed.status, 200);
          const doc =
            (await tunnelModel.findOne({ _id: new ObjectId(opened.id) }))!;
          assertEquals([doc.status, doc.reason], [
            "closed",
            "Closed by their team lead",
          ]);
          // A plain member sees only their own.
          const { json: mine } = await other.call(
            "GET",
            "/tunnels/api",
            undefined,
            as,
          );
          assertEquals(mine.length, 0);
        },
      );

      await t.step(
        "outside working hours: no new tunnels, open ones close",
        async () => {
          const made = await mate.call("POST", "/tunnels/api/code", {
            port: 5173,
          }, as);
          assertEquals(made.status, 200, JSON.stringify(made.json));
          const opened = await openTunnel({
            code: made.json.code,
            port: 40051,
          });
          // Hours that start two hours from now (UTC).
          const h = (new Date().getUTCHours() + 2) % 24;
          const hh = (n: number) => String(n % 24).padStart(2, "0") + ":00";
          const hours = await owner.call(
            "PUT",
            `/access/api/members/${mateId}/schedule`,
            {
              schedule: {
                timezone: "UTC",
                windows: [{
                  days: [0, 1, 2, 3, 4, 5, 6],
                  from: hh(h),
                  to: hh(h + 1),
                }],
              },
            },
            as,
          );
          assertEquals(hours.status, 200, JSON.stringify(hours.json));

          const refused = await mate.call("POST", "/tunnels/api/code", {
            port: 5173,
          }, as);
          assertEquals(refused.status, 403);
          assertMatch(JSON.stringify(refused.json), /working hours/);
          const { close } = await tunnelHeartbeat([
            { id: opened.id, bytesIn: 0, bytesOut: 0 },
          ]);
          assertEquals(close, [opened.id]);
          const doc =
            (await tunnelModel.findOne({ _id: new ObjectId(opened.id) }))!;
          assertEquals(doc.reason, "Outside working hours");

          // "Allow now" opens them again.
          const now = await owner.call(
            "PUT",
            `/access/api/members/${mateId}/allowNow`,
            { hours: 1 },
            as,
          );
          assertEquals(now.status, 200, JSON.stringify(now.json));
          assertEquals(
            (await mate.call("POST", "/tunnels/api/code", { port: 5173 }, as))
              .status,
            200,
          );
        },
      );
    } finally {
      if (previous === undefined) delete config.TUNNEL_DOMAIN;
      else config.TUNNEL_DOMAIN = previous;
      await tunnelModel.deleteMany({ tenant });
      await tunnelCodeModel.deleteMany({ tenant });
      await memberAccessModel.deleteMany({ tenant });
      await tenantMemberModel.deleteMany({
        _id: { $in: [leadId, mateId, otherId] },
      });
      for (const s of [other, mate, lead, owner]) await s.cleanup();
    }
  },
});

Deno.test({
  name: "tunnels: an address gets 30 attempts every 10 minutes",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async () => {
    const remote = `203.0.113.${Math.floor(Math.random() * 250)}`;
    const statuses: number[] = [];
    for (let i = 0; i < 31; i++) {
      const res = await openTunnel({
        code: "caaaaaaaaaaaaaaaaaaaaaaaaaa",
        port: 40100,
        remote,
      }).catch((e) => e as Response);
      statuses.push((res as Response).status);
      if (i === 30) {
        assertMatch(await (res as Response).text(), /Too many tunnel attempts/);
      }
    }
    assertEquals(statuses.slice(0, 30).every((s) => s === 403), true);
  },
});
