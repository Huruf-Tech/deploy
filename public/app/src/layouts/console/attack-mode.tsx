import * as React from "react"
import { useTranslation } from "react-i18next"
import { ThunderSDK } from "thunder-sdk"
import { toast } from "sonner"
import { IconShieldExclamation } from "@tabler/icons-react"

import { useAttackMode } from "@/hooks/use-attack-mode"
import { errorMessage } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { withStepUp } from "@/lib/step-up"

/**
 * Attack mode (PLAN §31.1): one line on every page while it's on. The admins
 * listed in `ATTACK_MODE_ADMINS` turn it off here, with a fresh 2FA code.
 */
export function AttackModeBanner() {
  const { t } = useTranslation()
  const { state, reload } = useAttackMode()
  const [busy, setBusy] = React.useState(false)
  if (!state?.on) return null

  const turnOff = async () => {
    setBusy(true)
    try {
      await withStepUp(() =>
        ThunderSDK.security.setAttack({ body: { on: false } })
      )
      await reload()
      toast.success(t("Attack mode is off"))
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not turn attack mode off"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="alert"
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-destructive-soft px-3 py-1.5 text-[13px] text-destructive-foreground md:px-4"
    >
      <IconShieldExclamation className="size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-[1_1_16rem]">
        <span className="font-medium">{t("Attack mode is on.")}</span>{" "}
        {t(
          "Apps keep running; changes, secret values, logs and shells are paused."
        )}
        {state.reason && (
          <> {t("Reason: {{reason}}", { reason: state.reason })}</>
        )}
      </p>
      {state.canControl && (
        <Button
          size="sm"
          variant="outline"
          className="h-7"
          disabled={busy}
          onClick={turnOff}
        >
          {t("Turn off")}
        </Button>
      )}
    </div>
  )
}

/** "Turn on attack mode?", from the account menu (only the listed admins see it). */
export function AttackModeDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const { reload } = useAttackMode()

  const turnOn = async (reason?: string) => {
    try {
      await ThunderSDK.security.setAttack({ body: { on: true, reason } })
      await reload()
      onOpenChange(false)
    } catch (e) {
      toast.error(errorMessage(e) ?? t("Could not turn attack mode on"))
    }
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("Turn on attack mode?")}
      description={t(
        "Every workspace freezes: apps keep running, but changes, deploys, secret values, logs and shells stop, and everyone except the attack mode admins is signed out. Turning it off needs a 2FA code."
      )}
      confirmLabel={t("Turn on attack mode")}
      reasonLabel={t("What happened (shown in the banner)")}
      onConfirm={turnOn}
    />
  )
}
