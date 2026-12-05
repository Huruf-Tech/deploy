import { Response } from "@/core/http/response.ts";
import { requestLimitModel } from "@/schemas/requestLimit.ts";

/**
 * The client's address, as far as it can be trusted.
 *
 * Behind a proxy the real client sits in `x-forwarded-for`, which is also
 * trivially spoofable — so an IP-keyed limit is a speed bump against
 * guessing, not an authorisation check. Key on a user id wherever there is
 * one.
 */
export const clientAddress = (req: Request) =>
  req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
  req.headers.get("x-real-ip") ||
  "unknown";

/**
 * A rolling-window attempt limit, in one atomic round trip.
 *
 * Shared across instances and restart-proof, because it lives in MongoDB: a
 * per-process counter would let an attacker spread attempts across instances
 * and reset them on every deploy. better-auth's own rate limiting covers only
 * its `/auth/*` routes, so anything thunder-core or a host project exposes
 * needs this.
 *
 * ```typescript
 * await withRateLimit({ key: `me.del:${user._id}`, limit: 5, windowSeconds: 3600 });
 * ```
 *
 * Throws **429** with `Retry-After` once the limit is passed. A limit or
 * window of `0` disables it.
 *
 * ponytail: one document per key, written on every attempt. Move it to
 * secondary storage (Redis) if that write ever shows up in a profile.
 */
export const withRateLimit = async (opts: {
  key: string;
  limit: number;
  windowSeconds: number;
}) => {
  if (opts.limit <= 0 || opts.windowSeconds <= 0) return;

  const windowStart = new Date(Date.now() - opts.windowSeconds * 1000);

  // A pipeline update, so counting and rolling the window over are one
  // operation — two concurrent attempts cannot both read "0" and write "1".
  const entry = await requestLimitModel.findOneAndUpdate({ key: opts.key }, [
    {
      $set: {
        count: {
          $cond: [
            { $gt: ["$startedAt", windowStart] },
            { $add: [{ $ifNull: ["$count", 0] }, 1] },
            1,
          ],
        },
        startedAt: {
          $cond: [
            { $gt: ["$startedAt", windowStart] },
            "$startedAt",
            "$$NOW",
          ],
        },
      },
    },
  ], { upsert: true, returnDocument: "after" });

  if ((entry?.count ?? 1) <= opts.limit) return;

  const retryAfter = Math.max(
    1,
    Math.ceil(
      (entry!.startedAt.getTime() + opts.windowSeconds * 1000 - Date.now()) /
        1000,
    ),
  );

  throw Response.badRequest("Too many attempts. Try again later.", {
    status: 429,
    headers: { "Retry-After": retryAfter.toString() },
  });
};
