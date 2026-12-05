import {
  exportJWK,
  generateKeyPair,
  importJWK,
  type JWTPayload,
  jwtVerify,
  SignJWT,
} from "jose";
import { Env } from "@/core/utils/env.ts";
import { createHashBase64 } from "@/core/utils/hash.ts";
import { oauthClientModel } from "../schemas/oauthClient.ts";
import { ObjectId, WithId } from "mongodb";
import z from "zod";
import { isDuplicateKeyError } from "@/database.ts";
import {
  oauthConsentModel,
  oauthConsentSchema,
} from "../schemas/oauthConsent.ts";
import { jwkModel, jwkSchema } from "../schemas/jwk.ts";
import { userModel, userSchema } from "../schemas/user.ts";
import { parseBasicAuth } from "@/core/http/utils.ts";
import { oauthClientSchema, OAuthClientType } from "../schemas/oauthClient.ts";
import { clientAddress, withRateLimit } from "@/utils/withRateLimit.ts";
import { Response } from "@/core/http/response.ts";

export type TAuthTokenPayload = {
  clientId: string;
  userId: string;
  sid: string;
  consentId: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  redirectUri: string;
  version: number;
  nonce?: string;

  /**
   * When the user actually authenticated, in epoch seconds — the session's
   * `createdAt`, captured at `/authorize`.
   *
   * Carried through the token chain rather than looked up, so it stays the
   * authentication time instead of drifting to "now" on every refresh. It is
   * emitted as the OIDC `auth_time` claim. Optional: tokens minted before
   * this existed do not have it, and it is then omitted rather than guessed.
   */
  authTime?: number;

  /**
   * The protected resource this grant is bound to (RFC 8707), as its full
   * URL — absent when the client sent no `resource`, which is every client
   * that predates this.
   *
   * Carried through the chain so a refresh keeps minting tokens for the same
   * audience, and so the token endpoint can refuse an exchange that tries to
   * swap one resource for another.
   */
  resource?: string;
};

/**
 * Something the app protects with our tokens — an MCP endpoint, say. Registered
 * at startup with `OAuth2.addProtectedResource`, published as RFC 9728
 * metadata, and the only values `resource` may name.
 */
export type TProtectedResource = {
  /** Path under `BASE_URL`, with a leading slash and no trailing one. */
  path: string;
  /** Shown to clients as `resource_name`. */
  name?: string;
  /** Scopes this resource understands, for `scopes_supported`. */
  scopes: string[];
};

export type TJwks = {
  kid: string;
  publicJwk: JsonWebKey;
  privateJwk: JsonWebKey;
};

/**
 * How long a just-superseded refresh token keeps working.
 *
 * Rotation makes a refresh token single-use, which breaks two ordinary
 * situations: an app firing several requests that all 401 at once and each
 * starting a refresh, and a refresh whose response never reaches the client.
 * Both would otherwise strand the session with a token the server has already
 * retired. Inside this window the superseded token is accepted and returns the
 * current tokens instead of rotating again.
 */
export const OAUTH_REFRESH_GRACE_MS = 60_000;

/**
 * Session entries older than the longest-lived refresh token are dead weight
 * and get pruned, so a consent does not grow forever as a user signs in.
 */
const OAUTH_SESSION_TTL_MS = 60 * 60 * 24 * 31 * 1000;

type TConsent = WithId<z.infer<typeof oauthConsentSchema>>;

/** The only grant types a self-registered client gets. */
const DCR_GRANT_TYPES = ["authorization_code", "refresh_token"];

/** Scopes a self-registered client may always ask for. */
const DCR_ALWAYS_SCOPES = ["openid", "offline_access"];

/** How long a self-registered client lives if it never exchanges a token. */
const DCR_UNUSED_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** …and how long past its last token exchange, once it has used one. */
const DCR_IDLE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * What `POST /oauth/register` reads.
 *
 * Loose on purpose: RFC 7591 clients send `software_id`, `software_version`,
 * `contacts` and whatever else they like, and refusing a registration over a
 * field we simply do not use would lock out every one of them.
 */
export const oauthRegistrationSchema = z.object({
  redirect_uris: z.array(z.string().min(1)).min(1),
  client_name: z.string().min(1).max(100).optional(),
  client_uri: z.string().optional(),
  logo_uri: z.string().optional(),
  grant_types: z.array(z.string()).optional(),
  response_types: z.array(z.string()).optional(),
  token_endpoint_auth_method: z.string().optional(),
  scope: z.string().optional(),
}).loose();

/**
 * RFC 8252 §7.3: a native app redirects to loopback on a port the OS hands it,
 * so the port cannot be part of what it registered. Claude Code and Cursor
 * pick a fresh one every run.
 */
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const isLoopbackUri = (url: URL) =>
  url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname);

const parseUrl = (value: string) => {
  try {
    return new URL(value);
  } catch {
    return null;
  }
};

/** `BASE_URL` without a trailing slash, so paths can be appended to it. */
const origin = async () => (await Env.get("BASE_URL")).replace(/\/+$/, "");

/** A leading slash, no trailing one — how a resource path is stored. */
const normalizePath = (path: string) => "/" + path.replace(/^\/+|\/+$/g, "");

/**
 * A JSON response built from core's `Response`, not the static
 * `Response.json`.
 *
 * The static helper hands back a plain `globalThis.Response`, which is not an
 * instance of core's subclass — so a route doing `error instanceof Response`
 * on a thrown one would miss it and turn a 400 into a 500.
 */
const jsonResponse = (body: unknown, init: ResponseInit) =>
  new Response(JSON.stringify(body), {
    ...init,
    headers: { "content-type": "application/json", ...init.headers },
  });

export class OAuth2 {
  /**
   * Encodes a session id for use as a MongoDB field name, which cannot
   * contain `.` or start with `$`. Injective: `%` is escaped first, so no two
   * distinct session ids can collide on one key.
   */
  static sessionKey(sid: string) {
    return sid
      .replaceAll("%", "%25")
      .replaceAll("$", "%24")
      .replaceAll(".", "%2E");
  }

  /** The rotation version a session is currently at, if it has one. */
  static sessionVersion(consent: Pick<TConsent, "sessions">, sid: string) {
    return consent.sessions?.[this.sessionKey(sid)]?.version;
  }

  /**
   * Registered in code rather than configured, because a resource only exists
   * if something serves it — keeping the two together means they cannot drift.
   */
  protected static resources: TProtectedResource[] = [];

  /**
   * Tells thunder-core that the app protects `path` with our tokens.
   *
   * Call it once at startup. It turns on the RFC 9728 metadata document, lets
   * clients name the resource in `resource`, and makes the guard hook answer
   * `401` with a `WWW-Authenticate` pointing at that metadata instead of the
   * usual `403`.
   *
   * ```typescript
   * OAuth2.addProtectedResource({
   *   path: "/mcp",
   *   name: "Huruf Deploy",
   *   scopes: ["mcp.read", "mcp.operate", "mcp.manage"],
   * });
   * ```
   *
   * Registering the same path twice replaces it, so a hot reload does not pile
   * up duplicates.
   */
  static addProtectedResource(
    resource: { path: string; name?: string; scopes?: string[] },
  ) {
    const path = normalizePath(resource.path);

    if (path === "/") {
      throw new Error("A protected resource needs a path of its own.");
    }

    const entry: TProtectedResource = {
      path,
      name: resource.name,
      scopes: resource.scopes ?? [],
    };

    const at = this.resources.findIndex((other) => other.path === path);

    // Replace in place, so registration order - which decides what the
    // suffix-less metadata path answers - stays stable.
    if (at === -1) this.resources.push(entry);
    else this.resources[at] = entry;

    return entry;
  }

  static protectedResources(): readonly TProtectedResource[] {
    return this.resources;
  }

  /** Test helper, and the way a host app un-registers everything. */
  static clearProtectedResources() {
    this.resources = [];
  }

  /**
   * The registered resource a request path falls at or under, longest match
   * first so `/mcp/v2` wins over `/mcp` when both are registered.
   */
  static resourceForPath(pathname: string) {
    return this.resources
      .filter((resource) =>
        pathname === resource.path || pathname.startsWith(resource.path + "/")
      )
      .sort((a, b) => b.path.length - a.path.length)[0];
  }

  /**
   * The resource named by a `/.well-known/oauth-protected-resource` suffix.
   * No suffix means the first one registered: clients try the suffixed path
   * first and fall back to the bare one.
   */
  static resourceForSuffix(suffix?: string) {
    if (!suffix) return this.resources[0];

    const path = normalizePath(suffix);

    return this.resources.find((resource) => resource.path === path);
  }

  static async resourceUrl(resource: TProtectedResource) {
    return (await origin()) + resource.path;
  }

  /** The RFC 9728 document for one resource. */
  static async resourceMetadata(resource: TProtectedResource) {
    const baseUrl = await Env.get("BASE_URL");

    return {
      resource: (await origin()) + resource.path,
      authorization_servers: [baseUrl],
      // `offline_access` is always on offer: a client that may hold a refresh
      // token needs to know it can ask for one.
      scopes_supported: [
        ...new Set([...resource.scopes, "offline_access"]),
      ],
      bearer_methods_supported: ["header"],
      ...(resource.name ? { resource_name: resource.name } : {}),
    };
  }

  /**
   * An OAuth error as a throwable response.
   *
   * The token and registration endpoints answer with the RFC's JSON error
   * shape, which a thrown `Error` would turn into a 500.
   */
  static error(error: string, description?: string, status = 400) {
    return jsonResponse({
      error,
      ...(description ? { error_description: description } : {}),
    }, { status });
  }

  /**
   * Validates a `resource` parameter (RFC 8707) and returns its canonical URL.
   *
   * A resource the app never registered is refused rather than ignored: a
   * client that asked to be audience-bound to something must not walk away
   * with a token for everything.
   */
  static async resolveResource(resource?: string) {
    if (!resource) return undefined;

    const url = parseUrl(resource);

    if (!url || url.hash) {
      throw this.error(
        "invalid_target",
        "resource must be an absolute URI without a fragment.",
      );
    }

    const wanted = url.toString().replace(/\/+$/, "");
    const baseUrl = await origin();

    const found = this.resources.find((entry) =>
      baseUrl + entry.path === wanted
    );

    if (!found) {
      throw this.error("invalid_target", "Unknown resource.");
    }

    return baseUrl + found.path;
  }

  /**
   * The RFC 9728 `401` that sends a client off to sign in: it names the
   * metadata document, which names us as the authorization server.
   */
  static async resourceChallenge(
    resource: TProtectedResource,
    opts?: { error?: string; description?: string },
  ) {
    const metadata = (await origin()) +
      "/.well-known/oauth-protected-resource" + resource.path;

    const description = opts?.description ??
      "Authentication is required for this resource.";

    return jsonResponse({
      error: opts?.error ?? "unauthorized",
      error_description: description,
    }, {
      status: 401,
      headers: {
        "WWW-Authenticate": [
          `Bearer resource_metadata="${metadata}"`,
          ...(opts?.error ? [`error="${opts.error}"`] : []),
        ].join(", "),
      },
    });
  }

  /**
   * RFC 6750 `403` for a token that is real but not scoped for the job. The
   * app decides when a request needs this; thunder-core only shapes it.
   */
  static insufficientScope(scopes: string[]) {
    const scope = scopes.join(" ");

    return jsonResponse({
      error: "insufficient_scope",
      scope,
    }, {
      status: 403,
      headers: {
        "WWW-Authenticate":
          `Bearer error="insufficient_scope", scope="${scope}"`,
      },
    });
  }

  static async resolveJWKs(): Promise<TJwks> {
    // Oldest wins, so every instance agrees which key is canonical even if
    // duplicates already exist from before this was made atomic. Without the
    // sort, `findOne` could hand out a key that /jwks does not publish.
    const existing = await jwkModel.find().sort({ createdAt: 1, _id: 1 })
      .limit(1).next();

    if (existing) return existing as unknown as TJwks;

    const { publicKey, privateKey } = await generateKeyPair("RS256", {
      modulusLength: 2048,
      extractable: true,
    });

    const kid = crypto.randomUUID();

    const publicJwk = {
      ...(await exportJWK(publicKey)),
      kid,
      use: "sig",
      alg: "RS256",
    };

    const privateJwk = {
      ...(await exportJWK(privateKey)),
      kid,
      use: "sig",
      alg: "RS256",
    };

    const doc = jwkSchema.parse({
      kid,
      publicJwk,
      privateJwk,
    });

    try {
      await jwkModel.insertOne(doc);

      return doc as TJwks;
    } catch (error) {
      // Lost the race with another cold start. Its key is the canonical one;
      // ours is discarded unused.
      if (!isDuplicateKeyError(error)) throw error;

      const winner = await jwkModel.find().sort({ createdAt: 1, _id: 1 })
        .limit(1).next();

      if (!winner) throw error;

      return winner as unknown as TJwks;
    }
  }

  /** Self-registration settings, all optional with defaults. */
  static async dcrConfig() {
    const perIpPerHour = await Env.number("OAUTH_DCR_PER_IP_PER_HOUR");
    const maxClients = await Env.number("OAUTH_DCR_MAX_CLIENTS");

    return {
      enabled: await Env.enabled("OAUTH_DCR_ENABLED"),
      // Space or comma separated: the RFC writes scope lists with spaces,
      // `.env` files usually use commas, and both arrive here.
      scopes: (await Env.get("OAUTH_DCR_SCOPES", true) ?? "")
        .split(/[\s,]+/).filter(Boolean),
      perIpPerHour: Number.isFinite(perIpPerHour) ? perIpPerHour : 10,
      maxClients: Number.isFinite(maxClients) ? maxClients : 10_000,
    };
  }

  /**
   * Dynamic Client Registration (RFC 7591): a client we have never seen asks
   * for a `client_id` so it can run the authorization code flow.
   *
   * Off unless `OAUTH_DCR_ENABLED` is set, because it lets anyone who can
   * reach the server create a row. What keeps that bounded: a per-IP rate
   * limit, a cap on how many may exist, and a TTL that deletes the ones
   * nobody ever uses.
   *
   * Only public PKCE clients come out of here - no secret is issued, and a
   * registration asking for anything we cannot honour is refused rather than
   * quietly downgraded.
   */
  static async register(input: unknown, req: Request) {
    const config = await this.dcrConfig();

    if (!config.enabled) {
      throw this.error(
        "invalid_request",
        "Client registration is not enabled.",
        404,
      );
    }

    await withRateLimit({
      key: `oauth.register:${clientAddress(req)}`,
      limit: config.perIpPerHour,
      windowSeconds: 60 * 60,
    });

    const parsed = oauthRegistrationSchema.safeParse(input);

    if (!parsed.success) {
      throw this.error(
        "invalid_client_metadata",
        z.prettifyError(parsed.error),
      );
    }

    const body = parsed.data;

    for (const uri of body.redirect_uris) {
      if (!this.validateRedirectUri(uri)) {
        throw this.error(
          "invalid_redirect_uri",
          `'${uri}' cannot be registered: use https, or http on localhost, ` +
            "127.0.0.1 or [::1], with no fragment or wildcard.",
        );
      }
    }

    const unsupported = [
      ...(body.grant_types ?? []).filter((grant) =>
        !DCR_GRANT_TYPES.includes(grant)
      ),
      ...(body.response_types ?? []).filter((type) => type !== "code"),
      ...(body.token_endpoint_auth_method &&
          body.token_endpoint_auth_method !== "none"
        ? [body.token_endpoint_auth_method]
        : []),
    ];

    if (unsupported.length) {
      throw this.error(
        "invalid_client_metadata",
        `Not supported: ${unsupported.join(", ")}.`,
      );
    }

    for (const key of ["client_uri", "logo_uri"] as const) {
      const value = body[key];

      if (value !== undefined && parseUrl(value)?.protocol !== "https:") {
        throw this.error(
          "invalid_client_metadata",
          `${key} must be an https URL.`,
        );
      }
    }

    const allowed = new Set([...config.scopes, ...DCR_ALWAYS_SCOPES]);
    const requested = body.scope?.split(/\s+/).filter(Boolean) ?? [];
    const refused = requested.filter((scope) => !allowed.has(scope));

    if (refused.length) {
      throw this.error(
        "invalid_client_metadata",
        `Scope not available here: ${refused.join(" ")}.`,
      );
    }

    // Asking for nothing means asking for everything on offer, which is what
    // a client that has not read our metadata yet will do.
    const scopes = requested.length ? requested : [...allowed];

    // One count per registration, which the `dynamicClients` index answers
    // without a scan. Past the cap, registration is the thing that breaks
    // rather than the database.
    if (
      await oauthClientModel.countDocuments({ registeredBy: "dynamic" }) >=
        config.maxClients
    ) {
      throw this.error(
        "temporarily_unavailable",
        "Too many registered clients. Try again later.",
        429,
      );
    }

    const now = new Date();

    const client = oauthClientSchema.parse({
      name: body.client_name ?? "Unnamed application",
      type: OAuthClientType.Public,
      logo: body.logo_uri,
      allowedScopes: scopes,
      redirectUris: body.redirect_uris,
      registeredBy: "dynamic",
      expiresAt: new Date(now.getTime() + DCR_UNUSED_TTL_MS),
      createdAt: now,
      updatedAt: now,
    });

    const { insertedId } = await oauthClientModel.insertOne(client);

    return {
      client_id: insertedId.toString(),
      client_id_issued_at: Math.floor(now.getTime() / 1000),
      client_name: client.name,
      redirect_uris: client.redirectUris,
      grant_types: DCR_GRANT_TYPES,
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: scopes.join(" "),
    };
  }

  static async createOAuthConfig() {
    const baseUrl = await Env.get("BASE_URL");
    const authUrl = new URL("/oauth", baseUrl).toString();

    return {
      issuer: baseUrl,
      authorization_endpoint: `${authUrl}/authorize`,
      token_endpoint: `${authUrl}/token`,
      revocation_endpoint: `${authUrl}/revoke`,
      // Only advertised when it will actually answer, so a client does not
      // register against an endpoint that is turned off.
      ...(await Env.enabled("OAUTH_DCR_ENABLED")
        ? { registration_endpoint: `${authUrl}/register` }
        : {}),
      grant_types_supported: [
        "authorization_code",
        "refresh_token",
      ],
      userinfo_endpoint: `${authUrl}/userinfo`,
      jwks_uri: `${authUrl}/jwks`,
      response_types_supported: ["code"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"],
      scopes_supported: [
        "openid",
        "offline_access",
        "profile",
        "email",
        "phone",
      ],
      token_endpoint_auth_methods_supported: [
        "client_secret_basic",
        "none",
      ],
      // The standard claims this provider can supply. Which of them a token
      // actually carries depends on the granted scopes — see `userClaims`.
      claims_supported: [
        "sub",
        "iss",
        "aud",
        "exp",
        "iat",
        "auth_time",
        "nonce",
        "sid",
        "name",
        "picture",
        "updated_at",
        "email",
        "email_verified",
        "phone_number",
        "phone_number_verified",
      ],
      code_challenge_methods_supported: ["S256"],
    };
  }

  /**
   * Whether a registered redirect URI covers the one a request asks for.
   *
   * An exact string match, except for loopback: there the port belongs to
   * whatever the OS handed the app this run, so scheme, host and path decide
   * and the port is ignored (RFC 8252 §7.3). `localhost` and `127.0.0.1` stay
   * distinct hosts - they are different registrations.
   */
  static redirectUriMatches(registered: string, requested: string) {
    if (registered === requested) return true;

    const a = parseUrl(registered);
    const b = parseUrl(requested);

    if (!a || !b) return false;

    return isLoopbackUri(a) && isLoopbackUri(b) &&
      a.hostname === b.hostname && a.pathname === b.pathname;
  }

  /**
   * Whether a client may register this redirect URI at all.
   *
   * https anywhere, or http on loopback for a native app. No fragment, no
   * wildcard, and no custom scheme: a redirect we cannot reason about is a
   * redirect we can be made to leak a code through.
   */
  static validateRedirectUri(uri: string) {
    if (uri.includes("*")) return false;

    const url = parseUrl(uri);

    if (!url || url.hash) return false;

    return url.protocol === "https:" || isLoopbackUri(url);
  }

  static async validateOAuthParams(clientId: string, params: {
    scope: string;
    redirect_uri: string;
  }) {
    const client = await oauthClientModel.findOne({
      _id: new ObjectId(clientId),
    });

    if (!client) {
      throw new Error("Invalid client_id");
    }

    if (
      client.redirectUris &&
      !client.redirectUris.some((uri) =>
        this.redirectUriMatches(uri, params.redirect_uri.split("?")[0])
      )
    ) {
      throw new Error("Invalid redirect_uri");
    }

    if (
      !client.allowedScopes.includes("*") &&
      !params.scope.split(/\s+/).every((s) => client.allowedScopes.includes(s))
    ) {
      throw new Error("Invalid scope");
    }

    return client;
  }

  /**
   * The HTTP Basic client credentials on a request, or null if there are none.
   *
   * Wraps `parseBasicAuth` from core, which strips `Basic ` with a replace
   * that leaves a non-matching header intact: handed a `Bearer` header it
   * passes the whole thing to `atob` and throws, turning a wrong-scheme
   * request into a 500. A header that is not Basic, or will not decode, means
   * "no credentials" - let `validateConfidentialClient` decide whether that
   * is fatal.
   */
  static basicCredentials(req: Request) {
    const authorization = req.headers?.get("authorization");

    if (!authorization || !/^Basic\s+/i.test(authorization)) return null;

    try {
      return parseBasicAuth(req);
    } catch {
      return null;
    }
  }

  static async validateConfidentialClient(
    clientId?: string,
    credentials?: null | { username: string; password: string },
  ) {
    if (!clientId && !credentials) {
      throw new Error("Either client_id or credentials must be provided");
    }

    const client = await oauthClientModel.findOne({
      _id: new ObjectId(clientId ?? credentials?.username),
    });

    if (!client) {
      throw new Error("Invalid client_id");
    }

    if (client.type === "confidential") {
      if (!credentials) {
        throw new Error("Missing credentials");
      }

      if (client.secret !== credentials.password) {
        throw new Error("Invalid credentials");
      }
    }

    return client;
  }

  static async signJWT(payload: JWTPayload, cfg: {
    secret?: string;
    subject: string;
    issuer?: string;
    audience?: string | string[];
    ttl: number;
  }) {
    const now = Math.floor(Date.now() / 1000);
    const secret = new TextEncoder().encode(
      await Env.get("SECRET_KEY") + cfg.secret,
    );

    const iss = await Env.get("BASE_URL");

    return await new SignJWT(payload)
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(cfg.subject)
      .setIssuer(cfg.issuer || iss)
      .setAudience(cfg.audience || iss)
      .setIssuedAt(now)
      .setExpirationTime(now + cfg.ttl)
      .sign(secret);
  }

  static async verifyJWT<T extends JWTPayload>(token: string, cfg: {
    secret?: string;
    issuer?: string;
    audience?: string | string[];
  }) {
    const iss = await Env.get("BASE_URL");

    const secret = new TextEncoder().encode(
      await Env.get("SECRET_KEY") + cfg.secret,
    );

    return await jwtVerify<T>(token, secret, {
      issuer: cfg.issuer || iss,
      audience: cfg.audience || iss,
    });
  }

  /**
   * A user as OIDC standard claims, filtered by the granted scopes.
   *
   * One definition shared by the ID token and the userinfo endpoint, so the
   * two can never disagree about what a scope entitles the client to. Note
   * the snake_case: these are wire names from OIDC Core, not our field names.
   */
  static userClaims(
    user: WithId<z.infer<typeof userSchema>>,
    scopes: string[],
  ): Record<string, unknown> {
    // `sub` is unconditional - it is what identifies the user at all.
    const claims: Record<string, unknown> = { sub: user._id.toString() };

    if (scopes.includes("profile")) {
      claims.name = user.name;

      if (user.image) claims.picture = user.image;

      if (user.updatedAt) {
        claims.updated_at = Math.floor(user.updatedAt.getTime() / 1000);
      }
    }

    if (scopes.includes("email")) {
      claims.email = user.email;
      claims.email_verified = user.emailVerified;
    }

    // Only when there is a number to report; an absent phone must not look
    // like an unverified one.
    if (scopes.includes("phone") && user.phoneNumber) {
      claims.phone_number = user.phoneNumber;
      claims.phone_number_verified = user.phoneNumberVerified ?? false;
    }

    return claims;
  }

  static async signIdToken(
    payload: JWTPayload,
    cfg: {
      subject: string;
      issuer: string;
      audience: string | string[];
      ttl: number;
    },
  ): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    const jwks = await this.resolveJWKs();

    // `auth_time` is the caller's to supply: it must be when the user
    // authenticated, which is not when this token was signed.
    return await new SignJWT(payload)
      .setProtectedHeader({ alg: "RS256", typ: "JWT", kid: jwks.kid })
      .setSubject(cfg.subject)
      .setIssuer(cfg.issuer)
      .setAudience(cfg.audience)
      .setIssuedAt(now)
      .setExpirationTime(now + cfg.ttl)
      .sign(await importJWK(jwks.privateJwk, "RS256"));
  }

  static async generateAuthorizationCode(
    payload: TAuthTokenPayload,
  ) {
    const baseUrl = await Env.get("BASE_URL");

    return await this.signJWT({
      type: "authorization_code",
      ...payload,
    }, {
      subject: payload.userId,
      issuer: baseUrl,
      audience: baseUrl,
      ttl: 60 * 5, // 5 minutes
    });
  }

  static async verifyCodeChallenge(
    method: string,
    challenge: string,
    verifier: string,
  ) {
    if (method === "S256") {
      const hash = await createHashBase64("SHA-256", verifier);
      return hash === challenge;
    }

    throw new Error("Unsupported code challenge method");
  }

  /**
   * Drops session entries that can no longer hold a usable refresh token.
   */
  protected static async pruneSessions(consent: TConsent) {
    const cutoff = Date.now() - OAUTH_SESSION_TTL_MS;

    const stale = Object.entries(consent.sessions ?? {}).filter(
      ([, session]) => {
        const at = session?.rotatedAt
          ? new Date(session.rotatedAt).getTime()
          : 0;

        // No timestamp means we cannot judge its age; leave it alone.
        return at > 0 && at < cutoff;
      },
    );

    if (!stale.length) return;

    await oauthConsentModel.updateOne({ _id: consent._id }, {
      $unset: Object.fromEntries(
        stale.map(([key]) => [`sessions.${key}`, ""]),
      ),
    });
  }

  /**
   * Spends the rotation version a grant token carries, returning the version
   * the newly issued tokens should carry.
   *
   * Rotation is per session, so one device refreshing cannot invalidate
   * another's tokens. `allowGrace` must be false for an authorization code:
   * codes have to stay strictly single-use, and replaying one inside a grace
   * window would be a code-replay hole.
   */
  protected static async consumeVersion(opts: {
    consentId: ObjectId;
    sid?: string;
    version: number;
    allowGrace: boolean;
  }): Promise<{ consent: TConsent; version: number } | null> {
    const now = new Date();

    // A token minted before `sid` was carried: fall back to the consent-wide
    // counter, which is all such tokens ever had.
    if (!opts.sid) {
      const consent = await oauthConsentModel.findOneAndUpdate(
        { _id: opts.consentId, version: opts.version },
        { $inc: { version: 1 } },
        { returnDocument: "after" },
      );

      return consent ? { consent, version: consent.version } : null;
    }

    const path = `sessions.${this.sessionKey(opts.sid)}`;

    /** The token we just superseded, still inside the grace window. */
    const tryGrace = async () => {
      if (!opts.allowGrace) return null;

      const graced = await oauthConsentModel.findOne({
        _id: opts.consentId,
        [`${path}.version`]: opts.version + 1,
        [`${path}.rotatedAt`]: {
          $gt: new Date(now.getTime() - OAUTH_REFRESH_GRACE_MS),
        },
      });

      // Issue the current tokens without rotating again, so parallel
      // refreshes all end up holding the same valid refresh token.
      return graced ? { consent: graced, version: opts.version + 1 } : null;
    };

    // 1. Normal rotation.
    const rotated = await oauthConsentModel.findOneAndUpdate(
      { _id: opts.consentId, [`${path}.version`]: opts.version },
      {
        $inc: { [`${path}.version`]: 1 },
        $set: { [`${path}.rotatedAt`]: now },
      },
      { returnDocument: "after" },
    );

    if (rotated) {
      await this.pruneSessions(rotated);

      return { consent: rotated, version: opts.version + 1 };
    }

    const graced = await tryGrace();

    if (graced) return graced;

    // 2. First use of this session: an authorization code being exchanged, or
    //    a refresh token issued before per-session rotation existed.
    const adopted = await oauthConsentModel.findOneAndUpdate(
      { _id: opts.consentId, [path]: { $exists: false } },
      { $set: { [path]: { version: opts.version + 1, rotatedAt: now } } },
      { returnDocument: "after" },
    );

    if (adopted) return { consent: adopted, version: opts.version + 1 };

    // Another request adopted this session while we were trying to; if it did
    // so just now, the grace window covers us.
    return await tryGrace();
  }

  /**
   * Records a token exchange against the client, and pushes a self-registered
   * client's TTL out so it only expires once it has stopped being used.
   *
   * The 30-day idle window is deliberately the refresh token's own lifetime:
   * a client still refreshing keeps itself alive, and one that stops loses
   * its row at about the moment its last refresh token would have expired
   * anyway.
   */
  protected static async touchClient(clientId: string) {
    const expiresAt = new Date(Date.now() + DCR_IDLE_TTL_MS);

    await oauthClientModel.updateOne({ _id: new ObjectId(clientId) }, [{
      $set: {
        lastUsedAt: "$$NOW",
        // Only a self-registered client has a TTL. Giving one to a client a
        // person created would quietly delete their work.
        expiresAt: {
          $cond: [
            { $eq: ["$registeredBy", "dynamic"] },
            expiresAt,
            "$expiresAt",
          ],
        },
      },
    }]);
  }

  static async exchangeToken(opts: {
    grantType: "authorization_code" | "refresh_token";
    token: string;
    clientId?: string;
    redirectUri?: string;
    codeVerifier?: string;
    /** RFC 8707 `resource`, if the client repeated it on the exchange. */
    resource?: string;
  }) {
    const baseUrl = await Env.get("BASE_URL");

    const { payload } = await this.verifyJWT<TAuthTokenPayload>(opts.token, {
      issuer: baseUrl,
      audience: baseUrl,
    });

    if (payload.type !== opts.grantType) {
      throw new Error("Invalid token grant type");
    }

    if (payload.type === "authorization_code") {
      if (payload.clientId !== opts.clientId) {
        throw new Error("Invalid client_id");
      }

      if (payload.redirectUri !== opts.redirectUri) {
        throw new Error("Invalid redirect_uri");
      }

      if (
        !opts.codeVerifier ||
        !await this.verifyCodeChallenge(
          payload.codeChallengeMethod,
          payload.codeChallenge,
          opts.codeVerifier,
        )
      ) {
        throw new Error("Invalid grant");
      }
    }

    // RFC 8707: an exchange may repeat the resource the grant was issued for,
    // or say nothing, but it can never swap it for another one - that would
    // turn a token the user approved for one audience into a token for a
    // different one.
    if (opts.resource) {
      const asked = await this.resolveResource(opts.resource);

      if (asked !== payload.resource) {
        throw this.error(
          "invalid_target",
          "resource does not match the one this grant was issued for.",
        );
      }
    }

    const consumed = await this.consumeVersion({
      consentId: new ObjectId(payload.consentId),
      sid: payload.sid,
      version: payload.version,
      // An authorization code must stay single-use; only a refresh token may
      // be replayed inside the grace window.
      allowGrace: payload.type === "refresh_token",
    });

    if (!consumed) {
      throw new Error("Consent not found or has been revoked");
    }

    const { consent } = consumed;

    const basePayload: Omit<
      TAuthTokenPayload,
      "codeChallenge" | "codeChallengeMethod" | "redirectUri"
    > = {
      clientId: payload.clientId,
      userId: payload.userId,
      sid: payload.sid,
      consentId: payload.consentId,
      version: consumed.version,
      nonce: payload.nonce,
      authTime: payload.authTime,
      resource: payload.resource,
    };

    const baseCfg = {
      subject: payload.userId,
      issuer: baseUrl,
      audience: baseUrl,
    };

    const accessTokenExpiresIn = 60 * 60; // 1 hour
    const refreshTokenExpiresIn = 60 * 60 * 24 * 30; // 30 days
    const idTokenExpiresIn = 60 * 60;

    const accessToken = await this.signJWT({
      type: "access_token",
      ...basePayload,
      scopes: consent.scopes,
    }, {
      ...baseCfg,
      // Audience-bound when the client named a resource, so the endpoint it
      // was minted for can tell this token apart from one minted for another.
      // Without a `resource` nothing changes and `aud` stays `BASE_URL`.
      audience: payload.resource ?? baseUrl,
      ttl: accessTokenExpiresIn,
    });

    let refreshToken: string | undefined;

    if (consent.scopes.includes("offline_access")) {
      refreshToken = await this.signJWT({
        type: "refresh_token",
        ...basePayload,
      }, {
        ...baseCfg,
        ttl: refreshTokenExpiresIn,
      });
    }

    let idToken: string | undefined;

    if (consent.scopes.includes("openid")) {
      const user = await userModel.findOne({
        _id: new ObjectId(payload.userId),
      });

      if (!user) throw new Error("User not found");

      // Deliberately not `basePayload`: an ID token goes to the client, and
      // `consentId`/`version` are our bookkeeping, not their business. What
      // they do get is a usable identity.
      idToken = await this.signIdToken({
        type: "id_token",
        sid: payload.sid,
        nonce: payload.nonce,
        ...(payload.authTime ? { auth_time: payload.authTime } : {}),
        ...this.userClaims(user, consent.scopes),
      }, {
        ...baseCfg,
        audience: payload.clientId,
        ttl: idTokenExpiresIn,
      });
    }

    await this.touchClient(payload.clientId);

    return {
      token_type: "Bearer" as const,
      access_token: accessToken,
      refresh_token: refreshToken,
      id_token: idToken,
      expires_in: accessTokenExpiresIn,
    };
  }

  static async revoke(opts: {
    tokenTypeHint?: "access_token" | "refresh_token";
    token: string;
    /**
     * Sign out every session on the consent rather than just the one this
     * token belongs to. Deleting the consent means the user has to grant
     * again, so it is the "sign out everywhere" switch, not the default.
     */
    allSessions?: boolean;
  }) {
    const baseUrl = await Env.get("BASE_URL");

    const { payload } = await this.verifyJWT<TAuthTokenPayload>(opts.token, {
      issuer: baseUrl,
      audience: baseUrl,
    });

    const consentId = new ObjectId(payload.consentId);

    if (opts.allSessions || !payload.sid) {
      await oauthConsentModel.deleteOne({ _id: consentId });

      return;
    }

    const now = new Date();

    // Revoking one device's token must not sign out the others, which all
    // share this consent. Tombstone the session rather than erasing it: an
    // absent entry reads as a first use and would be adopted, letting the
    // revoked token straight back in.
    const consent = await oauthConsentModel.findOneAndUpdate(
      { _id: consentId },
      {
        $set: {
          [`sessions.${this.sessionKey(payload.sid)}`]: {
            version: 0,
            rotatedAt: now,
            revokedAt: now,
          },
        },
      },
      { returnDocument: "after" },
    );

    const live = Object.values(consent?.sessions ?? {}).filter(
      (session) => session.version > 0,
    );

    // Nothing live left: drop the consent so a fresh grant is required, which
    // is what revoking used to do unconditionally.
    if (consent && !live.length) {
      await oauthConsentModel.deleteOne({ _id: consentId });
    }
  }

  static async verifyAccessToken(token: string) {
    const baseUrl = await Env.get("BASE_URL");
    const resourceOrigin = await origin();

    // An audience-bound token carries its resource as `aud`, so every
    // registered resource has to be accepted here or RFC 8707 tokens would
    // fail verification outright. `audience` is what the token is *for*; the
    // caller decides whether that matches the endpoint being asked for.
    const { payload } = await this.verifyJWT<TAuthTokenPayload>(token, {
      issuer: baseUrl,
      audience: [
        baseUrl,
        ...this.resources.map((resource) => resourceOrigin + resource.path),
      ],
    });

    if (payload.type !== "access_token") throw new Error("Invalid token");

    const consent = await oauthConsentModel.findOne({
      _id: new ObjectId(payload.consentId),
    });

    if (!consent) throw new Error("Unauthorized");

    return {
      consent,
      payload,
      audience: payload.resource ?? baseUrl,
    };
  }
}
