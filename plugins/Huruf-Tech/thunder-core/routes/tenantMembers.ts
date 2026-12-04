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
import { withAuthGuard } from "../utils/withAuthGuard.ts";
import { withCachedOnRequest } from "../utils/withCachedOnRequest.ts";
import { Tenant } from "../lib/tenant.ts";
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
      // access. Same check `tenantInvites` already applies on create: a role
      // may only be set to one the caller is allowed to delegate.
      async beforeUpdate({ data }, req) {
        if (data.role === undefined) return;

        const { subRoles } = await withAuthGuard(req);

        if (!subRoles.includes(data.role)) {
          throw Response.badRequest("Invalid sub-role selected");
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
    isolationFields: async (req) => {
      const { tenant, member, user } = await withTenant(req);

      // The owner manages the whole workspace. Everybody else is scoped to the
      // members they invited themselves — for `patch`/`delete` because a lead
      // has no business re-roling a peer, and for `get`/`count` because the
      // member list carries every joined user's email address.
      if (member.isOwner && user._id.equals(tenant.createdBy)) {
        return { tenant: tenant._id };
      }

      return { tenant: tenant._id, createdBy: user._id };
    },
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
