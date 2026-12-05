// deno-lint-ignore-file no-explicit-any
import z from "zod";
import { Router } from "@/core/http/router.ts";
import { $objectId, createCRUD } from "@/core/utils/createCRUD.ts";
import { userModel, userSchema } from "@/schemas/user.ts";
import { auth } from "@/lib/auth.ts";
import { bodyAsJson, paramsAsJson } from "@/core/http/utils.ts";
import { Response } from "@/core/http/response.ts";
import { withAuthSession } from "@/utils/withAuthSession.ts";
import { tenantModel } from "@/schemas/tenant.ts";
import { tenantMemberModel } from "@/schemas/tenantMember.ts";
import { Deletion } from "@/lib/deletion.ts";
import { DeletionActorType, DeletionKind } from "@/schemas/deletionRequest.ts";
import { exportUser } from "@/lib/dataExport.ts";
import { Events } from "@/lib/events.ts";

export default new Router("/api", function users(router) {
  const userInputSchema = z.object({
    email: z.email(),
    password: z.string().optional(),
    name: z.string(),
    role: z.string().optional(),
    metadata: z.record(z.string(), z.any()).optional(),
  });

  router.post("/", function create() {
    const $body = userInputSchema;
    const $return = z.object({
      _id: z.string(),
    });

    return {
      shape: () => ({
        body: $body,
        return: $return,
      }),
      handler: async (req: Request) => {
        const body = $body.parse(await bodyAsJson(req));

        const newUser = await auth.api.createUser({
          body: {
            email: body.email,
            password: body.password,
            name: body.name,
            role: body.role as any,
            data: body.metadata,
          },
        });

        return Response.json(
          { _id: newUser.user.id } satisfies z.output<typeof $return>,
        );
      },
    };
  });

  router.patch("/:id", function update() {
    const $params = z.object({
      id: $objectId,
    });
    const $body = userInputSchema.omit({
      password: true,
    });

    return {
      shape: () => ({
        params: $params,
        body: $body,
      }),
      handler: async (req: Request) => {
        const params = $params.parse(paramsAsJson(req));
        const body = $body.parse(await bodyAsJson(req));

        await auth.api.adminUpdateUser({
          body: {
            userId: params.id.toString(),
            data: body,
          },
          // This endpoint requires session cookies.
          headers: req.headers,
        });

        return Response.ok();
      },
    };
  });

  router.post("/ban/:id", function ban() {
    const $params = z.object({
      id: $objectId,
    });
    const $body = z.object({
      reason: z.string(),
      banExpiresInSeconds: z.number().optional(),
    });

    return {
      shape: () => ({
        params: $params,
        body: $body,
      }),
      handler: async (req: Request) => {
        const params = $params.parse(paramsAsJson(req));
        const body = $body.parse(await bodyAsJson(req));

        await auth.api.banUser({
          body: {
            userId: params.id,
            banReason: body.reason,
            banExpiresIn: body.banExpiresInSeconds,
          },
          // This endpoint requires session cookies.
          headers: req.headers,
        });

        return Response.ok();
      },
    };
  });

  router.post("/unban/:id", function unban() {
    const $params = z.object({
      id: $objectId,
    });

    return {
      shape: () => ({
        params: $params,
      }),
      handler: async (req: Request) => {
        const params = $params.parse(paramsAsJson(req));

        await auth.api.unbanUser({
          body: {
            userId: params.id,
          },
          // This endpoint requires session cookies.
          headers: req.headers,
        });

        return Response.ok();
      },
    };
  });

  router.del("/:id", function del() {
    const $params = z.object({
      id: $objectId,
    });
    const $body = z.object({
      reason: z.string().max(1000).optional(),
      /** Skip the grace period, for "delete it now" requests. */
      immediate: z.boolean().optional(),
    }).optional();

    const $return = z.object({
      _id: $objectId,
      graceEndsAt: z.date(),
      purgeAt: z.date(),
    });

    return {
      shape: () => ({
        params: $params,
        body: $body,
        return: $return,
      }),
      handler: async (req: Request) => {
        const params = $params.parse(paramsAsJson(req));
        const body = $body.parse(await bodyAsJson(req).catch(() => undefined));

        const { user } = await withAuthSession(req);

        // An admin deleting themselves here would skip the recent-sign-in
        // check and lock the platform's own door behind them.
        if (user._id.equals(params.id)) {
          throw Response.badRequest(
            "Delete your own account through DELETE /me/api/ instead.",
          );
        }

        const record = await Deletion.request({
          kind: DeletionKind.User,
          target: params.id,
          actor: user._id,
          actorType: DeletionActorType.Admin,
          reason: body?.reason,
          immediate: body?.immediate,
          req,
        });

        return Response.json(
          {
            _id: record._id,
            graceEndsAt: record.graceEndsAt,
            purgeAt: record.purgeAt,
          } satisfies z.output<typeof $return>,
        );
      },
    };
  });

  router.post("/:id/restore", function restore() {
    const $params = z.object({
      id: $objectId,
    });

    return {
      shape: () => ({
        params: $params,
      }),
      handler: async (req: Request) => {
        const params = $params.parse(paramsAsJson(req));

        const { user } = await withAuthSession(req);

        await Deletion.restore({
          kind: DeletionKind.User,
          target: params.id,
          actor: user._id,
          actorType: DeletionActorType.Admin,
          req,
        });

        return Response.ok();
      },
    };
  });

  router.get("/:id/export", function exportData() {
    const $params = z.object({
      id: $objectId,
    });
    const $return = z.record(z.string(), z.any());

    return {
      shape: () => ({
        params: $params,
        return: $return,
      }),
      handler: async (req: Request) => {
        const params = $params.parse(paramsAsJson(req));

        await withAuthSession(req);

        return Response.json(await exportUser({ user: params.id }));
      },
    };
  });

  router.patch("/:id/email", function setEmail() {
    const $params = z.object({
      id: $objectId,
    });
    const $body = z.object({
      email: z.email(),
    });

    return {
      shape: () => ({
        params: $params,
        body: $body,
      }),
      handler: async (req: Request) => {
        const params = $params.parse(paramsAsJson(req));
        const body = $body.parse(await bodyAsJson(req));

        const target = await userModel.findOne({ _id: params.id });

        if (!target) throw Response.notFound("The user was not found!");

        // Correcting an address by hand, for the cases self-service cannot
        // reach: a typo in a domain nobody can receive mail at.
        if (target.email !== body.email) {
          const taken = await userModel.countDocuments({ email: body.email });

          if (taken) {
            throw Response.badRequest("That email address is already in use.");
          }

          await userModel.updateOne({ _id: params.id }, {
            $set: {
              email: body.email,
              // Set for them, so unverified until they prove they hold it.
              emailVerified: false,
              updatedAt: new Date(),
            },
          });

          await Events.emit("user.email.changed", {
            user: params.id,
            email: body.email,
            previousEmail: target.email,
            actorType: "admin",
          });
        }

        return Response.ok();
      },
    };
  });

  router.post("/add/fcm-token", function addFcmToken() {
    const $body = z.object({
      token: z.string(),
    });

    const $return = z.object({
      id: $objectId,
    });

    return {
      shape: () => ({
        body: $body,
        return: $return,
      }),
      handler: async (req: Request) => {
        const body = $body.parse(await bodyAsJson(req));
        const { user } = await withAuthSession(req);

        await userModel.updateOne(
          { _id: user._id },
          { $addToSet: { fcmTokens: body.token } },
        );

        return Response.json(
          { id: user._id } satisfies z.output<typeof $return>,
        );
      },
    };
  });

  router.get("/:id/tenants", function getUserTenants() {
    const $params = z.object({
      id: $objectId,
    });
    const $return = z.array(z.object({
      _id: z.string(),
      name: z.string(),
    }));

    return {
      shape: () => ({
        params: $params,
        return: $return,
      }),
      handler: async (req: Request) => {
        const params = $params.parse(paramsAsJson(req));
        await withAuthSession(req);

        // Find all memberships for this user
        const memberships = await tenantMemberModel.find({ user: params.id })
          .toArray();
        const tenantIds = memberships.map((m) => m.tenant);

        // Find all tenants corresponding to those memberships
        const tenants = await tenantModel.find({ _id: { $in: tenantIds } })
          .toArray();

        return Response.json(
          tenants.map((t) => ({
            _id: t._id.toString(),
            name: t.name,
          })) satisfies z.output<typeof $return>,
        );
      },
    };
  });

  createCRUD({
    router,
    schema: userSchema,
    insertSchema: userInputSchema,
    model: userModel,
  }, {
    disable: {
      create: true,
      del: true,
      update: true,
    },
  });
}).group("Admin");
