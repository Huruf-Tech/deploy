import { ThunderSDK } from "thunder-sdk"

/**
 * Fresh 2FA (PLAN §31.3): shells, secret reveals and cloud changes answer
 * `STEP_UP_REQUIRED` until a passkey or a code was used in the last 10
 * minutes. `withStepUp` asks once (through `StepUpDialog`, mounted in the
 * shell), then runs the request again.
 */

export type TStepUpAsk = {
  twoFactorEnabled: boolean
  /** The account has a passkey. */
  passkey: boolean
  resolve: (ok: boolean) => void
}

let ask: ((request: TStepUpAsk) => void) | undefined

/** The dialog registers itself here while it's mounted. */
export const setStepUpAsker = (next?: (request: TStepUpAsk) => void) => {
  ask = next
}

type TStepUpError = {
  response?: {
    status?: number
    data?: { code?: string; twoFactorEnabled?: boolean; passkey?: boolean }
  }
}

export const isStepUpError = (error: unknown) => {
  const response = (error as TStepUpError).response
  return response?.status === 403 && response.data?.code === "STEP_UP_REQUIRED"
}

export async function withStepUp<T>(run: () => PromiseLike<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (!isStepUpError(error) || !ask) throw error
    const data = (error as TStepUpError).response?.data
    const confirmed = await new Promise<boolean>((resolve) =>
      ask!({
        twoFactorEnabled: !!data?.twoFactorEnabled,
        passkey: !!data?.passkey,
        resolve,
      })
    )
    if (!confirmed) throw error
    return await run()
  }
}

type TWebAuthnJson = typeof PublicKeyCredential & {
  parseRequestOptionsFromJSON?: (
    options: unknown
  ) => PublicKeyCredentialRequestOptions
}

/** The browser speaks WebAuthn's JSON forms (every current browser does). */
export const passkeysWork = () =>
  typeof PublicKeyCredential !== "undefined" &&
  typeof (PublicKeyCredential as TWebAuthnJson).parseRequestOptionsFromJSON ===
    "function"

/** Asks the browser for a passkey (unlocked by the person) and has the server check it. */
export async function confirmWithPasskey() {
  const options = await ThunderSDK.security.passkeyOptions()
  const credential = (await navigator.credentials.get({
    publicKey: (PublicKeyCredential as TWebAuthnJson)
      .parseRequestOptionsFromJSON!(options),
  })) as (PublicKeyCredential & { toJSON(): unknown }) | null
  if (!credential) throw new Error("No passkey was chosen")
  await ThunderSDK.security.confirmPasskey({
    body: { response: credential.toJSON() as Record<string, unknown> },
  })
}
