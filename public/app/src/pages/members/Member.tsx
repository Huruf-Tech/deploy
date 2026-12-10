import * as React from "react"
import { ThunderSDK } from "thunder-sdk"
import { Link, useNavigate, useParams } from "react-router"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import {
  IconArrowLeft,
  IconBan,
  IconListSearch,
  IconCloud,
  IconFolder,
  IconPlus,
  IconRocket,
  IconServer2,
  IconTrash,
} from "@tabler/icons-react"

import { Page } from "@/components/page"
import { PageHeader } from "@/components/console/page-header"
import { Panel } from "@/components/console/panel"
import { getLocalPath } from "@/core/lib/utils"
import { DataTable, type TColumn } from "@/components/console/data-table"
import { StatusBadge } from "@/components/console/status"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { ScheduleWindows } from "@/components/schedule-windows"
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
  SelectItem,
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
import { TargetPicker, type TTarget } from "./TargetPicker"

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
  // The owner, or a lead the owner lets allow their team (PLAN §38.4).
  const [leadMayTunnel, setLeadMayTunnel] = React.useState(false)
  React.useEffect(() => {
    if (owner) return
    ThunderSDK.tunnels
      .info()
      .then((i) => setLeadMayTunnel(i.allowTeam))
      .catch(() => {})
  }, [owner])
  const canAllowTunnels = owner || leadMayTunnel
  const [giving, setGiving] = React.useState<"give" | "deny" | null>(null)
  // A new key each time the dialog opens: it starts empty.
  const [round, setRound] = React.useState(0)
  const give = (mode: "give" | "deny") => {
    setRound((n) => n + 1)
    setGiving(mode)
  }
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
        const Icon =
          g.target.kind === "cloudConnection"
            ? IconCloud
            : g.target.kind.endsWith("Folder")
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
          {g.projects === false && (
            <Badge variant="outline">{t("Without its projects")}</Badge>
          )}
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

  const allowed = data.access.filter((g) => g.level !== "deny")
  const denied = data.access.filter((g) => g.level === "deny")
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
          <>
            {owner && ThunderSDK.isPermitted("auditEvents", "list") && (
              <Button
                size="sm"
                variant="outline"
                render={
                  <Link
                    to={`${getLocalPath("monitoring/auditEvents")}?user=${data.user}`}
                  />
                }
                nativeButton={false}
              >
                <IconListSearch aria-hidden /> {t("See their activity")}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              className="text-destructive-foreground"
              onClick={() => setRemoving(true)}
            >
              <IconTrash aria-hidden /> {t("Remove")}
            </Button>
          </>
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
          <Button size="sm" onClick={() => give("give")}>
            <IconPlus aria-hidden /> {t("Give access")}
          </Button>
        }
        bodyClassName="p-0"
      >
        <DataTable
          label={t("Access")}
          columns={columns}
          rows={allowed}
          rowId={(g) => g._id}
          className="rounded-none border-0"
          empty={t("Nothing yet: they see no servers or projects.")}
        />
      </Panel>

      <Panel
        title={t("Denied")}
        description={t(
          "None of these, whatever their access above gives them."
        )}
        actions={
          <Button size="sm" variant="outline" onClick={() => give("deny")}>
            <IconBan aria-hidden /> {t("Deny")}
          </Button>
        }
        bodyClassName="p-0"
      >
        <DataTable
          label={t("Denied")}
          columns={columns.filter((c) => c.id !== "level")}
          rows={denied}
          rowId={(g) => g._id}
          className="rounded-none border-0"
          empty={t("Nothing denied.")}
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

      {canAllowTunnels && (
        <Panel title={t("Tunnels")}>
          <label className="flex items-center justify-between gap-3 text-[13px]">
            <span>
              {t(
                "May open tunnels: a public address for a port on their own computer, within their working hours. Turning it off closes theirs."
              )}
            </span>
            <Switch
              checked={!!data.tunnels}
              onCheckedChange={async (allowed) => {
                try {
                  await ThunderSDK.access.setTunnelAccess({
                    params: { id },
                    body: { allowed },
                  })
                  changed()
                } catch (e) {
                  toast.error(errorMessage(e) ?? t("Could not save"))
                }
              }}
            />
          </label>
          {owner && data.role === "lead" && (
            <label className="mt-3 flex items-center justify-between gap-3 border-t pt-3 text-[13px]">
              <span>
                {t(
                  "May allow the members they invited to open tunnels. Members they already allowed keep it until it's turned off for them."
                )}
              </span>
              <Switch
                checked={!!data.teamTunnels}
                onCheckedChange={async (allowed) => {
                  try {
                    await ThunderSDK.access.setTeamTunnelAccess({
                      params: { id },
                      body: { allowed },
                    })
                    changed()
                  } catch (e) {
                    toast.error(errorMessage(e) ?? t("Could not save"))
                  }
                }}
              />
            </label>
          )}
        </Panel>
      )}

      <GiveAccessDialog
        key={round}
        mode={giving ?? "give"}
        open={!!giving}
        onOpenChange={(open) => !open && setGiving(null)}
        member={id}
        owner={owner}
        cloudOperator={data.role === "cloudOperator"}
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
  ({
    use: t("Put projects on it"),
    view: t("View"),
    deploy: t("Deploy"),
    power: t("Start and stop machines"),
    launch: t("Launch machines"),
  })[level] ?? level

/**
 * What to give access to, or deny: everything, folders, servers (a machine
 * brings its partitions), projects or cloud connections, several at once.
 */
function GiveAccessDialog({
  mode,
  open,
  onOpenChange,
  member,
  owner,
  cloudOperator,
  onSaved,
}: {
  /** Deny: none of the picked things, whatever else gives them. */
  mode: "give" | "deny"
  open: boolean
  onOpenChange: (open: boolean) => void
  member: string
  owner: boolean
  /** Cloud connections are shared with cloud operators only (PLAN §33.8). */
  cloudOperator: boolean
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const servers = useCached(queries.serverNames()).data ?? []
  const serverFolders = useCached(queries.serverFolders()).data ?? []
  const projects = useCached(queries.projects()).data ?? []
  const projectFolders = useCached(queries.folders()).data ?? []
  const clouds = useCached(queries.clouds()).data ?? []
  const [what, setWhat] = React.useState<"servers" | "projects" | "clouds">(
    "servers"
  )
  const [targets, setTargets] = React.useState<TTarget[]>([])
  const [level, setLevel] = React.useState("view")
  const [shell, setShell] = React.useState(false)
  const [secrets, setSecrets] = React.useState(false)
  const [share, setShare] = React.useState(false)
  const [withProjects, setWithProjects] = React.useState(true)
  const [until, setUntil] = React.useState("")
  const [busy, setBusy] = React.useState(false)

  const deny = mode === "deny"
  const onServers = what === "servers"
  const onClouds = what === "clouds"

  // Picked items match by `value`, so a fresh list each render is fine.
  const items = ((): TTarget[] => {
    if (onClouds) {
      return clouds.map((c) => ({
        value: `cloudConnection:${c._id}`,
        label: c.name,
      }))
    }
    const isMachine = (s: (typeof servers)[number]) =>
      (s as { provider?: { kind?: string } }).provider?.kind === "machine"
    return [
      ...(deny
        ? []
        : [
            {
              value: "all",
              label: onServers ? t("All servers") : t("All projects"),
              hint: t("Now and later"),
            },
          ]),
      ...(onServers ? serverFolders : projectFolders).map((f) => ({
        value: `${onServers ? "serverFolder" : "projectFolder"}:${f._id}`,
        label: f.name,
        hint: t("Folder"),
      })),
      ...(onServers
        ? servers.map((s) => ({
            value: `server:${s._id}`,
            label: s.name,
            ...(isMachine(s)
              ? { hint: t("Machine, with its partitions") }
              : {}),
          }))
        : projects.map((p) => ({ value: `project:${p._id}`, label: p.name }))),
    ]
  })()

  const save = async () => {
    setBusy(true)
    try {
      await ThunderSDK.access.grantAccess({
        params: { id: member },
        body: {
          targets: targets.map(({ value }) => {
            const [kind, id] = value.split(":")
            return kind === "all"
              ? { kind: onServers ? "allServers" : "allProjects" }
              : { kind: kind as "server", id }
          }),
          level: (deny ? "deny" : level) as "view",
          ...(!deny && onServers && shell ? { shell: true } : {}),
          ...(!deny && what === "projects" && secrets ? { secrets: true } : {}),
          ...(!deny && share && !onClouds ? { share: true } : {}),
          ...(!deny && onServers && level === "deploy" && !withProjects
            ? { projects: false }
            : {}),
          ...(until ? { expiresAt: new Date(`${until}T23:59:59`) } : {}),
        },
      })
      toast.success(deny ? t("Denied") : t("Access given"))
      onOpenChange(false)
      onSaved()
    } catch (e) {
      toast.error(
        errorMessage(e) ??
          (deny ? t("Could not deny") : t("Could not give access"))
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {deny ? t("Deny access") : t("Give access")}
          </DialogTitle>
          <DialogDescription>
            {deny
              ? t(
                  "They get none of these, whatever their access gives them. A denied server's projects aren't reached through it."
                )
              : t(
                  "A folder covers what's in it now and later; a machine covers its partitions."
                )}
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-4">
          <Field>
            <FieldLabel htmlFor="grant-targets">{t("To")}</FieldLabel>
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
              <Select
                items={[
                  { value: "servers", label: t("Servers") },
                  { value: "projects", label: t("Projects") },
                  ...(owner && cloudOperator && !deny
                    ? [{ value: "clouds", label: t("Clouds") }]
                    : []),
                ]}
                value={what}
                onValueChange={(v) => {
                  if (!v) return
                  setWhat(v as "servers")
                  setTargets([])
                  setLevel(v === "clouds" ? "power" : "view")
                }}
              >
                <SelectTrigger className="w-full sm:w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="servers">{t("Servers")}</SelectItem>
                  <SelectItem value="projects">{t("Projects")}</SelectItem>
                  {owner && cloudOperator && !deny && (
                    <SelectItem value="clouds">{t("Clouds")}</SelectItem>
                  )}
                </SelectContent>
              </Select>
              <div className="min-w-0 flex-1">
                <TargetPicker
                  id="grant-targets"
                  items={items}
                  value={targets}
                  onChange={setTargets}
                />
              </div>
            </div>
          </Field>

          {!deny && (
            <Field>
              <FieldLabel>{t("Can")}</FieldLabel>
              <Select value={level} onValueChange={(v) => v && setLevel(v)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {onClouds ? (
                    <>
                      <SelectItem value="power">
                        {t("Start and stop machines")}
                      </SelectItem>
                      <SelectItem value="launch">
                        {t("Launch machines")}
                      </SelectItem>
                    </>
                  ) : (
                    <>
                      {onServers && (
                        <SelectItem value="use">
                          {t("Put projects on it")}
                        </SelectItem>
                      )}
                      <SelectItem value="view">{t("View")}</SelectItem>
                      <SelectItem value="deploy">{t("Deploy")}</SelectItem>
                    </>
                  )}
                </SelectContent>
              </Select>
              <FieldDescription>
                {onClouds
                  ? level === "power"
                    ? t(
                        "Start, stop and reboot this connection's machines they can see, and keep them running past their schedule."
                      )
                    : t(
                        "Also launch machines with it, within its allowed regions and sizes. They get Deploy on what they launch."
                      )
                  : onServers
                    ? level === "use"
                      ? t(
                          "They can put projects here without seeing the server or what else runs on it."
                        )
                      : level === "view"
                        ? t(
                            "They see the server and its metrics, not its projects."
                          )
                        : withProjects
                          ? t(
                              "They see the server and manage the projects that run only on servers they can deploy to."
                            )
                          : t(
                              "They see the server and deploy their own projects to it, not the projects already there."
                            )
                    : level === "view"
                      ? t("Status, deployments, logs and non-secret variables.")
                      : t(
                          "Deploy, restart, stop, roll back, settings, domains and adding variables."
                        )}
              </FieldDescription>
            </Field>
          )}

          {!deny && onServers && level === "deploy" && (
            <label className="flex items-start justify-between gap-3 text-[13px]">
              <span>
                {t("Include its projects")}
                <span className="block text-xs text-muted-foreground">
                  {t(
                    "Off: the projects already on these servers stay hidden. Shell still reaches everything on a server."
                  )}
                </span>
              </span>
              <Switch
                checked={withProjects}
                onCheckedChange={setWithProjects}
                aria-label={t("Include its projects")}
              />
            </label>
          )}

          {deny || onClouds ? null : onServers ? (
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
          {owner && !onClouds && !deny && (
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
          <Button
            variant={deny ? "destructive" : "default"}
            disabled={busy || !targets.length}
            onClick={save}
          >
            {deny ? t("Deny") : t("Give access")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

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
          <ScheduleWindows id="hours-zone" value={draft} onChange={setDraft} />
          <div className="flex flex-wrap items-center gap-2">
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
