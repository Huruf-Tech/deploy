import z from "zod";
import { Router } from "@/core/http/router.ts";
import { $objectId, createCRUD } from "@/core/utils/createCRUD.ts";
import {
  tenantMemberModel,
  tenantMemberSchema,
} from "@/schemas/tenantMember.ts";
import { bodyAsJson } from "@/core/http/utils.ts";
import { withAuthSession } from "../utils/withAuthSession.ts";
import { mongodb } from "@/database.ts";
import { tenantInviteModel } from "../schemas/tenantInvite.ts";
import { withTenant } from "../utils/withTenant.ts";
import { subRolesOf } from "../utils/withAuthGuard.ts";
import { withCachedOnRequest } from "../utils/withCachedOnRequest.ts";
import { Tenant } from "@/lib/tenant.ts";
import { Response } from "@/core/http/response.ts";
import { ClientSession, ObjectId } from "mongodb";

export default new Router("/api", function tenantMembers(router) {
  const tenantMemberInputSchema = z.object({
    invite: $objectId,
  });

  /**
   * The member a `DELETE` is about, read while the row still exists.
   *
   * `afterDel` needs its `user` to find the people it invited, and by then the
   * row is gone — so `beforeDel` reads it and this memoizes the read for both.
   */
  const removedMember = (
    req: Request,
    _id: ObjectId,
    session?: ClientSession,
  ) =>
    withCachedOnRequest(
      req,
      "removedMember",
      () => tenantMemberModel.findOne({ _id }, { session }),
    );

  /**
   * Who a caller may see and manage: the owner, the whole workspace;
   * everybody else, only the members they invited themselves — for
   * `patch`/`delete` because a lead has no business re-roling a peer, and for
   * `get`/`count` because the member list carries every joined user's email
   * address.
   *
   * Shared by the CRUD and by `/roles` so the two cannot drift apart.
   */
  const visibleMembers = async (req: Request) => {
    const { tenant, member, user } = await withTenant(req);

    if (member.isOwner && user._id.equals(tenant.createdBy)) {
      return { tenant: tenant._id };
    }

    return { tenant: tenant._id, createdBy: user._id };
  };

  /**
   * The roles each visible member may be set to, keyed by member id.
   *
   * Registered before `createCRUD`, whose `{/:id}` would otherwise swallow
   * `/roles` — the same reason its own `/count` goes first.
   *
   * A member's assignable set is decided by **their own inviter**, not by the
   * caller (see `beforeUpdate`), so it differs from row to row and no client
   * can work it out from `accessControlPolicies.myPolicies`, which only ever
   * knows the caller's own. Driving a members table from this is what stops it
   * offering a role the `PATCH` will refuse, or hiding one it would accept.
   */
  router.get("/roles", function roles() {
    const $return = z.object({
      results: z.record(z.string(), z.array(z.string())),
    });

    return {
      shape: () => ({
        return: $return,
      }),
      handler: async (req: Request) => {
        const { tenant, owner } = await withTenant(req);

        const visible = await tenantMemberModel.find(
          await visibleMembers(req),
          { projection: { createdBy: 1, isOwner: 1 } },
        ).toArray();

        const inviters = await tenantMemberModel.find({
          tenant: tenant._id,
          user: { $in: visible.map((row) => row.createdBy) },
        }, { projection: { user: 1, role: 1 } }).toArray();

        const roleByUser = new Map(
          inviters.map((row) => [row.user.toString(), row.role]),
        );

        const results: Record<string, string[]> = {};

        for (const row of visible) {
          // The owner's membership carries no role and never goes through the
          // cascade, so there is nothing to set on it — `beforeUpdate` refuses
          // it too.
          results[row._id.toString()] = row.isOwner ? [] : await subRolesOf(
            roleByUser.get(row.createdBy.toString()) ?? owner.role,
          );
        }

        return Response.json(
          { results } satisfies z.infer<typeof $return>,
        );
      },
    };
  });

  createCRUD({
    router,
    schema: tenantMemberSchema,
    insertSchema: tenantMemberInputSchema,
    updateSchema: tenantMemberSchema.pick({
      role: true,
      expiresAt: true,
    }),
    model: tenantMemberModel,
  }, {
    disable: {
      create: true,
    },
    hooks: {
      // A member's role is an authority level: the RBAC cascade in
      // `withAuthGuard` resolves an invitee's effective role from their
      // inviter's and their own member role. Without this gate the free-form
      // `role` lets a tenant owner set their own (and their invitees') member
      // role to `admin`, whose policy is `root ["*"]`, escalating to full
      // access.
      //
      // What it is checked against is **this member's inviter's** delegatable
      // set, not the caller's. The two are the same for everybody except an
      // owner editing somebody further down the tree, and there the caller's
      // set was simply the wrong question — in both directions:
      //
      //   - the owner was refused a role the member's own lead could hand out
      //     perfectly well, so an owner could not re-role a sub-member at all;
      //   - and the owner *could* save a role from their own set that the
      //     member's lead cannot delegate, which `withAuthGuard` then refuses
      //     on every request, leaving a member denied everything with nothing
      //     to show why.
      async beforeUpdate({ _id, data, session }, req) {
        if (data.role === undefined) return;

        const { tenant, owner } = await withTenant(req);

        const member = await tenantMemberModel.findOne({
          _id,
          tenant: tenant._id,
        }, { session });

        // Not this tenant's row. The update carries the isolation filter, so
        // it matches nothing and `createCRUD` reports that.
        if (!member) return;

        // The owner's membership carries no role by design: `withTenant`
        // short circuits the cascade for them, so nothing would ever read it.
        // Refusing keeps this in step with what `/roles` offers for that row,
        // which is nothing.
        if (member.isOwner) {
          throw Response.badRequest(
            "The owner's membership has no role to set.",
          );
        }

        const parent = await tenantMemberModel.findOne({
          tenant: tenant._id,
          user: member.createdBy,
        }, { session });

        // Exactly how `withAuthGuard` resolves it: the inviter's member role,
        // falling back to the owner's global role for somebody the owner
        // invited (the owner's own membership carries no role).
        const allowed = await subRolesOf(parent?.role ?? owner.role);

        if (!allowed.includes(data.role)) {
          throw Response.badRequest(
            allowed.length
              ? `Invalid sub-role selected. Whoever invited this member may only delegate: ${
                allowed.join(", ")
              }.`
              : "Invalid sub-role selected. Whoever invited this member cannot delegate any role.",
          );
        }
      },
      async beforeDel({ _id, session }, req) {
        const member = await removedMember(req, _id, session);

        // Removing the owner's own membership would cascade through everyone
        // they invited, i.e. the whole tenant, and leave a tenant nobody owns.
        if (member?.isOwner) {
          throw Response.badRequest(
            "The owner's membership cannot be removed. Delete the tenant instead.",
          );
        }
      },
      async afterDel({ _id, results, session }, req) {
        // `createCRUD` skips its own check when this hook exists.
        if (!results.deletedCount) {
          throw new Error("No record deleted!", { cause: results });
        }

        // Memoized: this is the read `beforeDel` already did, pre-delete.
        const member = await removedMember(req, _id);

        if (!member) return;

        await Tenant.removeInvitees({
          tenant: member.tenant,
          user: member.user,
          databaseSession: session,
        });
      },
    },
    isolationFields: visibleMembers,
  });

  router.post("/", function create() {
    const $body = tenantMemberInputSchema;
    const $return = z.object({
      _id: $objectId,
    });

    return {
      shape: () => ({
        body: $body,
        return: $return,
      }),
      handler: async (req: Request) => {
        const { user } = await withAuthSession(req);

        const body = $body.parse(await bodyAsJson(req));

        return Response.json(
          (await mongodb.withSession((_) =>
            _.withTransaction(async (session) => {
              const invite = await tenantInviteModel.findOneAndDelete({
                _id: body.invite,
                email: user.email,
              }, { session });

              if (!invite) {
                throw new Error("Invite not found");
              }

              const { insertedId } = await tenantMemberModel.insertOne(
                tenantMemberSchema.strictParse({
                  user: user._id,
                  email: invite.email,
                  role: invite.role,
                  tenant: invite.tenant,
                  isOwner: false,
                  ...(invite.membershipExpiresAt
                    ? { expiresAt: invite.membershipExpiresAt }
                    : {}),
                  createdBy: invite.createdBy,
                }),
                { session },
              );

              return { _id: insertedId };
            })
          )) satisfies z.output<
            typeof $return
          >,
        );
      },
    };
  });
}).group("IAM");
