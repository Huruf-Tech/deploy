import * as React from "react"
import { useTranslation } from "react-i18next"
import { ThunderSDK } from "thunder-sdk"
import { toast } from "sonner"
import { IconLoader2 } from "@tabler/icons-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel } from "@/components/ui/field"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { usePolling } from "@/hooks/use-polling"
import { errorMessage } from "@/lib/utils"
import type { TServer } from "./server"

type TWindow = { day: number; minute: number; timezone: string }
type TT = ReturnType<typeof useTranslation>["t"]

const DEFAULT_WINDOW: TWindow = { day: 0, minute: 180, timezone: "UTC" }
const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
]
const hhmm = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`

/** "Sundays at 03:00 (UTC)". */
function windowText(t: TT, window?: TWindow | null) {
  const w = window ?? DEFAULT_WINDOW
  return t("{{day}}s at {{time}} ({{zone}})", {
    day: t(DAYS[w.day]),
    time: hhmm(w.minute),
    zone: w.timezone,
  })
}

/** When the machine's partitions may stop for a bug-fix release (PLAN §37.4). */
function WindowDialog({
  server,
  onClose,
}: {
  server: TServer
  onClose: (saved: boolean) => void
}) {
  const { t } = useTranslation()
  const current = server.pool?.sysbox?.window ?? {
    ...DEFAULT_WINDOW,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  }
  const [day, setDay] = React.useState(String(current.day))
  const [time, setTime] = React.useState(hhmm(current.minute))
  const [timezone, setTimezone] = React.useState(current.timezone)
  const [busy, setBusy] = React.useState(false)

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    const [h, m] = time.split(":").map(Number)
    setBusy(true)
    try {
      await ThunderSDK.servers.setSysboxWindow({
        params: { id: server._id },
        body: { day: Number(day), minute: h * 60 + m, timezone },
      })
      toast.success(t("Update window saved"))
      onClose(true)
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not save the window"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose(false)}>
      <DialogContent>
        <form onSubmit={save} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t("Update window")}</DialogTitle>
            <DialogDescription>
              {t(
                "Once a week, for an hour from this time, a bug-fix release of Sysbox may install here: its partitions stop for a minute or two."
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel>{t("Day")}</FieldLabel>
              <Select
                items={DAYS.map((d, i) => ({ value: String(i), label: t(d) }))}
                value={day}
                onValueChange={(v) => v && setDay(v)}
              >
                <SelectTrigger aria-label={t("Day")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DAYS.map((d, i) => (
                    <SelectItem key={d} value={String(i)}>
                      {t(d)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="window-time">{t("Time")}</FieldLabel>
              <Input
                id="window-time"
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="window-zone">{t("Time zone")}</FieldLabel>
            <Input
              id="window-zone"
              required
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              placeholder="Asia/Karachi"
            />
          </Field>
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {t("Save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Sysbox on a machine (PLAN §37): its release, the update to the one machines
 * should run, and how that update goes. Machines update one at a time.
 */
export function SysboxUpdate({
  server,
  canChange,
  onChanged,
}: {
  server: TServer
  canChange: boolean
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const sysbox = server.pool?.sysbox
  const update = sysbox?.update
  const [release, setRelease] = React.useState<string>()
  const [confirming, setConfirming] = React.useState(false)
  const [editing, setEditing] = React.useState(false)
  const busy = update?.status === "queued" || update?.status === "updating"

  React.useEffect(() => {
    ThunderSDK.servers
      .sysboxRelease()
      .then((r) => setRelease(r.version))
      .catch(() => {})
  }, [])
  // Followed while it runs.
  usePolling(() => busy && onChanged(), 10_000)

  const start = async () => {
    try {
      await ThunderSDK.servers.updateSysbox({ params: { id: server._id } })
      toast.success(t("Sysbox update started"))
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not start the update"))
    }
  }

  // Machines set up before versions were recorded report theirs at their next setup.
  const behind = !!release && sysbox?.version !== release
  if (!release && !sysbox?.version && !update) return null

  return (
    <div className="flex flex-col gap-1.5 rounded-lg border px-3 py-2 text-[13px]">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">
          {sysbox?.version
            ? t("Sysbox {{version}}", { version: sysbox.version })
            : t("Sysbox")}
        </span>
        {busy ? (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 text-muted-foreground"
          >
            <IconLoader2
              className="size-3.5 motion-safe:animate-spin"
              aria-hidden
            />
            {update?.status === "updating"
              ? t(
                  "Updating to {{version}}: its partitions are stopped for a minute or two",
                  { version: update.to }
                )
              : t("Waiting for another machine to finish updating")}
          </span>
        ) : (
          behind && (
            <span className="text-muted-foreground">
              {sysbox?.version
                ? t("{{version}} is available", { version: release })
                : t("Its version isn't known yet; {{version}} is the latest", {
                    version: release,
                  })}
            </span>
          )
        )}
        {canChange && behind && !busy && (
          <Button
            size="sm"
            variant="outline"
            className="ms-auto h-7"
            onClick={() => setConfirming(true)}
          >
            {t("Update Sysbox")}
          </Button>
        )}
      </div>
      {update?.status === "failed" && (
        <p className="text-xs text-destructive-foreground">
          {update.rolledBack
            ? t("Updating to {{version}} failed, so the release before it runs again.", {
                version: update.to,
              })
            : t("Updating to {{version}} failed.", { version: update.to })}{" "}
          {update.error}
        </p>
      )}
      {update?.status === "stopped" && (
        <p className="text-xs text-muted-foreground">
          {t("Not updated: another machine's update failed first.")}
        </p>
      )}
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        <span>
          {t(
            "Bug-fix releases install on their own, a week after they're out: {{when}}.",
            { when: windowText(t, sysbox?.window) }
          )}
        </span>
        {canChange && (
          <button
            type="button"
            className="underline underline-offset-2 hover:text-foreground"
            onClick={() => setEditing(true)}
          >
            {t("Change")}
          </button>
        )}
      </p>
      {editing && (
        <WindowDialog
          server={server}
          onClose={(saved) => {
            setEditing(false)
            if (saved) onChanged()
          }}
        />
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("Update Sysbox on {{name}}?", { name: server.name })}
        description={t(
          "Its partitions stop for a minute or two, so apps that run only on them go down meanwhile. If {{version}} doesn't work, the release before it is put back. Other machines update one at a time.",
          { version: release }
        )}
        confirmLabel={t("Update Sysbox")}
        onConfirm={start}
      />
    </div>
  )
}
