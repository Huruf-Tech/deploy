import React from "react"
import { ThunderSDK } from "thunder-sdk"
import { Link, useNavigate } from "react-router"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import {
  IconFolderPlus,
  IconFolderSymlink,
  IconPlus,
  IconRocket,
  IconServer2,
} from "@tabler/icons-react"

import { Page } from "@/components/page"
import { Button } from "@/components/ui/button"
import { usePolling } from "@/hooks/use-polling"
import { PageHeader } from "@/components/console/page-header"
import { StatusBadge } from "@/components/console/status"
import { Toolbar } from "@/components/console/toolbar"
import {
  DataTable,
  type TColumn,
  type TRowGroup,
} from "@/components/console/data-table"
import { EmptyState } from "@/components/console/empty-state"
import {
  GroupCheckbox,
  SelectAllCheckbox,
  SelectCheckbox,
  SelectionBar,
  useSelection,
} from "@/components/selection-bar"
import { ago } from "@/lib/format"
import {
  DeploymentStatus,
  isLive,
  shortSha,
  SourceIcon,
  type TProjectSummary,
} from "./shared"
import {
  FolderDialog,
  FolderLabel,
  FolderMenu,
  MoveMenu,
  moveProjects,
  type TFolder,
} from "./folders"
import { useCached } from "@/hooks/use-cached"
import { queries } from "@/lib/queries"
import { useAccess } from "@/hooks/use-access"

/** Projects (PLAN §15.6): what runs, where, and how the last deploy went. */
export default function ProjectsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data, isLoading, reload } = useCached(queries.projects())
  const selection = useSelection()
  const access = useAccess()
  const [search, setSearch] = React.useState("")
  const foldersQuery = useCached(queries.folders())
  const folders = foldersQuery.data ?? []
  const [editing, setEditing] = React.useState<TFolder | "new" | null>(null)
  // Projects to move into the folder being created from a "Move" menu.
  const [toMove, setToMove] = React.useState<string[]>([])
  const newFolderFor = (ids: string[]) => {
    setToMove(ids)
    setEditing("new")
  }
  const refresh = () => {
    reload()
    foldersQuery.reload()
  }
  const folderOf = (p: TProjectSummary) =>
    folders.some((f) => f._id === p.group) ? p.group : undefined

  // Refresh the list (only) while something is building or deploying.
  usePolling(() => {
    if (data?.some((p) => isLive(p.lastDeployment?.status)))
      queries.projects().invalidate({ stopPropagation: true })
  }, 4_000)

  const q = search.trim().toLowerCase()
  // Searching looks in every folder; folders with no match are hidden.
  const matching = q
    ? data?.filter((p) =>
        [p.name, p.slug, p.source, ...(p.serverNames ?? [])].some((s) =>
          s.toLowerCase().includes(q)
        )
      )
    : data
  const rows = matching?.filter((p) => !folderOf(p))
  const inFolder = (id: string) =>
    (matching ?? []).filter((p) => p.group === id)
  const visibleIds = (matching ?? []).map((p) => p._id)
  // The bulk move's tick: the folder every selected project is in, if one.
  const selectedFolders = new Set(
    (data ?? []).filter((p) => selection.has(p._id)).map(folderOf)
  )
  const commonFolder =
    selectedFolders.size === 1 ? [...selectedFolders][0] : undefined
  const selectIn = (ids: string[], on: boolean) =>
    selection.setIds((s) =>
      on ? [...new Set([...s, ...ids])] : s.filter((id) => !ids.includes(id))
    )
  const live = data?.filter((p) => isLive(p.lastDeployment?.status)).length
  const failed = data?.filter(
    (p) => p.lastDeployment?.status === "failed"
  ).length

  const create = (
    <Button size="sm" render={<Link to="./new" />} nativeButton={false}>
      <IconPlus aria-hidden /> {t("New project")}
    </Button>
  )
  const newFolder = access.owner &&
    ThunderSDK.isPermitted("projectGroups", "create") && (
      <Button size="sm" variant="outline" onClick={() => setEditing("new")}>
        <IconFolderPlus aria-hidden /> {t("New folder")}
      </Button>
    )

  const columns: TColumn<TProjectSummary>[] = [
    {
      id: "select",
      header: <SelectAllCheckbox selection={selection} ids={visibleIds} />,
      className: "w-8 pe-0",
      cell: (p) => (
        <SelectCheckbox selection={selection} id={p._id} label={p.name} />
      ),
    },
    {
      id: "name",
      header: t("Project"),
      sortValue: (p) => p.name,
      cell: (p) => (
        <div className="min-w-36">
          <Link
            to={`./${p._id}`}
            onClick={(e) => e.stopPropagation()}
            className="font-medium hover:underline focus-visible:underline focus-visible:outline-none"
          >
            {p.name}
          </Link>
          {/* Where it runs: the slug repeats the name, so the servers take its line. */}
          <div className="flex max-w-64 min-w-0 items-center gap-1 text-xs text-muted-foreground">
            <IconServer2 className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{p.serverNames?.join(", ") || "—"}</span>
            {p.publicPort && (
              <span dir="ltr" className="shrink-0 font-mono">
                :{p.publicPort}
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      id: "kind",
      header: t("Kind"),
      className: "max-sm:hidden",
      sortValue: (p) => p.kind,
      cell: (p) => (
        <span className="text-muted-foreground">
          {p.kind === "app" ? t("App") : t("Service")}
        </span>
      ),
    },
    {
      id: "source",
      header: t("Source"),
      className: "max-md:hidden",
      sortValue: (p) => p.source,
      cell: (p) => (
        <span className="flex max-w-64 items-center gap-1.5 text-muted-foreground">
          <SourceIcon source={p.sourceType} className="size-3.5 shrink-0" />
          <span dir="ltr" className="truncate font-mono text-xs">
            {p.source}
          </span>
        </span>
      ),
    },
    {
      id: "deployment",
      header: t("Last deployment"),
      sortValue: (p) => p.lastDeployment?.createdAt,
      cell: (p) => {
        const last = p.lastDeployment
        if (p.stopped)
          return <StatusBadge state="stopped" label={t("Stopped")} />
        if (!last) return <StatusBadge state="new" label={t("Not deployed")} />
        return (
          <div className="flex min-w-0 items-center gap-2">
            <DeploymentStatus status={last.status} />
            <span className="max-w-72 min-w-0 truncate text-xs text-muted-foreground max-lg:hidden">
              {last.commit?.message ?? shortSha(last.commit?.sha)}
            </span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {ago(last.createdAt)}
            </span>
          </div>
        )
      },
    },
    {
      id: "release",
      header: t("Release"),
      className: "max-lg:hidden",
      align: "end",
      sortValue: (p) => p.release ?? -1,
      cell: (p) => (p.release !== undefined ? `#${p.release}` : "—"),
    },
    {
      id: "move",
      header: <span className="sr-only">{t("Actions")}</span>,
      align: "end",
      className: "w-10",
      sticky: true,
      cell: (p) => (
        <MoveMenu
          ids={[p._id]}
          folders={folders}
          current={folderOf(p)}
          onMoved={refresh}
          onNewFolder={newFolderFor}
        />
      ),
    },
  ]

  const groups: TRowGroup<TProjectSummary>[] = folders.flatMap((f) => {
    const inside = inFolder(f._id)
    if (q && !inside.length) return []
    const ids = inside.map((p) => p._id)
    const failed = inside.filter(
      (p) => p.lastDeployment?.status === "failed"
    ).length
    const building = inside.filter((p) =>
      isLive(p.lastDeployment?.status)
    ).length
    return [
      {
        id: f._id,
        rows: inside,
        selected: !!ids.length && ids.every(selection.has),
        select: (
          <GroupCheckbox
            ids={ids}
            isSelected={selection.has}
            onChange={selectIn}
            label={t("Select everything in {{name}}", { name: f.name })}
          />
        ),
        content: (
          <FolderLabel
            folder={f}
            count={
              inside.length === 1
                ? t("1 project")
                : t("{{count}} projects", { count: inside.length })
            }
            badges={
              <>
                {!!failed && (
                  <StatusBadge
                    state="failed"
                    label={t("{{n}} failed", { n: failed })}
                  />
                )}
                {!!building && (
                  <StatusBadge
                    state="building"
                    label={t("{{n}} building", { n: building })}
                  />
                )}
              </>
            }
          />
        ),
        actions: (
          <FolderMenu
            folder={f}
            ids={(data ?? [])
              .filter((p) => p.group === f._id)
              .map((p) => p._id)}
            onRename={() => setEditing(f)}
            onDeleted={refresh}
            createHref={
              ThunderSDK.isPermitted("projects", "create")
                ? `./new?group=${f._id}`
                : undefined
            }
          />
        ),
      },
    ]
  })

  return (
    <Page className="flex flex-col gap-4 py-5">
      <PageHeader
        title={t("Projects")}
        status={
          !!data?.length && (
            <span className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
              {data.length === 1
                ? t("1 project")
                : t("{{count}} projects", { count: data.length })}
              {!!live && (
                <StatusBadge
                  state="building"
                  label={t("{{n}} building", { n: live })}
                />
              )}
              {!!failed && (
                <StatusBadge
                  state="failed"
                  label={t("{{n}} failed", { n: failed })}
                />
              )}
            </span>
          )
        }
        description={t("Apps and services running on your servers.")}
        actions={
          <>
            {newFolder}
            {create}
          </>
        }
      />

      {!isLoading && !data?.length && !folders.length ? (
        <EmptyState
          icon={IconRocket}
          title={t("Deploy your first project")}
          description={t(
            "From a GitHub repository, any Git repository, a Docker image, or a one-click database."
          )}
          action={create}
        />
      ) : (
        <>
          <Toolbar
            search={search}
            onSearch={setSearch}
            placeholder={t("Filter projects…")}
            actions={
              selection.ids.length > 0 && (
                <MoveMenu
                  ids={selection.ids}
                  folders={folders}
                  current={commonFolder}
                  onMoved={() => {
                    selection.clear()
                    refresh()
                  }}
                  onNewFolder={newFolderFor}
                  trigger={
                    <Button size="sm" variant="outline">
                      <IconFolderSymlink aria-hidden />
                      {t("Move {{n}} to folder", { n: selection.ids.length })}
                    </Button>
                  }
                />
              )
            }
          />
          <div aria-live="polite">
            <DataTable
              label={t("Projects")}
              columns={columns}
              rows={rows}
              groups={groups}
              expandAll={!!q}
              rowId={(p) => p._id}
              isSelected={(p) => selection.has(p._id)}
              loading={isLoading}
              empty={
                q ? t("No projects match the filter.") : t("No projects yet.")
              }
              onRowClick={(p) => navigate(`./${p._id}`)}
            />
          </div>
        </>
      )}

      <FolderDialog
        open={!!editing}
        folder={editing === "new" ? undefined : (editing ?? undefined)}
        onOpenChange={(o) => {
          if (o) return
          setEditing(null)
          setToMove([])
        }}
        onSaved={async (id) => {
          if (toMove.length) {
            const failed = await moveProjects(toMove, id)
            if (failed)
              toast.error(
                t("Failed to move {{count}} of {{total}} project(s).", {
                  count: failed,
                  total: toMove.length,
                })
              )
            selection.clear()
          }
          refresh()
        }}
      />

      <SelectionBar
        selection={selection}
        canDelete={ThunderSDK.isPermitted("projects", "del")}
        remove={(id) => ThunderSDK.projects.del({ params: { id } })}
        onDone={reload}
      />
    </Page>
  )
}
