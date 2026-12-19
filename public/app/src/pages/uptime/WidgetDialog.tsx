import * as React from "react"
import { ThunderSDK } from "thunder-sdk"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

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
import {
  Field,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { CodeBlock } from "@/components/console/code-block"
import { errorMessage } from "@/lib/utils"

type TWidget = Awaited<ReturnType<typeof ThunderSDK.statusWidgets.create>>
type TShows = TWidget["shows"][number]
type TTheme = TWidget["theme"]

/** What a widget can show, in the order it shows them (PLAN §39.5). */
export const SHOWS: { key: TShows; label: string }[] = [
  { key: "status", label: "Status" },
  { key: "uptime", label: "Uptime (24 h, 7, 30 and 90 days)" },
  { key: "bars", label: "The last 90 days" },
  { key: "responseTime", label: "Response time" },
  { key: "cpu", label: "CPU" },
  { key: "memory", label: "Memory" },
  { key: "storage", label: "Storage" },
  { key: "incidents", label: "Recent incidents" },
  { key: "lastDeploy", label: "Last deploy" },
]

/**
 * Makes a project's public status widget: what it shows, its title and
 * theme, then the `<iframe>` to paste and a live preview.
 */
export function WidgetDialog({
  projects,
  project: initial,
  onClose,
  onSaved,
}: {
  projects: { _id: string; name: string }[]
  project?: string
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const [project, setProject] = React.useState(initial ?? projects[0]?._id ?? "")
  const [shows, setShows] = React.useState<TShows[]>([
    "status",
    "uptime",
    "bars",
  ])
  const [title, setTitle] = React.useState("")
  const [theme, setTheme] = React.useState<TTheme>("auto")
  // Matching the site it goes on; unset values keep the theme's own.
  const [style, setStyle] = React.useState<NonNullable<TWidget["style"]>>({})
  const set = (key: keyof typeof style, value: string | number | undefined) =>
    setStyle((all) => {
      const next = { ...all, [key]: value }
      if (value === undefined || value === "") delete next[key]
      return next
    })
  const [busy, setBusy] = React.useState(false)
  const [made, setMade] = React.useState<TWidget>()

  const toggle = (key: TShows, on: boolean) =>
    setShows((all) =>
      on
        ? SHOWS.map((s) => s.key).filter((k) => k === key || all.includes(k))
        : all.filter((k) => k !== key)
    )

  const create = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    try {
      setMade(
        await ThunderSDK.statusWidgets.create({
          body: {
            project,
            shows,
            theme,
            ...(title ? { title } : {}),
            ...(Object.keys(style).length ? { style } : {}),
          },
        })
      )
      onSaved()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not make the widget"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("Status widget")}</DialogTitle>
          <DialogDescription>
            {t(
              "A public page to embed on any site. Anyone with its link sees only what you pick here."
            )}
          </DialogDescription>
        </DialogHeader>

        {made ? (
          <div className="flex min-w-0 flex-col gap-3">
            <Field>
              <FieldLabel>{t("Paste this into your site")}</FieldLabel>
              <CodeBlock code={made.embed} wrap label={t("Embed code")} />
            </Field>
            <Field>
              <FieldLabel>{t("Or fetch the data as JSON")}</FieldLabel>
              <CodeBlock code={made.json} wrap label={t("JSON link")} />
              <FieldDescription>
                {t(
                  "For a site that draws its own UI: the same picks, refreshed every minute, readable from any site."
                )}
              </FieldDescription>
            </Field>
            <iframe
              src={made.url}
              title={t("Preview")}
              className="h-72 w-full rounded-lg border"
            />
          </div>
        ) : (
          <form id="widget-form" onSubmit={create} className="flex flex-col gap-4">
            {!initial && (
              <Field>
                <FieldLabel htmlFor="widget-project">{t("Project")}</FieldLabel>
                <Select
                  items={projects.map((p) => ({ value: p._id, label: p.name }))}
                  value={project}
                  onValueChange={(v) => v && setProject(v)}
                >
                  <SelectTrigger id="widget-project" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {projects.map((p) => (
                      <SelectItem key={p._id} value={p._id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
            <FieldSet>
              <FieldLegend variant="label">{t("It shows")}</FieldLegend>
              <div className="grid gap-2 sm:grid-cols-2">
                {SHOWS.map((s) => (
                  <Field key={s.key} orientation="horizontal">
                    <Checkbox
                      id={`widget-${s.key}`}
                      checked={shows.includes(s.key)}
                      onCheckedChange={(on) => toggle(s.key, !!on)}
                    />
                    <FieldLabel htmlFor={`widget-${s.key}`} className="font-normal">
                      {t(s.label)}
                    </FieldLabel>
                  </Field>
                ))}
              </div>
              <FieldDescription>
                {t(
                  "Response time needs a domain; CPU, memory and storage appear after the project's first full hour."
                )}
              </FieldDescription>
            </FieldSet>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="widget-title">{t("Title")}</FieldLabel>
                <Input
                  id="widget-title"
                  value={title}
                  maxLength={80}
                  placeholder={projects.find((p) => p._id === project)?.name}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="widget-theme">{t("Theme")}</FieldLabel>
                <Select
                  items={[
                    { value: "auto", label: t("Follow the visitor's") },
                    { value: "light", label: t("Light") },
                    { value: "dark", label: t("Dark") },
                  ]}
                  value={theme}
                  onValueChange={(v) => v && setTheme(v as TTheme)}
                >
                  <SelectTrigger id="widget-theme" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">{t("Follow the visitor's")}</SelectItem>
                    <SelectItem value="light">{t("Light")}</SelectItem>
                    <SelectItem value="dark">{t("Dark")}</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <FieldSet>
              <FieldLegend variant="label">{t("Match your site")}</FieldLegend>
              <FieldDescription>
                {t(
                  "Optional: your site's colors and font, so the widget blends in. A site can also change them in the link."
                )}
              </FieldDescription>
              <Field orientation="horizontal">
                <Switch
                  id="widget-transparent"
                  checked={style.bg === "transparent"}
                  onCheckedChange={(on) => set("bg", on ? "transparent" : undefined)}
                />
                <FieldLabel htmlFor="widget-transparent" className="font-normal">
                  {t("Transparent background")}
                </FieldLabel>
              </Field>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(
                  [
                    ["bg", t("Background")],
                    ["fg", t("Text")],
                    ["muted", t("Secondary text")],
                    ["border", t("Lines")],
                  ] as const
                ).map(([key, label]) => (
                  <Field key={key}>
                    <FieldLabel htmlFor={`widget-${key}`}>{label}</FieldLabel>
                    <Input
                      id={`widget-${key}`}
                      type="color"
                      className="h-8 p-1"
                      disabled={key === "bg" && style.bg === "transparent"}
                      value={
                        style[key] && style[key] !== "transparent"
                          ? style[key]
                          : "#ffffff"
                      }
                      onChange={(e) => set(key, e.target.value)}
                    />
                  </Field>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
                <Field>
                  <FieldLabel htmlFor="widget-font">{t("Font")}</FieldLabel>
                  <Input
                    id="widget-font"
                    dir="ltr"
                    placeholder="Inter, system-ui"
                    value={style.font ?? ""}
                    onChange={(e) =>
                      set("font", e.target.value.replace(/[^A-Za-z0-9 ,-]/g, ""))
                    }
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="widget-radius">{t("Corners (px)")}</FieldLabel>
                  <Input
                    id="widget-radius"
                    type="number"
                    min={0}
                    max={24}
                    value={style.radius ?? ""}
                    onChange={(e) =>
                      set("radius", e.target.value === "" ? undefined : Number(e.target.value))
                    }
                  />
                </Field>
              </div>
            </FieldSet>
          </form>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {made ? t("Done") : t("Cancel")}
          </Button>
          {!made && (
            <Button
              type="submit"
              form="widget-form"
              disabled={busy || !project || !shows.length}
            >
              {t("Make widget")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
