import * as React from "react"
import { Link } from "react-router"
import { ThunderSDK } from "thunder-sdk"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { DataTable, type TColumn } from "@/components/console/data-table"
import { KeyValue } from "@/components/console/key-value"
import { StatusBadge } from "@/components/console/status"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { useCached } from "@/hooks/use-cached"
import { ago, dateTime } from "@/lib/format"
import { queries } from "@/lib/queries"
import { cn, errorMessage } from "@/lib/utils"
import { roleLabel } from "@/pages/members/labels"
import {
  actionLabel,
  outcomeOf,
  targetKindLabel,
  targetPath,
  viaLabel,
  type TAuditEntry,
} from "./labels"

export type TAuditFilters = Omit<
  NonNullable<Parameters<typeof ThunderSDK.auditEvents.list>[0]>["query"],
  "cursor" | "limit"
>

const PAGE = 50

/**
 * The audit log as a table (PLAN §35.9), filtered: the Audit log page and
 * every history (a project's, a server's, a connection's). The first page is
 * cached like any read; Load more follows the server's cursor.
 */
export function AuditTable({
  filters,
  label,
  empty,
  compact,
  bare,
  admin,
}: {
  filters: TAuditFilters
  label: string
  empty?: string
  /** Leaves out the IP, for narrow panels. */
  compact?: boolean
  /** Inside a panel: no border of its own. */
  bare?: boolean
  /** Admin → Audit log: the platform's staff entries (PLAN §35.7). */
  admin?: boolean
}) {
  const { t } = useTranslation()
  const { data } = useCached(
    (admin ? queries.auditAdmin : queries.auditEvents)({
      ...filters,
      limit: PAGE,
    })
  )
  const key = JSON.stringify(filters)
  const [more, setMore] = React.useState<{
    key: string
    rows: TAuditEntry[]
    next?: string
  }>()
  const extra = more?.key === key ? more : undefined
  const rows = data && [...data.results, ...(extra?.rows ?? [])]
  const next = extra ? extra.next : data?.next
  const [loading, setLoading] = React.useState(false)
  const [open, setOpen] = React.useState<TAuditEntry | null>(null)

  const loadMore = async () => {
    setLoading(true)
    try {
      const query = { ...filters, limit: PAGE, cursor: next }
      const page = admin
        ? await ThunderSDK.auditAdmin.list({ query })
        : await ThunderSDK.auditEvents.list({ query })
      setMore({
        key,
        rows: [...(extra?.rows ?? []), ...page.results],
        next: page.next,
      })
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not load more"))
    } finally {
      setLoading(false)
    }
  }

  const columns: TColumn<TAuditEntry>[] = [
    {
      id: "time",
      header: t("Time"),
      className: "whitespace-nowrap tabular-nums",
      cell: (e) => <span title={dateTime(e.at)}>{ago(e.at)}</span>,
    },
    {
      id: "person",
      header: t("Person"),
      cell: (e) => <Person entry={e} />,
    },
    {
      id: "action",
      header: t("Action"),
      cell: (e) => (
        <span className="flex items-center gap-1.5">
          {actionLabel(t, e.action)}
          {(e.count ?? 1) > 1 && (
            <span className="text-xs text-muted-foreground tabular-nums">
              {t("×{{n}}", { n: e.count })}
            </span>
          )}
        </span>
      ),
    },
    {
      id: "target",
      header: t("Target"),
      cell: (e) => <Target target={e.target} />,
    },
    {
      id: "via",
      header: t("Way in"),
      className: "whitespace-nowrap",
      cell: (e) => viaLabel(t, e.via),
    },
    {
      id: "outcome",
      header: t("Outcome"),
      cell: (e) => {
        const o = outcomeOf(e.status)
        return <StatusBadge tone={o.tone} label={t(o.label)} />
      },
    },
    ...(compact
      ? []
      : [
          {
            id: "ip",
            header: t("IP"),
            className: "font-mono text-xs whitespace-nowrap",
            cell: (e: TAuditEntry) => <span dir="ltr">{e.ip ?? "—"}</span>,
          },
        ]),
  ]

  return (
    <div className={cn("flex flex-col gap-3", bare && "pb-3")}>
      <div className="overflow-x-auto">
        <DataTable
          className={bare ? "rounded-none border-0" : undefined}
          label={label}
          columns={columns}
          rows={rows}
          rowId={(e) => e._id}
          loading={!rows}
          empty={empty ?? t("Nothing recorded yet.")}
          onRowClick={setOpen}
        />
      </div>
      {next && (
        <Button
          size="sm"
          variant="outline"
          className="self-center"
          disabled={loading}
          onClick={loadMore}
        >
          {t("Load more")}
        </Button>
      )}
      <EntrySheet entry={open} onOpenChange={(o) => !o && setOpen(null)} />
    </div>
  )
}

function Person({ entry }: { entry: TAuditEntry }) {
  const { t } = useTranslation()
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <div className="min-w-0">
        <div className="truncate font-medium">
          {entry.userDeleted
            ? t("Deleted user")
            : (entry.userName ?? entry.userEmail)}
        </div>
        {entry.userName && entry.userEmail && (
          <div
            dir="ltr"
            className="truncate text-xs text-muted-foreground"
            title={entry.userEmail}
          >
            {entry.userEmail}
          </div>
        )}
      </div>
      {entry.role && (
        <StatusBadge tone="neutral" label={roleLabel(t, entry.role)} />
      )}
    </div>
  )
}

function Target({ target }: { target: TAuditEntry["target"] }) {
  const { t } = useTranslation()
  if (!target) return <span className="text-muted-foreground">—</span>
  const path = targetPath(target)
  const name = target.name ?? target.id?.slice(-6)
  return (
    <span className="flex min-w-0 flex-col">
      {path ? (
        <Link
          to={path}
          onClick={(e) => e.stopPropagation()}
          className="truncate text-brand-text underline-offset-4 hover:underline"
        >
          {name}
        </Link>
      ) : (
        <span className="truncate">{name ?? "—"}</span>
      )}
      <span className="text-xs text-muted-foreground">
        {targetKindLabel(t, target.kind)}
      </span>
    </span>
  )
}

/** A row's details: what the table leaves out (PLAN §35.9). */
function EntrySheet({
  entry,
  onOpenChange,
}: {
  entry: TAuditEntry | null
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const e = entry
  const outcome = e && outcomeOf(e.status)
  return (
    <Sheet open={!!e} onOpenChange={onOpenChange}>
      <SheetContent className="flex flex-col data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        {e && outcome && (
          <>
            <SheetHeader>
              <SheetTitle>{actionLabel(t, e.action)}</SheetTitle>
              <SheetDescription>{dateTime(e.at)}</SheetDescription>
            </SheetHeader>
            <div className="overflow-y-auto px-4 pb-4">
              <KeyValue
                items={[
                  { label: t("Person"), value: <Person entry={e} /> },
                  ...(e.impersonatedBy
                    ? [
                        {
                          label: t("Impersonated by"),
                          value: e.impersonatedBy,
                          copy: e.impersonatedBy,
                        },
                      ]
                    : []),
                  { label: t("Way in"), value: viaLabel(t, e.via) },
                  { label: t("Action"), value: e.action, copy: e.action },
                  { label: t("Target"), value: <Target target={e.target} /> },
                  {
                    label: t("Outcome"),
                    value: (
                      <span className="flex items-center gap-1.5">
                        <StatusBadge
                          tone={outcome.tone}
                          label={t(outcome.label)}
                        />
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {[e.status, e.code].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                    ),
                  },
                  ...((e.count ?? 1) > 1
                    ? [
                        {
                          label: t("Times"),
                          value: t("{{count}} times, the last {{time}}", {
                            count: e.count,
                            time: dateTime(e.lastAt),
                          }),
                        },
                      ]
                    : []),
                  ...(e.fields?.length
                    ? [
                        {
                          label: t("Fields sent"),
                          value: (
                            <span dir="ltr" className="font-mono text-xs">
                              {e.fields.join(", ")}
                            </span>
                          ),
                        },
                      ]
                    : []),
                  ...(e.detail
                    ? [{ label: t("Detail"), value: e.detail }]
                    : []),
                  ...(e.ip
                    ? [{ label: t("IP"), value: e.ip, copy: e.ip }]
                    : []),
                  ...(e.userAgent
                    ? [
                        {
                          label: t("Browser or client"),
                          value: (
                            <span dir="ltr" className="text-xs break-all">
                              {e.userAgent}
                            </span>
                          ),
                        },
                      ]
                    : []),
                ]}
              />
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
