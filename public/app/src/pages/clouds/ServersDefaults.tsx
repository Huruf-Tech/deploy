import * as React from "react"
import { withStepUp } from "@/lib/step-up"
import { ThunderSDK } from "thunder-sdk"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { Panel } from "@/components/console/panel"
import { Button } from "@/components/ui/button"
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
import { Textarea } from "@/components/ui/textarea"
import { useCached } from "@/hooks/use-cached"
import { queries } from "@/lib/queries"
import { errorMessage } from "@/lib/utils"
import { sizeLabel } from "./labels"

type TDetail = Awaited<ReturnType<typeof ThunderSDK.clouds.get>>
type TDefaults = TDetail["features"]["servers"]["defaults"]

const NONE = "__none"
const list = (text: string) =>
  text
    .split(/[\s,]+/)
    .map((x) => x.trim())
    .filter(Boolean)
const tagsText = (tags: Record<string, string>) =>
  Object.entries(tags)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n")
const tagsOf = (text: string) =>
  Object.fromEntries(
    text
      .split("\n")
      .map((line) => line.split("="))
      .filter(([k]) => k?.trim())
      .map(([k, ...v]) => [k.trim(), v.join("=").trim()])
  )

/**
 * The Servers feature on this connection (PLAN §33.5): on or off, and what
 * Add server → Cloud starts from. Kept apart from the sign-in above it.
 */
export function ServersDefaults({
  connection,
  onSaved,
}: {
  connection: TDetail
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const saved = connection.features.servers
  const [draft, setDraft] = React.useState<TDefaults>(saved.defaults)
  const [tags, setTags] = React.useState(tagsText(saved.defaults.tags))
  const [regionsText, setRegionsText] = React.useState(
    (saved.defaults.allowedRegions ?? []).join(", ")
  )
  const [typesText, setTypesText] = React.useState(
    (saved.defaults.allowedTypes ?? []).join(", ")
  )
  const [busy, setBusy] = React.useState(false)
  const verified = !!connection.verifiedAt
  const region = draft.region ?? ""

  const picking = verified && !!region
  const regions = useCached(
    verified ? queries.cloudRegions(connection._id) : queries.idle()
  ).data
  const sizes = useCached(
    picking
      ? queries.cloudSizes(connection._id, region, draft.arch)
      : queries.idle()
  ).data
  const options = useCached(
    picking ? queries.cloudOptions(connection._id, region) : queries.idle()
  ).data

  const set = (patch: Partial<TDefaults>) => setDraft({ ...draft, ...patch })
  const optional = (value?: string) => value ?? NONE
  const fromOptional = (value: string | null) =>
    !value || value === NONE ? undefined : value

  const save = async (body: { enabled?: boolean; defaults?: TDefaults }) => {
    setBusy(true)
    try {
      await withStepUp(() =>
        ThunderSDK.clouds.update({
          params: { id: connection._id },
          body: { servers: body },
        })
      )
      toast.success(t("Saved"))
      onSaved()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not save"))
    } finally {
      setBusy(false)
    }
  }
  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const allowedRegions = list(regionsText)
    const allowedTypes = list(typesText)
    void save({
      defaults: {
        ...draft,
        tags: tagsOf(tags),
        ...(allowedRegions.length
          ? { allowedRegions }
          : { allowedRegions: undefined }),
        ...(allowedTypes.length
          ? { allowedTypes }
          : { allowedTypes: undefined }),
      },
    })
  }

  return (
    <Panel
      title={t("Servers")}
      description={t(
        "Machines launched from Add server → Cloud start from these settings."
      )}
      actions={
        <Switch
          aria-label={t("Use this connection for servers")}
          checked={saved.enabled}
          disabled={busy}
          onCheckedChange={(enabled) => save({ enabled })}
        />
      }
      bodyClassName="p-4"
    >
      {!saved.enabled ? (
        <p className="text-[13px] text-muted-foreground">
          {t("Off: this connection isn't offered when adding servers.")}
        </p>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          {!verified && (
            <p className="rounded-lg bg-warning-soft p-3 text-[13px] text-warning-foreground">
              {t(
                "Finish the connection above to pick regions, sizes and networks."
              )}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel>{t("Region")}</FieldLabel>
              <Select
                value={region || null}
                onValueChange={(v) =>
                  v &&
                  set({
                    region: v,
                    subnetId: undefined,
                    securityGroupId: undefined,
                    keyName: undefined,
                  })
                }
              >
                <SelectTrigger className="w-full" dir="ltr">
                  <SelectValue placeholder={t("Pick a region")} />
                </SelectTrigger>
                <SelectContent>
                  {(regions ?? []).map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t("Processor")}</FieldLabel>
              <Select
                value={draft.arch}
                onValueChange={(v) =>
                  v && set({ arch: v as "amd64", instanceType: undefined })
                }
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
            <Field className="sm:col-span-2">
              <FieldLabel>{t("Size")}</FieldLabel>
              <Select
                value={draft.instanceType ?? null}
                onValueChange={(v) => v && set({ instanceType: v })}
              >
                <SelectTrigger className="w-full" dir="ltr">
                  <SelectValue placeholder={t("Pick a size")} />
                </SelectTrigger>
                <SelectContent>
                  {(sizes ?? []).map((s) => (
                    <SelectItem key={s.type} value={s.type}>
                      {sizeLabel(t, s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="defaults-disk">{t("Disk (GB)")}</FieldLabel>
              <Input
                id="defaults-disk"
                type="number"
                min={10}
                max={16384}
                value={draft.diskGb}
                onChange={(e) => set({ diskGb: Number(e.target.value) || 10 })}
              />
            </Field>
            <Field>
              <FieldLabel>{t("Ubuntu")}</FieldLabel>
              <Select
                value={draft.ubuntu}
                onValueChange={(v) => v && set({ ubuntu: v as "24.04" })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="24.04">24.04 LTS</SelectItem>
                  <SelectItem value="22.04">22.04 LTS</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>{t("Subnet")}</FieldLabel>
              <Select
                value={optional(draft.subnetId)}
                onValueChange={(v) => set({ subnetId: fromOptional(v) })}
              >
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
              <Select
                value={optional(draft.securityGroupId)}
                onValueChange={(v) => set({ securityGroupId: fromOptional(v) })}
              >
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
            <Field>
              <FieldLabel>{t("SSH key pair")}</FieldLabel>
              <Select
                value={optional(draft.keyName)}
                onValueChange={(v) => set({ keyName: fromOptional(v) })}
              >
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
            <Field>
              <FieldLabel htmlFor="defaults-image">
                {t("Image (optional)")}
              </FieldLabel>
              <Input
                id="defaults-image"
                dir="ltr"
                className="font-mono text-xs"
                placeholder="ami-…"
                value={draft.imageId ?? ""}
                onChange={(e) =>
                  set({ imageId: e.target.value.trim() || undefined })
                }
              />
              <FieldDescription>
                {t("Empty: AWS's current Ubuntu image in each region.")}
              </FieldDescription>
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="defaults-tags">{t("Tags")}</FieldLabel>
            <Textarea
              id="defaults-tags"
              dir="ltr"
              rows={3}
              className="font-mono text-xs"
              placeholder={"team=web\ncost-center=42"}
              value={tags}
              onChange={(e) => setTags(e.target.value)}
            />
            <FieldDescription>{t("One key=value a line.")}</FieldDescription>
          </Field>
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="defaults-regions">
                {t("Allowed regions")}
              </FieldLabel>
              <Input
                id="defaults-regions"
                dir="ltr"
                placeholder="eu-west-1, us-east-1"
                value={regionsText}
                onChange={(e) => setRegionsText(e.target.value)}
              />
              <FieldDescription>
                {t("For cloud operators. Empty: every region.")}
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="defaults-types">
                {t("Allowed sizes")}
              </FieldLabel>
              <Input
                id="defaults-types"
                dir="ltr"
                placeholder="t3.small, t3.medium"
                value={typesText}
                onChange={(e) => setTypesText(e.target.value)}
              />
              <FieldDescription>
                {t(
                  "For cloud operators, and the sizes offered. Empty: our usual list."
                )}
              </FieldDescription>
            </Field>
          </div>
          <Button
            type="submit"
            size="sm"
            className="self-start"
            disabled={busy}
          >
            {t("Save")}
          </Button>
        </form>
      )}
    </Panel>
  )
}
