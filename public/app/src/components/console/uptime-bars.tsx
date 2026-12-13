import { useTranslation } from "react-i18next"

import { cn } from "@/lib/utils"

/** A day's tone: ok, warning below 99.9%, danger below 99%, empty before it existed. */
const tone = (uptime: number | null) =>
  uptime === null
    ? "bg-muted"
    : uptime >= 99.9
      ? "bg-success"
      : uptime >= 99
        ? "bg-warning"
        : "bg-destructive"

/**
 * The last 90 days of uptime, one bar a day, oldest first (PLAN §39.5). Each
 * bar names its day and percent (title and the list's label), so color is
 * never the only signal.
 */
export function UptimeBars({
  days,
  className,
}: {
  days: { day: string; uptime: number | null }[]
  className?: string
}) {
  const { t } = useTranslation()
  const label = (d: { day: string; uptime: number | null }) =>
    `${d.day}: ${d.uptime === null ? t("not running yet") : `${d.uptime}%`}`
  const worst = days.reduce<number | null>(
    (min, d) =>
      d.uptime === null ? min : min === null ? d.uptime : Math.min(min, d.uptime),
    null
  )
  return (
    <div
      role="img"
      aria-label={t("Daily uptime over the last 90 days, lowest {{value}}", {
        value: worst === null ? "—" : `${worst}%`,
      })}
      className={cn("flex h-6 items-stretch gap-px", className)}
    >
      {days.map((d) => (
        <span
          key={d.day}
          title={label(d)}
          className={cn("min-w-0.5 flex-1 rounded-[1px]", tone(d.uptime))}
        />
      ))}
    </div>
  )
}
