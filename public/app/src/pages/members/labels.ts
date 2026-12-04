import type { ThunderSDK } from "thunder-sdk"

export type TMember = Awaited<
  ReturnType<typeof ThunderSDK.access.members>
>[number]

/** A role's name as people read it. */
export const roleLabel = (t: (k: string) => string, role?: string) =>
  role === "lead"
    ? t("Team lead")
    : role === "member"
      ? t("Member")
      : role
        ? t(role.charAt(0).toUpperCase() + role.slice(1))
        : t("Member")

/** Working hours in a line: "Any time" or "Mon–Fri 09:00–18:00 (Asia/Karachi)". */
export function hoursLabel(
  t: (k: string, o?: Record<string, unknown>) => string,
  language: string,
  schedule?: TMember["schedule"]
) {
  if (!schedule) return t("Any time")
  const day = (d: number) =>
    new Intl.DateTimeFormat(language, { weekday: "short" }).format(
      new Date(Date.UTC(2023, 0, 1 + d))
    )
  const window = schedule.windows
    .map((w) => `${w.days.map(day).join(", ")} ${w.from}–${w.to}`)
    .join("; ")
  return `${window} (${schedule.timezone})`
}
