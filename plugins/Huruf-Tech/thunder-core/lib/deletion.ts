import { ClientSession, ObjectId, WithId } from "mongodb";
import z from "zod";
import { mongodb } from "@/database.ts";
import { Env } from "@/core/utils/env.ts";
import { Logger } from "@/core/utils/logger.ts";
import { Response } from "@/core/http/response.ts";
import { createHash, SupportedHashAlg } from "@/core/utils/hash.ts";
import { handlebarsRender } from "@/core/utils/textRender.ts";
import {
  ACTIVE_DELETION_STATUSES,
  DELETION_CLAIM_TIMEOUT_MS,
  DeletionActorType,
  DeletionKind,
  deletionRequestModel,
  deletionRequestSchema,
  DeletionStage,
  DeletionStatus,
  DeletionStepStatus,
} from "@/schemas/deletionRequest.ts";
import { userModel, userSchema } from "@/schemas/user.ts";
import { sessionModel } from "@/schemas/session.ts";
import { apiKeyModel } from "@/schemas/apiKey.ts";
import { oauthClientModel } from "@/schemas/oauthClient.ts";
import { oauthConsentModel } from "@/schemas/oauthConsent.ts";
import { tenantModel, tenantSchema } from "@/schemas/tenant.ts";
import { tenantMemberModel } from "@/schemas/tenantMember.ts";
import { tenantInviteModel } from "@/schemas/tenantInvite.ts";
import { walletModel } from "@/schemas/wallet.ts";
import { walletLedgerModel } from "@/schemas/walletLedger.ts";
import { walletTopupModel } from "@/schemas/walletTopup.ts";
import { Tenant } from "@/lib/tenant.ts";
import { Mailer } from "@/lib/mailer.ts";
import { Events, TDeletionEvent } from "@/lib/events.ts";

export type TDeletionRecord = WithId<z.infer<typeof deletionRequestSchema>>;

/** What every handler stage is told. */
export type TDeletionContext = {
  kind: DeletionKind;

  /** The user or tenant being deleted. */
  target: ObjectId;

  /** The user's email as it was. Absent for a tenant, and after completion. */
  email?: string;

  /** Who asked, when a person did. */
  actor?: ObjectId;
  actorType: DeletionActorType;
  reason?: string;

  /** The deletion record's id. Use it to store your own progress. */
  request: ObjectId;

  /**
   * The step-1 transaction. Present for `apply` and `restore` only — pass it
   * to every write you make there, and do not open a transaction of your own.
   */
  session?: ClientSession;

  /** The request that triggered it, when it came from one. */
  req?: Request;
};

export type TDeletionHandler = {
  /** Unique per kind. Identifies this handler's steps on the record. */
  name: string;

  /**
   * Lower runs first; equal orders keep registration order. Use it when your
   * handler has to run before or after another plugin's.
   */
  order?: number;

  /**
   * Before anything changes, and outside the transaction. Read-only.
   *
   * Refuse by throwing (your message reaches the caller) or by returning a
   * string or `false`. A refusal leaves nothing changed.
   */
  check?: (
    ctx: TDeletionContext,
  ) => void | false | string | Promise<void | false | string>;

  /**
   * Inside the step-1 transaction (`ctx.session`). Make the data unreachable
   * here — do not remove it yet, so the grace period can still be cancelled.
   *
   * A throw aborts everything: thunder-core's own changes and every other
   * handler's roll back together.
   */
  apply?: (ctx: TDeletionContext) => void | Promise<void>;

  /**
   * The deletion was cancelled during the grace period. Undo `apply`, in a
   * transaction with thunder-core's own restore.
   */
  restore?: (ctx: TDeletionContext) => void | Promise<void>;

  /**
   * Retention is over: remove your rows. Runs outside a transaction (a large
   * account exceeds MongoDB's transaction limits), so it must be **resumable**
   * — batch it, and make a second run after a partial failure safe.
   *
   * Nothing here is rolled back. A throw is recorded against your handler and
   * retried on the next run; the handlers after yours wait for it.
   */
  purge?: (ctx: TDeletionContext) => void | Promise<void>;

  /**
   * After the data is gone: the things a database transaction cannot undo —
   * stored files, third-party APIs, a final email. Retried until it succeeds,
   * so it must be **idempotent**.
   */
  after?: (ctx: TDeletionContext) => void | Promise<void>;
};

type TRegistered = TDeletionHandler & { seq: number };

const registry: Record<DeletionKind, TRegistered[]> = {
  [DeletionKind.User]: [],
  [DeletionKind.Tenant]: [],
};

let sequence = 0;

/**
 * Join a deletion. Call it once at start-up — it is global to the process,
 * like `Wallet.onInsufficientBalance` and `Tenant.beforeCreate`.
 *
 * Registering the same `name` twice replaces the first, so a module that is
 * imported twice cannot register two copies of itself.
 */
export const registerDeletionHandler = (
  kind: DeletionKind | "user" | "tenant",
  handler: TDeletionHandler,
) => {
  const list = registry[kind as DeletionKind];

  if (!list) throw new Error(`Unknown deletion kind '${kind}'!`);

  const existing = list.findIndex((_) => _.name === handler.name);
  const entry = { ...handler, seq: sequence++ };

  if (existing === -1) list.push(entry);
  else list[existing] = { ...entry, seq: list[existing].seq };

  return () => {
    const index = list.findIndex((_) => _.name === handler.name);

    if (index !== -1) list.splice(index, 1);
  };
};

/** In the order they run. */
export const deletionHandlers = (kind: DeletionKind) =>
  [...registry[kind]].sort((a, b) =>
    (a.order ?? 0) - (b.order ?? 0) || a.seq - b.seq
  );

/** Test helper. */
export const clearDeletionHandlers = (kind?: DeletionKind) => {
  for (const key of kind ? [kind] : Object.keys(registry) as DeletionKind[]) {
    registry[key].length = 0;
  }
};

const envNumber = async (key: string, fallback: number) => {
  const raw = await Env.get(key, true);
  const value = Number(raw);

  // `Env.number` returns NaN for a missing key, which `??` does not catch.
  return raw === undefined || !Number.isFinite(value) ? fallback : value;
};

const envFlag = async (key: string, fallback: boolean) => {
  const raw = await Env.get(key, true);

  return raw === undefined ? fallback : ["true", "1"].includes(raw);
};

const envChoice = async <T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
) => {
  const raw = (await Env.get(key, true))?.toLowerCase() as T | undefined;

  return raw && allowed.includes(raw) ? raw : fallback;
};

const DAY_MS = 86_400_000;

/** Everything configurable about one kind of deletion. */
export type TDeletionConfig = {
  selfService: boolean;
  graceDays: number;
  retentionDays: number;
  recordRetentionDays: number;
  /** Signing in during the grace period cancels the deletion. */
  restoreOnSignIn: boolean;
  /** How young the session must be for a self-service deletion. */
  recentSignInSeconds: number;
  /** Shortest gap between two requests for the same target. */
  cooldownSeconds: number;
  /** Attempts allowed per `rateWindowSeconds`, per caller. */
  rateLimit: number;
  rateWindowSeconds: number;
  /** `{{token}}` is substituted with the cancel token. */
  cancelUrl?: string;
};

const PREFIX: Record<DeletionKind, string> = {
  [DeletionKind.User]: "USER_DELETION",
  [DeletionKind.Tenant]: "TENANT_DELETION",
};

export const deletionConfig = async (
  kind: DeletionKind,
): Promise<TDeletionConfig> => {
  const p = PREFIX[kind];

  return {
    selfService: await envFlag(`${p}_SELF_SERVICE`, true),
    graceDays: await envNumber(`${p}_GRACE_DAYS`, 30),
    retentionDays: await envNumber(`${p}_RETENTION_DAYS`, 0),
    recordRetentionDays: await envNumber(
      "DELETION_RECORD_RETENTION_DAYS",
      3650,
    ),
    // A tenant is never restored by signing in: an owner may well use the
    // same account for other tenants.
    restoreOnSignIn: kind === DeletionKind.User &&
      await envFlag(`${p}_RESTORE_ON_SIGNIN`, true),
    recentSignInSeconds: await envNumber(`${p}_RECENT_SIGNIN_SECONDS`, 900),
    cooldownSeconds: await envNumber(`${p}_COOLDOWN_SECONDS`, 60),
    rateLimit: await envNumber(`${p}_RATE_LIMIT`, 5),
    rateWindowSeconds: await envNumber(`${p}_RATE_WINDOW_SECONDS`, 3600),
    cancelUrl: await Env.get(`${p}_CANCEL_URL`, true),
  };
};

/**
 * What happens to tenants the deleted user owns.
 *
 * `cascade` (the default) takes them with the account: their data goes and
 * their members lose access, which is what deleting the workspace's owner
 * means. `refuse` makes the person deal with them first. `keep` is a trap and
 * exists only because somebody will want it — a tenant whose owner's row is
 * gone cannot be used by anybody (`withTenant` cannot resolve its owner), so
 * it leaves a dead workspace behind.
 */
const ownedTenantsPolicy = () =>
  envChoice(
    "USER_DELETION_OWNED_TENANTS",
    [
      "refuse",
      "cascade",
      "keep",
    ] as const,
    "cascade",
  );

/** Whether financial rows are kept (anonymised) or removed. */
const financialPolicy = () =>
  envChoice("DELETION_FINANCIAL_RECORDS", ["keep", "delete"] as const, "keep");

const userRowPolicy = () =>
  envChoice("USER_DELETION_MODE", ["delete", "anonymize"] as const, "delete");

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Better-auth's own per-user collections, which have no schema here. */
const betterAuthUserCollections = ["accounts", "twoFactors", "passkeys"];

const eventOf = (
  record: TDeletionRecord,
  error?: string,
): TDeletionEvent => ({
  kind: record.kind,
  target: record.target,
  request: record._id,
  actor: record.requestedBy ?? undefined,
  actorType: record.requestedByType,
  reason: record.reason ?? undefined,
  ...(error ? { error } : {}),
});

const emit = (
  record: TDeletionRecord,
  phase: "requested" | "restored" | "completed" | "failed",
  error?: string,
) =>
  Events.emit(
    `${record.kind}.deletion.${phase}` as "user.deletion.requested",
    eventOf(record, error),
  );

/**
 * Whether a session is young enough to count as a fresh sign-in.
 *
 * `seconds` of 0 means the check is off. A caller with **no session at all**
 * — an API key, an OAuth token — is never fresh: there was no sign-in behind
 * it to be recent.
 */
export const isSignInFresh = (
  session: { createdAt: Date } | null | undefined,
  seconds: number,
) => {
  if (seconds <= 0) return true;
  if (!session) return false;

  return Date.now() - new Date(session.createdAt).getTime() <= seconds * 1000;
};

export type TDeletionRequestOptions = {
  kind: DeletionKind | "user" | "tenant";

  /** The user or tenant to delete. */
  target: ObjectId;

  /** Who asked. Omit for a system-initiated deletion. */
  actor?: ObjectId;
  actorType?: DeletionActorType;
  reason?: string;
  req?: Request;

  /**
   * Skip the grace period: the deletion is final at once, and retention
   * starts immediately. For "delete my data now" and for admin force-delete.
   */
  immediate?: boolean;
};

/**
 * Deletion, export and restoration of the data thunder-core owns, with the
 * extension points apps and plugins join.
 *
 * Two periods, each configurable in days (0 means none):
 *
 *   1. **grace** — marked and inert, still cancellable;
 *   2. **retention** — final, nothing reads it, kept until `purgeAt`.
 *
 * Then `purge` removes it and `after` cleans up what a transaction cannot.
 * `Deletion.process()` drives both transitions; run it from a scheduler.
 */
export class Deletion {
  /**
   * A second way to prove a fresh sign-in, when the session is too old.
   *
   * `routes/me.ts` accepts a `password` and verifies it through better-auth
   * on its own. Anything else the requirement allows — an emailed code, a
   * TOTP, a passkey assertion — depends on how your app sends and stores it,
   * so it goes here. Set it once at boot, like the other static hooks:
   *
   * ```typescript
   * Deletion.verifyFreshness = async ({ user, body }) =>
   *   await myOtpStore.consume(user._id, String(body?.code ?? ""));
   * ```
   *
   * Return `true` to let the deletion through. Returning `false` (or leaving
   * it unset) means an old session has to sign in again.
   */
  static verifyFreshness?: (opts: {
    user: WithId<z.infer<typeof userSchema>>;
    req: Request;
    /** The parsed request body, so you can read your own field off it. */
    body?: Record<string, unknown>;
  }) => boolean | Promise<boolean>;

  /** Resolve the pending deletion of a user or tenant, if there is one. */
  static async pending(kind: DeletionKind, target: ObjectId) {
    return await deletionRequestModel.findOne({
      kind,
      target,
      status: { $in: ACTIVE_DELETION_STATUSES },
    });
  }

  /**
   * Requests a deletion: runs every `check`, then marks the target and runs
   * every `apply` in one transaction.
   *
   * Nothing is removed yet. With both periods set to 0 the record is carried
   * straight through to removal before this returns, so "no grace, no
   * retention" needs no scheduler.
   */
  static async request(opts: TDeletionRequestOptions) {
    const kind = opts.kind as DeletionKind;
    const config = await deletionConfig(kind);
    const actorType = opts.actorType ?? DeletionActorType.System;

    if (
      actorType === DeletionActorType.Self && !config.selfService
    ) {
      throw Response.forbidden(
        kind === DeletionKind.User
          ? "Deleting your own account is disabled. Contact support."
          : "Deleting your own tenant is disabled. Contact support.",
      );
    }

    const target = kind === DeletionKind.User
      ? await userModel.findOne({ _id: opts.target })
      : await tenantModel.findOne({ _id: opts.target });

    if (!target) throw Response.notFound(`The ${kind} was not found!`);

    if (target.deletionRequestedAt) {
      throw Response.badRequest(
        `A deletion is already scheduled for this ${kind}.`,
      );
    }

    if (config.cooldownSeconds > 0) {
      const recent = await deletionRequestModel.countDocuments({
        kind,
        target: opts.target,
        createdAt: {
          $gt: new Date(Date.now() - config.cooldownSeconds * 1000),
        },
      });

      if (recent) {
        throw Response.badRequest(
          "A deletion was requested for this account a moment ago. Try again shortly.",
        );
      }
    }

    const email = kind === DeletionKind.User
      ? (target as WithId<z.infer<typeof userSchema>>).email
      : undefined;

    const requestId = new ObjectId();

    const ctx: TDeletionContext = {
      kind,
      target: opts.target,
      email,
      actor: opts.actor,
      actorType,
      reason: opts.reason,
      request: requestId,
      req: opts.req,
    };

    // 1. Every check, before anything changes.
    for (const handler of deletionHandlers(kind)) {
      const refusal = await handler.check?.(ctx);

      if (refusal === false) {
        throw Response.badRequest(
          `This ${kind} cannot be deleted yet (${handler.name}).`,
        );
      }

      if (typeof refusal === "string") throw Response.badRequest(refusal);
    }

    if (kind === DeletionKind.User) await assertOwnedTenants(opts.target);

    const now = new Date();
    const immediate = opts.immediate || config.graceDays <= 0;
    const graceEndsAt = immediate
      ? now
      : new Date(now.getTime() + config.graceDays * DAY_MS);
    const purgeAt = new Date(
      graceEndsAt.getTime() + Math.max(config.retentionDays, 0) * DAY_MS,
    );
    const cancelToken = immediate
      ? undefined
      : crypto.randomUUID().replaceAll("-", "");

    // 2. One transaction: our own step 1, then every handler's.
    const record = await mongodb.withSession((s) =>
      s.withTransaction(async (session) => {
        const marked = kind === DeletionKind.User
          ? await userModel.updateOne({
            _id: opts.target,
            deletionRequestedAt: null,
          }, {
            $set: {
              deletionRequestedAt: now,
              deletionScheduledAt: graceEndsAt,
              deletionRequest: requestId,
              updatedAt: now,
            },
            // Push tokens are device data and stop working at once. They are
            // not restored by cancelling; the app re-registers them.
            $unset: { fcmTokens: "" },
          }, { session })
          : await tenantModel.updateOne({
            _id: opts.target,
            deletionRequestedAt: null,
          }, {
            $set: {
              deletionRequestedAt: now,
              deletionScheduledAt: graceEndsAt,
              deletionRequest: requestId,
            },
          }, { session });

        // Lost the race with a concurrent request: that one owns the deletion.
        if (!marked.matchedCount) {
          throw Response.badRequest(
            `A deletion is already scheduled for this ${kind}.`,
          );
        }

        const inserted = deletionRequestSchema.parse({
          kind,
          target: opts.target,
          email,
          emailHash: email
            ? await createHash(SupportedHashAlg.SHA_256, email)
            : undefined,
          targetLabel: kind === DeletionKind.User
            ? (target as WithId<z.infer<typeof userSchema>>).name
            : (target as WithId<z.infer<typeof tenantSchema>>).name,
          requestedBy: opts.actor,
          requestedByType: actorType,
          reason: opts.reason,
          status: immediate ? DeletionStatus.Final : DeletionStatus.Grace,
          cancelToken,
          graceEndsAt,
          purgeAt,
          finalizedAt: immediate ? now : undefined,
          createdAt: now,
          updatedAt: now,
        }) as z.infer<typeof deletionRequestSchema>;

        await deletionRequestModel.insertOne(
          { _id: requestId, ...inserted },
          { session },
        );

        if (kind === DeletionKind.User) {
          await applyUserStep1(opts.target, email, session);
          await markOwnedTenants({
            user: opts.target,
            request: requestId,
            now,
            graceEndsAt,
            session,
          });
        } else {
          await applyTenantStep1(opts.target, session);
        }

        for (const handler of deletionHandlers(kind)) {
          await handler.apply?.({ ...ctx, session });
        }

        return (await deletionRequestModel.findOne({ _id: requestId }, {
          session,
        }))!;
      })
    );

    await emit(record, "requested");

    if (kind === DeletionKind.User && email) {
      await notifyUser(record, config, email);
    }

    // "0 means none" has to be true without a scheduler running.
    if (immediate && config.retentionDays <= 0) {
      return (await Deletion.advance(record)) ?? record;
    }

    return record;
  }

  /**
   * Cancels a deletion during its grace period: unmarks the target, runs
   * every `restore`, and marks the record cancelled — all in one transaction.
   *
   * Sessions, API keys and OAuth consents stay revoked, so a stolen credential
   * does not come back with the account.
   */
  static async restore(opts: {
    request?: ObjectId;
    kind?: DeletionKind | "user" | "tenant";
    target?: ObjectId;
    /** The emailed link's token. Checked against the record. */
    token?: string;
    actor?: ObjectId;
    actorType?: DeletionActorType;
    req?: Request;
  }) {
    const filter = opts.request ? { _id: opts.request } : {
      kind: opts.kind as DeletionKind,
      target: opts.target,
      status: { $in: ACTIVE_DELETION_STATUSES },
    };

    const record = await deletionRequestModel.findOne(filter);

    if (!record) throw Response.notFound("No deletion found to cancel.");

    if (opts.token !== undefined && opts.token !== record.cancelToken) {
      throw Response.badRequest("This cancellation link is not valid.");
    }

    if (record.status !== DeletionStatus.Grace) {
      throw Response.badRequest(
        record.status === DeletionStatus.Cancelled
          ? "This deletion was already cancelled."
          : "The grace period for this deletion has ended; it can no longer be cancelled.",
      );
    }

    const now = new Date();

    const ctx: TDeletionContext = {
      kind: record.kind,
      target: record.target,
      email: record.email ?? undefined,
      actor: opts.actor,
      actorType: opts.actorType ?? DeletionActorType.System,
      reason: record.reason ?? undefined,
      request: record._id,
      req: opts.req,
    };

    const restored = await mongodb.withSession((s) =>
      s.withTransaction(async (session) => {
        const claimed = await deletionRequestModel.updateOne({
          _id: record._id,
          status: DeletionStatus.Grace,
        }, {
          $set: {
            status: DeletionStatus.Cancelled,
            cancelledAt: now,
            cancelledBy: opts.actor ?? null,
            updatedAt: now,
          },
          $unset: { cancelToken: "" },
        }, { session });

        // Another cancellation (or the grace period ending) got there first.
        if (!claimed.modifiedCount) return null;

        const unmark = {
          $unset: {
            deletionRequestedAt: "",
            deletionScheduledAt: "",
            deletionRequest: "",
          },
        } as const;

        if (record.kind === DeletionKind.User) {
          await userModel.updateOne({ _id: record.target }, {
            ...unmark,
            $set: { updatedAt: now },
          }, { session });

          // The tenants this deletion closed, and only those: one the owner
          // had already scheduled on its own points at its own record and
          // stays scheduled.
          await tenantModel.updateMany(
            { deletionRequest: record._id },
            unmark,
            {
              session,
            },
          );
        } else {
          await tenantModel.updateOne({ _id: record.target }, unmark, {
            session,
          });
        }

        for (const handler of deletionHandlers(record.kind)) {
          await handler.restore?.({ ...ctx, session });
        }

        return (await deletionRequestModel.findOne({ _id: record._id }, {
          session,
        }))!;
      })
    );

    if (!restored) {
      throw Response.badRequest(
        "The grace period for this deletion has ended; it can no longer be cancelled.",
      );
    }

    await emit(restored, "restored");

    return restored;
  }

  /**
   * Ends the grace period now, because the person asked for their data to go
   * immediately. The retention period still applies.
   */
  static async expedite(request: ObjectId) {
    const now = new Date();

    const record = await deletionRequestModel.findOne({ _id: request });

    if (!record) throw Response.notFound("No deletion found.");

    if (record.status !== DeletionStatus.Grace) {
      throw Response.badRequest("This deletion is already final.");
    }

    const config = await deletionConfig(record.kind);

    await deletionRequestModel.updateOne({
      _id: request,
      status: DeletionStatus.Grace,
    }, {
      $set: {
        status: DeletionStatus.Final,
        graceEndsAt: now,
        finalizedAt: now,
        purgeAt: new Date(
          now.getTime() + Math.max(config.retentionDays, 0) * DAY_MS,
        ),
        updatedAt: now,
      },
      $unset: { cancelToken: "" },
    });

    const updated = (await deletionRequestModel.findOne({ _id: request }))!;

    if (config.retentionDays <= 0) await Deletion.advance(updated);

    return (await deletionRequestModel.findOne({ _id: request }))!;
  }

  /**
   * Clears the failed steps of a record so the next run retries them.
   * `purge` and `after` are retried anyway; this is for an admin who has
   * fixed whatever broke and does not want to wait for the next sweep.
   */
  static async retry(request: ObjectId) {
    const record = await deletionRequestModel.findOne({ _id: request });

    if (!record) throw Response.notFound("No deletion found.");

    if (record.status === DeletionStatus.Completed) {
      throw Response.badRequest("This deletion already completed.");
    }

    if (record.status === DeletionStatus.Cancelled) {
      throw Response.badRequest("This deletion was cancelled.");
    }

    await deletionRequestModel.updateOne({ _id: request }, {
      $set: {
        steps: record.steps.filter((_) =>
          _.status !== DeletionStepStatus.Failed
        ),
        updatedAt: new Date(),
      },
      $unset: { claimedAt: "", lastError: "" },
    });

    return await Deletion.advance(
      (await deletionRequestModel.findOne({ _id: request }))!,
    );
  }

  /**
   * Moves every due record along: grace → final, then purge → after →
   * completed, then prunes records whose own retention has run out.
   *
   * Idempotent and resumable. Run it from a scheduler (there is a script:
   * `deno task deletions:process`); how often only decides how late a
   * deletion runs, never whether it runs.
   */
  static async process(opts?: { now?: Date; limit?: number }) {
    const now = opts?.now ?? new Date();
    const limit = opts?.limit ?? 100;

    const summary = { finalized: 0, completed: 0, failed: 0, pruned: 0 };

    // 1. Grace periods that have run out.
    const expiring = await deletionRequestModel.find({
      status: DeletionStatus.Grace,
      graceEndsAt: { $lte: now },
    }).limit(limit).toArray();

    for (const record of expiring) {
      const config = await deletionConfig(record.kind);

      await deletionRequestModel.updateOne({
        _id: record._id,
        status: DeletionStatus.Grace,
      }, {
        $set: {
          status: DeletionStatus.Final,
          finalizedAt: now,
          purgeAt: new Date(
            record.graceEndsAt.getTime() +
              Math.max(config.retentionDays, 0) * DAY_MS,
          ),
          updatedAt: now,
        },
        // A link emailed at step 1 must not cancel a final deletion.
        $unset: { cancelToken: "" },
      });

      summary.finalized++;
    }

    // 2. Retention periods that have run out.
    const due = await deletionRequestModel.find({
      status: { $in: [DeletionStatus.Final, DeletionStatus.Purging] },
      purgeAt: { $lte: now },
    }).limit(limit).toArray();

    for (const record of due) {
      const advanced = await Deletion.advance(record, now);

      if (!advanced) continue;

      if (advanced.status === DeletionStatus.Completed) summary.completed++;
      else if (advanced.lastError) summary.failed++;
    }

    // 3. Records whose own (anonymous) retention has run out.
    const { deletedCount } = await deletionRequestModel.deleteMany({
      status: DeletionStatus.Completed,
      recordPurgeAt: { $lte: now },
    });

    summary.pruned = deletedCount;

    return summary;
  }

  /**
   * Runs one record's `purge` stage, then its `after` stage, recording each
   * handler's outcome. Stops at the first failure in a stage and leaves the
   * record for the next run, which skips whatever already succeeded.
   */
  static async advance(record: TDeletionRecord, at?: Date) {
    const now = at ?? new Date();

    if (record.purgeAt > now) return record;

    const stale = new Date(now.getTime() - DELETION_CLAIM_TIMEOUT_MS);

    // Claim it, so two runners cannot purge the same record at once.
    const claimed = await deletionRequestModel.findOneAndUpdate({
      _id: record._id,
      status: { $in: [DeletionStatus.Final, DeletionStatus.Purging] },
      $or: [{ claimedAt: null }, { claimedAt: { $lte: stale } }],
    }, {
      $set: {
        status: DeletionStatus.Purging,
        claimedAt: now,
        updatedAt: now,
      },
    }, { returnDocument: "after" });

    if (!claimed) return null;

    const steps = [...claimed.steps];
    const config = await deletionConfig(claimed.kind);

    const ctx: TDeletionContext = {
      kind: claimed.kind,
      target: claimed.target,
      email: claimed.email ?? undefined,
      actor: claimed.requestedBy ?? undefined,
      actorType: claimed.requestedByType,
      reason: claimed.reason ?? undefined,
      request: claimed._id,
    };

    const save = async (extra?: Record<string, unknown>) => {
      await deletionRequestModel.updateOne({ _id: claimed._id }, {
        $set: { steps, updatedAt: new Date(), ...extra },
      });
    };

    const run = async (
      stage: DeletionStage,
      name: string,
      fn: () => void | Promise<void>,
    ) => {
      const existing = steps.find((_) =>
        _.handler === name && _.stage === stage
      );

      if (existing?.status === DeletionStepStatus.Done) return true;

      const step = existing ?? {
        handler: name,
        stage,
        status: DeletionStepStatus.Pending,
        attempts: 0,
        updatedAt: now,
      };

      if (!existing) steps.push(step);

      step.attempts++;
      step.updatedAt = new Date();

      try {
        await fn();

        step.status = DeletionStepStatus.Done;
        step.error = null;

        await save();

        return true;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        step.status = DeletionStepStatus.Failed;
        step.error = message;

        // Release the claim as the attempt ends. It is there to keep two
        // runners off one record, not to hold a failed record hostage for the
        // claim timeout - a retry has to be able to start immediately.
        await save({
          lastError: `${stage}/${name}: ${message}`,
          claimedAt: null,
        });
        await emit(claimed, "failed", `${stage}/${name}: ${message}`);

        Logger.error(
          `Deletion ${claimed._id} failed at ${stage}/${name}:`,
          error,
        );

        return false;
      }
    };

    // thunder-core's own data goes first: a handler's `purge` may depend on
    // the memberships and wallets being gone, never the other way round.
    const purges: Array<[string, () => void | Promise<void>]> = [
      [
        "thunder-core",
        () =>
          claimed.kind === DeletionKind.User
            ? purgeUserData(claimed)
            : purgeTenantData(claimed),
      ],
      ...deletionHandlers(claimed.kind)
        .filter((_) => _.purge)
        .map((
          handler,
        ) =>
          [handler.name, () => handler.purge!(ctx)] as [
            string,
            () => void | Promise<void>,
          ]
        ),
    ];

    for (const [name, fn] of purges) {
      // Ordered: stop here and let the next run resume from this handler.
      if (!await run(DeletionStage.Purge, name, fn)) {
        return (await deletionRequestModel.findOne({ _id: claimed._id }))!;
      }
    }

    for (const handler of deletionHandlers(claimed.kind)) {
      if (!handler.after) continue;

      if (
        !await run(DeletionStage.After, handler.name, () => handler.after!(ctx))
      ) {
        return (await deletionRequestModel.findOne({ _id: claimed._id }))!;
      }
    }

    const completedAt = new Date();

    await deletionRequestModel.updateOne({ _id: claimed._id }, {
      $set: {
        steps,
        status: DeletionStatus.Completed,
        completedAt,
        recordPurgeAt: new Date(
          completedAt.getTime() +
            Math.max(config.recordRetentionDays, 0) * DAY_MS,
        ),
        updatedAt: completedAt,
      },
      // The proof outlives the data; the address does not. `emailHash` stays.
      $unset: { email: "", claimedAt: "", lastError: "", cancelToken: "" },
    });

    const completed = (await deletionRequestModel.findOne({
      _id: claimed._id,
    }))!;

    await emit(completed, "completed");

    return completed;
  }

  /**
   * What a sign-in has to ask before it hands out a session, called from
   * better-auth's `session.create.before` hook.
   *
   * During the grace period this either cancels the deletion (the default) or
   * refuses the sign-in with the scheduled date, so the app can show
   * "scheduled for deletion on {date} — keep it?" instead of cancelling
   * silently. Once the grace period is over, sign-in is always refused.
   *
   * Returns a message when the sign-in must be **refused**, and nothing when
   * it may go ahead. It does not throw its own error type: the caller is
   * better-auth, which has one of its own.
   */
  static async onSignIn(user: ObjectId): Promise<string | undefined> {
    const record = await Deletion.pending(DeletionKind.User, user);

    if (!record) return;

    if (record.status !== DeletionStatus.Grace) {
      return "This account has been deleted.";
    }

    const config = await deletionConfig(DeletionKind.User);

    if (!config.restoreOnSignIn) {
      return `Your account is scheduled for deletion on ${
        record.graceEndsAt.toISOString().slice(0, 10)
      }. Use the cancellation link we emailed you to keep it.`;
    }

    await Deletion.restore({
      request: record._id,
      actor: user,
      actorType: DeletionActorType.Self,
    });
  }
}

const idOf = (value: { _id: ObjectId } | ObjectId | undefined) =>
  value instanceof ObjectId ? value : value?._id;

/**
 * Convenience wrappers, so callers do not have to name the kind.
 *
 * `user` (or `tenant`) takes either the document or its id; `target` is the
 * same thing under the generic name `Deletion.request` uses.
 */
export const deleteUser = (
  opts: Omit<TDeletionRequestOptions, "kind" | "target"> & {
    user?: { _id: ObjectId } | ObjectId;
    target?: ObjectId;
  },
) => {
  const target = idOf(opts.user) ?? opts.target;

  if (!target) throw new Error("deleteUser needs a `user` (or a `target`)!");

  return Deletion.request({ ...opts, kind: DeletionKind.User, target });
};

export const deleteTenant = (
  opts: Omit<TDeletionRequestOptions, "kind" | "target"> & {
    tenant?: { _id: ObjectId } | ObjectId;
    target?: ObjectId;
  },
) => {
  const target = idOf(opts.tenant) ?? opts.target;

  if (!target) {
    throw new Error("deleteTenant needs a `tenant` (or a `target`)!");
  }

  return Deletion.request({ ...opts, kind: DeletionKind.Tenant, target });
};

export const restoreUser = (
  opts: { target?: ObjectId; request?: ObjectId; actor?: ObjectId },
) =>
  Deletion.restore({
    ...opts,
    kind: DeletionKind.User,
    actorType: DeletionActorType.Admin,
  });

export const restoreTenant = (
  opts: { target?: ObjectId; request?: ObjectId; actor?: ObjectId },
) =>
  Deletion.restore({
    ...opts,
    kind: DeletionKind.Tenant,
    actorType: DeletionActorType.Admin,
  });

/**
 * A user who owns tenants is the awkward case: deleting them silently would
 * either orphan a workspace other people use, or take it down with them.
 * `USER_DELETION_OWNED_TENANTS` decides, and refusing is the default.
 */
const assertOwnedTenants = async (user: ObjectId) => {
  const policy = await ownedTenantsPolicy();

  if (policy !== "refuse") return;

  const owned = await tenantModel.countDocuments({
    createdBy: user,
    deletionRequestedAt: null,
  });

  if (owned) {
    throw Response.badRequest(
      `Transfer or delete your ${owned} workspace(s) first.`,
    );
  }
};

/**
 * Step 1 for a user: every credential stops working at once.
 *
 * These are deliberately **deleted**, not parked: a deletion request is also
 * what somebody does when their account is compromised, so cancelling must
 * not bring a stolen session, key or token back with it.
 */
const applyUserStep1 = async (
  user: ObjectId,
  email: string | undefined,
  session: ClientSession,
) => {
  await sessionModel.deleteMany({ userId: user }, { session });
  await apiKeyModel.deleteMany({ createdBy: user }, { session });
  await oauthConsentModel.deleteMany({ createdBy: user }, { session });

  // Invites to this address are personal data and the account is going.
  if (email) {
    await tenantInviteModel.deleteMany({ email }, { session });
  }
};

/**
 * Closes the tenants a deleted user owns, at the same moment their account
 * closes.
 *
 * Without this the workspace would carry on working for its members for the
 * whole grace period and then vanish under them. Marked, it is refused by
 * `withTenant` for everybody — members cannot switch into it, so it is
 * useless to them — while the memberships and data stay until the purge, so
 * cancelling hands the workspace back intact.
 *
 * `deletionRequest` points at the **account's** record, which is what tells
 * the restore which tenants to give back; a tenant the owner had already
 * scheduled for deletion keeps its own marker and is left alone.
 */
const markOwnedTenants = async (opts: {
  user: ObjectId;
  request: ObjectId;
  now: Date;
  graceEndsAt: Date;
  session: ClientSession;
}) => {
  if (await ownedTenantsPolicy() !== "cascade") return;

  await tenantModel.updateMany({
    createdBy: opts.user,
    deletionRequestedAt: null,
  }, {
    $set: {
      deletionRequestedAt: opts.now,
      deletionScheduledAt: opts.graceEndsAt,
      deletionRequest: opts.request,
    },
  }, { session: opts.session });
};

/**
 * Step 1 for a tenant: nobody can use it any more.
 *
 * `withTenant` refuses a tenant marked for deletion, for every member, so the
 * memberships can stay until `purge` — which is what makes cancelling during
 * the grace period able to give the tenant back with its people. Pending
 * invites go now: an invite into a tenant that is being deleted is a dead
 * link, and restoring one would be worse than losing it.
 */
const applyTenantStep1 = async (tenant: ObjectId, session: ClientSession) => {
  await tenantInviteModel.deleteMany({ tenant }, { session });
};

/**
 * Removal of the user data thunder-core owns. Runs outside a transaction: a
 * long-lived account can exceed MongoDB's transaction limits, and each step
 * here is safe to repeat.
 */
const purgeUserData = async (record: TDeletionRecord) => {
  const user = record.target;
  const financial = await financialPolicy();

  // Memberships, and with each one the people that user invited into that
  // tenant — their role is delegated from somebody who no longer exists.
  const memberships = await tenantMemberModel.find({ user }).toArray();

  for (const membership of memberships) {
    await Tenant.removeInvitees({ tenant: membership.tenant, user });
  }

  await tenantMemberModel.deleteMany({ user });

  await tenantInviteModel.deleteMany({
    $or: [
      { createdBy: user },
      ...(record.email ? [{ email: record.email }] : []),
    ],
  });

  if (await ownedTenantsPolicy() === "cascade") {
    const owned = await tenantModel.find({ createdBy: user }).project<
      { _id: ObjectId }
    >({ _id: 1 }).toArray();

    for (const tenant of owned) {
      await purgeOwnedTenant({ ...record, target: tenant._id });
    }
  }

  await oauthClientModel.deleteMany({ createdBy: user });
  await oauthConsentModel.deleteMany({ createdBy: user });
  await apiKeyModel.deleteMany({ createdBy: user });
  await sessionModel.deleteMany({ userId: user });

  for (const name of betterAuthUserCollections) {
    await mongodb.db().collection(name).deleteMany({
      // better-auth's adapter stores ids as ObjectIds, but a collection
      // written by an older version (or another adapter) may hold strings.
      userId: { $in: [user, user.toString()] },
    });
  }

  // `verifications` keys on the email address, not the user id.
  if (record.email) {
    await mongodb.db().collection("verifications").deleteMany({
      identifier: { $regex: escapeRegExp(record.email) },
    });
  }

  if (financial === "delete") {
    const wallets = await walletModel.find({ user }).project<
      { _id: ObjectId }
    >({ _id: 1 }).toArray();

    await walletLedgerModel.deleteMany({
      wallet: { $in: wallets.map((_) => _._id) },
    });
    await walletTopupModel.deleteMany({ user });
    await walletModel.deleteMany({ user });
  } else {
    // Kept, anonymised: a ledger is an accounting record of the tenant, and
    // removing one side of a double entry would unbalance the books.
    await walletModel.deleteMany({ user });
    await walletLedgerModel.updateMany({ executorUser: user }, {
      $unset: { executorUser: "" },
    });
    await walletTopupModel.updateMany({ user }, { $unset: { user: "" } });
  }

  if (await userRowPolicy() === "anonymize") {
    await userModel.updateOne({ _id: user }, {
      $set: {
        name: "Deleted user",
        // `.invalid` is reserved by RFC 2606, so it can never be delivered to.
        email: `deleted-${user.toString()}@deleted.invalid`,
        emailVerified: false,
        role: "guest",
        updatedAt: new Date(),
      },
      $unset: {
        image: "",
        fcmTokens: "",
        phoneNumber: "",
        phoneNumberVerified: "",
        phoneNumberVerificationCode: "",
        phoneNumberVerificationRequestAt: "",
        gender: "",
        dob: "",
        deletionRequestedAt: "",
        deletionScheduledAt: "",
        deletionRequest: "",
      },
    });
  } else {
    await userModel.deleteOne({ _id: user });
  }
};

/**
 * A tenant going down with its owner's account.
 *
 * The tenant **handlers** have to run too, or an app's data for that tenant
 * is left behind — which is the whole reason deletion lives in thunder-core.
 * They get no grace period of their own: the owner's has already elapsed.
 *
 * This runs inside the user's `thunder-core` purge step, so a handler that
 * throws fails that step and the whole cascade is retried from the top. That
 * is already the contract for `purge` and `after` (resumable, idempotent),
 * but it is the reason for it.
 */
const purgeOwnedTenant = async (record: TDeletionRecord) => {
  const ctx: TDeletionContext = {
    kind: DeletionKind.Tenant,
    target: record.target,
    actor: record.requestedBy ?? undefined,
    actorType: record.requestedByType,
    reason: record.reason ?? undefined,
    request: record._id,
  };

  await purgeTenantData(record);

  for (const handler of deletionHandlers(DeletionKind.Tenant)) {
    await handler.purge?.(ctx);
  }

  for (const handler of deletionHandlers(DeletionKind.Tenant)) {
    await handler.after?.(ctx);
  }
};

/**
 * Removal of the tenant data thunder-core owns — and only that. A collection
 * with a `tenant` field is not ours to empty: each handler removes its own,
 * so an app can keep what it has to (billing records, invoices).
 */
const purgeTenantData = async (record: TDeletionRecord) => {
  const tenant = record.target;

  await tenantMemberModel.deleteMany({ tenant });
  await tenantInviteModel.deleteMany({ tenant });

  if (await financialPolicy() === "delete") {
    const wallets = await walletModel.find({ tenant }).project<
      { _id: ObjectId }
    >({ _id: 1 }).toArray();

    await walletLedgerModel.deleteMany({
      wallet: { $in: wallets.map((_) => _._id) },
    });
    await walletTopupModel.deleteMany({ tenant });
    await walletModel.deleteMany({ tenant });
  }

  await tenantModel.deleteOne({ _id: tenant });
};

/** Tells the person what is happening and how to stop it. */
const notifyUser = async (
  record: TDeletionRecord,
  config: TDeletionConfig,
  to: string,
) => {
  const scheduled = record.graceEndsAt.toISOString().slice(0, 10);
  const url = config.cancelUrl && record.cancelToken
    ? handlebarsRender(config.cancelUrl, { token: record.cancelToken })
    : undefined;

  await Mailer.send({
    template: "accountDeletionRequested",
    to,
    subject: "Your account is scheduled for deletion",
    html: `
    <p>Your account is scheduled for deletion on ${scheduled}.</p>
    ${
      url
        ? `<p>Changed your mind? <a href="${url}">Keep my account</a></p>`
        : "<p>Sign in again before that date to keep it.</p>"
    }
    `,
    url,
    scheduled,
    token: record.cancelToken ?? undefined,
    // deno-lint-ignore no-explicit-any
  } as any).catch((error) => {
    // The deletion is already recorded; a mail outage must not undo it.
    Logger.error("Could not send the deletion notice:", error);
  });
};
