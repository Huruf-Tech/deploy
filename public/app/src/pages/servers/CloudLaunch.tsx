import * as React from "react"
import { withStepUp } from "@/lib/step-up"
import { getLocalPath } from "@/core/lib/utils"
import { ThunderSDK } from "thunder-sdk"
import { Link } from "react-router"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import {
  IconChevronDown,
  IconCloud,
  IconLoader2,
  IconTerminal2,
} from "@tabler/icons-react"

import { CodeBlock } from "@/components/console/code-block"
import { DataTable, type TColumn } from "@/components/console/data-table"
import { StatusBadge } from "@/components/console/status"
import { Timeline } from "@/components/console/timeline"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { ScheduleWindows } from "@/components/schedule-windows"
import { hoursPerWeek, type TWeekly } from "@/lib/weekly"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { DialogFooter } from "@/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useCached } from "@/hooks/use-cached"
import { usePolling } from "@/hooks/use-polling"
import { queries } from "@/lib/queries"
import { browserZone } from "@/lib/time-zone"
import { errorMessage } from "@/lib/utils"
import {
  instanceStateLabel,
  providerName,
  sizeLabel,
} from "@/pages/clouds/labels"
import { DirectChoice } from "./DirectChoice"

type TConnection = Awaited<
  ReturnType<typeof ThunderSDK.cloudMachines.connections>
>[number]
type TInstance = Awaited<
  ReturnType<typeof ThunderSDK.cloudMachines.instances>
>[number]
type TProgress = Awaited<
  ReturnType<typeof ThunderSDK.cloudMachines.launchStatus>
>

const NONE = "__none"

/** Add server → Cloud (PLAN §33.4, §33.7): a new machine, or one already in the account. */
export function CloudTab({
  owner,
  onStarted,
}: {
  owner: boolean
  onStarted: (session: string) => void
}) {
  const { t } = useTranslation()
  const connections = (useCached(queries.cloudConnections()).data ?? []).filter(
    (c) => c.launch && c.verified
  )

  if (!connections.length) {
    return (
      <div className="flex flex-col items-start gap-3 text-[13px]">
        <p className="text-muted-foreground">
          {owner
            ? t(
                "Connect an AWS account to launch machines in it, already set up with our agent."
              )
            : t("No cloud connection is shared with you for launching.")}
        </p>
        {owner && (
          <Button
            size="sm"
            render={<Link to={getLocalPath("infrastructure/clouds")} />}
            nativeButton={false}
          >
            <IconCloud aria-hidden /> {t("Connect a cloud")}
          </Button>
        )}
      </div>
    )
  }
  if (!owner) {
    return <LaunchForm connections={connections} onStarted={onStarted} />
  }
  return (
    <Tabs defaultValue="new">
      <TabsList>
        <TabsTrigger value="new">{t("New machine")}</TabsTrigger>
        <TabsTrigger value="existing">{t("Existing machine")}</TabsTrigger>
      </TabsList>
      <TabsContent value="new" className="pt-4">
        <LaunchForm connections={connections} onStarted={onStarted} />
      </TabsContent>
      <TabsContent value="existing" className="pt-4">
        <ExistingMachines connections={connections} onStarted={onStarted} />
      </TabsContent>
    </Tabs>
  )
}

function ConnectionSelect({
  connections,
  value,
  onChange,
}: {
  connections: TConnection[]
  value: string
  onChange: (id: string) => void
}) {
  const { t } = useTranslation()
  return (
    <Field>
      <FieldLabel>{t("Cloud")}</FieldLabel>
      <Select value={value} onValueChange={(v) => v && onChange(v)}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {connections.map((c) => (
            <SelectItem key={c._id} value={c._id}>
              {c.name} · {providerName(c.provider)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

function RegionSelect({
  connection,
  value,
  onChange,
}: {
  connection: TConnection
  value: string
  onChange: (region: string) => void
}) {
  const { t } = useTranslation()
  const all = useCached(queries.cloudRegions(connection._id)).data ?? []
  const allowed = connection.defaults.allowedRegions
  const regions = allowed?.length ? all.filter((r) => allowed.includes(r)) : all
  return (
    <Field>
      <FieldLabel>{t("Region")}</FieldLabel>
      <Select value={value || null} onValueChange={(v) => v && onChange(v)}>
        <SelectTrigger className="w-full" dir="ltr">
          <SelectValue placeholder={t("Pick a region")} />
        </SelectTrigger>
        <SelectContent>
          {regions.map((r) => (
            <SelectItem key={r} value={r}>
              {r}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

/** A new machine (§33.4), from the connection's Servers settings. */
function LaunchForm({
  connections,
  onStarted,
}: {
  connections: TConnection[]
  onStarted: (session: string) => void
}) {
  const { t } = useTranslation()
  const [id, setId] = React.useState(connections[0]._id)
  const connection = connections.find((c) => c._id === id) ?? connections[0]
  const d = connection.defaults
  const [region, setRegion] = React.useState(d.region ?? "")
  const [arch, setArch] = React.useState<"amd64" | "arm64">(d.arch)
  const [type, setType] = React.useState(d.instanceType ?? "")
  const [disk, setDisk] = React.useState(d.diskGb)
  const [name, setName] = React.useState("")
  const [direct, setDirect] = React.useState(false)
  const [subnet, setSubnet] = React.useState(d.subnetId ?? NONE)
  const [group, setGroup] = React.useState(d.securityGroupId ?? NONE)
  const [key, setKey] = React.useState(d.keyName ?? NONE)
  const [schedule, setSchedule] = React.useState<TWeekly | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)

  // Another connection: start from its settings.
  const pick = (next: string) => {
    const c = connections.find((x) => x._id === next)!
    setId(next)
    setRegion(c.defaults.region ?? "")
    setArch(c.defaults.arch)
    setType(c.defaults.instanceType ?? "")
    setDisk(c.defaults.diskGb)
    setSubnet(c.defaults.subnetId ?? NONE)
    setGroup(c.defaults.securityGroupId ?? NONE)
    setKey(c.defaults.keyName ?? NONE)
  }

  const sizes =
    useCached(region ? queries.cloudSizes(id, region, arch) : queries.idle())
      .data ?? []
  const options = useCached(
    region ? queries.cloudOptions(id, region) : queries.idle()
  ).data
  const size = sizes.find((s) => s.type === type)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { session } = await withStepUp(() =>
        ThunderSDK.cloudMachines.launch({
          body: {
            connection: id,
            region,
            instanceType: type,
            arch,
            diskGb: disk,
            name: name.trim(),
            ...(direct ? { direct: true } : {}),
            ...(subnet !== NONE ? { subnetId: subnet } : {}),
            ...(group !== NONE ? { securityGroupId: group } : {}),
            ...(key !== NONE ? { keyName: key } : {}),
            ...(schedule ? { schedule } : {}),
          },
        })
      )
      onStarted(session)
    } catch (e) {
      setError(errorMessage(e) ?? t("Could not launch the machine"))
    } finally {
      setBusy(false)
    }
  }

  const saved =
    schedule && size?.monthlyUsd
      ? size.monthlyUsd * (1 - hoursPerWeek(schedule) / 168)
      : undefined

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {connections.length > 1 && (
        <ConnectionSelect
          connections={connections}
          value={id}
          onChange={pick}
        />
      )}
      <Field>
        <FieldLabel htmlFor="cloud-machine-name">{t("Name")}</FieldLabel>
        <Input
          id="cloud-machine-name"
          required
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="web-1"
          autoComplete="off"
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <RegionSelect
          connection={connection}
          value={region}
          onChange={(r) => {
            setRegion(r)
            setSubnet(NONE)
            setGroup(NONE)
            setKey(NONE)
          }}
        />
        <Field>
          <FieldLabel>{t("Processor")}</FieldLabel>
          <Select
            value={arch}
            onValueChange={(v) => {
              if (!v) return
              setArch(v as "amd64")
              setType("")
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="amd64">{t("x86 (Intel, AMD)")}</SelectItem>
              <SelectItem value="arm64">
                {t("Arm (Graviton, about 20% cheaper)")}
              </SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>
      <Field>
        <FieldLabel>{t("Size")}</FieldLabel>
        <Select value={type || null} onValueChange={(v) => v && setType(v)}>
          <SelectTrigger className="w-full" dir="ltr">
            <SelectValue
              placeholder={region ? t("Pick a size") : t("Pick a region first")}
            />
          </SelectTrigger>
          <SelectContent>
            {sizes.map((s) => (
              <SelectItem key={s.type} value={s.type}>
                {sizeLabel(t, s)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel htmlFor="cloud-disk">{t("Disk (GB)")}</FieldLabel>
        <Input
          id="cloud-disk"
          type="number"
          min={10}
          max={16384}
          value={disk}
          onChange={(e) => setDisk(Number(e.target.value) || 10)}
          className="w-32"
        />
      </Field>
      <DirectChoice checked={direct} onCheckedChange={setDirect} />

      <Collapsible>
        <CollapsibleTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="group -ms-2 text-muted-foreground"
            />
          }
        >
          <IconChevronDown
            className="transition-transform group-data-[panel-open]:rotate-180"
            aria-hidden
          />
          {t("Network and power schedule")}
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-4 pt-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel>{t("Subnet")}</FieldLabel>
              <Select value={subnet} onValueChange={(v) => v && setSubnet(v)}>
                <SelectTrigger className="w-full" dir="ltr">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>
                    {t("The default network")}
                  </SelectItem>
                  {(options?.subnets ?? []).map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name ? `${s.name} (${s.id})` : s.id} · {s.zone}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t("Security group")}</FieldLabel>
              <Select value={group} onValueChange={(v) => v && setGroup(v)}>
                <SelectTrigger className="w-full" dir="ltr">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>
                    {t("Ours: the private network's ports only")}
                  </SelectItem>
                  {(options?.securityGroups ?? []).map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.name} ({g.id})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field className="sm:col-span-2">
              <FieldLabel>{t("SSH key pair")}</FieldLabel>
              <Select value={key} onValueChange={(v) => v && setKey(v)}>
                <SelectTrigger className="w-full" dir="ltr">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>
                    {t("None: shells go through the agent")}
                  </SelectItem>
                  {(options?.keyPairs ?? []).map((k) => (
                    <SelectItem key={k} value={k}>
                      {k}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          {connection.capabilities.powerSchedules && (
            <div className="flex flex-col gap-3 rounded-lg border p-3">
              <label className="flex items-center justify-between gap-3 text-[13px]">
                <span>
                  {t("Run it only at these times")}
                  <span className="block text-xs text-muted-foreground">
                    {t("Stopped outside them, so AWS bills only its disk.")}
                  </span>
                </span>
                <Switch
                  checked={!!schedule}
                  onCheckedChange={(on) =>
                    setSchedule(
                      on
                        ? {
                            timezone: browserZone(),
                            windows: [
                              {
                                days: [1, 2, 3, 4, 5],
                                from: "08:00",
                                to: "20:00",
                              },
                            ],
                          }
                        : null
                    )
                  }
                />
              </label>
              {schedule && (
                <ScheduleWindows
                  id="launch-zone"
                  value={schedule}
                  onChange={setSchedule}
                />
              )}
            </div>
          )}
        </CollapsibleContent>
      </Collapsible>

      {size?.monthlyUsd !== undefined && (
        <p className="text-[13px] text-muted-foreground">
          {t("About ${{usd}} a month on AWS, plus its disk.", {
            usd: size.monthlyUsd.toFixed(2),
          })}
          {saved !== undefined &&
            ` ${t("The schedule saves about ${{usd}}.", {
              usd: saved.toFixed(2),
            })}`}
        </p>
      )}
      {error && <FieldError>{error}</FieldError>}
      <DialogFooter>
        <Button
          type="submit"
          disabled={busy || !region || !type || !name.trim()}
        >
          {busy && (
            <IconLoader2 className="motion-safe:animate-spin" aria-hidden />
          )}
          {t("Launch machine")}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** Machines already in the account (§33.7): link to a server, or install the agent through SSM. */
function ExistingMachines({
  connections,
  onStarted,
}: {
  connections: TConnection[]
  onStarted: (session: string) => void
}) {
  const { t } = useTranslation()
  const [id, setId] = React.useState(connections[0]._id)
  const connection = connections.find((c) => c._id === id) ?? connections[0]
  const [region, setRegion] = React.useState(connection.defaults.region ?? "")
  const [direct, setDirect] = React.useState(false)
  const [busy, setBusy] = React.useState<string | null>(null)
  const { data, isLoading, reload } = useCached(
    region ? queries.cloudInstances(id, region) : queries.idle()
  )

  const run = async (instance: TInstance, action: () => Promise<unknown>) => {
    setBusy(instance.id)
    try {
      await action()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("That didn't work"))
    } finally {
      setBusy(null)
    }
  }
  const link = (i: TInstance) =>
    run(i, async () => {
      await withStepUp(() =>
        ThunderSDK.cloudMachines.link({
          body: {
            connection: id,
            region,
            instanceId: i.id,
            server: i.match!._id,
          },
        })
      )
      toast.success(t("Linked to {{name}}", { name: i.match!.name }))
      reload()
    })
  const install = (i: TInstance) =>
    run(i, async () => {
      const { session } = await withStepUp(() =>
        ThunderSDK.cloudMachines.installRemotely({
          body: {
            connection: id,
            region,
            instanceId: i.id,
            ...(direct ? { direct: true } : {}),
          },
        })
      )
      onStarted(session)
    })

  const columns: TColumn<TInstance>[] = [
    {
      id: "name",
      header: t("Machine"),
      cell: (i) => (
        <div className="min-w-32">
          <div className="max-w-56 truncate font-medium">{i.name ?? i.id}</div>
          <div dir="ltr" className="font-mono text-xs text-muted-foreground">
            {i.type} · {i.publicIp ?? i.privateIp ?? i.id}
          </div>
        </div>
      ),
    },
    {
      id: "state",
      header: t("State"),
      className: "max-sm:hidden",
      cell: (i) => (
        <StatusBadge state={i.state} label={instanceStateLabel(t, i.state)} />
      ),
    },
    {
      id: "action",
      header: <span className="sr-only">{t("Actions")}</span>,
      align: "end",
      cell: (i) =>
        i.linked ? (
          <span
            className="block max-w-36 truncate text-xs text-muted-foreground"
            title={i.linked.name}
          >
            {t("Linked to {{name}}", { name: i.linked.name })}
          </span>
        ) : i.match ? (
          <Button
            size="xs"
            variant="outline"
            disabled={busy === i.id}
            onClick={() => link(i)}
          >
            {t("Link to {{name}}", { name: i.match.name })}
          </Button>
        ) : connection.capabilities.remoteInstall ? (
          <Button
            size="xs"
            variant="outline"
            disabled={busy === i.id || i.state !== "running"}
            onClick={() => install(i)}
          >
            {t("Install the agent")}
          </Button>
        ) : null,
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {connections.length > 1 && (
          <ConnectionSelect
            connections={connections}
            value={id}
            onChange={(next) => {
              setId(next)
              setRegion(
                connections.find((c) => c._id === next)?.defaults.region ?? ""
              )
            }}
          />
        )}
        <RegionSelect
          connection={connection}
          value={region}
          onChange={setRegion}
        />
      </div>
      <DataTable
        label={t("Machines in this region")}
        columns={columns}
        rows={data ?? undefined}
        rowId={(i) => i.id}
        loading={!!region && isLoading}
        empty={
          region
            ? t("No machines in this region.")
            : t("Pick a region to list its machines.")
        }
        limit={8}
      />
      <p className="text-xs text-muted-foreground">
        {t(
          "A machine with our agent is linked to its server by its address. Others get the agent through SSM (Ubuntu's images have it; the machine's instance profile must allow it)."
        )}
      </p>
      <DirectChoice checked={direct} onCheckedChange={setDirect} />
    </div>
  )
}

/** Launch → boot → agent → online; on failure, what the machine printed and Terminate. */
export function CloudProgress({
  session,
  onOnline,
}: {
  session: string
  onOnline: () => void
}) {
  const { t } = useTranslation()
  const [progress, setProgress] = React.useState<TProgress | null>(null)
  const [output, setOutput] = React.useState<string | null>(null)
  const [terminating, setTerminating] = React.useState(false)
  const done = progress?.status === "online" || progress?.status === "failed"

  usePolling(() => {
    if (done) return
    ThunderSDK.cloudMachines
      .launchStatus({ params: { id: session } })
      .then((p) => {
        setProgress(p)
        if (p.status === "online") onOnline()
      })
      .catch(() => {})
  }, 3_000)

  const launched = (progress?.steps.length ?? 0) > 0
  const joined =
    progress?.status === "registered" || progress?.status === "online"
  const stages = [
    { key: "launch", label: t("Launch the machine"), done: launched },
    {
      key: "boot",
      label: t("Boot and install the agent (2–4 minutes)"),
      done: joined,
    },
    {
      key: "online",
      label: t("Server online"),
      done: progress?.status === "online",
    },
  ]
  const current = stages.findIndex((s) => !s.done)

  const showConsole = async () => {
    try {
      const { output } = await ThunderSDK.cloudMachines.launchOutput({
        params: { id: session },
      })
      setOutput(output || t("Nothing printed yet."))
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not read the console"))
    }
  }

  return (
    <div className="flex flex-col gap-4" aria-live="polite">
      <Timeline
        items={stages.map((stage, index) =>
          stage.done
            ? { id: stage.key, label: stage.label, state: "succeeded" }
            : progress?.status === "failed" && index === current
              ? {
                  id: stage.key,
                  label: stage.label,
                  state: "failed",
                  time: t("Failed"),
                }
              : index === current
                ? {
                    id: stage.key,
                    label: stage.label,
                    state: "building",
                    time: t("Running"),
                  }
                : {
                    id: stage.key,
                    label: (
                      <span className="text-muted-foreground">
                        {stage.label}
                      </span>
                    ),
                    time: t("Waiting"),
                  }
        )}
      />
      {progress?.error && (
        <p className="rounded-lg bg-destructive-soft p-3 text-[13px] text-destructive-foreground">
          {progress.error}
        </p>
      )}
      {progress?.instanceId && !joined && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={showConsole}>
            <IconTerminal2 aria-hidden /> {t("Console output")}
          </Button>
          {progress.status === "failed" && (
            <Button
              size="sm"
              variant="outline"
              className="text-destructive-foreground"
              onClick={() => setTerminating(true)}
            >
              {t("Terminate the machine")}
            </Button>
          )}
        </div>
      )}
      {output !== null && (
        <CodeBlock
          code={output}
          label={t("Console output")}
          maxHeight="18rem"
        />
      )}
      <ConfirmDialog
        open={terminating}
        onOpenChange={setTerminating}
        title={t("Terminate {{id}}?", { id: progress?.instanceId })}
        description={t(
          "The machine and its disk are deleted in AWS. It never joined, so nothing else goes with it."
        )}
        confirmLabel={t("Terminate")}
        onConfirm={async () => {
          try {
            await withStepUp(() =>
              ThunderSDK.cloudMachines.abandon({ params: { id: session } })
            )
            toast.success(t("Machine terminated"))
            setTerminating(false)
          } catch (e) {
            toast.error(errorMessage(e) ?? t("Could not terminate it"))
          }
        }}
      />
    </div>
  )
}
