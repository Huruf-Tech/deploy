import {
  type AuthenticationResponseJSON,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import { decodeBase64, decodeBase64Url } from "@std/encoding";
import { ObjectId } from "mongodb";
import { symmetricDecrypt } from "better-auth/crypto";
import { createOTP } from "@better-auth/utils/otp";
import { Response } from "@/core/http/response.ts";
import { Env } from "@/core/utils/env.ts";
import { auth } from "@/plugins/Huruf-Tech/thunder-core/lib/auth.ts";
import {
  type TAuthSession,
  withAuthSession,
} from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import { rateLimiter } from "@/lib/services.ts";
import {
  passkeyModel,
  shellUnlockModel,
  stepUpChallengeModel,
  stepUpModel,
} from "@/schemas/security/security.ts";

/**
 * Fresh 2FA (PLAN §31.3): shells, secret reveals and cloud changes need a
 * TOTP code or a passkey (unlocked by the person) from the last 10 minutes,
 * recorded against the session. A stolen cookie or an impersonated session
 * can't produce either.
 */

export const STEP_UP_MS = 10 * 60_000;

/** A person in the dashboard: not an API key, an OAuth token or an impersonation. */
export const isCookieSession = (
  session: TAuthSession,
): session is TAuthSession & {
  session: NonNullable<TAuthSession["session"]>;
} =>
  !!session.session && !session.scopes &&
  !(session.session as { impersonatedBy?: string }).impersonatedBy;

/** An API key: a program, which attack mode stops instead. */
export const isApiKey = (session: TAuthSession) =>
  !session.session && !!session.scopes;

/** better-auth's field; thunder-core's user schema doesn't list it. */
export const hasTwoFactor = (session: TAuthSession) =>
  !!(session.user as { twoFactorEnabled?: boolean }).twoFactorEnabled;

export async function hasFreshStepUp(session: TAuthSession) {
  if (!isCookieSession(session)) return false;
  return !!await stepUpModel.findOne({
    _id: session.session._id,
    expiresAt: { $gt: new Date() },
  }, { projection: { _id: 1 } });
}

export const stepUpRequired = (twoFactorEnabled: boolean, passkey = false) =>
  Response.json({
    message: twoFactorEnabled || passkey
      ? "Confirm it's you with a passkey or a code from your authenticator app"
      : "Turn on two-factor authentication or add a passkey to do this",
    code: "STEP_UP_REQUIRED",
    twoFactorEnabled,
    passkey,
  }, { status: 403 });

/** The refusal for a session without a fresh step-up: says which ways it has. */
export async function refuseWithoutStepUp(session: TAuthSession) {
  return stepUpRequired(
    hasTwoFactor(session),
    !!await passkeyModel.countDocuments(ownedBy(session), { limit: 1 }),
  );
}

// better-auth stores the user reference as an ObjectId; older rows may hold the string.
const ownedBy = (session: TAuthSession) => ({
  userId: { $in: [session.user._id, String(session.user._id)] },
});

const STEP_UP_ATTEMPTS = 5, STEP_UP_WINDOW_SEC = 900;

async function recordStepUp(sessionId: TAuthSession["session"] & object) {
  const expiresAt = new Date(Date.now() + STEP_UP_MS);
  await stepUpModel.updateOne({ _id: sessionId._id }, {
    $set: { expiresAt },
  }, { upsert: true });
  return expiresAt;
}

/** Where passkeys were made: better-auth's default, the host of `BASE_URL`. */
const relyingParty = () => {
  const base = new URL(Env.getSync("BASE_URL"));
  return {
    rpID: base.hostname,
    origins: [base.origin, ...Env.listSync("BETTER_AUTH_TRUSTED_ORIGIN")],
  };
};

/** A challenge for the session's passkeys, kept 5 minutes. */
export async function passkeyStepUpOptions(req: Request) {
  const session = await withAuthSession(req);
  if (!isCookieSession(session)) {
    throw Response.forbidden("Sign in to the dashboard to confirm it's you");
  }
  const passkeys = await passkeyModel.find(ownedBy(session), {
    projection: { credentialID: 1, transports: 1 },
    limit: 50,
  }).toArray();
  if (!passkeys.length) {
    throw Response.badRequest("Add a passkey in your account first");
  }
  const options = await generateAuthenticationOptions({
    rpID: relyingParty().rpID,
    allowCredentials: passkeys.map((p) => ({
      id: p.credentialID,
      ...(p.transports
        ? {
          transports: p.transports.split(",") as NonNullable<
            Parameters<
              typeof generateAuthenticationOptions
            >[0]["allowCredentials"]
          >[number]["transports"],
        }
        : {}),
    })),
    // The person unlocks it (fingerprint, face or PIN), not just holds it.
    userVerification: "required",
    timeout: 60_000,
  });
  await stepUpChallengeModel.updateOne({ _id: session.session._id }, {
    $set: {
      challenge: options.challenge,
      expiresAt: new Date(Date.now() + 5 * 60_000),
    },
  }, { upsert: true });
  return options;
}

const publicKeyOf = (stored: string) => {
  try {
    return decodeBase64(stored);
  } catch {
    return decodeBase64Url(stored);
  }
};

/** Checks a passkey's answer to the session's challenge; good for 10 minutes like a code. */
export async function passkeyStepUp(
  req: Request,
  response: AuthenticationResponseJSON,
) {
  const session = await withAuthSession(req);
  if (!isCookieSession(session)) {
    throw Response.forbidden("Sign in to the dashboard to confirm it's you");
  }
  if (
    !await rateLimiter.hit(
      `stepUp:${session.session._id}`,
      STEP_UP_ATTEMPTS,
      STEP_UP_WINDOW_SEC,
    )
  ) {
    throw Response.json({
      message: "Too many tries; try again in 15 minutes",
    }, { status: 429 });
  }
  // One answer per challenge.
  const challenge = await stepUpChallengeModel.findOneAndDelete({
    _id: session.session._id,
    expiresAt: { $gt: new Date() },
  });
  if (!challenge) throw Response.badRequest("That took too long; try again");
  const passkey = await passkeyModel.findOne({
    ...ownedBy(session),
    credentialID: response.id,
  });
  if (!passkey) throw Response.badRequest("That passkey isn't yours");

  const { rpID, origins } = relyingParty();
  const verification = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge.challenge,
    expectedOrigin: origins,
    expectedRPID: rpID,
    credential: {
      id: passkey.credentialID,
      publicKey: publicKeyOf(passkey.publicKey),
      counter: passkey.counter,
    },
    requireUserVerification: true,
  }).catch(() => undefined);
  if (!verification?.verified) {
    throw Response.badRequest("The passkey couldn't be checked");
  }
  await passkeyModel.updateOne({ _id: passkey._id }, {
    $set: { counter: verification.authenticationInfo.newCounter },
  });
  return await recordStepUp(session.session);
}

/** Checks a TOTP code and records it for the session for 10 minutes. */
export async function stepUp(req: Request, code: string) {
  const session = await withAuthSession(req);
  if (!isCookieSession(session)) {
    throw Response.forbidden("Sign in to the dashboard to confirm with 2FA");
  }
  if (!hasTwoFactor(session)) {
    throw Response.forbidden("Turn on two-factor authentication first");
  }
  // better-auth limits attempts only while signing in, not for a session.
  if (
    !await rateLimiter.hit(
      `stepUp:${session.session._id}`,
      STEP_UP_ATTEMPTS,
      STEP_UP_WINDOW_SEC,
    )
  ) {
    throw Response.json({
      message: "Too many codes; try again in 15 minutes",
    }, { status: 429 });
  }
  const valid = await auth.api.verifyTOTP({
    body: { code },
    headers: req.headers,
  }).then(() => true, () => false);
  if (!valid) throw Response.badRequest("That code isn't right");
  return await recordStepUp(session.session);
}

// --- Shells for keys and AI assistants (PLAN §34.10) --------------------------

/** The API key or OAuth app a request came with; none for a dashboard session. */
export const credentialOf = (session: TAuthSession) =>
  session.oauthClient?._id ?? session.apiKey?._id;

/**
 * A code from the person's authenticator app, checked as better-auth's
 * verifyTOTP does (its decryption, its OTP, 30 s, 6 digits), but without the
 * dashboard session that endpoint needs: a key or a token has none.
 */
async function codeIsRight(user: ObjectId, code: string) {
  const ctx = await auth.$context;
  const row = await ctx.adapter.findOne<{ secret: string; verified?: boolean }>(
    { model: "twoFactor", where: [{ field: "userId", value: String(user) }] },
  );
  if (!row || row.verified === false) return false;
  const secret = await symmetricDecrypt({
    key: ctx.secretConfig,
    data: row.secret,
  });
  return await createOTP(secret, { period: 30, digits: 6 }).verify(code);
}

/**
 * Unlocks a server's shell for the key or app making the request, for 10
 * minutes, with the person's 2FA code (owner, 2026-12-07: the assistant asks
 * them for it). Five wrong codes in 15 minutes lock it for the person.
 */
export async function unlockShell(
  session: TAuthSession,
  server: ObjectId,
  code: string,
) {
  const via = credentialOf(session);
  if (!via) {
    throw Response.badRequest(
      "In the dashboard, confirm with a passkey or code instead",
    );
  }
  if (!hasTwoFactor(session)) {
    throw Response.forbidden(
      "Turn on two-factor authentication in your account first",
    );
  }
  if (
    !await rateLimiter.hit(
      `shellUnlock:${session.user._id}`,
      STEP_UP_ATTEMPTS,
      STEP_UP_WINDOW_SEC,
    )
  ) {
    throw Response.json({
      message: "Too many codes; try again in 15 minutes",
    }, { status: 429 });
  }
  if (!await codeIsRight(session.user._id, code)) {
    throw Response.badRequest("That code isn't right");
  }
  const expiresAt = new Date(Date.now() + STEP_UP_MS);
  await shellUnlockModel.updateOne(
    { user: session.user._id, via, server },
    { $set: { expiresAt } },
    { upsert: true },
  );
  return expiresAt;
}

/** Whether this key or app has the server's shell unlocked now. */
export async function hasShellUnlock(session: TAuthSession, server: unknown) {
  const via = credentialOf(session);
  if (!via || typeof server !== "string" || !ObjectId.isValid(server)) {
    return false;
  }
  return !!await shellUnlockModel.findOne({
    user: session.user._id,
    via,
    server: new ObjectId(server),
    expiresAt: { $gt: new Date() },
  }, { projection: { _id: 1 } });
}

export const shellLocked = () =>
  Response.json({
    message:
      "This server's shell is locked for this key or app: unlock it with a code from the authenticator app (it lasts 10 minutes)",
    code: "SHELL_LOCKED",
  }, { status: 403 });
