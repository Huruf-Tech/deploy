import "@/core/bootstrap.ts";
import { Deletion } from "@/lib/deletion.ts";
import { Logger } from "@/core/utils/logger.ts";

/**
 * Moves every due deletion along: grace periods that have run out, retention
 * periods that have run out (purge, then after), and completed records whose
 * own retention has run out.
 *
 * Run it on a schedule — `deno task deletions:process`, from cron or whatever
 * your deployment uses. Hourly is plenty: the periods are in days, and how
 * often this runs only decides how late a deletion runs, never whether it
 * runs. It is idempotent and resumable, so a run that dies half way is safe
 * to repeat, and two overlapping runs cannot purge the same record twice.
 *
 * `POST /deletionRequests/api/process` does the same thing, for a scheduler
 * that can only make an HTTP request.
 */
export const processDeletions = async () => {
  const summary = await Deletion.process();

  Logger.info(
    `Deletions: ${summary.finalized} finalized, ${summary.completed} completed, ${summary.failed} failed, ${summary.pruned} records pruned.`,
  );

  return summary;
};

if (import.meta.main) {
  const { failed } = await processDeletions();

  // Non-zero on a failed step, so a scheduler can alert on it. The work is
  // retried on the next run either way.
  Deno.exit(failed ? 1 : 0);
}
