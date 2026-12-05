import z from "zod";
import { mongodb } from "@/database.ts";
import { $objectId } from "@/core/utils/createCRUD.ts";

export enum DeletionKind {
  User = "user",
  Tenant = "tenant",
}

export enum DeletionStatus {
  /** Marked for deletion and inert, but still cancellable. */
  Grace = "grace",
  /**
   * The grace period is over: final, no longer cancellable, and the data is
   * being kept for the retention period. Nothing reads it; only `purge` does,
   * at the end.
   */
  Final = "final",
  /**
   * Retention is over and removal is under way. Stays here between attempts:
   * `purge` and `after` are not rolled back, so a failed step is retried from
   * where it stopped rather than restarted.
   */
  Purging = "purging",
  /** Every step finished. The record survives as proof, without the data. */
  Completed = "completed",
  /** Cancelled during the grace period. */
  Cancelled = "cancelled",
}

export enum DeletionActorType {
  /** The person (or tenant owner) asked for it themselves. */
  Self = "self",
  Admin = "admin",
  /** No human: a cascade, a script, a scheduled job. */
  System = "system",
}

export enum DeletionStepStatus {
  Pending = "pending",
  Done = "done",
  Failed = "failed",
}

/** The stages that run after the data is already unreachable. */
export enum DeletionStage {
  Purge = "purge",
  After = "after",
}

/**
 * One handler's progress through one stage, so a failure is visible and
 * retryable instead of silent. Keyed by `handler` + `stage`.
 */
export const deletionStepSchema = z.object({
  handler: z.string(),
  stage: z.enum(DeletionStage),
  status: z.enum(DeletionStepStatus),
  attempts: z.number().default(0),
  error: z.string().nullish(),
  updatedAt: z.date(),
});

export const deletionRequestSchema = z.object({
  kind: z.enum(DeletionKind).meta({ canFilter: true, label: "Kind" }),

  /** The user or tenant being deleted. */
  target: $objectId.meta({ canFilter: true, label: "Target" }),

  /**
   * The user's email as it was, so the flow can still reach them (cancel
   * link) and clean up by address. **Cleared at completion** — `emailHash`
   * outlives it, which is enough to prove a request was carried out without
   * keeping the address itself.
   */
  email: z.string().nullish(),
  emailHash: z.string().nullish(),

  /** A label for admin screens; for a tenant, its name. */
  targetLabel: z.string().nullish(),

  requestedBy: $objectId.nullish(),
  requestedByType: z.enum(DeletionActorType),
  reason: z.string().max(1000).nullish(),

  status: z.enum(DeletionStatus).meta({ canFilter: true, label: "Status" }),

  /**
   * Random token behind the emailed cancel link. Cleared once the grace period
   * ends, so a stale email cannot cancel a final deletion.
   */
  cancelToken: z.string().nullish(),

  /** When the deletion becomes final. Equals `createdAt` when grace is 0. */
  graceEndsAt: z.date().meta({ canFilter: true, label: "Grace Ends At" }),

  /** When the data is removed: `graceEndsAt` + the retention period. */
  purgeAt: z.date().meta({ canFilter: true, label: "Purge At" }),

  steps: z.array(deletionStepSchema).default(() => []),

  /** Set while a runner is working on this record, to keep two off it. */
  claimedAt: z.date().nullish(),
  lastError: z.string().nullish(),

  finalizedAt: z.date().nullish(),
  completedAt: z.date().nullish(),
  cancelledAt: z.date().nullish(),
  cancelledBy: $objectId.nullish(),

  /** When the (already anonymous) record itself may go. */
  recordPurgeAt: z.date().nullish(),

  createdAt: z.date().optional().default(() => new Date()),
  updatedAt: z.date().optional().default(() => new Date()),
});

/** Statuses that mean "this deletion is still in flight". */
export const ACTIVE_DELETION_STATUSES = [
  DeletionStatus.Grace,
  DeletionStatus.Final,
  DeletionStatus.Purging,
];

/**
 * How long a `purging` claim is trusted before another runner may take it
 * over. A process can die mid-purge — a deploy, a crash, a timeout — and
 * without this the record would hold its claim forever.
 */
export const DELETION_CLAIM_TIMEOUT_MS = 15 * 60 * 1000;

/**
 * Whether a user or tenant document is marked for deletion.
 *
 * The marker lives on the target itself (`deletionRequestedAt`), so the gates
 * every request already passes through — `withAuthSession`, `withTenant` —
 * can refuse without an extra query.
 */
export const isDeletionPending = (target: {
  deletionRequestedAt?: Date | null;
}) => !!target.deletionRequestedAt;

export const deletionRequestModel = mongodb.db().collection<
  z.infer<typeof deletionRequestSchema>
>("deletionRequests");
