import { Response } from "@/core/http/response.ts";
import { auth } from "@/plugins/Huruf-Tech/thunder-core/lib/auth.ts";
import {
  type TAuthSession,
  withAuthSession,
} from "@/plugins/Huruf-Tech/thunder-core/utils/withAuthSession.ts";
import { rateLimiter } from "@/lib/services.ts";
import { stepUpModel } from "@/schemas/security/security.ts";

/**
 * Fresh 2FA (PLAN §31.3): shells and secret reveals need a TOTP code from the
 * last 10 minutes, recorded against the session. A stolen cookie or an
 * impersonated session can't produce one.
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

export const stepUpRequired = (twoFactorEnabled: boolean) =>
  Response.json({
    message: twoFactorEnabled
      ? "Enter a code from your authenticator app to continue"
      : "Turn on two-factor authentication to do this",
    code: "STEP_UP_REQUIRED",
    twoFactorEnabled,
  }, { status: 403 });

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
  if (!await rateLimiter.hit(`stepUp:${session.session._id}`, 5, 900)) {
    throw Response.json({
      message: "Too many codes; try again in 15 minutes",
    }, { status: 429 });
  }
  const valid = await auth.api.verifyTOTP({
    body: { code },
    headers: req.headers,
  }).then(() => true, () => false);
  if (!valid) throw Response.badRequest("That code isn't right");

  const expiresAt = new Date(Date.now() + STEP_UP_MS);
  await stepUpModel.updateOne({ _id: session.session._id }, {
    $set: { expiresAt },
  }, { upsert: true });
  return expiresAt;
}
