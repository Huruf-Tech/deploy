import * as React from "react"
import { useTranslation } from "react-i18next"
import { ThunderSDK } from "thunder-sdk"
import { toast } from "sonner"
import { IconLoader2, IconPlayerPlay } from "@tabler/icons-react"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { errorMessage } from "@/lib/utils"

/** Stop or start (PLAN §10): nothing is deleted either way. */
const setStopped = (id: string, stopped: boolean) =>
  ThunderSDK.projects.setStoppedProject({
    params: { id },
    body: { stopped },
  })

/** Asks before stopping: its containers stop on every server. */
export function StopDialog({
  projectId,
  open,
  onOpenChange,
  onDone,
}: {
  projectId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const { t } = useTranslation()
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("Stop this project?")}
      description={t(
        "Its containers stop on every server and its domains stop answering. Settings, variables, releases, volumes and domains are kept, and it takes no deploys until you start it again."
      )}
      confirmLabel={t("Stop project")}
      onConfirm={async () => {
        try {
          await setStopped(projectId, true)
          toast.success(
            t("Stopped. Its containers stop on each server's next check-in.")
          )
          onOpenChange(false)
          onDone()
        } catch (e) {
          toast.error(errorMessage(e) ?? t("Could not stop the project"))
        }
      }}
    />
  )
}

/** A stopped project's one action: start it, with the release it had. */
export function StartButton({
  projectId,
  onDone,
}: {
  projectId: string
  onDone: () => void
}) {
  const { t } = useTranslation()
  const [busy, setBusy] = React.useState(false)
  if (!ThunderSDK.isPermitted("projects", "setStoppedProject")) return null

  const start = async () => {
    setBusy(true)
    try {
      await setStopped(projectId, false)
      toast.success(
        t("Starting. Its containers start on each server's next check-in.")
      )
      onDone()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not start the project"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button size="sm" onClick={start} disabled={busy}>
      {busy ? (
        <IconLoader2 className="animate-spin" aria-hidden />
      ) : (
        <IconPlayerPlay aria-hidden />
      )}{" "}
      {t("Start")}
    </Button>
  )
}
