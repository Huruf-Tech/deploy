import * as React from "react"
import { ThunderSDK } from "thunder-sdk"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import {
  IconDots,
  IconPlayerPlay,
  IconPlayerStop,
  IconRefresh,
} from "@tabler/icons-react"

import { Panel } from "@/components/console/panel"
import { KeyValue } from "@/components/console/key-value"
import { StatusBadge } from "@/components/console/status"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { ScheduleWindows } from "@/components/schedule-windows"
import { hoursPerWeek, type TWeekly } from "@/lib/weekly"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { useCached } from "@/hooks/use-cached"
import { usePolling } from "@/hooks/use-polling"
import { queries } from "@/lib/queries"
import { dateTime } from "@/lib/format"
import { browserZone } from "@/lib/time-zone"
import { errorMessage } from "@/lib/utils"
import { withStepUp } from "@/lib/step-up"
import {
  instanceStateLabel,
  providerName,
  sizeLabel,
} from "@/pages/clouds/labels"

type TMachine = Awaited<ReturnType<typeof ThunderSDK.cloudMachines.machine>>

const HOURS = [1, 2, 4, 8]

/**
 * A server's cloud machine (PLAN §33.6, §33.7): its state and price, power,
 * Keep running, the power schedule, and resize, disk, unlink and terminate
 * for the connection's owner.
 */
export function CloudPanel({
  server,
  name,
  onChanged,
  onGone,
}: {
  server: string
  name: string
  onChanged: () => void
  onGone: () => void
}) {
  const { t } = useTranslation()
  const { data, reload } = useCached(queries.cloudMachine(server))
  const [busy, setBusy] = React.useState(false)
  const [dialog, setDialog] = React.useState<
    "resize" | "disk" | "unlink" | "terminate" | null
  >(null)
  const moving = data?.state === "pending" || data?.state === "stopping"
  usePolling(() => {
    if (moving) reload().catch(() => {})
  }, 5_000)

  if (!data) return null
  const refresh = () => {
    reload()
    onChanged()
  }
  const act = async (label: string, run: () => PromiseLike<unknown>) => {
    setBusy(true)
    try {
      await run()
      toast.success(label)
      refresh()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("That didn't work"))
    } finally {
      setBusy(false)
    }
  }
  const power = (action: "start" | "stop" | "reboot", hours?: number) =>
    act(
      {
        start: t("Starting"),
        stop: t("Stopping"),
        reboot: t("Rebooting"),
      }[action],
      () =>
        withStepUp(() =>
          ThunderSDK.cloudMachines.power({
            params: { id: server },
            body: {
              action,
              ...(hours
                ? { until: new Date(Date.now() + hours * 3_600_000) }
                : {}),
            },
          })
        )
    )
  const keep = (hours: number | null) =>
    act(hours ? t("Kept running") : t("Back on its schedule"), () =>
      withStepUp(() =>
        ThunderSDK.cloudMachines.keepOn({
          params: { id: server },
          body: {
            until: hours ? new Date(Date.now() + hours * 3_600_000) : null,
          },
        })
      )
    )

  const outside = data.expectedOff === "schedule"
  const removed = !data.connection

  return (
    <Panel
      title={t("{{cloud}} machine", { cloud: providerName(data.provider) })}
      actions={
        <>
          {data.state && (
            <StatusBadge
              state={data.state}
              label={instanceStateLabel(t, data.state)}
            />
          )}
          {data.can.manage && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t("More machine actions")}
                  />
                }
              >
                <IconDots />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                  {data.capabilities.resize && (
                    <DropdownMenuItem onClick={() => setDialog("resize")}>
                      {t("Change size…")}
                    </DropdownMenuItem>
                  )}
                  {data.capabilities.growDisk && (
                    <DropdownMenuItem onClick={() => setDialog("disk")}>
                      {t("Grow the disk…")}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => setDialog("unlink")}>
                    {t("Unlink…")}
                  </DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => setDialog("terminate")}
                  >
                    {t("Terminate…")}
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </>
      }
      bodyClassName="flex flex-col gap-3 px-4 py-2"
    >
      {removed && (
        <p className="rounded-lg bg-warning-soft p-3 text-[13px] text-warning-foreground">
          {t(
            "Its cloud connection was removed: it keeps running, but can't be started, stopped or resized from here."
          )}
        </p>
      )}
      <KeyValue
        items={[
          ...(data.connection
            ? [
                {
                  label: t("Cloud"),
                  value: `${data.connection.name} · ${data.region}`,
                },
              ]
            : [{ label: t("Region"), value: data.region }]),
          {
            label: t("Instance"),
            value: data.instanceId,
            copy: data.instanceId,
          },
          {
            label: t("Size"),
            value:
              data.monthlyUsd !== undefined
                ? `${data.instanceType} · ${t("${{usd}}/mo", {
                    usd: data.monthlyUsd.toFixed(2),
                  })}`
                : data.instanceType,
          },
          ...(data.publicIp
            ? [
                {
                  label: t("Public address"),
                  value: data.publicIp,
                  copy: data.publicIp,
                },
              ]
            : []),
        ]}
      />

      {data.can.power && !removed && (
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          {data.state === "stopped" ? (
            outside ? (
              <StartForHours onStart={(h) => power("start", h)} busy={busy} />
            ) : (
              <Button size="sm" disabled={busy} onClick={() => power("start")}>
                <IconPlayerPlay aria-hidden /> {t("Start")}
              </Button>
            )
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={busy || moving}
                onClick={() => power("stop")}
              >
                <IconPlayerStop aria-hidden /> {t("Stop")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy || moving}
                onClick={() => power("reboot")}
              >
                <IconRefresh aria-hidden /> {t("Reboot")}
              </Button>
            </>
          )}
        </div>
      )}

      {data.schedule &&
        data.can.power &&
        !removed &&
        data.state !== "stopped" && (
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            {data.keepUntil ? (
              <>
                <span>
                  {t("Kept running until {{when}}.", {
                    when: dateTime(data.keepUntil),
                  })}
                </span>
                <Button size="xs" variant="outline" onClick={() => keep(null)}>
                  {t("Back on schedule")}
                </Button>
              </>
            ) : (
              <>
                <span className="text-muted-foreground">
                  {t("Keep running past the schedule for")}
                </span>
                {[1, 4, 8].map((h) => (
                  <Button
                    key={h}
                    size="xs"
                    variant="outline"
                    onClick={() => keep(h)}
                  >
                    {t("{{n}} h", { n: h })}
                  </Button>
                ))}
              </>
            )}
          </div>
        )}

      {data.can.manage && !removed && data.capabilities.powerSchedules && (
        <PowerSchedule machine={data} server={server} onSaved={refresh} />
      )}

      <ResizeDialog
        open={dialog === "resize"}
        onOpenChange={(o) => setDialog(o ? "resize" : null)}
        server={server}
        machine={data}
        onDone={refresh}
      />
      <DiskDialog
        open={dialog === "disk"}
        onOpenChange={(o) => setDialog(o ? "disk" : null)}
        server={server}
        onDone={refresh}
      />
      <ConfirmDialog
        open={dialog === "unlink"}
        onOpenChange={(o) => setDialog(o ? "unlink" : null)}
        title={t("Unlink {{name}} from its machine?", { name })}
        description={t(
          "The server and the machine keep running; you just can't start, stop or resize it from here, and its power schedule is removed."
        )}
        confirmLabel={t("Unlink")}
        onConfirm={() =>
          act(t("Unlinked"), async () => {
            await withStepUp(() =>
              ThunderSDK.cloudMachines.unlink({ params: { id: server } })
            )
            setDialog(null)
          })
        }
      />
      <TerminateDialog
        open={dialog === "terminate"}
        onOpenChange={(o) => setDialog(o ? "terminate" : null)}
        server={server}
        name={name}
        machine={data}
        onGone={onGone}
      />
    </Panel>
  )
}

/** Start outside the schedule: for how long, before it stops again. */
function StartForHours({
  onStart,
  busy,
}: {
  onStart: (hours: number) => void
  busy: boolean
}) {
  const { t } = useTranslation()
  const [hours, setHours] = React.useState("2")
  return (
    <>
      <Button size="sm" disabled={busy} onClick={() => onStart(Number(hours))}>
        <IconPlayerPlay aria-hidden /> {t("Start for")}
      </Button>
      <Select value={hours} onValueChange={(v) => v && setHours(v)}>
        <SelectTrigger size="sm" className="w-24" aria-label={t("Hours")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {HOURS.map((h) => (
            <SelectItem key={h} value={String(h)}>
              {t("{{n}} h", { n: h })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <span className="text-xs text-muted-foreground">
        {t("It's outside its schedule; it stops again after that.")}
      </span>
    </>
  )
}

/** When it runs (§33.6): saved in the cloud, with what it saves and what goes down. */
function PowerSchedule({
  machine,
  server,
  onSaved,
}: {
  machine: TMachine
  server: string
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = React.useState<TWeekly | null>(
    machine.schedule ?? null
  )
  const [busy, setBusy] = React.useState(false)

  const save = async (schedule: TWeekly | null) => {
    setBusy(true)
    try {
      await withStepUp(() =>
        ThunderSDK.cloudMachines.powerSchedule({
          params: { id: server },
          body: { schedule },
        })
      )
      toast.success(
        schedule ? t("Power schedule saved") : t("Runs all the time")
      )
      onSaved()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not save"))
    } finally {
      setBusy(false)
    }
  }

  if (machine.rented) {
    return (
      <p className="border-t pt-3 text-[13px] text-muted-foreground">
        {t(
          "Rented out: it stays on, so it has no power schedule (the market promises renters it runs)."
        )}
      </p>
    )
  }

  const saving =
    draft && machine.monthlyUsd !== undefined
      ? machine.monthlyUsd * (1 - hoursPerWeek(draft) / 168)
      : undefined

  return (
    <div className="flex flex-col gap-3 border-t pt-3">
      <label className="flex items-center justify-between gap-3 text-[13px]">
        <span>
          <span className="font-medium">{t("Power schedule")}</span>
          <span className="block text-xs text-muted-foreground">
            {t(
              "Runs only at these times; AWS starts and stops it, even while we're down."
            )}
          </span>
        </span>
        <Switch
          aria-label={t("Power schedule")}
          checked={!!draft}
          disabled={busy}
          onCheckedChange={(on) =>
            on
              ? setDraft({
                  timezone: browserZone(),
                  windows: [
                    { days: [1, 2, 3, 4, 5], from: "08:00", to: "20:00" },
                  ],
                })
              : (setDraft(null), machine.schedule && save(null))
          }
        />
      </label>
      {draft && (
        <>
          <ScheduleWindows id="power-zone" value={draft} onChange={setDraft} />
          {saving !== undefined && (
            <p className="text-[13px]">
              {t("About ${{usd}} a month saved.", { usd: saving.toFixed(2) })}
            </p>
          )}
          {(machine.warnings.length > 0 || machine.partitions > 0) && (
            <ul className="flex flex-col gap-1 rounded-lg bg-warning-soft p-3 text-[13px] text-warning-foreground">
              {machine.partitions > 0 && (
                <li>
                  {t("{{count}} partitions stop with it.", {
                    count: machine.partitions,
                  })}
                </li>
              )}
              {machine.warnings.map((p) => (
                <li key={p}>
                  {t(
                    "{{name}} has domains and runs only here: its site is down while this is off.",
                    {
                      name: p,
                    }
                  )}
                </li>
              ))}
            </ul>
          )}
          <Button
            size="sm"
            className="self-start"
            disabled={busy || draft.windows.some((w) => !w.days.length)}
            onClick={() => save(draft)}
          >
            {t("Save")}
          </Button>
        </>
      )}
    </div>
  )
}

function ResizeDialog({
  open,
  onOpenChange,
  server,
  machine,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  server: string
  machine: TMachine
  onDone: () => void
}) {
  const { t } = useTranslation()
  const [type, setType] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const sizes =
    useCached(
      open && machine.connection
        ? queries.cloudSizes(
            machine.connection._id,
            machine.region,
            machine.arch
          )
        : queries.idle()
    ).data ?? []

  const resize = async () => {
    setBusy(true)
    try {
      await withStepUp(() =>
        ThunderSDK.cloudMachines.resize({
          params: { id: server },
          body: { instanceType: type },
        })
      )
      toast.success(t("Resized to {{type}}", { type }))
      onOpenChange(false)
      onDone()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not resize it"))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("Change size")}</DialogTitle>
          <DialogDescription>
            {t(
              "The machine stops, changes size and starts again: its apps are down for a minute or two."
            )}
          </DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel>{t("New size")}</FieldLabel>
          <Select value={type || null} onValueChange={(v) => v && setType(v)}>
            <SelectTrigger className="w-full" dir="ltr">
              <SelectValue placeholder={machine.instanceType} />
            </SelectTrigger>
            <SelectContent>
              {sizes
                .filter((s) => s.type !== machine.instanceType)
                .map((s) => (
                  <SelectItem key={s.type} value={s.type}>
                    {sizeLabel(t, s)}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </Field>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("Cancel")}
          </Button>
          <Button disabled={busy || !type} onClick={resize}>
            {busy ? t("Resizing…") : t("Change size")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function DiskDialog({
  open,
  onOpenChange,
  server,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  server: string
  onDone: () => void
}) {
  const { t } = useTranslation()
  const [gb, setGb] = React.useState(80)
  const [busy, setBusy] = React.useState(false)
  const grow = async () => {
    setBusy(true)
    try {
      await withStepUp(() =>
        ThunderSDK.cloudMachines.growDisk({
          params: { id: server },
          body: { gb },
        })
      )
      toast.success(t("The disk is growing; reboot to use the new space"))
      onOpenChange(false)
      onDone()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not grow the disk"))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("Grow the disk")}</DialogTitle>
          <DialogDescription>
            {t(
              "A disk can only grow, at most once every 6 hours. The file system takes the new space at the next reboot."
            )}
          </DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="grow-gb">{t("New size (GB)")}</FieldLabel>
          <Input
            id="grow-gb"
            type="number"
            min={10}
            max={16384}
            value={gb}
            onChange={(e) => setGb(Number(e.target.value) || 10)}
          />
          <FieldDescription>
            {t("AWS bills the disk by its size, even while stopped.")}
          </FieldDescription>
        </Field>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("Cancel")}
          </Button>
          <Button disabled={busy} onClick={grow}>
            {t("Grow")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Terminate (§33.7): the name typed and a fresh 2FA code; the server goes too. */
function TerminateDialog({
  open,
  onOpenChange,
  server,
  name,
  machine,
  onGone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  server: string
  name: string
  machine: TMachine
  onGone: () => void
}) {
  const { t } = useTranslation()
  const [typed, setTyped] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const terminate = async () => {
    setBusy(true)
    try {
      await withStepUp(() =>
        ThunderSDK.cloudMachines.terminate({ params: { id: server } })
      )
      toast.success(t("{{name}} terminated", { name }))
      onOpenChange(false)
      onGone()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not terminate it"))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o)
        setTyped("")
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("Terminate {{name}}?", { name })}</DialogTitle>
          <DialogDescription>
            {t(
              "{{id}} and its disk are deleted in AWS, and the server, its partitions and its projects' replicas here go with it. This can't be undone.",
              { id: machine.instanceId }
            )}
          </DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="terminate-name">
            {t("Type {{name}} to confirm", { name })}
          </FieldLabel>
          <Input
            id="terminate-name"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
          />
        </Field>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("Cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={busy || typed !== name}
            onClick={terminate}
          >
            {t("Terminate")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
