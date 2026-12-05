import * as React from "react"
import { useSearchParams } from "react-router"
import { useTranslation } from "react-i18next"
import { IconDownload, IconX } from "@tabler/icons-react"
import { ThunderSDK } from "thunder-sdk"
import { toast } from "sonner"

import { Page } from "@/components/page"
import { PageHeader } from "@/components/console/page-header"
import { Toolbar } from "@/components/console/toolbar"
import { Button } from "@/components/ui/button"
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useAccess } from "@/hooks/use-access"
import { useCached } from "@/hooks/use-cached"
import { queries } from "@/lib/queries"
import { errorMessage } from "@/lib/utils"
import { AuditTable, type TAuditFilters } from "./AuditTable"
import { ACTIONS, ADMIN_AREAS, AREAS, VIAS } from "./labels"

const ANY = "any"
const RANGES = ["24h", "7d", "30d"] as const
type TRange = (typeof RANGES)[number]

/** A filter as a select: "any" clears it. */
function Choice({
  label,
  value,
  onChange,
  items,
  children,
}: {
  label: string
  value?: string | null
  onChange: (value: string | undefined) => void
  items: { value: string; label: string }[]
  children?: React.ReactNode
}) {
  return (
    <Select
      items={items}
      value={value ?? ANY}
      onValueChange={(v) => onChange(!v || v === ANY ? undefined : String(v))}
    >
      <SelectTrigger
        size="sm"
        aria-label={label}
        className="data-[size=sm]:h-7 data-[size=sm]:rounded-md"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {children ??
          items.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  )
}

/** Day boundaries of a `YYYY-MM-DD` input, in the viewer's time zone. */
const startOf = (day: string | null, plus = 0) => {
  if (!day) return undefined
  const d = new Date(`${day}T00:00:00`)
  if (Number.isNaN(d.getTime())) return undefined
  d.setDate(d.getDate() + plus)
  return d
}

/**
 * Monitoring → Audit log (PLAN §35.9): who did what, from where and through
 * what. Filters live in the URL, so links from elsewhere land filtered.
 */
export default function AuditLog({ admin }: { admin?: boolean }) {
  const { t } = useTranslation()
  const { owner: workspaceOwner } = useAccess()
  // Admin → Audit log: the platform's staff entries, nothing of a workspace.
  const owner = workspaceOwner && !admin
  const areas = admin ? ADMIN_AREAS : AREAS
  const [params, setParams] = useSearchParams()
  const get = (k: string) => params.get(k) ?? undefined
  const set = (patch: Record<string, string | undefined>) =>
    setParams(
      (p) => {
        const out = new URLSearchParams(p)
        for (const [k, v] of Object.entries(patch)) {
          if (v) out.set(k, v)
          else out.delete(k)
        }
        return out
      },
      { replace: true }
    )

  const account = !admin && get("view") === "account"
  const range = get("range")
  const me = useCached(queries.me()).data
  const members = useCached(
    owner && !account ? queries.accessMembers() : queries.idle()
  ).data

  const filters: TAuditFilters = {
    ...(account ? { account: "true" as const } : {}),
    ...(get("user") && (admin || !account) ? { user: get("user") } : {}),
    ...(get("ref") ? { ref: get("ref") } : {}),
    ...(get("action")
      ? { action: get("action") }
      : get("area")
        ? { area: get("area") }
        : {}),
    ...(get("via") ? { via: get("via") as TAuditFilters["via"] } : {}),
    ...(get("outcome")
      ? { outcome: get("outcome") as TAuditFilters["outcome"] }
      : {}),
    ...(RANGES.includes(range as TRange)
      ? { within: range as TRange }
      : range === "custom"
        ? {
            since: startOf(params.get("since")),
            until: startOf(params.get("until"), 1),
          }
        : {}),
  }

  const people = [
    { value: ANY, label: t("Everyone") },
    ...(me?._id ? [{ value: String(me._id), label: t("You") }] : []),
    ...(Array.isArray(members) ? members : []).map((m) => ({
      value: m.user,
      label: m.name || m.email,
    })),
  ]
  const actions = [
    { value: ANY, label: t("Any action") },
    ...Object.entries(areas).flatMap(([area, name]) => [
      { value: `area:${area}`, label: t("All of {{area}}", { area: t(name) }) },
      ...Object.keys(ACTIONS)
        .filter((a) => a.startsWith(`${area}.`))
        .map((a) => ({ value: `action:${a}`, label: t(ACTIONS[a]) })),
    ]),
  ]
  const [exporting, setExporting] = React.useState(false)
  /** The filtered entries as CSV (24e): at most 31 days, the last 31 without a time filter. */
  const exportCsv = async () => {
    setExporting(true)
    try {
      const axiosConfig = { responseType: "text" as const }
      const { account: _, ...staff } = filters
      const csv = admin
        ? await ThunderSDK.auditAdmin.exportCsv({ query: staff, axiosConfig })
        : await ThunderSDK.auditEvents.exportCsv({
            query: filters,
            axiosConfig,
          })
      const url = URL.createObjectURL(
        new Blob([String(csv)], { type: "text/csv" })
      )
      const a = document.createElement("a")
      a.href = url
      a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not export the audit log"))
    } finally {
      setExporting(false)
    }
  }

  const actionValue = get("action")
    ? `action:${get("action")}`
    : get("area")
      ? `area:${get("area")}`
      : undefined

  return (
    <Page className="flex flex-col gap-4 py-5">
      <PageHeader
        title={t("Audit log")}
        actions={
          <Button
            size="sm"
            variant="outline"
            disabled={exporting}
            onClick={exportCsv}
            title={t(
              "The entries the filters show, at most 31 days at a time (the last 31 days without a time filter)."
            )}
          >
            <IconDownload aria-hidden /> {t("Export CSV")}
          </Button>
        }
        description={
          admin
            ? t(
                "What platform admins changed: plans, billing and rentals, settings, users and roles. Customers never see these."
              )
            : owner
              ? t(
                  "Who did what, from where and through what. You see everyone's activity in this workspace."
                )
              : t(
                  "What you did, from where and through what. The workspace's owner sees everyone's."
                )
        }
      />
      <Toolbar>
        {!admin && (
          <ToggleGroup
            value={account ? "account" : "workspace"}
            onValueChange={(v) =>
              v &&
              set({
                view: v === "account" ? "account" : undefined,
                user: undefined,
              })
            }
            aria-label={t("Whose entries")}
          >
            <ToggleGroupItem value="workspace" className="h-7 px-2.5 text-xs">
              {t("Workspace")}
            </ToggleGroupItem>
            <ToggleGroupItem value="account" className="h-7 px-2.5 text-xs">
              {t("Your account")}
            </ToggleGroupItem>
          </ToggleGroup>
        )}
        {owner && !account && (
          <Choice
            label={t("Person")}
            value={get("user")}
            onChange={(v) => set({ user: v })}
            items={people}
          />
        )}
        <Choice
          label={t("Action")}
          value={actionValue}
          onChange={(v) =>
            set({
              area: v?.startsWith("area:") ? v.slice(5) : undefined,
              action: v?.startsWith("action:") ? v.slice(7) : undefined,
            })
          }
          items={actions}
        >
          <SelectItem value={ANY}>{t("Any action")}</SelectItem>
          {Object.entries(areas).map(([area, name]) => (
            <SelectGroup key={area}>
              <SelectLabel>{t(name)}</SelectLabel>
              <SelectItem value={`area:${area}`}>
                {t("All of {{area}}", { area: t(name) })}
              </SelectItem>
              {Object.keys(ACTIONS)
                .filter((a) => a.startsWith(`${area}.`))
                .map((a) => (
                  <SelectItem key={a} value={`action:${a}`}>
                    {t(ACTIONS[a])}
                  </SelectItem>
                ))}
            </SelectGroup>
          ))}
        </Choice>
        <Choice
          label={t("Way in")}
          value={get("via")}
          onChange={(v) => set({ via: v })}
          items={[
            { value: ANY, label: t("Any way in") },
            ...VIAS.map(([v, l]) => ({ value: v, label: t(l) })),
          ]}
        />
        <Choice
          label={t("Outcome")}
          value={get("outcome")}
          onChange={(v) => set({ outcome: v })}
          items={[
            { value: ANY, label: t("Any outcome") },
            { value: "done", label: t("Done") },
            { value: "refused", label: t("Refused") },
            { value: "failed", label: t("Failed") },
          ]}
        />
        <Choice
          label={t("Time")}
          value={range}
          onChange={(v) => set({ range: v })}
          items={[
            { value: ANY, label: t("Any time") },
            { value: "24h", label: t("Last 24 hours") },
            { value: "7d", label: t("Last 7 days") },
            { value: "30d", label: t("Last 30 days") },
            { value: "custom", label: t("Custom range") },
          ]}
        />
        {range === "custom" && (
          <span className="flex items-center gap-1.5">
            <Input
              type="date"
              aria-label={t("From")}
              value={params.get("since") ?? ""}
              onChange={(e) => set({ since: e.target.value })}
              className="h-7 w-auto text-xs"
            />
            <span aria-hidden>–</span>
            <Input
              type="date"
              aria-label={t("To")}
              value={params.get("until") ?? ""}
              onChange={(e) => set({ until: e.target.value })}
              className="h-7 w-auto text-xs"
            />
          </span>
        )}
        {get("ref") && (
          <Button
            size="sm"
            variant="outline"
            className="h-7"
            onClick={() => set({ ref: undefined })}
          >
            {t("One item's history")} <IconX aria-hidden />
          </Button>
        )}
      </Toolbar>
      <AuditTable filters={filters} label={t("Audit log")} admin={admin} />
    </Page>
  )
}
