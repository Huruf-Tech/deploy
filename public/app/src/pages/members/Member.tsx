import * as React from "react"
import { ThunderSDK } from "thunder-sdk"
import { Link, useNavigate, useParams } from "react-router"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import {
  IconArrowLeft,
  IconFolder,
  IconPlus,
  IconRocket,
  IconServer2,
  IconTrash,
} from "@tabler/icons-react"

import { Page } from "@/components/page"
import { PageHeader } from "@/components/console/page-header"
import { Panel } from "@/components/console/panel"
import { DataTable, type TColumn } from "@/components/console/data-table"
import { StatusBadge } from "@/components/console/status"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { TimeZoneField } from "@/components/time-zone-field"
import { browserZone } from "@/lib/time-zone"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { useAccess } from "@/hooks/use-access"
import { useCached } from "@/hooks/use-cached"
import { queries } from "@/lib/queries"
import { dateTime } from "@/lib/format"
import { errorMessage } from "@/lib/utils"
import { hoursLabel, roleLabel } from "./labels"

type TDetail = Awaited<ReturnType<typeof ThunderSDK.access.member>>
type TGrant = TDetail["access"][number]
type TSchedule = NonNullable<TDetail["schedule"]>

/** One member's access (PLAN §32.9), for the owner or the lead they report to. */
export default function MemberPage() {
  const { t, i18n } = useTranslation()
  const { id = "" } = useParams()
  const navigate = useNavigate()
  const { owner } = useAccess()
  const { data, reload } = useCached(queries.accessMember(id))
  const [giving, setGiving] = React.useState(false)
  const [removing, setRemoving] = React.useState(false)

  const changed = () => {
    reload()
    queries.accessMembers().invalidate()
  }

  if (!data) {
    return (
      <Page className="flex flex-col gap-4 py-5">
        <Skeleton className="h-14 rounded-[10px]" />
        <Skeleton className="h-40 rounded-[10px]" />
      </Page>
    )
  }

  const revoke = async (g: TGrant) => {
    try {
      await ThunderSDK.access.revokeAccess({ params: { id: g._id } })
      toast.success(t("Access taken back"))
      changed()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not take it back"))
    }
  }

  const columns: TColumn<TGrant>[] = [
    {
      id: "name",
      header: t("To"),
      sortValue: (g) => g.name,
      cell: (g) => {
        const Icon = g.target.kind.endsWith("Folder")
          ? IconFolder
          : g.target.kind.toLowerCase().includes("server")
            ? IconServer2
            : IconRocket
        return (
          <span className="flex min-w-40 items-center gap-2">
            <Icon
              className="size-4 shrink-0 text-muted-foreground"
              aria-hidden
            />
            <span className="truncate">
              {g.target.kind === "serverFolder" ||
              g.target.kind === "projectFolder"
                ? t("Folder {{name}}", { name: g.name })
                : g.name}
            </span>
          </span>
        )
      },
    },
    {
      id: "level",
      header: t("Can"),
      cell: (g) => (
        <span className="flex flex-wrap items-center gap-1">
          <span>{levelLabel(t, g.level)}</span>
          {g.shell && <Badge variant="secondary">{t("Shell")}</Badge>}
          {g.secrets && <Badge variant="secondary">{t("Secrets")}</Badge>}
          {g.share && <Badge variant="outline">{t("Can share")}</Badge>}
        </span>
      ),
    },
    {
      id: "until",
      header: t("Until"),
      className: "max-md:hidden",
      cell: (g) =>
        g.expiresAt ? dateTime(g.expiresAt, { dateStyle: "medium" }) : "—",
    },
    {
      id: "remove",
      header: <span className="sr-only">{t("Actions")}</span>,
      align: "end",
      sticky: true,
      cell: (g) => (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t("Take back access to {{name}}", { name: g.name })}
          onClick={() => revoke(g)}
        >
          <IconTrash />
        </Button>
      ),
    },
  ]

  const needs2fa =
    !data.twoFactor && data.access.some((g) => g.shell || g.secrets)

  return (
    <Page className="flex flex-col gap-4 py-5">
      <Button
        size="sm"
        variant="ghost"
        className="-mb-2 self-start text-muted-foreground"
        render={<Link to=".." relative="path" />}
        nativeButton={false}
      >
        <IconArrowLeft className="icon-flip-rtl" aria-hidden /> {t("Members")}
      </Button>
      <PageHeader
        title={data.name}
        status={
          data.twoFactor ? (
            <StatusBadge state="active" label={t("2FA on")} />
          ) : (
            <StatusBadge state="warning" label={t("2FA off")} />
          )
        }
        description={
          <span dir="ltr">
            {data.email} · {roleLabel(t, data.role)}
            {data.invitedBy &&
              ` · ${t("Reports to {{name}}", { name: data.invitedBy })}`}
          </span>
        }
        actions={
          <Button
            size="sm"
            variant="outline"
            className="text-destructive-foreground"
            onClick={() => setRemoving(true)}
          >
            <IconTrash aria-hidden /> {t("Remove")}
          </Button>
        }
      />

      {needs2fa && (
        <p className="rounded-[10px] bg-warning-soft px-4 py-3 text-[13px] text-warning-foreground">
          {t(
            "Shell and secrets wait until they set up two-factor authentication on their account."
          )}
        </p>
      )}

      <Panel
        title={t("Access")}
        actions={
          <Button size="sm" onClick={() => setGiving(true)}>
            <IconPlus aria-hidden /> {t("Give access")}
          </Button>
        }
        bodyClassName="p-0"
      >
        <DataTable
          label={t("Access")}
          columns={columns}
          rows={data.access}
          rowId={(g) => g._id}
          className="rounded-none border-0"
          empty={t("Nothing yet: they see no servers or projects.")}
        />
      </Panel>

      <WorkingHoursPanel
        member={data}
        language={i18n.language}
        onSaved={changed}
      />

      {owner && (
        <Panel title={t("Shared variables")}>
          <label className="flex items-center justify-between gap-3 text-[13px]">
            <span>
              {t(
                "Can change the workspace's shared variables (everyone sees the non-secret ones)"
              )}
            </span>
            <Switch
              checked={data.sharedVariables === "edit"}
              onCheckedChange={async (on) => {
                try {
                  await ThunderSDK.access.setSharedVariableAccess({
                    params: { id },
                    body: { mode: on ? "edit" : "view" },
                  })
                  changed()
                } catch (e) {
                  toast.error(errorMessage(e) ?? t("Could not save"))
                }
              }}
            />
          </label>
        </Panel>
      )}

      <GiveAccessDialog
        open={giving}
        onOpenChange={setGiving}
        member={id}
        owner={owner}
        onSaved={changed}
      />
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={t("Remove {{name}}?", { name: data.name })}
        description={t(
          "They leave the workspace with all their access, and so does everyone they invited."
        )}
        confirmLabel={t("Remove member")}
        onConfirm={async () => {
          try {
            await ThunderSDK.tenantMembers.del({ params: { id } })
            toast.success(t("Member removed"))
            setRemoving(false)
            queries.accessMembers().invalidate()
            navigate("..", { relative: "path" })
          } catch (e) {
            toast.error(errorMessage(e) ?? t("Could not remove them"))
          }
        }}
      />
    </Page>
  )
}

const levelLabel = (t: (k: string) => string, level: string) =>
  level === "use"
    ? t("Put projects on it")
    : level === "view"
      ? t("View")
      : t("Deploy")

/** What to give access to: everything, a folder, a server (a machine brings its partitions) or a project. */
function GiveAccessDialog({
  open,
  onOpenChange,
  member,
  owner,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  member: string
  owner: boolean
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const servers = useCached(queries.serverNames()).data ?? []
  const serverFolders = useCached(queries.serverFolders()).data ?? []
  const projects = useCached(queries.projects()).data ?? []
  const projectFolders = useCached(queries.folders()).data ?? []
  const [what, setWhat] = React.useState<"servers" | "projects">("servers")
  const [target, setTarget] = React.useState("all")
  const [level, setLevel] = React.useState("view")
  const [shell, setShell] = React.useState(false)
  const [secrets, setSecrets] = React.useState(false)
  const [share, setShare] = React.useState(false)
  const [until, setUntil] = React.useState("")
  const [busy, setBusy] = React.useState(false)

  const onServers = what === "servers"
  const [kind, idOf] = target.split(":") as [string, string | undefined]

  const save = async () => {
    setBusy(true)
    try {
      await ThunderSDK.access.grantAccess({
        params: { id: member },
        body: {
          target: {
            kind: (kind === "all"
              ? onServers
                ? "allServers"
                : "allProjects"
              : kind) as "server",
            ...(idOf ? { id: idOf } : {}),
          },
          level: level as "view",
          ...(onServers && shell ? { shell: true } : {}),
          ...(!onServers && secrets ? { secrets: true } : {}),
          ...(share ? { share: true } : {}),
          ...(until ? { expiresAt: new Date(`${until}T23:59:59`) } : {}),
        },
      })
      toast.success(t("Access given"))
      onOpenChange(false)
      onSaved()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not give access"))
    } finally {
      setBusy(false)
    }
  }

  const machines = servers.filter(
    (s) => (s as { provider?: { kind?: string } }).provider?.kind === "machine"
  )
  const others = servers.filter((s) => !machines.includes(s))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("Give access")}</DialogTitle>
          <DialogDescription>
            {t(
              "A folder covers what's in it now and later; a machine covers its partitions."
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel>{t("To")}</FieldLabel>
            <div className="flex gap-2">
              <Select
                items={[
                  { value: "servers", label: t("Servers") },
                  { value: "projects", label: t("Projects") },
                ]}
                value={what}
                onValueChange={(v) => {
                  if (!v) return
                  setWhat(v as "servers")
                  setTarget("all")
                  setLevel("view")
                }}
              >
                <SelectTrigger className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="servers">{t("Servers")}</SelectItem>
                  <SelectItem value="projects">{t("Projects")}</SelectItem>
                </SelectContent>
              </Select>
              <Select value={target} onValueChange={(v) => v && setTarget(v)}>
                <SelectTrigger className="min-w-0 flex-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    {onServers ? t("All servers") : t("All projects")}
                  </SelectItem>
                  {(onServers ? serverFolders : projectFolders).length > 0 && (
                    <SelectGroup>
                      <SelectLabel>{t("Folders")}</SelectLabel>
                      {(onServers ? serverFolders : projectFolders).map((f) => (
                        <SelectItem
                          key={f._id}
                          value={`${onServers ? "serverFolder" : "projectFolder"}:${f._id}`}
                        >
                          {f.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                  {onServers && machines.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>
                        {t("Machines, with their partitions")}
                      </SelectLabel>
                      {machines.map((s) => (
                        <SelectItem key={s._id} value={`server:${s._id}`}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                  <SelectGroup>
                    <SelectLabel>
                      {onServers ? t("Servers") : t("Projects")}
                    </SelectLabel>
                    {(onServers ? others : projects).map((x) => (
                      <SelectItem
                        key={x._id}
                        value={`${onServers ? "server" : "project"}:${x._id}`}
                      >
                        {x.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </Field>

          <Field>
            <FieldLabel>{t("Can")}</FieldLabel>
            <Select value={level} onValueChange={(v) => v && setLevel(v)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {onServers && (
                  <SelectItem value="use">{t("Put projects on it")}</SelectItem>
                )}
                <SelectItem value="view">{t("View")}</SelectItem>
                <SelectItem value="deploy">{t("Deploy")}</SelectItem>
              </SelectContent>
            </Select>
            <FieldDescription>
              {onServers
                ? level === "use"
                  ? t(
                      "They can put projects here without seeing the server or what else runs on it."
                    )
                  : level === "view"
                    ? t(
                        "They see the server and its metrics, not its projects."
                      )
                    : t(
                        "They see the server and manage the projects that run only on servers they can deploy to."
                      )
                : level === "view"
                  ? t("Status, deployments, logs and non-secret variables.")
                  : t(
                      "Deploy, restart, stop, roll back, settings, domains and adding variables."
                    )}
            </FieldDescription>
          </Field>

          {onServers ? (
            <label className="flex items-start gap-2 text-[13px]">
              <Checkbox
                checked={shell}
                onCheckedChange={(v) => setShell(!!v)}
                className="mt-0.5"
              />
              <span>
                {t("Shell")}
                <span className="block text-xs text-muted-foreground">
                  {t(
                    "Terminals on these servers, with the secrets of their projects. Needs 2FA."
                  )}
                </span>
              </span>
            </label>
          ) : (
            <label className="flex items-start gap-2 text-[13px]">
              <Checkbox
                checked={secrets}
                onCheckedChange={(v) => setSecrets(!!v)}
                className="mt-0.5"
              />
              <span>
                {t("Secrets")}
                <span className="block text-xs text-muted-foreground">
                  {t("Reveal and export secret variables. Needs 2FA.")}
                </span>
              </span>
            </label>
          )}
          {owner && (
            <label className="flex items-start gap-2 text-[13px]">
              <Checkbox
                checked={share}
                onCheckedChange={(v) => setShare(!!v)}
                className="mt-0.5"
              />
              <span>
                {t("Can share")}
                <span className="block text-xs text-muted-foreground">
                  {t("A team lead may pass this on to their team.")}
                </span>
              </span>
            </label>
          )}
          <Field>
            <FieldLabel htmlFor="grant-until">
              {t("Until (optional)")}
            </FieldLabel>
            <Input
              id="grant-until"
              type="date"
              value={until}
              onChange={(e) => setUntil(e.target.value)}
              className="w-full sm:max-w-48"
            />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("Cancel")}
          </Button>
          <Button disabled={busy} onClick={save}>
            {t("Give access")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const DAYS = [1, 2, 3, 4, 5, 6, 0]

/** Working hours: any time, or weekly windows in a time zone; and "Allow now". */
function WorkingHoursPanel({
  member,
  language,
  onSaved,
}: {
  member: TDetail
  language: string
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = React.useState<TSchedule | null>(
    member.schedule ?? null
  )
  const [busy, setBusy] = React.useState(false)
  const day = (d: number) =>
    new Intl.DateTimeFormat(language, { weekday: "short" }).format(
      new Date(Date.UTC(2023, 0, 1 + d))
    )

  const save = async (schedule: TSchedule | null) => {
    setBusy(true)
    try {
      await ThunderSDK.access.setWorkingHours({
        params: { id: member._id },
        body: { schedule },
      })
      toast.success(t("Working hours saved"))
      onSaved()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not save"))
    } finally {
      setBusy(false)
    }
  }
  const allow = async (hours: number) => {
    try {
      await ThunderSDK.access.allowOutsideHours({
        params: { id: member._id },
        body: { hours },
      })
      toast.success(
        hours ? t("Allowed for {{n}} h", { n: hours }) : t("Allowance ended")
      )
      onSaved()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not save"))
    }
  }
  const setWindow = (i: number, patch: Partial<TSchedule["windows"][number]>) =>
    draft &&
    setDraft({
      ...draft,
      windows: draft.windows.map((w, j) => (j === i ? { ...w, ...patch } : w)),
    })

  return (
    <Panel
      title={t("Working hours")}
      description={hoursLabel(t, language, member.schedule)}
      actions={
        <Switch
          aria-label={t("Limit to working hours")}
          checked={!!draft}
          onCheckedChange={(on) =>
            on
              ? setDraft({
                  timezone: browserZone(),
                  windows: [
                    { days: [1, 2, 3, 4, 5], from: "09:00", to: "18:00" },
                  ],
                })
              : (setDraft(null), member.schedule && save(null))
          }
        />
      }
      bodyClassName="flex flex-col gap-4 p-4"
    >
      {!draft ? (
        <p className="text-[13px] text-muted-foreground">
          {t("Any time. Turn this on to limit access to working hours.")}
        </p>
      ) : (
        <>
          <TimeZoneField
            id="hours-zone"
            value={draft.timezone}
            onChange={(timezone) => setDraft({ ...draft, timezone })}
          />
          {draft.windows.map((w, i) => (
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
                    {day(d)}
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
              {draft.windows.length > 1 && (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("Remove these hours")}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      windows: draft.windows.filter((_, j) => j !== i),
                    })
                  }
                >
                  <IconTrash />
                </Button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setDraft({
                  ...draft,
                  windows: [
                    ...draft.windows,
                    { days: [6], from: "10:00", to: "14:00" },
                  ],
                })
              }
            >
              <IconPlus aria-hidden /> {t("More hours")}
            </Button>
            <Button
              size="sm"
              disabled={busy || draft.windows.some((w) => !w.days.length)}
              onClick={() => save(draft)}
            >
              {t("Save")}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t pt-4 text-[13px]">
            {member.overrideUntil ? (
              <>
                <span>
                  {t("Allowed outside working hours until {{when}}.", {
                    when: dateTime(member.overrideUntil),
                  })}
                </span>
                <Button size="sm" variant="outline" onClick={() => allow(0)}>
                  {t("End now")}
                </Button>
              </>
            ) : (
              <>
                <span className="text-muted-foreground">
                  {t("Allow now, outside working hours, for")}
                </span>
                {[1, 4, 8].map((h) => (
                  <Button
                    key={h}
                    size="sm"
                    variant="outline"
                    onClick={() => allow(h)}
                  >
                    {t("{{n}} h", { n: h })}
                  </Button>
                ))}
              </>
            )}
          </div>
        </>
      )}
    </Panel>
  )
}
