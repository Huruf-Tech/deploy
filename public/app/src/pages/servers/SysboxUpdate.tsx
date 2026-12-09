import * as React from "react"
import { useTranslation } from "react-i18next"
import { ThunderSDK } from "thunder-sdk"
import { toast } from "sonner"
import { IconLoader2 } from "@tabler/icons-react"

import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { usePolling } from "@/hooks/use-polling"
import { errorMessage } from "@/lib/utils"
import type { TServer } from "./server"

/**
 * Sysbox on a machine (PLAN §37): its release, the update to the one machines
 * should run, and how that update goes. Machines update one at a time.
 */
export function SysboxUpdate({
  server,
  canChange,
  onChanged,
}: {
  server: TServer
  canChange: boolean
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const sysbox = server.pool?.sysbox
  const update = sysbox?.update
  const [release, setRelease] = React.useState<string>()
  const [confirming, setConfirming] = React.useState(false)
  const busy = update?.status === "queued" || update?.status === "updating"

  React.useEffect(() => {
    ThunderSDK.servers
      .sysboxRelease()
      .then((r) => setRelease(r.version))
      .catch(() => {})
  }, [])
  // Followed while it runs.
  usePolling(() => busy && onChanged(), 10_000)

  const start = async () => {
    try {
      await ThunderSDK.servers.updateSysbox({ params: { id: server._id } })
      toast.success(t("Sysbox update started"))
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not start the update"))
    }
  }

  // Machines set up before versions were recorded report theirs at their next setup.
  const behind = !!release && sysbox?.version !== release
  if (!release && !sysbox?.version && !update) return null

  return (
    <div className="flex flex-col gap-1.5 rounded-lg border px-3 py-2 text-[13px]">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">
          {sysbox?.version
            ? t("Sysbox {{version}}", { version: sysbox.version })
            : t("Sysbox")}
        </span>
        {busy ? (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 text-muted-foreground"
          >
            <IconLoader2
              className="size-3.5 motion-safe:animate-spin"
              aria-hidden
            />
            {update?.status === "updating"
              ? t(
                  "Updating to {{version}}: its partitions are stopped for a minute or two",
                  { version: update.to }
                )
              : t("Waiting for another machine to finish updating")}
          </span>
        ) : (
          behind && (
            <span className="text-muted-foreground">
              {sysbox?.version
                ? t("{{version}} is available", { version: release })
                : t("Its version isn't known yet; {{version}} is the latest", {
                    version: release,
                  })}
            </span>
          )
        )}
        {canChange && behind && !busy && (
          <Button
            size="sm"
            variant="outline"
            className="ms-auto h-7"
            onClick={() => setConfirming(true)}
          >
            {t("Update Sysbox")}
          </Button>
        )}
      </div>
      {update?.status === "failed" && (
        <p className="text-xs text-destructive-foreground">
          {update.rolledBack
            ? t("Updating to {{version}} failed, so the release before it runs again.", {
                version: update.to,
              })
            : t("Updating to {{version}} failed.", { version: update.to })}{" "}
          {update.error}
        </p>
      )}
      {update?.status === "stopped" && (
        <p className="text-xs text-muted-foreground">
          {t("Not updated: another machine's update failed first.")}
        </p>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("Update Sysbox on {{name}}?", { name: server.name })}
        description={t(
          "Its partitions stop for a minute or two, so apps that run only on them go down meanwhile. If {{version}} doesn't work, the release before it is put back. Other machines update one at a time.",
          { version: release }
        )}
        confirmLabel={t("Update Sysbox")}
        onConfirm={start}
      />
    </div>
  )
}
