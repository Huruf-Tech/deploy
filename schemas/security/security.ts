import z from "zod";
import type { ObjectId } from "mongodb";
import { mongodb } from "@/database.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";

/** What a tripwire or attack mode recorded (PLAN §31.2), kept a year. */
export const $securityEventKind = z.enum([
  "rootWithoutAdmin",
  "adminCreated",
  "impersonationAttempt",
  "memberRoleRefused",
  "shellOpened",
  "attackModeOn",
  "attackModeOff",
  // Access per server and project (PLAN §32.6).
  "accessChanged",
  "outsideSchedule",
]);

export const $securityEvent = z.object({
  kind: $securityEventKind,
  severity: z.enum(["info", "high", "critical"]),
  user: $objectId.optional(),
  impersonatedBy: z.string().optional(),
  tenant: $objectId.optional(),
  server: $objectId.optional(),
  ip: z.string().optional(),
  userAgent: z.string().optional(),
  detail: z.string().optional(),
  /** A shell event whose workspace owner was emailed (one per user and server an hour). */
  notified: z.boolean().optional(),
  at: z.date(),
});

export type TSecurityEvent = z.output<typeof $securityEvent>;

export const securityEventModel = mongodb.db().collection<TSecurityEvent>(
  "securityEvents",
);

/** Attack mode (PLAN §31.1): one record, `_id: "attackMode"`. */
export type TAttackMode = {
  _id: "attackMode";
  on: boolean;
  since?: Date;
  /** A user, `cli`, or `tripwire`. */
  by?: string;
  reason?: string;
};

export const securityStateModel = mongodb.db().collection<TAttackMode>(
  "securityState",
);

/** A 2FA code entered for a session (PLAN §31.3), gone after 10 minutes. */
export const stepUpModel = mongodb.db().collection<
  { _id: ObjectId; expiresAt: Date }
>("stepUps");

/** A passkey challenge for a session's step-up (PLAN §31.3), gone after 5 minutes. */
export const stepUpChallengeModel = mongodb.db().collection<
  { _id: ObjectId; challenge: string; expiresAt: Date }
>("stepUpChallenges");

/** Passkeys, as thunder-core's better-auth stores them (read here, written there). */
export type TPasskey = {
  _id: ObjectId;
  userId: ObjectId | string;
  credentialID: string;
  /** Standard base64 of the COSE public key. */
  publicKey: string;
  counter: number;
  transports?: string;
};
export const passkeyModel = mongodb.db().collection<TPasskey>("passkeys");
