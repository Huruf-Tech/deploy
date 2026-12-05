import { useTranslation } from "react-i18next"
import { IconPlus, IconTrash } from "@tabler/icons-react"

import { TimeZoneField } from "@/components/time-zone-field"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { weekday, type TWeekly } from "@/lib/weekly"

const DAYS = [1, 2, 3, 4, 5, 6, 0]

/** The time zone, then each window's days and hours, and "More hours". */
export function ScheduleWindows({
  id,
  value,
  onChange,
}: {
  id: string
  value: TWeekly
  onChange: (next: TWeekly) => void
}) {
  const { t, i18n } = useTranslation()
  const setWindow = (i: number, patch: Partial<TWeekly["windows"][number]>) =>
    onChange({
      ...value,
      windows: value.windows.map((w, j) => (j === i ? { ...w, ...patch } : w)),
    })

  return (
    <>
      <TimeZoneField
        id={id}
        value={value.timezone}
        onChange={(timezone) => onChange({ ...value, timezone })}
      />
      {value.windows.map((w, i) => (
        <div key={i} className="flex flex-wrap items-center gap-3">
          <div
            className="flex flex-wrap gap-1"
            role="group"
            aria-label={t("Days")}
          >
            {DAYS.map((d) => (
              <Button
                key={d}
                size="xs"
                variant={w.days.includes(d) ? "default" : "outline"}
                aria-pressed={w.days.includes(d)}
                onClick={() =>
                  setWindow(i, {
                    days: w.days.includes(d)
                      ? w.days.filter((x) => x !== d)
                      : [...w.days, d],
                  })
                }
              >
                {weekday(i18n.language, d)}
              </Button>
            ))}
          </div>
          <Input
            type="time"
            aria-label={t("From")}
            value={w.from}
            onChange={(e) => setWindow(i, { from: e.target.value })}
            className="w-28"
          />
          <span className="text-muted-foreground">–</span>
          <Input
            type="time"
            aria-label={t("To")}
            value={w.to}
            onChange={(e) => setWindow(i, { to: e.target.value })}
            className="w-28"
          />
          {value.windows.length > 1 && (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t("Remove these hours")}
              onClick={() =>
                onChange({
                  ...value,
                  windows: value.windows.filter((_, j) => j !== i),
                })
              }
            >
              <IconTrash />
            </Button>
          )}
        </div>
      ))}
      <Button
        size="sm"
        variant="outline"
        className="self-start"
        onClick={() =>
          onChange({
            ...value,
            windows: [...value.windows, { days: [6], from: "10:00", to: "14:00" }],
          })
        }
      >
        <IconPlus aria-hidden /> {t("More hours")}
      </Button>
    </>
  )
}
