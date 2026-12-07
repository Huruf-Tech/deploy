import z from "zod";
import { Router } from "@/core/http/router.ts";
import { Response } from "@/core/http/response.ts";
import { bodyAsJson } from "@/core/http/utils.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";
import { accessIn, assertServer, SHELL } from "@/lib/access/access.ts";
import { auditNote } from "@/lib/audit/audit.ts";
import { withAuthSession } from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import {
  attackMode,
  isAttackModeAdmin,
  setAttackMode,
} from "@/lib/security/attackMode.ts";
import {
  hasFreshStepUp,
  isCookieSession,
  passkeyStepUp,
  passkeyStepUpOptions,
  refuseWithoutStepUp,
  stepUp,
  unlockShell,
} from "@/lib/security/stepUp.ts";

/** Attack mode and fresh 2FA (PLAN §31). */
export default new Router("/api", function security(router) {
  const $state = z.object({
    on: z.boolean(),
    since: z.date().optional(),
    by: z.string().optional(),
    reason: z.string().optional(),
    canControl: z.boolean().describe(
      "This account is listed in ATTACK_MODE_ADMINS",
    ),
  });

  const stateFor = async (req: Request) => {
    const session = await withAuthSession(req, true);
    const { on, since, by, reason } = await attackMode();
    const canControl = !!session && isCookieSession(session) &&
      isAttackModeAdmin(session.user._id);
    return {
      on,
      ...(on ? { since, by, reason } : {}),
      canControl,
    } satisfies z.output<typeof $state>;
  };

  // Every dashboard shows a banner while it's on.
  router.get("/state", function state() {
    return {
      shape: () => ({ return: $state }),
      handler: async (req) => Response.json(await stateFor(req)),
    };
  });

  // Easy on, hard off: turning it off needs a fresh 2FA code.
  router.put("/attackMode", function setAttack() {
    const $body = z.object({
      on: z.boolean(),
      reason: z.string().max(300).optional(),
    });

    return {
      shape: () => ({ body: $body, return: $state }),
      handler: async (req) => {
        const body = $body.parse(await bodyAsJson(req));
        const session = await withAuthSession(req);
        if (
          !isCookieSession(session) || !isAttackModeAdmin(session.user._id)
        ) {
          throw Response.forbidden(
            "Only the admins in ATTACK_MODE_ADMINS can switch attack mode",
          );
        }
        if (!body.on && !await hasFreshStepUp(session)) {
          return await refuseWithoutStepUp(session);
        }
        await setAttackMode(body.on, {
          by: session.user.email ?? session.user._id.toHexString(),
          reason: body.reason,
          user: session.user._id,
          req,
        });
        return Response.json(await stateFor(req));
      },
    };
  });

  // A passkey instead of a code (PLAN §31.3): a challenge, then its answer.
  router.post("/stepUp/passkey/options", function passkeyOptions() {
    return {
      shape: () => ({
        return: z.record(z.string(), z.unknown()).describe(
          "WebAuthn request options (JSON), for navigator.credentials.get",
        ),
      }),
      handler: async (req) => Response.json(await passkeyStepUpOptions(req)),
    };
  });

  router.post("/stepUp/passkey", function confirmPasskey() {
    const $body = z.object({
      response: z.record(z.string(), z.unknown()).describe(
        "The credential's toJSON()",
      ),
    });
    const $return = z.object({ until: z.date() });
    return {
      shape: () => ({ body: $body, return: $return }),
      handler: async (req) => {
        const { response } = $body.parse(await bodyAsJson(req));
        return Response.json({
          until: await passkeyStepUp(
            req,
            response as unknown as Parameters<typeof passkeyStepUp>[1],
          ),
        });
      },
    };
  });

  // A code from the authenticator app, good for 10 minutes on this session.
  router.post("/stepUp", function confirm() {
    const $body = z.object({ code: z.string().regex(/^\d{6,8}$/) });
    const $return = z.object({ until: z.date() });

    return {
      shape: () => ({ body: $body, return: $return }),
      handler: async (req) => {
        const { code } = $body.parse(await bodyAsJson(req));
        return Response.json({ until: await stepUp(req, code) });
      },
    };
  });

  // An API key or an AI assistant's token asking for one server's shell
  // (PLAN §34.10): the person's 2FA code unlocks it for that key or app alone,
  // 10 minutes. A member still needs Shell on the server.
  router.post("/shellUnlock", function unlockServerShell() {
    const $body = z.object({
      server: $objectId,
      code: z.string().regex(/^\d{6}$/, "The 6-digit code"),
    });
    const $return = z.object({ until: z.date() });

    return {
      shape: () => ({ body: $body, return: $return }),
      handler: async (req) => {
        const { server, code } = $body.parse(await bodyAsJson(req));
        const access = await accessIn(req);
        if (
          !await serverModel.countDocuments({
            _id: server,
            tenant: access.tenant,
          })
        ) {
          throw Response.notFound("Server not found");
        }
        assertServer(access, server, SHELL);
        const until = await unlockShell(
          await withAuthSession(req),
          server,
          code,
        );
        auditNote(req, {
          target: { kind: "server", id: server },
          detail: "Unlocked its shell for 10 minutes with a 2FA code",
        });
        return Response.json({ until });
      },
    };
  });
}).group("Security");
