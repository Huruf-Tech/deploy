import { Router } from "@/core/http/router.ts";
import { Response } from "@/core/http/response.ts";
import z from "zod";
import { userModel, userSchema } from "@/schemas/user.ts";
import { withAuthSession } from "@/utils/withAuthSession.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";
import { bodyAsJson } from "@/core/http/utils.ts";
import { SMS } from "@/lib/sms.ts";
import { mongodb } from "@/database.ts";
import { auth } from "@/lib/auth.ts";
import { Mailer } from "@/lib/mailer.ts";
import { Deletion, deletionConfig, isSignInFresh } from "@/lib/deletion.ts";
import { withRateLimit } from "@/utils/withRateLimit.ts";
import { DeletionActorType, DeletionKind } from "@/schemas/deletionRequest.ts";
import { exportUser } from "@/lib/dataExport.ts";

export default new Router("/api", function me(router) {
  router.get("/", function get() {
    const $return = userSchema.extend({
      _id: $objectId,
    });

    return {
      shape: () => ({
        return: $return,
      }),
      handler: async (req: Request) => {
        const { user } = await withAuthSession(req);

        return Response.json(user satisfies z.output<typeof $return>);
      },
    };
  });

  router.del("/", function del() {
    const $body = z.object({
      reason: z.string().max(1000).optional(),
      /**
       * Re-authentication, for a session older than the configured age. The
       * password is verified through better-auth; anything else (an emailed
       * code, a TOTP, a passkey) goes through `Deletion.verifyFreshness`,
       * which receives this whole body.
       */
      password: z.string().optional(),
    }).loose().optional();

    const $return = z.object({
      _id: $objectId,
      graceEndsAt: z.date(),
      purgeAt: z.date(),
    });

    return {
      shape: () => ({
        body: $body,
        return: $return,
      }),
      handler: async (req: Request) => {
        const body = $body.parse(await bodyAsJson(req).catch(() => undefined));

        const { user, session } = await withAuthSession(req);

        const config = await deletionConfig(DeletionKind.User);

        // Attempts are capped per account: this route sends email, writes a
        // record and revokes credentials, so it is worth shielding even
        // though it is authenticated.
        await withRateLimit({
          key: `me.del:${user._id}`,
          limit: config.rateLimit,
          windowSeconds: config.rateWindowSeconds,
        });

        // A recent sign-in, so a stolen credential cannot delete an account —
        // or, failing that, something only the account holder could supply.
        // An API key or an OAuth token has no sign-in behind it at all, so it
        // is never fresh and always has to re-authenticate.
        if (!isSignInFresh(session, config.recentSignInSeconds)) {
          const fresh = body?.password
            ? await auth.api.verifyPassword({
              body: { password: body.password },
              headers: req.headers,
            }).then((result) => result?.status === true).catch(() => false)
            : await Deletion.verifyFreshness?.({ user, req, body }) ?? false;

          if (!fresh) {
            throw Response.forbidden(
              "Confirm your password, or sign in again, to delete your account.",
            );
          }
        }

        const record = await Deletion.request({
          kind: DeletionKind.User,
          target: user._id,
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

  router.get("/export", function exportData() {
    const $return = z.record(z.string(), z.any());

    return {
      shape: () => ({
        return: $return,
      }),
      handler: async (req: Request) => {
        const { user } = await withAuthSession(req);

        return Response.json(await exportUser({ user }));
      },
    };
  });

  router.patch("/email", function setEmail() {
    const $body = z.object({
      newEmail: z.email(),
      callbackURL: z.string().optional(),
    });

    return {
      shape: () => ({
        body: $body,
      }),
      handler: async (req: Request) => {
        const body = $body.parse(await bodyAsJson(req));

        const { user } = await withAuthSession(req);

        // better-auth sends the verification link to the NEW address and
        // flips the email only once it is clicked. It needs the session
        // cookies, which `lib/authBridge.ts` supplies for bearer/API-key
        // callers too.
        await auth.api.changeEmail({
          body,
          headers: req.headers,
        });

        // Losing an address must not be silent: whoever holds the old one
        // hears about it even if they never see the new mailbox.
        await Mailer.send({
          template: "emailChangeRequested",
          to: user.email,
          subject: "Your email address is being changed",
          html: `
          <p>A request was made to change the email address on your account to
          ${body.newEmail}.</p>
          <p>If this was not you, contact support immediately.</p>
          `,
          newEmail: body.newEmail,
          // deno-lint-ignore no-explicit-any
        } as any).catch(() => {
          // The change is already under way; an SMTP outage must not undo it.
        });

        return Response.ok();
      },
    };
  });

  router.patch("/phone-number", function setPhoneNumber() {
    const $body = z.object({
      phoneNumber: z.e164(),
    });

    return {
      shape: () => ({
        body: $body,
      }),
      handler: async (req: Request) => {
        const body = $body.parse(await bodyAsJson(req));

        const { user } = await withAuthSession(req);

        const code = Math.floor(Math.random() * 900000) + 100000;

        await mongodb.withSession((session) =>
          session.withTransaction(async () => {
            const { modifiedCount } = await userModel.updateOne(
              {
                _id: user._id,
                phoneNumber: { $ne: body.phoneNumber },
                $or: [
                  {
                    phoneNumberVerified: false,
                    phoneNumberVerificationRequestAt: {
                      $lt: new Date(Date.now() - 60 * 1000), // 1 minute
                    },
                  },
                  {
                    phoneNumberVerified: {
                      $exists: false,
                    },
                    phoneNumberVerificationRequestAt: {
                      $exists: false,
                    },
                  },
                ],
              },
              {
                $set: {
                  phoneNumber: body.phoneNumber,
                  phoneNumberVerified: false,
                  phoneNumberVerificationCode: code.toString(),
                  phoneNumberVerificationRequestAt: new Date(),
                },
              },
              { session },
            );

            if (modifiedCount === 0) {
              return Response.badRequest(
                "You can only request a new verification code once per minute.",
              );
            }

            await SMS.send({
              to: body.phoneNumber,
              text: `Your verification code is: ${code}`,
            });
          })
        );

        return Response.ok();
      },
    };
  });

  router.patch("/phone-number/verify", function verifyPhoneNumber() {
    const $body = z.object({
      code: z.string(),
    });

    return {
      shape: () => ({
        body: $body,
      }),
      handler: async (req: Request) => {
        const body = $body.parse(await bodyAsJson(req));

        const { user } = await withAuthSession(req);

        const { modifiedCount } = await userModel.updateOne(
          {
            _id: user._id,
            phoneNumberVerificationCode: body.code,
            phoneNumberVerified: false,
          },
          {
            $set: {
              phoneNumberVerified: true,
            },
          },
        );

        if (modifiedCount === 0) {
          return Response.badRequest("Invalid verification code.");
        }

        return Response.ok();
      },
    };
  });
});
