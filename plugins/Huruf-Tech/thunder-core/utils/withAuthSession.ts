// deno-lint-ignore-file no-explicit-any
import z from "zod";
import { ObjectId, WithId } from "mongodb";
import { auth } from "@/lib/auth.ts";
import { Response } from "@/core/http/response.ts";
import { sessionModel, sessionSchema } from "@/schemas/session.ts";
import { isUserBanned, userModel, userSchema } from "@/schemas/user.ts";
import { OAuth2 } from "@/lib/oauth2.ts";
import { withCachedOnRequest } from "./withCachedOnRequest.ts";
import { rememberSessionToken } from "@/lib/authBridge.ts";
import { APIKey } from "@/lib/apiKey.ts";
import { isDeletionPending } from "@/schemas/deletionRequest.ts";
import { oauthClientModel } from "@/schemas/oauthClient.ts";

export type TAuthSession = {
  tenantId?: ObjectId;
  auth: typeof auth;
  session?: WithId<z.infer<typeof sessionSchema>>;
  user: WithId<z.infer<typeof userSchema>>;
  scopes?: string[];

  /**
   * Which credential the request arrived with, for a route that has to record
   * or show it - "via API key ci-deploy", "via Claude (OAuth)". Exactly one of
   * these is set for a key or a token; a cookie session sets neither.
   */
  apiKey?: { _id: ObjectId; name: string };
  oauthClient?: { _id: ObjectId; name: string; dynamic: boolean };

  /**
   * What an OAuth access token was minted for (RFC 8707): the protected
   * resource it names, or `BASE_URL` when it names none. A protected endpoint
   * compares this with itself and refuses a token meant for somewhere else -
   * the guard hook does that for registered resources.
   */
  audience?: string;
};

export type TWithAuthSession = {
  (req: Request, silent: true): Promise<TAuthSession | undefined>;
  (req: Request, silent?: false | undefined): Promise<TAuthSession>;
};

// @ts-expect-error overrides
const resolveCredentials: TWithAuthSession = async (req, silent) => {
  const authorization = req.headers?.get("authorization");

  // Match, never strip. `replace` returns the string untouched when the
  // pattern does not match, so `Basic <creds>` used to become the "access
  // token" and fail JWT verification - throwing 401 from the guard hook
  // before any handler ran, which made it impossible for a confidential
  // client to authenticate at /oauth/token.
  const accessToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const xApiKey = req.headers?.get("x-api-key");

  const tenantIdKey = "X-TENANT-ID";
  const tenantId = req.headers.has(tenantIdKey)
    ? new ObjectId(req.headers.get(tenantIdKey)!)
    : undefined;

  if (accessToken) {
    // RFC 6750: a 401 from a protected resource carries WWW-Authenticate, so
    // a client can tell an expired token from a missing one. Only raised for
    // a caller that actually requires a user - see `silent` below.
    const invalidToken = (description: string) =>
      Response.unauthorized(description, {
        status: 401,
        headers: {
          "WWW-Authenticate":
            `Bearer error="invalid_token", error_description="${description}"`,
        },
      });

    /**
     * A bearer token we did not issue is not ours to reject.
     *
     * The guard hook resolves EVERY request in silent mode, so failing here
     * used to 401 routes that never asked for a user - including public ones -
     * and left a host project unable to use its own bearer tokens (an admin
     * API token, an app's own session token) anywhere in the app. Silent means
     * "tell me who this is if you can, otherwise nobody", so an
     * unrecognised token resolves to a guest and the route decides.
     *
     * A caller that passes no `silent` does require a user, and still gets the
     * 401 challenge.
     */
    const reject = (description: string) => {
      if (silent) return undefined;

      throw invalidToken(description);
    };

    const verified = await OAuth2.verifyAccessToken(accessToken).catch(() =>
      null
    );

    if (!verified) {
      return reject("The access token is invalid or has expired.");
    }

    const { payload, consent, audience } = verified;

    // One extra read per bearer request, so an app can say which assistant
    // acted. Projected down to the two fields that answer that.
    const client = await oauthClientModel.findOne({ _id: consent.client }, {
      projection: { name: 1, registeredBy: 1 },
    });

    const scopes = tenantId
      ? (consent.resourceGrant[tenantId.toString()] ?? consent.scopes)
      : consent.scopes;

    const session = await sessionModel.findOne(new ObjectId(payload.sid));

    if (!session) return reject("The session behind this token has ended.");

    const user = await userModel.findOne(new ObjectId(session?.userId));

    if (!user) return reject("The user behind this token no longer exists.");

    // Lets `auth.api.*` see this request as a session. Free: the session row
    // is already loaded, and nothing happens unless better-auth is called.
    // See `lib/authBridge.ts`.
    rememberSessionToken(req.headers, session.token);

    return {
      tenantId,
      session,
      user,
      auth,
      scopes,
      audience,
      ...(client
        ? {
          oauthClient: {
            _id: client._id,
            name: client.name,
            dynamic: client.registeredBy === "dynamic",
          },
        }
        : {}),
    };
  }

  if (xApiKey) {
    const apiKey = await APIKey.resolve(xApiKey);

    // Same reasoning as the bearer branch: an X-API-KEY we do not recognise
    // belongs to someone else, and must not 401 a route that wants no user.
    if (!apiKey) {
      if (silent) return;

      throw Response.unauthorized("The API key is invalid.");
    }

    const scopes = tenantId
      ? (apiKey.resourceGrant[tenantId.toString()] ?? apiKey.scopes)
      : apiKey.scopes;

    const user = await userModel.findOne(new ObjectId(apiKey.createdBy));

    if (!user) {
      if (silent) return;

      throw Response.unauthorized("The API key's owner no longer exists.");
    }

    return {
      tenantId,
      user,
      auth,
      scopes,
      apiKey: { _id: apiKey._id, name: apiKey.name },
    };
  }

  const gotSession = await auth.api.getSession({ headers: req.headers });

  if (!gotSession) {
    if (silent) return;

    throw Response.unauthorized();
  }

  return {
    tenantId,
    session: {
      _id: new ObjectId(gotSession.session.id),
      ...gotSession.session,
    },
    user: {
      _id: new ObjectId(gotSession.user.id),
      role: "user",
      ...gotSession.user,
    },
    auth,
  };
};

/** The date to show somebody, without dragging in a date library. */
export const scheduledOn = (date?: Date | null) =>
  date ? new Date(date).toISOString().slice(0, 10) : "the scheduled date";

/**
 * Resolves the request, then refuses a user who is banned or being deleted.
 *
 * The check lives here, after the credential branches, so it covers all three
 * of them. It used to be covered by none: better-auth checks `banned` only
 * when creating a session, and `banUser` deletes existing sessions — so a
 * cookie or OAuth-bearer request died because its session had vanished, while
 * an **API key has no session behind it and kept working indefinitely**.
 *
 * Silent mode returns `undefined`, so a banned user is treated as a guest:
 * public routes still answer, everything gated is refused, and `withAuthSession`
 * throws 403 for any handler that requires a user. That matches better-auth,
 * which simply refuses to issue them a session.
 */
// @ts-expect-error overrides
const _withAuthSession: TWithAuthSession = async (req, silent) => {
  const resolved = await resolveCredentials(req, silent as true);

  if (!resolved) return;

  if (isUserBanned(resolved.user)) {
    if (silent) return;

    throw Response.forbidden(
      resolved.user.banReason
        ? `Your account has been suspended: ${resolved.user.banReason}`
        : "Your account has been suspended.",
    );
  }

  // A deletion revokes every session, API key and OAuth consent as it is
  // requested, so this is the backstop rather than the gate: it also covers a
  // credential issued by code that did not know about the deletion, and a
  // marker set straight in the database.
  if (isDeletionPending(resolved.user)) {
    if (silent) return;

    throw Response.forbidden(
      `Your account is scheduled for deletion on ${
        scheduledOn(resolved.user.deletionScheduledAt)
      }.`,
    );
  }

  return resolved;
};

export const withAuthSession: TWithAuthSession = (req, silent) => {
  return withCachedOnRequest(
    req,
    "authSession:" + silent,
    (req) => _withAuthSession(req, silent as true) as any,
  );
};
