import { Router } from "@/core/http/router.ts";
import { bodyAsJson, paramsAsJson } from "@/core/http/utils.ts";
import z from "zod";
import { ObjectId } from "mongodb";
import { createCRUD } from "@/core/utils/createCRUD.ts";
import { Response } from "@/core/http/response.ts";
import {
  tenantInputSchema,
  tenantModel,
  tenantSchema,
} from "@/schemas/tenant.ts";
import { withAuthSession } from "../utils/withAuthSession.ts";
import { Tenant } from "@/lib/tenant.ts";
import { Deletion } from "@/lib/deletion.ts";
import { DeletionActorType, DeletionKind } from "@/schemas/deletionRequest.ts";

export default new Router("/api", function tenants(router) {
  createCRUD({
    router,
    schema: tenantSchema,
    insertSchema: tenantInputSchema,
    model: tenantModel,
  }, {
    // Every mutation goes through the `Tenant` class instead, so the owner
    // member and the creation gate can never be bypassed. Only reads are
    // generated here.
    disable: {
      create: true,
      update: true,
      del: true,
    },
    isolationFields: async (req) => {
      const { user } = await withAuthSession(req);

      return {
        createdBy: user._id,
      };
    },
  });

  router.post("/", function create() {
    const $body = tenantInputSchema;
    const $return = z.object({
      tenantId: z.instanceof(ObjectId),
      memberId: z.instanceof(ObjectId),
    });

    return {
      shape: () => ({
        body: $body,
        return: $return,
      }),
      handler: async (req: Request) => {
        const body = $body.parse(await bodyAsJson(req));

        const { user } = await withAuthSession(req);

        const results = await Tenant.create({ input: body, user, req });

        return Response.json(results satisfies z.output<typeof $return>);
      },
    };
  });

  router.patch("/:id", function update() {
    const $params = z.object({
      id: z.string(),
    });

    const $body = tenantInputSchema.partial();

    return {
      shape: () => ({
        params: $params,
        body: $body,
      }),
      handler: async (req: Request) => {
        const params = $params.parse(paramsAsJson(req));
        const body = $body.parse(await bodyAsJson(req));

        const { user } = await withAuthSession(req);

        const { modifiedCount } = await Tenant.update({
          tenant: new ObjectId(params.id),
          input: body,
          createdBy: user._id,
        });

        // Same contract the generated handler had.
        if (!modifiedCount) throw new Error("No record updated!");

        return Response.ok();
      },
    };
  });

  /**
   * Schedules the tenant for deletion. Same route, same 200 as before, but it
   * no longer removes anything on the spot: handlers get to refuse, the owner
   * gets the grace period to change their mind, and the data goes when
   * retention ends. `Tenant.del` is still the immediate, unhooked delete and
   * is what the purge itself uses.
   */
  router.del("/:id", function del() {
    const $params = z.object({
      id: z.string(),
    });

    const $body = z.object({
      reason: z.string().max(1000).optional(),
    }).optional();

    const $return = z.object({
      _id: z.instanceof(ObjectId),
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

        const tenant = new ObjectId(params.id);

        // The owner's, as before: `Tenant.del` was scoped by `createdBy`.
        const owned = await tenantModel.countDocuments({
          _id: tenant,
          createdBy: user._id,
        });

        if (!owned) throw Response.notFound("Tenant not found!");

        const record = await Deletion.request({
          kind: DeletionKind.Tenant,
          target: tenant,
          actor: user._id,
          actorType: DeletionActorType.Self,
          reason: body?.reason,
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

  /** Cancels a tenant deletion during its grace period. */
  router.post("/:id/restore", function restore() {
    const $params = z.object({
      id: z.string(),
    });

    return {
      shape: () => ({
        params: $params,
      }),
      handler: async (req: Request) => {
        const params = $params.parse(paramsAsJson(req));

        const { user } = await withAuthSession(req);

        const tenant = new ObjectId(params.id);

        const owned = await tenantModel.countDocuments({
          _id: tenant,
          createdBy: user._id,
        });

        if (!owned) throw Response.notFound("Tenant not found!");

        await Deletion.restore({
          kind: DeletionKind.Tenant,
          target: tenant,
          actor: user._id,
          actorType: DeletionActorType.Self,
          req,
        });

        return Response.ok();
      },
    };
  });
}).group("IAM");
