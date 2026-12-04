import React from "react"
import { useTranslation } from "react-i18next"
import {
  IconArrowDown,
  IconArrowUp,
  IconChevronDown,
  IconChevronRight,
  IconChevronUp,
  IconSelector,
} from "@tabler/icons-react"

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Skeleton } from "@/components/ui/skeleton"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export type TColumn<T> = {
  id: string
  header: React.ReactNode
  cell: (row: T) => React.ReactNode
  /** Makes the column sortable. */
  sortValue?: (row: T) => string | number | undefined
  align?: "start" | "end"
  className?: string
  /** Stays at the end while the table scrolls sideways (row actions). */
  sticky?: boolean
}

/**
 * A collapsible row holding others, e.g. a folder (DESIGN §5, groups and
 * nesting). Groups come before the rows in none, in the order given.
 */
export type TRowGroup<T> = {
  id: string
  rows: T[]
  /** Its cell in the "select" column: a checkbox for everything in it. */
  select?: React.ReactNode
  /** Spans the columns between select and the sticky end: name, count, badges. */
  content: React.ReactNode
  /** Its cell in the sticky end column: the group's own menu. */
  actions?: React.ReactNode
  selected?: boolean
}

// Opaque, so scrolled cells pass under it; it takes the row's hover, open
// menu and selection tint over the card itself.
const stickyEnd =
  "sticky end-0 z-[1] bg-card [tr:hover>&]:bg-[color-mix(in_oklab,var(--muted)_50%,var(--card))] [tr:has([data-popup-open])>&]:bg-[color-mix(in_oklab,var(--muted)_50%,var(--card))] [tr[data-state=selected]>&]:bg-muted"

/** Opens or closes a group or a row's children, in the tree column. */
function Expander({
  open,
  label,
  onToggle,
}: {
  open: boolean
  label: string
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation()
        onToggle()
      }}
      onKeyDown={(e) => e.stopPropagation()}
      className="-ms-1 inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <IconChevronRight
        aria-hidden
        className={cn(
          "icon-flip-rtl size-4 transition-transform duration-150 ease-out motion-reduce:transition-none",
          open && "rotate-90 rtl:-rotate-90"
        )}
      />
    </button>
  )
}

/**
 * The default list (DESIGN §5): real table markup, 36 px rows,
 * client sorting, loading and empty states. Rows open with `onRowClick` (and
 * Enter when focused). Selection and row menus go in `columns`.
 *
 * Groups (folders) are collapsible rows above the rest, closed at first;
 * `subRows` nests a row's children under it (a machine's partitions), open at
 * first. Both indent in the `treeColumn` and keep the table's sorting.
 */
export function DataTable<T>({
  label,
  columns,
  rows,
  rowId,
  loading,
  empty,
  onRowClick,
  isSelected,
  limit,
  className,
  groups,
  subRows,
  treeColumn = "name",
  expandAll,
}: {
  /** Accessible name of the table. */
  label: string
  columns: TColumn<T>[]
  rows?: T[] | null
  rowId: (row: T) => string
  loading?: boolean
  empty?: React.ReactNode
  onRowClick?: (row: T) => void
  /** Highlights selected rows (selection itself is a column). */
  isSelected?: (row: T) => boolean
  /** Shows the first rows (after sorting) with a "Show more" toggle for the rest. */
  limit?: number
  className?: string
  groups?: TRowGroup<T>[]
  /** A row's children, shown under it when it's open. */
  subRows?: (row: T) => T[] | undefined
  /** The column that indents and holds the expand buttons. */
  treeColumn?: string
  /** Every group and row open, e.g. while a filter is on. */
  expandAll?: boolean
}) {
  const { t } = useTranslation()
  const [sort, setSort] = React.useState<{ id: string; desc: boolean }>()
  const [expanded, setExpanded] = React.useState(false)
  // Groups start closed and rows with children open: these are the flipped ones.
  const [flipped, setFlipped] = React.useState<Set<string>>(new Set())
  const flip = (key: string) =>
    setFlipped((s) => {
      const next = new Set(s)
      if (!next.delete(key)) next.add(key)
      return next
    })
  const isOpen = (key: string, byDefault: boolean) =>
    expandAll || flipped.has(key) !== byDefault

  const sortRows = React.useCallback(
    (list: T[]) => {
      const col = columns.find((c) => c.id === sort?.id)
      if (!col?.sortValue) return list
      const key = col.sortValue
      return [...list].sort((a, b) => {
        const x = key(a) ?? ""
        const y = key(b) ?? ""
        const c =
          typeof x === "number" && typeof y === "number"
            ? x - y
            : String(x).localeCompare(String(y), undefined, { numeric: true })
        return sort!.desc ? -c : c
      })
    },
    [columns, sort]
  )
  const sorted = React.useMemo(
    () => (rows ? sortRows(rows) : rows),
    [rows, sortRows]
  )
  // Every row's tree cell keeps room for the button, so names line up.
  const tree =
    !!groups?.length || (!!subRows && !!rows?.some((r) => subRows(r)?.length))
  const hasSelect = columns[0]?.id === "select"
  const endSticky = !!columns.at(-1)?.sticky

  const hidden = limit && sorted ? Math.max(0, sorted.length - limit) : 0
  const shown = hidden && !expanded ? sorted!.slice(0, limit) : sorted

  function renderRow(row: T, depth: number): React.ReactNode {
    const id = rowId(row)
    const children = subRows?.(row) ?? []
    const open = !!children.length && isOpen(`r:${id}`, true)
    return (
      <React.Fragment key={id}>
        <TableRow
          tabIndex={onRowClick ? 0 : undefined}
          data-state={isSelected?.(row) ? "selected" : undefined}
          onClick={
            onRowClick &&
            ((e) => {
              // A menu opened from a cell is portalled out of the row,
              // but React still bubbles its clicks here.
              if (e.currentTarget.contains(e.target as Node)) onRowClick(row)
            })
          }
          onKeyDown={
            onRowClick &&
            ((e) => {
              if (e.key === "Enter" && e.target === e.currentTarget)
                onRowClick(row)
            })
          }
          className={cn(
            onRowClick &&
              "cursor-pointer focus-visible:bg-muted focus-visible:outline-none"
          )}
        >
          {columns.map((col) => (
            <TableCell
              key={col.id}
              className={cn(
                "h-9 px-3 py-1.5",
                col.align === "end" && "text-end tabular-nums",
                col.sticky && stickyEnd,
                col.className
              )}
            >
              {tree && col.id === treeColumn ? (
                <div
                  className="flex min-w-0 items-center gap-1"
                  style={{ paddingInlineStart: depth * 20 }}
                >
                  {children.length ? (
                    <Expander
                      open={open}
                      label={open ? t("Collapse") : t("Expand")}
                      onToggle={() => flip(`r:${id}`)}
                    />
                  ) : (
                    <span className="-ms-1 size-6 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">{col.cell(row)}</div>
                </div>
              ) : (
                col.cell(row)
              )}
            </TableCell>
          ))}
        </TableRow>
        {open && sortRows(children).map((child) => renderRow(child, depth + 1))}
      </React.Fragment>
    )
  }

  const toggle = (id: string) =>
    setSort((s) =>
      s?.id !== id
        ? { id, desc: false }
        : s.desc
          ? undefined
          : { id, desc: true }
    )

  return (
    // Clipped, so the header's square background stays inside the corners.
    // The table scrolls sideways inside it, so the header can't stick.
    <div
      className={cn(
        "min-w-0 overflow-hidden rounded-[10px] border bg-card",
        className
      )}
    >
      <Table aria-label={label} className="text-[13px]">
        <TableHeader className="bg-card">
          <TableRow className="hover:bg-transparent">
            {columns.map((col) => {
              const active = sort?.id === col.id
              return (
                <TableHead
                  key={col.id}
                  aria-sort={
                    active
                      ? sort.desc
                        ? "descending"
                        : "ascending"
                      : undefined
                  }
                  className={cn(
                    "h-9 px-3 text-xs font-medium text-muted-foreground",
                    col.align === "end" && "text-end",
                    col.sticky && "sticky end-0 z-[1] bg-card",
                    col.className
                  )}
                >
                  {col.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggle(col.id)}
                      className="-mx-1 inline-flex items-center gap-1 rounded px-1 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {col.header}
                      {active ? (
                        sort.desc ? (
                          <IconArrowDown aria-hidden className="size-3" />
                        ) : (
                          <IconArrowUp aria-hidden className="size-3" />
                        )
                      ) : (
                        <IconSelector
                          aria-hidden
                          className="size-3 opacity-50"
                        />
                      )}
                    </button>
                  ) : (
                    col.header
                  )}
                </TableHead>
              )
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading && !rows ? (
            Array.from({ length: 3 }, (_, i) => (
              <TableRow key={i} className="hover:bg-transparent">
                {columns.map((col) => (
                  <TableCell key={col.id} className="h-9 px-3">
                    <Skeleton className="h-3.5 w-2/3" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : !sorted?.length && !groups?.length ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={columns.length}
                className="h-24 px-3 text-center text-muted-foreground"
              >
                {empty ?? t("Nothing here yet.")}
              </TableCell>
            </TableRow>
          ) : (
            <>
              {groups?.map((group) => {
                const open = isOpen(`g:${group.id}`, false)
                const span =
                  columns.length - (hasSelect ? 1 : 0) - (endSticky ? 1 : 0)
                return (
                  <React.Fragment key={`g:${group.id}`}>
                    <TableRow
                      data-state={group.selected ? "selected" : undefined}
                      className="cursor-pointer"
                      onClick={(e) => {
                        if (e.currentTarget.contains(e.target as Node))
                          flip(`g:${group.id}`)
                      }}
                    >
                      {hasSelect && (
                        <TableCell
                          className={cn(
                            "h-9 px-3 py-1.5",
                            columns[0].className
                          )}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {group.select}
                        </TableCell>
                      )}
                      <TableCell colSpan={span} className="h-9 px-3 py-1.5">
                        <div className="flex min-w-0 items-center gap-1">
                          {group.rows.length ? (
                            <Expander
                              open={open}
                              label={open ? t("Collapse") : t("Expand")}
                              onToggle={() => flip(`g:${group.id}`)}
                            />
                          ) : (
                            <span className="-ms-1 size-6 shrink-0" />
                          )}
                          {group.content}
                        </div>
                      </TableCell>
                      {endSticky && (
                        <TableCell
                          className={cn(
                            "h-9 px-3 py-1.5 text-end",
                            stickyEnd,
                            columns.at(-1)!.className
                          )}
                        >
                          {group.actions}
                        </TableCell>
                      )}
                    </TableRow>
                    {open &&
                      sortRows(group.rows).map((row) => renderRow(row, 1))}
                  </React.Fragment>
                )
              })}
              {shown!.map((row) => renderRow(row, 0))}
            </>
          )}
        </TableBody>
      </Table>
      {hidden > 0 && (
        <div className="border-t px-3 py-1.5">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs text-muted-foreground"
            aria-expanded={expanded}
            onClick={() => setExpanded((e) => !e)}
          >
            {expanded ? (
              <IconChevronUp aria-hidden />
            ) : (
              <IconChevronDown aria-hidden />
            )}
            {expanded ? t("Show less") : t("Show {{n}} more", { n: hidden })}
          </Button>
        </div>
      )}
    </div>
  )
}
