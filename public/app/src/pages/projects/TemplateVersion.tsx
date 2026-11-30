import * as React from "react"
import { useTranslation } from "react-i18next"
import { ThunderSDK } from "thunder-sdk"
import { toast } from "sonner"

import { Panel } from "@/components/console/panel"
import { Button } from "@/components/ui/button"
import { useCached } from "@/hooks/use-cached"
import { queries } from "@/lib/queries"
import { errorMessage } from "@/lib/utils"

import type { TProject } from "./shared"

/**
 * Projects stay on the template version they were made with; this moves one
 * to the latest (e.g. after a system template is fixed). It saves at once and
 * applies on the next deploy.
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
    </Panel>
  )
}
