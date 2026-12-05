import z from "zod";
import { Router } from "@/core/http/router.ts";
import { $objectId, createCRUD } from "@/core/utils/createCRUD.ts";
import { bodyAsJson, paramsAsJson } from "@/core/http/utils.ts";
import { Response } from "@/core/http/response.ts";
import {
  DeletionActorType,
  DeletionKind,
  deletionRequestModel,
  deletionRequestSchema,
} from "@/schemas/deletionRequest.ts";
import { Deletion, deletionConfig } from "@/lib/deletion.ts";
import { withAuthSession } from "@/utils/withAuthSession.ts";
import { clientAddress, withRateLimit } from "@/utils/withRateLimit.ts";

export default new Router("/api", function deletionRequests(router) {
  /**
   * Cancelling by the emailed link, which has to work with no session at all:
   * requesting a deletion revokes every credential the account had, so the
   * person clicking it cannot be signed in (unless signing in is itself the
   * cancellation, which is the other route).
   *
   * The token is the authentication. It is single-use in effect — cancelling
   * clears it — and it is cleared when the grace period ends, so an old email
   * cannot cancel a deletion that is already final.
   *
   * Needs `deletionRequests.cancel` in the `public` policy; the seed script
   * adds it.
   */
  router.post("/cancel", function cancel() {
    const $body = z.object({
      token: z.string().min(8).max(100),
    });

    return {
      shape: () => ({
        body: $body,
      }),
      handler: async (req: Request) => {
        const body = $body.parse(await bodyAsJson(req));

        // Unauthenticated and token-guessable, so it is capped per address.
        // Keyed on the client IP, which is spoofable behind a proxy - a speed
        // bump against guessing, not an authorisation check. The token is 128
        // bits of randomness; this is the belt to its braces.
        const config = await deletionConfig(DeletionKind.User);

        await withRateLimit({
          key: `deletionRequests.cancel:${clientAddress(req)}`,
          limit: config.rateLimit * 2,
          windowSeconds: config.rateWindowSeconds,
        });

        const record = await deletionRequestModel.findOne({
          cancelToken: body.token,
        });

        if (!record) {
          throw Response.badRequest("This cancellation link is not valid.");
        }

        await Deletion.restore({
          request: record._id,
          token: body.token,
          // Whoever holds the mailbox is the account holder.
          actor: record.kind === "user" ? record.target : undefined,
          actorType: DeletionActorType.Self,
          req,
        });

        return Response.ok();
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
          request: params.id,
          actor: user._id,
          actorType: DeletionActorType.Admin,
          req,
        });

        return Response.ok();
      },
    };
  });

  /** The person asked for it now rather than in 30 days. */
  router.post("/:id/expedite", function expedite() {
    const $params = z.object({
      id: $objectId,
    });

    return {
      shape: () => ({
        params: $params,
      }),
      handler: async (req: Request) => {
        const params = $params.parse(paramsAsJson(req));

        await withAuthSession(req);

        const record = await Deletion.expedite(params.id);

        return Response.json({
          status: record.status,
          purgeAt: record.purgeAt,
        });
      },
    };
  });

  /** Clears failed steps so the next run (or this call) retries them. */
  router.post("/:id/retry", function retry() {
    const $params = z.object({
      id: $objectId,
    });

    return {
      shape: () => ({
        params: $params,
      }),
      handler: async (req: Request) => {
        const params = $params.parse(paramsAsJson(req));

        await withAuthSession(req);

        const record = await Deletion.retry(params.id);

        return Response.json({
          status: record?.status,
          steps: record?.steps ?? [],
        });
      },
    };
  });

  /**
   * Moves every due deletion along. The same work as
   * `deno task deletions:process`, for a deployment whose scheduler can only
   * make an HTTP request.
   */
  router.post("/process", function process() {
    return {
      shape: () => ({}),
      handler: async (req: Request) => {
        await withAuthSession(req);

        return Response.json(await Deletion.process());
      },
    };
  });

  // Read-only: a deletion is requested through `me`, `users` or `tenants`,
  // never by writing a record.
  createCRUD({
    router,
    schema: deletionRequestSchema,
    model: deletionRequestModel,
  }, {
    disable: {
      create: true,
      update: true,
      del: true,
    },
    // The token is the one secret on the record.
    projection: { cancelToken: 0 },
  });
}).group("Admin");
