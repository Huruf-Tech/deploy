import { mongodb } from "@/database.ts";
import { Logger } from "@/core/utils/logger.ts";

/**
 * Sysbox's releases (PLAN §37.4): read from GitHub at most once a week, one
 * request for every workspace, kept in one document. Until the first read
 * (or when GitHub can't be reached), the release we tested is all there is.
 */

export type TSysboxRelease = { version: string; publishedAt: Date };

export const sysboxReleaseModel = mongodb.db().collection<
  { _id: string; releases: TSysboxRelease[]; checkedAt: Date }
>("sysboxReleases");

/** Tested on our machines (PLAN §37.5): the floor when GitHub can't be read. */
const KNOWN: TSysboxRelease[] = [
  { version: "0.7.2", publishedAt: new Date("2026-11-23T02:00:55Z") },
];

const WEEK_MS = 7 * 24 * 3_600_000;

/** "0.7.2" → [0, 7, 2]; anything else (a pre-release) is left out. */
export const parts = (version: string) => {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : undefined;
};

export const newer = (a: string, b: string) => {
  const [x, y] = [parts(a), parts(b)];
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
};

/** The releases, refreshed from GitHub when the copy is a week old. */
export async function sysboxReleases(now = new Date()) {
  const doc = await sysboxReleaseModel.findOne({ _id: "nestybox" });
  if (doc && now.getTime() - doc.checkedAt.getTime() < WEEK_MS) {
    return merge(doc.releases);
  }
  try {
    const res = await fetch(
      "https://api.github.com/repos/nestybox/sysbox/releases?per_page=30",
      {
        headers: { accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const list = await res.json() as {
      tag_name: string;
      published_at: string;
      draft: boolean;
      prerelease: boolean;
    }[];
    const releases = list
      .filter((r) => !r.draft && !r.prerelease && parts(r.tag_name))
      .map((r) => ({
        version: r.tag_name.replace(/^v/, ""),
        publishedAt: new Date(r.published_at),
      }));
    await sysboxReleaseModel.updateOne({ _id: "nestybox" }, {
      $set: { releases, checkedAt: now },
    }, { upsert: true });
    return merge(releases);
  } catch (error) {
    Logger.warn(`[sysbox] releases: ${error}`);
    // Tried again in a day, not at every tick.
    await sysboxReleaseModel.updateOne({ _id: "nestybox" }, {
      $set: {
        releases: doc?.releases ?? [],
        checkedAt: new Date(now.getTime() - WEEK_MS + 24 * 3_600_000),
      },
    }, { upsert: true }).catch(() => {});
    return merge(doc?.releases ?? []);
  }
}

const merge = (releases: TSysboxRelease[]) =>
  [...KNOWN, ...releases]
    .filter((r, i, all) => all.findIndex((x) => x.version === r.version) === i)
    .sort((a, b) => (newer(a.version, b.version) ? -1 : 1));

/**
 * What a machine on `current` may update to: `auto`, the newest patch of its
 * minor that's a week old (installed in its window); `latest`, the newest of
 * all, which the owner approves when it's a new minor.
 */
export function targets(
  releases: TSysboxRelease[],
  current: string | undefined,
  now = new Date(),
) {
  const latest = releases[0]?.version;
  if (!current || !parts(current)) return { latest };
  const [major, minor] = parts(current)!;
  const auto = releases.find((r) => {
    const p = parts(r.version)!;
    return p[0] === major && p[1] === minor && newer(r.version, current) &&
      now.getTime() - r.publishedAt.getTime() >= WEEK_MS;
  })?.version;
  return {
    latest: latest && newer(latest, current) ? latest : undefined,
    ...(auto ? { auto } : {}),
  };
}
