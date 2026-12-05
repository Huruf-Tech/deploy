import { Router } from "@/core/http/router.ts";
import { bodyAsJson, paramsAsJson, queryAsJson } from "@/core/http/utils.ts";
import z from "zod";
import { withAuthSession } from "@/utils/withAuthSession.ts";
import { Response } from "@/core/http/response.ts";
import {
  oauthConsentModel,
  oauthConsentSchema,
  resourceGrantSchema,
} from "../schemas/oauthConsent.ts";
import { oauthClientModel } from "../schemas/oauthClient.ts";
import { accessControlPolicyModel } from "../schemas/accessControlPolicy.ts";
// Mapped rather than relative, so the route loader cannot end up with a
// second copy of the module and its in-memory registry - see
// `routes/.well-known.ts`.
import { OAuth2, oauthRegistrationSchema } from "@/lib/oauth2.ts";
import { ObjectId } from "mongodb";

export default new Router("/", function oauth(router) {
  const $queryWithRedirectUri = z.object({
    redirect_uri: z.url(),
  });

  const $query = z.object({
    response_type: z.literal("code"),
    client_id: z.string().min(1),
    scope: z.string(),
    state: z.string().optional(),
    code_challenge: z.string().min(1),
    code_challenge_method: z.literal("S256"),
    nonce: z.string().optional(),

    /**
     * RFC 8707: the protected resource the client wants the token to be good
     * for. Must be one the app registered with
     * `OAuth2.addProtectedResource`; left out, the token's audience stays
     * `BASE_URL` exactly as before.
     */
    resource: z.string().optional(),
  }).extend($queryWithRedirectUri.shape);

  router.get("/authorize", function authorize() {
    return {
      shape: () => ({
        query: $query,
      }),
      handler: async (req: Request) => {
        const { redirect_uri } = $queryWithRedirectUri.parse(queryAsJson(req));

        try {
          const query = $query.parse(queryAsJson(req));

          const url = new URL(req.url);

          const client = await OAuth2.validateOAuthParams(
            query.client_id,
            query,
          );

          const resource = await OAuth2.resolveResource(query.resource);

          const session = await withAuthSession(req, true);

          if (!session?.session) {
            return Response.redirect(
              new URL("/auth/" + url.search, url.origin),
            );
          }

          const consent = await oauthConsentModel.findOne({
            createdBy: session.user._id,
            client: client._id,
          });

          if (!consent) {
            return Response.redirect(
              new URL("/auth/consent" + url.search, url.origin),
            );
          }

          const sid = session.session._id.toString();

          const code = await OAuth2.generateAuthorizationCode({
            clientId: client._id.toString(),
            userId: session.user._id.toString(),
            consentId: consent._id.toString(),
            codeChallenge: query.code_challenge,
            codeChallengeMethod: query.code_challenge_method,
            redirectUri: query.redirect_uri,
            // Rotation is per session, so the code has to start from this
            // session's version. Using the consent-wide one would mismatch
            // the moment a session has refreshed even once.
            version: OAuth2.sessionVersion(consent, sid) ?? consent.version,
            sid,
            nonce: query.nonce,
            // The real authentication time, for the `auth_time` claim. Read
            // here because this is the only point that sees the session.
            authTime: Math.floor(session.session.createdAt.getTime() / 1000),
            resource,
          });

          const redirectUrl = new URL(redirect_uri);

          redirectUrl.searchParams.set("code", code);
          redirectUrl.searchParams.set("state", query.state ?? "");

          return Response.redirect(redirectUrl);
        } catch (error) {
          // An unusable `resource` is the client misconfiguring itself, and
          // RFC 8707 answers it directly rather than through the redirect.
          if (error instanceof Response) throw error;

          const redirectUrl = new URL(redirect_uri);
          redirectUrl.searchParams.set(
            "error",
            error instanceof z.ZodError
              ? error.issues.map((e) =>
                `[${e.path.join(".") || "input"}]: ${e.message}`
              ).join(", ")
              : error instanceof Error
              ? error.message
              : String(error),
          );

          return Response.redirect(redirectUrl);
        }
      },
    };
  });

  router.post("/consent", function consent() {
    const $body = z.object({
      resourceGrant: resourceGrantSchema,
    });
    const $return = z.object({
      _id: z.string(),
    });

    return {
      shape: () => ({
        query: $query,
        body: $body,
        return: $return,
      }),
      handler: async (req: Request) => {
        const query = $query.parse(queryAsJson(req));
        const body = $body.parse(await bodyAsJson(req));

        const session = await withAuthSession(req);

        // `scope` here is what the person actually granted - the screen lets
        // them untick what the client asked for - and it becomes what every
        // token on this consent carries. So it has to be checked against the
        // client's allowed list: nothing else validates what comes back from
        // the browser.
        const client = await OAuth2.validateOAuthParams(query.client_id, query)
          .catch((error: Error) => {
            throw OAuth2.error("invalid_request", error.message);
          });

        const { insertedId } = await oauthConsentModel.insertOne(
          oauthConsentSchema.strictParse({
            ...body,
            client: client._id,
            createdBy: session.user._id,
            scopes: query.scope.split(/\s+/).filter(Boolean),
          }),
        );

        return Response.json(
          {
            _id: insertedId.toString(),
          } satisfies z.infer<typeof $return>,
        );
      },
    };
  });

  router.post("/token", function token() {
    const $body = z.object({
      grant_type: z.enum(["authorization_code", "refresh_token"]),
      client_id: z.string().min(1),
      code: z.string().optional(),
      code_verifier: z.string().optional(),
      redirect_uri: z.url().optional(),
      refresh_token: z.string().optional(),
      /** RFC 8707, repeated from the authorization request. */
      resource: z.string().optional(),
    });
    const $return = z.object({
      token_type: z.literal("Bearer"),
      refresh_token: z.string().optional(),
      access_token: z.string(),
      id_token: z.string().optional(),
      expires_in: z.number(),
    });

    return {
      shape: () => ({
        body: $body,
        return: $return,
      }),
      handler: async (req: Request) => {
        const body = $body.parse(await bodyAsJson(req));

        await OAuth2.validateConfidentialClient(
          body.client_id,
          OAuth2.basicCredentials(req),
        );

        return Response.json(
          await OAuth2.exchangeToken({
            grantType: body.grant_type,
            token: body.code ?? body.refresh_token ?? "",
            clientId: body.client_id,
            redirectUri: body.redirect_uri,
            codeVerifier: body.code_verifier,
            resource: body.resource,
          }) satisfies z.infer<typeof $return>,
        );
      },
    };
  });

  router.post("/revoke", function revoke() {
    const $body = z.object({
      client_id: z.string().optional(),
      token_type_hint: z.enum(["refresh_token", "access_token"]).optional(),
      token: z.string(),
    });

    return {
      shape: () => ({
        body: $body,
      }),
      handler: async (req: Request) => {
        const body = $body.parse(await bodyAsJson(req));

        await OAuth2.validateConfidentialClient(
          body.client_id,
          OAuth2.basicCredentials(req),
        );

        await OAuth2.revoke({
          tokenTypeHint: body.token_type_hint,
          token: body.token,
        });

        return Response.ok();
      },
    };
  });

  /**
   * Dynamic Client Registration (RFC 7591).
   *
   * Public by design: an MCP client has no credentials to present until it has
   * been through here. `OAuth2.register` is what keeps that safe - see its
   * comment for the guards - and `OAUTH_DCR_ENABLED` is off by default.
   */
  router.post("/register", function register() {
    return {
      shape: () => ({
        body: oauthRegistrationSchema,
      }),
      handler: async (req: Request) =>
        Response.created(await OAuth2.register(await bodyAsJson(req), req)),
    };
  });

  /**
   * What the consent screen needs to describe a request, for a client the
   * viewer does not own.
   *
   * The clients CRUD is isolated by owner, and a self-registered client has no
   * owner at all, so without this the screen could only show the redirect
   * host. Public, and deliberately thin: a name, a logo, whether anybody
   * vouched for the client, and the requested scopes in words. Client ids
   * travel in URLs and are not secrets, but nothing here is either.
   */
  router.get("/client", function clientInfo() {
    const $clientQuery = z.object({
      client_id: z.string().min(1),
      scope: z.string().optional(),
      redirect_uri: z.string().optional(),
    });

    const $return = z.object({
      _id: z.string(),
      name: z.string(),
      description: z.string().optional(),
      logo: z.string().optional(),
      dynamic: z.boolean(),
      redirectAllowed: z.boolean(),
      scopes: z.array(z.object({
        name: z.string(),
        description: z.string().optional(),
      })),
    });

    return {
      shape: () => ({
        query: $clientQuery,
        return: $return,
      }),
      handler: async (req: Request) => {
        const query = $clientQuery.parse(queryAsJson(req));

        if (!ObjectId.isValid(query.client_id)) {
          throw Response.notFound("No such application.");
        }

        const client = await oauthClientModel.findOne({
          _id: new ObjectId(query.client_id),
        }, {
          projection: {
            name: 1,
            description: 1,
            logo: 1,
            registeredBy: 1,
            redirectUris: 1,
          },
        });

        if (!client) throw Response.notFound("No such application.");

        const names = (query.scope ?? "").split(/\s+/).filter(Boolean);

        // A scope name IS a policy name here, so the policy is where its
        // description lives. One the app has not described comes back bare and
        // the screen falls back to showing the name.
        const policies = names.length
          ? await accessControlPolicyModel.find({
            name: { $in: names },
          }, { projection: { name: 1, description: 1 } }).toArray()
          : [];

        const described = new Map(
          policies.map((policy) => [policy.name, policy.description]),
        );

        return Response.json(
          {
            _id: client._id.toString(),
            name: client.name,
            description: client.description,
            logo: client.logo,
            dynamic: client.registeredBy === "dynamic",
            // Answered here rather than by handing the screen a list of URIs to
            // compare: loopback redirects match on any port, which a string
            // compare in the browser would get wrong.
            redirectAllowed: !!query.redirect_uri &&
              !!client.redirectUris?.some((uri) =>
                OAuth2.redirectUriMatches(uri, query.redirect_uri!)
              ),
            scopes: names.map((name) => ({
              name,
              description: described.get(name),
            })),
          } satisfies z.infer<typeof $return>,
        );
      },
    };
  });

  /** The caller's connected apps, for an "AI access" style settings page. */
  router.get("/consents", function consents() {
    const $return = z.object({
      results: z.array(z.object({
        _id: z.string(),
        client: z.object({
          _id: z.string(),
          name: z.string(),
          dynamic: z.boolean(),
        }),
        scopes: z.array(z.string()),
        createdAt: z.date(),
        lastUsedAt: z.date().optional(),
      })),
    });

    return {
      shape: () => ({
        return: $return,
      }),
      handler: async (req: Request) => {
        const { user } = await withAuthSession(req);

        const records = await oauthConsentModel.find({
          createdBy: user._id,
        }).toArray();

        const clients = records.length
          ? await oauthClientModel.find({
            _id: { $in: records.map((record) => record.client) },
          }, { projection: { name: 1, registeredBy: 1 } }).toArray()
          : [];

        const byId = new Map(
          clients.map((client) => [client._id.toString(), client]),
        );

        return Response.json(
          {
            results: records.map((record) => {
              const client = byId.get(record.client.toString());

              return {
                _id: record._id.toString(),
                client: {
                  _id: record.client.toString(),
                  // A client whose row has gone - expired, or deleted by its
                  // owner - still has a consent to show and revoke.
                  name: client?.name ?? "Unknown application",
                  dynamic: client?.registeredBy === "dynamic",
                },
                scopes: record.scopes,
                createdAt: record.createdAt,
                // The last rotation across this person's sessions on this
                // client, which is the last time the app actually used the
                // grant. The client's own `lastUsedAt` is shared by every user.
                lastUsedAt: Object.values(record.sessions ?? {}).reduce<
                  Date | undefined
                >(
                  (latest, session) =>
                    session.rotatedAt && (!latest || session.rotatedAt > latest)
                      ? session.rotatedAt
                      : latest,
                  undefined,
                ),
              };
            }),
          } satisfies z.infer<typeof $return>,
        );
      },
    };
  });

  /**
   * Disconnects one of the caller's own apps, everywhere at once.
   *
   * Deleting the consent IS "everywhere": every access and refresh token the
   * app holds resolves through it, so they all stop working immediately and
   * the app has to ask for consent again.
   */
  router.del("/consents/:id", function revokeConsent() {
    const $params = z.object({
      id: z.string().min(1),
    });

    return {
      shape: () => ({
        params: $params,
      }),
      handler: async (req: Request) => {
        const params = $params.parse(paramsAsJson(req));
        const { user } = await withAuthSession(req);

        if (!ObjectId.isValid(params.id)) {
          throw Response.notFound("No such connected app.");
        }

        const { deletedCount } = await oauthConsentModel.deleteOne({
          _id: new ObjectId(params.id),
          // Scoped to the caller, so an id guessed from somewhere else
          // disconnects nothing.
          createdBy: user._id,
        });

        if (!deletedCount) throw Response.notFound("No such connected app.");

        return Response.ok();
      },
    };
  });

  router.all("/userinfo", function userinfo() {
    return {
      handler: async (req: Request) => {
        // No token at all is ours to answer: the shared 401 carries no OIDC
        // error code, and `invalid_request` is the right one here.
        if (!/^Bearer\s+\S/i.test(req.headers.get("authorization") ?? "")) {
          return Response.unauthorized(
            "A bearer access token is required.",
            {
              status: 401,
              headers: {
                "WWW-Authenticate":
                  'Bearer error="invalid_request", error_description="A bearer access token is required."',
              },
            },
          );
        }

        // A token IS present, so this endpoint does require it to work: ask
        // non-silently and let `withAuthSession` raise the RFC 6750
        // `invalid_token` challenge. The guard hook has already verified and
        // loaded everything for this request, so this reuses that memoized
        // result rather than repeating a JWT verify and two queries.
        const session = await withAuthSession(req);

        // Only an OAuth token carries scopes; a cookie session or an API key
        // has none, and userinfo is an OpenID endpoint.
        if (!session.scopes?.includes("openid")) {
          return Response.forbidden(
            "The openid scope is required to read userinfo.",
            {
              status: 403,
              headers: {
                "WWW-Authenticate":
                  'Bearer error="insufficient_scope", scope="openid"',
              },
            },
          );
        }

        return Response.json(
          OAuth2.userClaims(session.user, session.scopes),
        );
      },
    };
  });

  router.get("/jwks", function jwks() {
    return async () => {
      const jwks = await OAuth2.resolveJWKs();

      return Response.json({
        keys: [jwks.publicJwk],
      });
    };
  });
}).group("OAuth");
