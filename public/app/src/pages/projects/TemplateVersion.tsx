import * as React from "react"
import { useTranslation } from "react-i18next"
import { ThunderSDK } from "thunder-sdk"
import { toast } from "sonner"

import { Panel } from "@/components/console/panel"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useCached } from "@/hooks/use-cached"
import { queries } from "@/lib/queries"
import { errorMessage } from "@/lib/utils"

import type { TProject } from "./shared"

/**
 * Projects stay on the template version they were made with; this moves one
 * to the latest (e.g. after a system template is fixed), or to another
 * template of the same kind (an app's to an app's, a service's to a
 * service's). It saves at once and applies on the next deploy.
 */
export function TemplateVersion({
  project,
  onSaved,
}: {
  project: TProject
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const pinned = project.template!
  const latest = useCached(queries.template(pinned.template)).data?.template
  const [busy, setBusy] = React.useState(false)
  const [changing, setChanging] = React.useState(false)
  if (!latest) return null
  const behind = latest.latestVersion > pinned.version
  const canUpdate = ThunderSDK.isPermitted("projects", "update")

  const update = async () => {
    setBusy(true)
    try {
      await ThunderSDK.projects.update({
        params: { id: project._id },
        body: { templateVersion: latest.latestVersion },
      })
      toast.success(
        t("Now on version {{n}}. Deploy to apply it.", {
          n: latest.latestVersion,
        })
      )
      onSaved()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not update the template"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel
      title={t("Template")}
      bodyClassName="flex flex-wrap items-center gap-x-3 gap-y-2"
    >
      <p className="min-w-0 flex-[1_1_16rem] text-[13px]">
        {behind
          ? t("Built from {{name}} version {{n}}; version {{latest}} is out.", {
              name: latest.name,
              n: pinned.version,
              latest: latest.latestVersion,
            })
          : t("Built from {{name}} version {{n}}, the latest.", {
              name: latest.name,
              n: pinned.version,
            })}
      </p>
      {behind && canUpdate && (
        <Button size="sm" disabled={busy} onClick={update}>
          {t("Update to version {{n}}", { n: latest.latestVersion })}
        </Button>
      )}
      {canUpdate && (
        <Button size="sm" variant="outline" onClick={() => setChanging(true)}>
          {t("Change template")}
        </Button>
      )}
      {changing && (
        <ChangeTemplateDialog
          project={project}
          current={{ id: pinned.template, kind: latest.kind }}
          onClose={() => setChanging(false)}
          onSaved={onSaved}
        />
      )}
    </Panel>
  )
}

/** Another template of the same kind, at its latest version. */
function ChangeTemplateDialog({
  project,
  current,
  onClose,
  onSaved,
}: {
  project: TProject
  current: { id: string; kind: string }
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const all = useCached(queries.templates()).data
  const choices = (all ?? []).filter(
    (x) => x.kind === current.kind && x._id !== current.id
  )
  const [picked, setPicked] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const chosen = choices.find((x) => x._id === picked)
  const service = current.kind === "service"

  const save = async () => {
    if (!chosen) return
    setBusy(true)
    try {
      await ThunderSDK.projects.update({
        params: { id: project._id },
        body: { template: chosen._id },
      })
      toast.success(
        t("Now built from {{name}}. Deploy to apply it.", {
          name: chosen.name,
        })
      )
      onClose()
      onSaved()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not change the template"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("Change template")}</DialogTitle>
          <DialogDescription>
            {service
              ? t(
                  "The new template's compose file replaces this one on the next deploy, with its own volumes: data in volumes it doesn't use stays on the server, unused. Variables stay."
                )
              : t(
                  "The next deploy builds with the new template's Dockerfile. Variables stay; add any the new template needs."
                )}
          </DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="change-template">{t("Template")}</FieldLabel>
          <Select
            value={picked || null}
            onValueChange={(v) => v && setPicked(v)}
            disabled={!all || !choices.length}
          >
            <SelectTrigger id="change-template" className="w-full">
              <SelectValue
                placeholder={
                  !all
                    ? t("Loading…")
                    : choices.length
                      ? t("Pick a template")
                      : t("No other template of this kind")
                }
              />
            </SelectTrigger>
            <SelectContent>
              {choices.map((x) => (
                <SelectItem key={x._id} value={x._id}>
                  {x.name}
                  {x.scope === "tenant" && (
                    <span className="ms-2 text-xs text-muted-foreground">
                      {t("Yours")}
                    </span>
                  )}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {chosen?.description && (
            <FieldDescription>{chosen.description}</FieldDescription>
          )}
        </Field>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button disabled={!chosen || busy} onClick={save}>
            {t("Change template")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
