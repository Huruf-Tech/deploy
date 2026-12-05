import { betterAuth, BetterAuthOptions } from "better-auth";
import { APIError } from "better-auth/api";
import { z } from "zod";
import { Env, EnvType } from "@/core/utils/env.ts";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { mongodb } from "@/database.ts";
import { bearer } from "better-auth/plugins";
import { bridgeAuthApi } from "@/lib/authBridge.ts";
import { admin, magicLink, multiSession, twoFactor } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import { Mailer } from "./mailer.ts";
import { createHash, SupportedHashAlg } from "@/core/utils/hash.ts";
import { isDisposableEmail } from "./emailPolicy.ts";
import { Deletion } from "./deletion.ts";
import { Events } from "./events.ts";
import { ObjectId } from "mongodb";

/**
 * New addresses being written by an email change, so the `after` hook can
 * tell an email change from any other user update (it is handed the updated
 * user, with no indication of what changed).
 *
 * Keyed by the address itself, which is unique, so concurrent changes cannot
 * be confused with one another.
 */
const emailChangesInFlight = new Set<string>();

export const capabilities = await Env.list("BETTER_AUTH_CAPABILITIES");
export const betterAuthConfig = {
  baseURL: Env.getSync("BASE_URL"),
  secret: Env.getSync("SECRET_KEY"),
  basePath: "/auth/api",
  trustedOrigins: Env.listSync("BETTER_AUTH_TRUSTED_ORIGIN"),
  database: mongodbAdapter(mongodb.db(), {
    client: mongodb,
    usePlural: true,
  }),
  user: {
    changeEmail: {
      // Self-service email correction. The verification link goes to the NEW
      // address (better-auth passes our `sendVerificationEmail` the user with
      // the new email on it); `routes/me.ts` tells the old address
      // separately, so losing an address cannot be done silently.
      enabled: true,
    },
    additionalFields: {
      gender: {
        type: "string",
        required: false,
      },
      dob: {
        type: "date",
        required: false,
      },
    },
  },
  session: {
    additionalFields: {
      device: {
        type: "json",
        required: false,
        input: true,
        validator: {
          input: z.object({
            model: z.string(),
            mobile: z.boolean(),
            platform: z.string(),
            platformVersion: z.string(),
            brands: z.array(z.object({
              brand: z.string(),
              version: z.string(),
            })),
          }),
        },
      },
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          // A deletion in its grace period is cancelled by signing in (or the
          // sign-in is refused, by configuration). Past the grace period a
          // sign-in is always refused - the account is on its way out.
          const refusal = await Deletion.onSignIn(
            new ObjectId(String(session.userId)),
          );

          if (refusal) {
            throw new APIError("FORBIDDEN", { message: refusal });
          }
        },
      },
    },
    user: {
      update: {
        // The hook signature requires a promise.
        // deno-lint-ignore require-await
        before: async (data) => {
          if (typeof data.email === "string") {
            emailChangesInFlight.add(data.email);
          }
        },
        after: async (user) => {
          if (!emailChangesInFlight.delete(user.email)) return;

          await Events.emit("user.email.changed", {
            user: new ObjectId(String(user.id)),
            email: user.email,
            actorType: "self",
          });
        },
      },
      create: {
        before: async (user) => {
          if (!capabilities.includes("signup")) {
            throw new APIError("BAD_REQUEST", {
              message: "Signup is disabled",
            });
          }

          // Temporary/disposable providers pass email verification (they can
          // receive the link), so this is the only place to turn them away.
          if (isDisposableEmail(user.email)) {
            throw new APIError("BAD_REQUEST", {
              message:
                "Temporary or disposable email addresses are not allowed",
            });
          }

          // runs before the user is inserted
          return {
            data: {
              ...user,
              image: user.image ??
                `https://www.gravatar.com/avatar/${await createHash(
                  SupportedHashAlg.SHA_256,
                  user.email,
                )}?s=200&d=identicon`,
            },
          };
        },
      },
    },
  },
  advanced: {
    database: {
      joins: true,
    },
    defaultCookieAttributes: {
      sameSite: Env.getSync("BETTER_AUTH_SAME_SITE", true) ||
        (Env.is(EnvType.PRODUCTION) ? "Strict" : "Lax"),
      secure: Env.is(EnvType.PRODUCTION),
      httpOnly: Env.is(EnvType.PRODUCTION),
    },
    ipAddress: {
      // Rate limiting keys on the client IP. Behind a proxy/load balancer the
      // real client sits in `x-forwarded-for`, but better-auth only trusts it
      // when the proxy hops are listed here. Without this a multi-hop header
      // collapses every client into one shared bucket (locking everyone out
      // together) and a single-hop header is spoofable to evade per-IP limits.
      // Set BETTER_AUTH_TRUSTED_PROXIES to the proxy IP/CIDR(s) per deployment.
      trustedProxies: Env.listSync("BETTER_AUTH_TRUSTED_PROXIES"),
    },
  },
  rateLimit: {
    // Brute-force protection. Default-on: better-auth otherwise disables rate
    // limiting outside production, which leaves staging and any non-prod
    // deployment wide open. Turn off only with BETTER_AUTH_RATE_LIMIT=false.
    enabled: Env.getSync("BETTER_AUTH_RATE_LIMIT", true) !== "false",
    // Cross-instance and restart-proof: the app runs on several servers, so the
    // default per-process memory store would let an attacker spread attempts
    // across instances and reset counters on every deploy. This uses the Mongo
    // adapter already configured (collection `rateLimits`). Built-in rules
    // already cap /sign-in, /sign-up, password reset and /two-factor/* at a few
    // attempts per window; this just makes them actually apply, everywhere.
    // ponytail: switch to secondary-storage (Redis) if the extra write per
    // auth request ever becomes a throughput problem.
    storage: "database",
  },
  emailAndPassword: {
    enabled: capabilities.includes("email"),
    sendResetPassword: async ({ user, url }) => {
      await Mailer.send({
        template: "resetPasswordRequest",
        to: user.email,
        subject: "Reset password request",
        html: `
        <p>Click the following link to reset your password:</p>
        <a href="${url}">Reset now!</a>
        `,
        url,
      });
    },
  },
  emailVerification: {
    sendVerificationEmail: async ({ user, url }) => {
      await Mailer.send({
        template: "emailVerificationRequest",
        to: user.email,
        subject: "Verify your email address",
        html: `
        <p>Click the following link to verify your email:</p>
        <a href="${url}">Verify</a>
        `,
        url,
      });
    },
  },
  socialProviders: {
    ...(capabilities.includes("github")
      ? {
        github: {
          clientId: await Env.get("GITHUB_CLIENT_ID"),
          clientSecret: await Env.get("GITHUB_CLIENT_SECRET"),
        },
      }
      : {}),
    ...(capabilities.includes("google")
      ? {
        google: {
          clientId: await Env.get("GOOGLE_CLIENT_ID"),
          clientSecret: await Env.get("GOOGLE_CLIENT_SECRET"),
        },
      }
      : {}),
    ...(capabilities.includes("facebook")
      ? {
        facebook: {
          clientId: await Env.get("FACEBOOK_CLIENT_ID"),
          clientSecret: await Env.get("FACEBOOK_CLIENT_SECRET"),
        },
      }
      : {}),
  },
  plugins: [
    // Accepts `Authorization: Bearer <session token>` and turns it into the
    // session cookie internally, which is how `lib/authBridge.ts` makes
    // `auth.api.*` work for bearer-authenticated requests without us
    // replicating better-auth's cookie format.
    bearer(),
    admin(),
    passkey(),
    twoFactor({
      trustDeviceMaxAge: 60 * 60 * 24 *
        (await Env.number("BETTER_AUTH_TRUST_DEVICE_DAYS") ?? 30), // 30 days
    }),
    magicLink({
      sendMagicLink: async (
        { email: to, url },
        ctx,
      ) => {
        await Mailer.send({
          template: "magicLinkAuth",
          to,
          subject: "Magic link auth",
          html: `
          <p>Click the following link to login:</p>
          <a href="${url}">Login now!</a>
          `,
          url,
        }).catch((error) => {
          throw ctx?.error("INTERNAL_SERVER_ERROR", error);
        });
      },
      disableSignUp: !capabilities.includes("magicLink"),
    }),
    multiSession({
      maximumSessions: !capabilities.includes("multiSession")
        ? 1
        : (await Env.number("BETTER_AUTH_MAX_MULTI_SESSIONS") ?? 5),
    }),
  ],
} satisfies BetterAuthOptions;

const instance = betterAuth(betterAuthConfig);

export const auth: typeof instance = {
  ...instance,
  // Substitutes session-backed headers when the caller used a bearer token,
  // so `auth.api.x({ headers: req.headers })` works for all credential types.
  // Lazy: nothing happens until a method is actually called.
  api: bridgeAuthApi(instance.api),
};
