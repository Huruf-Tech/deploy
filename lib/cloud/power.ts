import { ObjectId } from "mongodb";
import { inSchedule } from "@/lib/access/schedule.ts";
import { serverModel } from "@/schemas/infrastructure/server.ts";
import type { TAccessSchedule } from "@/schemas/security/access.ts";
import type { TServerCloud } from "@/schemas/infrastructure/cloud.ts";

/**
 * Power schedules (PLAN §33.6): weekly windows when a machine runs. These
 * helpers are the cloud-free half: when it should be off, what the cloud's
 * start and stop events are, and how many hours it runs.
 */

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/**
 * The schedule's start and stop events, each a minute of the day with the
 * weekdays (0 Sunday) it happens on. A stop at the very minute something
 * starts is dropped, so back-to-back windows don't stop and start at once.
 */
export function powerEvents(schedule: TAccessSchedule) {
  const starts = new Set<string>();
  const stops = new Set<string>();
  for (const w of schedule.windows) {
    const from = minutes(w.from), to = minutes(w.to);
    for (const day of w.days) {
      starts.add(`${day}:${from}`);
      stops.add(`${to <= from ? (day + 1) % 7 : day}:${to}`);
    }
  }
  for (const s of starts) stops.delete(s);

  const group = (events: Set<string>) => {
    const byMinute = new Map<number, number[]>();
    for (const e of events) {
      const [day, minute] = e.split(":").map(Number);
      byMinute.set(minute, [...(byMinute.get(minute) ?? []), day]);
    }
    return [...byMinute].map(([minute, days]) => ({
      minute,
      days: days.sort((a, b) => a - b),
    })).sort((a, b) => a.minute - b.minute);
  };
  return { starts: group(starts), stops: group(stops) };
}

/** Hours a week the schedule keeps the machine on. */
export function hoursOnPerWeek(schedule: TAccessSchedule) {
  let on = 0;
  // Every 15 minutes of a reference week; the time zone doesn't change the total.
  const sunday = Date.UTC(2026, 0, 4);
  const utc = { ...schedule, timezone: "UTC" };
  for (let t = 0; t < 7 * 96; t++) {
    if (inSchedule(utc, new Date(sunday + t * 15 * 60_000))) on++;
  }
  return on / 4;
}

/**
 * Why a cloud machine is off on purpose, if it is: stopped from the
 * dashboard, or outside its schedule (and not kept running). Offline then
 * isn't an outage: no alerts, and the dashboard says why.
 */
export function expectedOff(
  cloud:
    | Pick<TServerCloud, "poweredOff" | "schedule" | "keepUntil">
    | undefined,
  now = new Date(),
): "stopped" | "schedule" | undefined {
  if (!cloud) return undefined;
  if (cloud.poweredOff) return "stopped";
  if (!cloud.schedule) return undefined;
  if (cloud.keepUntil && cloud.keepUntil > now) return undefined;
  return inSchedule(cloud.schedule, now) ? undefined : "schedule";
}

/**
 * Cloud machines that are off on purpose (PLAN §33.6), and their partitions:
 * stopped from the dashboard or outside their schedule. Offline there is
 * expected, not an outage.
 */
export async function offOnPurpose(filter: Record<string, unknown>) {
  const machines = await serverModel.find(
    { ...filter, cloud: { $exists: true } },
    {
      projection: {
        "cloud.poweredOff": 1,
        "cloud.schedule": 1,
        "cloud.keepUntil": 1,
      },
      limit: 2_000,
    },
  ).toArray();
  const off = new Map<string, "stopped" | "schedule">();
  for (const m of machines) {
    const why = expectedOff(m.cloud);
    if (why) off.set(m._id.toString(), why);
  }
  if (off.size) {
    const partitions = await serverModel.find({
      "provider.host": {
        $in: [...off.keys()].map((id) => ObjectId.createFromHexString(id)),
      },
    }, { projection: { "provider.host": 1 } }).toArray();
    for (const p of partitions) {
      off.set(p._id.toString(), off.get(String(p.provider!.host))!);
    }
  }
  return off;
}
