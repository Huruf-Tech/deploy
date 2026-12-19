import * as React from "react"
import { Link } from "react-router"
import { ThunderSDK } from "thunder-sdk"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import {
  IconActivityHeartbeat,
  IconAppWindow,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"

import { Page } from "@/components/page"
import { getLocalPath } from "@/core/lib/utils"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { PageHeader } from "@/components/console/page-header"
import { DataTable, type TColumn } from "@/components/console/data-table"
import { EmptyState } from "@/components/console/empty-state"
import { Panel } from "@/components/console/panel"
import { Stat, StatStrip } from "@/components/console/stat"
import { StatusBadge } from "@/components/console/status"
import { UptimeBars } from "@/components/console/uptime-bars"
import { CopyButton } from "@/components/ui/copy-button"
import { useCached } from "@/hooks/use-cached"
import { usePolling } from "@/hooks/use-polling"
import { queries } from "@/lib/queries"
import { ago } from "@/lib/format"
import { errorMessage } from "@/lib/utils"
import { SHOWS, WidgetDialog } from "./WidgetDialog"

type TProject = Awaited<
  ReturnType<typeof ThunderSDK.uptime.list>
>["projects"][number]
type TWidget = Awaited<ReturnType<typeof ThunderSDK.statusWidgets.list>>[number]

const percent = (value: number | null) =>
  value === null ? "—" : `${value >= 99.995 ? 100 : value.toFixed(2)}%`

const CAUSE = {
  replicas: "No replica passes its health check",
  offline: "Its servers are offline",
  public: "Its address doesn't answer",
} as const

/**
 * Monitoring → Uptime (PLAN §39.5): every project's health, uptime and last
 * 90 days, and its public status widgets. The plan's Alerts.
 */
export default function Uptime() {
  const { t } = useTranslation()
  const { data, error, reload } = useCached(queries.uptime())
  const widgets = useCached(queries.statusWidgets())
  usePolling(reload, 60_000)
  const [making, setMaking] = React.useState<{ project?: string } | null>(null)
  const [removing, setRemoving] = React.useState<TWidget | null>(null)
  const canWidget = ThunderSDK.isPermitted("statusWidgets", "create")

  const projects = data?.projects
  const down = projects?.filter((p) => p.status === "down") ?? []
  const running = projects?.filter((p) => p.status !== "stopped") ?? []
  const month = running
    .map((p) => p.uptime.month)
    .filter((v): v is number => v !== null)
  const average = month.length
    ? month.reduce((sum, v) => sum + v, 0) / month.length
    : null

  const columns: TColumn<TProject>[] = [
    {
      id: "name",
      header: t("Project"),
      sortValue: (p) => p.name,
      cell: (p) => (
        <div className="min-w-0">
          <Link
            to={getLocalPath(`applications/projects/${p._id}`)}
            className="font-medium hover:underline"
          >
            {p.name}
          </Link>
          {p.down && (
            <div
              className="max-w-80 truncate text-xs text-muted-foreground"
              title={p.down.detail}
            >
              {t(CAUSE[p.down.cause])} · {ago(p.down.since)}
            </div>
          )}
        </div>
      ),
    },
    {
      id: "status",
      header: t("Status"),
      sortValue: (p) => ({ down: 0, up: 1, stopped: 2 })[p.status],
      cell: (p) =>
        p.status === "down" ? (
          <StatusBadge tone="danger" label={t("Down")} />
        ) : p.status === "stopped" ? (
          <StatusBadge tone="neutral" label={t("Stopped")} />
        ) : (
          <StatusBadge tone="success" label={t("Up")} />
        ),
    },
    {
      id: "days",
      header: t("Last 90 days"),
      className: "w-[30%] min-w-48",
      cell: (p) => <UptimeBars days={p.days} />,
    },
    {
      id: "day",
      header: t("24 h"),
      align: "end",
      sortValue: (p) => p.uptime.day ?? 101,
      cell: (p) => <span className="tabular-nums">{percent(p.uptime.day)}</span>,
    },
    {
      id: "month",
      header: t("30 days"),
      align: "end",
      sortValue: (p) => p.uptime.month ?? 101,
      cell: (p) => (
        <span className="tabular-nums">{percent(p.uptime.month)}</span>
      ),
    },
    {
      id: "quarter",
      header: t("90 days"),
      align: "end",
      sortValue: (p) => p.uptime.quarter ?? 101,
      cell: (p) => (
        <span className="tabular-nums">{percent(p.uptime.quarter)}</span>
      ),
    },
    {
      id: "response",
      header: t("Response"),
      align: "end",
      sortValue: (p) => p.responseMs ?? Infinity,
      cell: (p) =>
        p.responseMs === undefined ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <span className="tabular-nums" title={p.checkedUrl}>
            {Math.round(p.responseMs)} ms
          </span>
        ),
    },
    ...(canWidget
      ? [
          {
            id: "actions",
            header: <span className="sr-only">{t("Actions")}</span>,
            align: "end" as const,
            cell: (p: TProject) => (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("Status widget for {{name}}", { name: p.name })}
                onClick={() => setMaking({ project: p._id })}
              >
                <IconAppWindow />
              </Button>
            ),
          },
        ]
      : []),
  ]

  const widgetColumns: TColumn<TWidget>[] = [
    {
      id: "project",
      header: t("Project"),
      sortValue: (w) => w.projectName,
      cell: (w) => (
        <div className="min-w-0">
          <div className="font-medium">{w.title || w.projectName}</div>
          <div className="text-xs text-muted-foreground">
            {w.shows
              .map((s) => t(SHOWS.find((x) => x.key === s)?.label ?? s))
              .join(" · ")}
          </div>
        </div>
      ),
    },
    {
      id: "link",
      header: t("Link"),
      cell: (w) => (
        <div className="flex flex-col gap-0.5">
          {[w.url, w.json].map((url) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noreferrer"
              dir="ltr"
              className="block max-w-72 truncate font-mono text-xs hover:underline"
            >
              {url}
            </a>
          ))}
        </div>
      ),
    },
    {
      id: "actions",
      header: <span className="sr-only">{t("Actions")}</span>,
      align: "end",
      className: "whitespace-nowrap",
      cell: (w) => (
        <>
          <CopyButton value={w.embed} />
          {canWidget && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("Remove the widget for {{name}}", {
                name: w.projectName,
              })}
              onClick={() => setRemoving(w)}
            >
              <IconTrash />
            </Button>
          )}
        </>
      ),
    },
  ]

  if (error) {
    const plan = /plan/i.test(errorMessage(error) ?? "")
    return (
      <Page className="flex flex-col gap-4 py-5">
        <PageHeader title={t("Uptime")} />
        <EmptyState
          icon={IconActivityHeartbeat}
          title={
            plan
              ? t("Your plan doesn't include uptime monitoring")
              : t("Could not load uptime")
          }
          description={
            plan
              ? t(
                  "Uptime, health checks and status widgets come with alerts. Upgrade the workspace's plan on the Billing page to use them."
                )
              : errorMessage(error)
          }
        />
      </Page>
    )
  }

  return (
    <Page className="flex flex-col gap-4 py-5">
      <PageHeader
        title={t("Uptime")}
        status={
          projects &&
          (down.length ? (
            <StatusBadge
              tone="danger"
              label={t("{{count}} down", { count: down.length })}
            />
          ) : (
            <StatusBadge tone="success" label={t("All up")} />
          ))
        }
        description={t(
          "Each project's servers check its replicas every 15 seconds, and its domain is checked every minute."
        )}
        actions={
          canWidget &&
          !!projects?.length && (
            <Button size="sm" onClick={() => setMaking({})}>
              <IconPlus aria-hidden /> {t("Status widget")}
            </Button>
          )
        }
      />

      <StatStrip className="lg:grid-cols-3">
        <Stat label={t("Projects up")} value={projects ? `${running.length - down.length} / ${running.length}` : "—"} />
        <Stat label={t("Down now")} value={projects ? down.length : "—"} />
        <Stat label={t("Average uptime, 30 days")} value={percent(average)} />
      </StatStrip>

      <DataTable
        label={t("Uptime")}
        rows={projects}
        columns={columns}
        rowId={(p) => p._id}
        empty={
          <EmptyState
            icon={IconActivityHeartbeat}
            title={t("No projects yet")}
            description={t("Projects show here once they're deployed.")}
          />
        }
      />

      <Panel
        title={t("Status widgets")}
        description={t(
          "Public pages to embed on a site; each shows only what it was made to show."
        )}
      >
        <DataTable
          label={t("Status widgets")}
          rows={widgets.data}
          columns={widgetColumns}
          rowId={(w) => w._id}
          empty={
            <EmptyState
              icon={IconAppWindow}
              title={t("No widgets yet")}
              description={t(
                "Make one to show a project's uptime on its own site or status page."
              )}
            />
          }
        />
      </Panel>

      {making && projects && (
        <WidgetDialog
          projects={projects}
          project={making.project}
          onClose={() => setMaking(null)}
          onSaved={widgets.reload}
        />
      )}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("Remove this widget?")}
        description={t(
          "Its link stops working within a minute, on every site that embeds it."
        )}
        confirmLabel={t("Remove")}
        onConfirm={async () => {
          try {
            await ThunderSDK.statusWidgets.del({
              params: { id: removing!._id },
            })
            widgets.reload()
            setRemoving(null)
          } catch (e) {
            toast.error(errorMessage(e) ?? t("Could not remove it"))
          }
        }}
      />
    </Page>
  )
}
