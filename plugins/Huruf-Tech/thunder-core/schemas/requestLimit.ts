import z from "zod";
import { mongodb } from "@/database.ts";

/**
 * One rolling window of attempts for one key, used by
 * `utils/withRateLimit.ts`.
 *
 * Separate from better-auth's own `rateLimits` collection on purpose: that one
 * is better-auth's to read, write and change the shape of, and it only covers
 * `/auth/*` routes.
 */
export const requestLimitSchema = z.object({
  /** Scope plus subject, e.g. `me.del:<userId>`. */
  key: z.string().max(200),
  count: z.number().int(),
  /** When the current window opened. */
  startedAt: z.date(),
});

export const requestLimitModel = mongodb.db().collection<
  z.infer<typeof requestLimitSchema>
>("requestLimits");
