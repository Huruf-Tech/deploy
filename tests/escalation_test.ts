import { assertEquals, assertNotEquals } from "@std/assert";
import { mongodb } from "@/database.ts";
import { testSession } from "./_session.ts";

// The 2026-11-28 report: an owner set their own and their invitee's member
// role to `admin`, the RBAC cascade resolved that to `root ["*"]`, and `*`
// created a platform admin. Every link must now fail.
Deno.test({
  name: "rbac: a workspace can't promote itself to admin",
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const owner = await testSession("esc-owner");
    const member = await testSession("esc-member");
    const members = mongodb.db().collection("tenantMembers");
    const users = mongodb.db().collection("users");
    const asMember = (method: string, path: string, body?: unknown) =>
      member.call(method, path, body, { "x-tenant-id": owner.tenant });
    const createAdmin = () =>
      asMember("POST", "/users/api", {
        email: `esc-admin-${Date.now()}@example.com`,
        password: "Passw0rd!long",
        name: "x",
        role: "admin",
      });

    try {
      const invite = await owner.call("POST", "/tenantInvites/api", {
        email: member.email,
        role: "operator",
        url: "http://localhost/invite/{{_id}}",
      });
      assertEquals(invite.status, 200, JSON.stringify(invite.json));
      const memberId = (await member.call("POST", "/tenantMembers/api", {
        invite: invite.json._id,
      })).json._id;
      const ownerRecord = await members.findOne({
        tenant: owner.tenantId,
        user: owner.user,
      });

      await t.step("the owner can't set admin on a member record", async () => {
        for (const id of [ownerRecord!._id, memberId]) {
          const res = await owner.call("PATCH", `/tenantMembers/api/${id}`, {
            role: "admin",
          });
          assertNotEquals(res.status, 200, JSON.stringify(res.json));
        }
        const stored = await members.find({ tenant: owner.tenantId })
          .toArray();
        assertEquals(stored.filter((m) => m.role === "admin").length, 0);
      });

      await t.step("legacy admin records grant nothing", async () => {
        // As the attack left them, written before the write-time check.
        await members.updateMany({ tenant: owner.tenantId }, {
          $set: { role: "admin" },
        });
        const res = await createAdmin();
        assertEquals(res.status, 403, JSON.stringify(res.json));
        assertEquals(
          await users.countDocuments({ role: "admin", name: "x" }),
          0,
        );
        // The refused record is reported (PLAN §31.2).
        const reported = await mongodb.db().collection("securityEvents")
          .findOne({ kind: "memberRoleRefused", user: member.user });
        assertEquals(reported?.severity, "high");
      });

      await t.step("an operator still works", async () => {
        await members.updateMany({ tenant: owner.tenantId }, {
          $unset: { role: "" },
        });
        await members.updateOne({ _id: memberId }, {
          $set: { role: "operator" },
        });
        await member.stepUp();
        assertNotEquals(
          (await asMember("POST", "/streams/api/terminal/host", {})).status,
          403,
        );
        assertEquals((await createAdmin()).status, 403);
      });
    } finally {
      await users.deleteMany({ name: "x", email: /^esc-admin-/ });
      await mongodb.db().collection("securityEvents").deleteMany({
        user: { $in: [owner.user, member.user] },
      });
      await member.cleanup();
      await owner.cleanup();
    }
  },
});
