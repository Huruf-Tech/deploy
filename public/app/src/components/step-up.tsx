import * as React from "react"
import { useTranslation } from "react-i18next"
import { ThunderSDK } from "thunder-sdk"
import { IconFingerprint } from "@tabler/icons-react"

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
import {
  confirmWithPasskey,
  passkeysWork,
  setStepUpAsker,
  type TStepUpAsk,
} from "@/lib/step-up"

/**
 * Asks to confirm it's you for `withStepUp` (`lib/step-up.ts`): a passkey
 * first when the account has one, else (or also) a code from the
 * authenticator app. Mounted once, in the shell.
 */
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

  const run = async (confirm: () => PromiseLike<unknown>, failed: string) => {
    setBusy(true)
    setError(undefined)
    try {
      await confirm()
      close(true)
    } catch (e) {
      // Closing the browser's passkey prompt isn't an error worth a message.
      if ((e as Error)?.name === "NotAllowedError") {
        setError(t("The passkey prompt was closed. Try again."))
      } else {
        setError(errorMessage(e) ?? failed)
      }
    } finally {
      setBusy(false)
    }
  }
  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    void run(
      () => ThunderSDK.security.confirm({ body: { code } }),
      t("That code isn't right")
    )
  }
  const usePasskey = () =>
    void run(confirmWithPasskey, t("The passkey couldn't be checked"))

  const passkey = !!request?.passkey && passkeysWork()
  const totp = !!request?.twoFactorEnabled
  const errorText = error && (
    <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
      {error}
    </p>
  )

  return (
    <Dialog open={!!request} onOpenChange={(open) => !open && close(false)}>
      <DialogContent className="sm:max-w-sm">
        {!passkey && !totp ? (
          <>
            <DialogHeader>
              <DialogTitle>{t("Confirm it's you first")}</DialogTitle>
              <DialogDescription>
                {request?.passkey
                  ? t(
                      "This browser can't use passkeys. Use another browser, or turn on two-factor authentication in your account."
                    )
                  : t(
                      "Shells, secret values and cloud changes need a passkey or a code from an authenticator app. Add a passkey or turn on two-factor authentication in your account, then try again."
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
                {passkey && totp
                  ? t(
                      "Use your passkey, or the code from your authenticator app. It's good for 10 minutes."
                    )
                  : passkey
                    ? t("Use your passkey. It's good for 10 minutes.")
                    : t(
                        "Enter the code from your authenticator app. It's good for 10 minutes."
                      )}
              </DialogDescription>
            </DialogHeader>
            {passkey && (
              <Button
                type="button"
                size="lg"
                disabled={busy}
                onClick={usePasskey}
                autoFocus
              >
                <IconFingerprint aria-hidden /> {t("Use a passkey")}
              </Button>
            )}
            {totp && (
              <div className="grid gap-1.5">
                <Label htmlFor={id}>
                  {passkey ? t("Or the code") : t("Code")}
                </Label>
                <Input
                  id={id}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  autoFocus={!passkey}
                  dir="ltr"
                  className="font-mono tracking-widest"
                  aria-invalid={!!error}
                  aria-describedby={error ? `${id}-error` : undefined}
                />
              </div>
            )}
            {errorText}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => close(false)}
              >
                {t("Cancel")}
              </Button>
              {totp && (
                <Button
                  type="submit"
                  variant={passkey ? "outline" : "default"}
                  disabled={busy || code.length < 6}
                >
                  {t("Confirm")}
                </Button>
              )}
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
