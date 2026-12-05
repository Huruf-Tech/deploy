import type { TAccessSchedule } from "@/schemas/security/access.ts";

/**
 * Weekly windows in a time zone (PLAN §32.5, §33.6): members' working hours
 * and machines' power schedules. Pure, so anything may import it.
 */

const DAYS: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};
const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Weekday (0 Sunday) and minute of the day at `at` in `timezone`. */
export function localTime(at: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    day: DAYS[get("weekday")],
    minute: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

/** Whether a schedule's windows hold `at`; overnight windows run into the next day. */
export function inSchedule(schedule: TAccessSchedule, at: Date) {
  const { day, minute } = localTime(at, schedule.timezone);
  return schedule.windows.some((w) => {
    const from = minutes(w.from), to = minutes(w.to);
    if (from < to) return w.days.includes(day) && minute >= from && minute < to;
    // Overnight (or the whole day when equal).
    return (w.days.includes(day) && minute >= from) ||
      (w.days.includes((day + 6) % 7) && minute < to);
  });
}
