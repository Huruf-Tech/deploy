import * as React from "react"
import { useTranslation } from "react-i18next"
import { ThunderSDK } from "thunder-sdk"

import { getAuthUrl } from "@/core/lib/utils"
import { errorMessage } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { setStepUpAsker, type TStepUpAsk } from "@/lib/step-up"

/** Asks for a fresh 2FA code for `withStepUp` (`lib/step-up.ts`). Mounted once, in the shell. */
export function StepUpDialog() {
  const { t } = useTranslation()
  const id = React.useId()
  const [request, setRequest] = React.useState<TStepUpAsk>()
  const [code, setCode] = React.useState("")
  const [error, setError] = React.useState<string>()
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    setStepUpAsker((next) => {
      setCode("")
      setError(undefined)
      setRequest(next)
    })
    return () => setStepUpAsker(undefined)
  }, [])

  const close = (ok: boolean) => {
    request?.resolve(ok)
    setRequest(undefined)
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      await ThunderSDK.security.confirm({ body: { code } })
      close(true)
    } catch (e) {
      setError(errorMessage(e) ?? t("That code isn't right"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!request} onOpenChange={(open) => !open && close(false)}>
      <DialogContent className="sm:max-w-sm">
        {request?.twoFactorEnabled === false ? (
          <>
            <DialogHeader>
              <DialogTitle>
                {t("Turn on two-factor authentication")}
              </DialogTitle>
              <DialogDescription>
                {t(
                  "Shells and secret values need a code from an authenticator app. Turn on two-factor authentication in your account, then try again."
                )}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => close(false)}>
                {t("Cancel")}
              </Button>
              <Button
                render={
                  <a href={getAuthUrl("/account?tab=security").toString()} />
                }
                nativeButton={false}
              >
                {t("Open account security")}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} className="contents">
            <DialogHeader>
              <DialogTitle>{t("Confirm it's you")}</DialogTitle>
              <DialogDescription>
                {t(
                  "Enter the code from your authenticator app. It's good for 10 minutes."
                )}
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor={id}>{t("Code")}</Label>
              <Input
                id={id}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                autoFocus
                dir="ltr"
                className="font-mono tracking-widest"
                aria-invalid={!!error}
                aria-describedby={error ? `${id}-error` : undefined}
              />
              {error && (
                <p
                  id={`${id}-error`}
                  role="alert"
                  className="text-xs text-destructive"
                >
                  {error}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => close(false)}
              >
                {t("Cancel")}
              </Button>
              <Button type="submit" disabled={busy || code.length < 6}>
                {t("Confirm")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
