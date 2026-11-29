import type { ObjectId } from "mongodb";
import { isDuplicateKeyError } from "@/database.ts";
import { sessionModel } from "@/plugins/Huruf-Tech/thunder-core/schemas/session.ts";
import {
  securityStateModel,
  type TAttackMode,
} from "@/schemas/security/security.ts";
import { closeAllStreams } from "@/lib/agents/streams.ts";
import { attackModeAdmins, recordSecurityEvent } from "./events.ts";

/**
 * Attack mode (PLAN §31.1): the control plane frozen for everyone but the
 * admins in `ATTACK_MODE_ADMINS`. Its state is one record, read through a 5 s
 * cache, so every instance follows within seconds without a redeploy.
 */

const CACHE_MS = 5_000;
let cached: { at: number; state: TAttackMode } | undefined;

const OFF: TAttackMode = { _id: "attackMode", on: false };

export async function attackMode(): Promise<TAttackMode> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.state;
  const state = await securityStateModel.findOne({ _id: "attackMode" }) ?? OFF;
  cached = { at: Date.now(), state };
  return state;
}

export const isAttackModeAdmin = (user: ObjectId) =>
  attackModeAdmins().some((id) => id.equals(user));

/** Records the change; false when it was already so. */
async function flip(state: TAttackMode) {
  if (!state.on) {
    const { modifiedCount } = await securityStateModel.replaceOne(
      { _id: "attackMode", on: true },
      OFF,
    );
    return modifiedCount > 0;
  }
  try {
    await securityStateModel.replaceOne(
      { _id: "attackMode", on: { $ne: true } },
      state,
      { upsert: true },
    );
    return true;
  } catch (error) {
    // Already on: the upsert collides with the record that says so.
    if (isDuplicateKeyError(error)) return false;
    throw error;
  }
}

/**
 * Turns it on or off. Turning it on closes every open stream (shells, logs)
 * and signs out everyone but the listed admins, an attacker included.
 * A second tripwire while it's on changes nothing.
 */
export async function setAttackMode(
  on: boolean,
  opts: { by: string; reason?: string; req?: Request; user?: ObjectId },
) {
  const state: TAttackMode = on
    ? {
      _id: "attackMode",
      on,
      since: new Date(),
      by: opts.by,
      ...(opts.reason ? { reason: opts.reason.slice(0, 300) } : {}),
    }
    : OFF;
  const changed = await flip(state);
  cached = undefined;
  if (!changed) return false;

  if (on) {
    await Promise.all([
      closeAllStreams("attackMode"),
      sessionModel.deleteMany({ userId: { $nin: attackModeAdmins() } }),
    ]);
  }
  await recordSecurityEvent({
    kind: on ? "attackModeOn" : "attackModeOff",
    severity: "critical",
    ...(opts.user ? { user: opts.user } : {}),
    detail: [`by ${opts.by}`, opts.reason].filter(Boolean).join(": "),
  }, opts.req);
  return true;
}
