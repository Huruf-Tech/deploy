import { THook } from "@/core/http/hooks.ts";
import { withAuthGuard } from "../utils/withAuthGuard.ts";
import { withAuthSession } from "../utils/withAuthSession.ts";
import { Response } from "@/core/http/response.ts";
import { getURL } from "@/core/http/utils.ts";
import { OAuth2, type TProtectedResource } from "@/lib/oauth2.ts";

/**
 * The answer an MCP-style client needs when it reaches a protected resource
 * without a usable token: a `401` naming the metadata document that names us
 * as the authorization server. That one header is the whole discovery chain —
 * without it the client has nowhere to start, and our ordinary `403` tells it
 * nothing it can act on.
 *
 * Returns nothing when the request may proceed to the usual permission check.
 */
const resourceChallengeFor = async (
  req: Request,
  resource: TProtectedResource,
) => {
  const session = await withAuthSession(req, true);

  if (!session) {
    const sentBearer = /^Bearer\s+\S/i.test(
      req.headers.get("authorization") ?? "",
    );

    return await OAuth2.resourceChallenge(
      resource,
      // A token that failed to verify is a different problem from no
      // credentials at all, and clients act on the difference: one means
      // "refresh, or sign in again", the other "start the flow".
      sentBearer
        ? {
          error: "invalid_token",
          description: "The access token is invalid or has expired.",
        }
        : undefined,
    );
  }

  // A token minted for another resource must not work here - that binding is
  // the entire point of asking for `resource`. A cookie session or an API key
  // carries no audience and is left alone.
  if (
    session.audience &&
    session.audience !== await OAuth2.resourceUrl(resource)
  ) {
    return await OAuth2.resourceChallenge(resource, {
      error: "invalid_token",
      description: "This token was issued for a different resource.",
    });
  }
};

export default {
  priority: 100000,
  pre: async (
    { req, scope, name },
  ) => {
    // Only for a path at or under something the app registered with
    // `OAuth2.addProtectedResource`. Every other route behaves exactly as
    // before, including its 401s and 403s.
    const resource = OAuth2.resourceForPath(getURL(req).pathname);

    if (resource) {
      const challenge = await resourceChallengeFor(req, resource);

      if (challenge) return challenge;
    }

    const { allow, role, subRoles } = await withAuthGuard(req);

    if (!allow(scope, name)) {
      throw Response.forbidden(
        `missing permission ${
          [scope, name].filter(Boolean).join(".")
        } for role ${role} and subRoles ${subRoles.join(", ")}`,
      );
    }
  },
} satisfies THook;
