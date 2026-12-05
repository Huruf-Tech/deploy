/** Weekly windows in a time zone: members' working hours and machines' power schedules. */
export type TWeekly = {
  timezone: string
  windows: { days: number[]; from: string; to: string }[]
}

/** A weekday's short name in the UI language (0 is Sunday). */
export const weekday = (language: string, d: number) =>
  new Intl.DateTimeFormat(language, { weekday: "short" }).format(
    new Date(Date.UTC(2023, 0, 1 + d))
  )

/** Hours a week the windows cover (overnight windows run into the next day). */
export function hoursPerWeek(value: TWeekly) {
  const minutes = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number)
    return h * 60 + m
  }
  let total = 0
  for (const w of value.windows) {
    const from = minutes(w.from)
    const to = minutes(w.to)
    total += w.days.length * (to > from ? to - from : 24 * 60 - from + to)
  }
  return Math.min(total / 60, 168)
}
