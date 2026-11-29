/**
 * Fresh 2FA (PLAN §31.3): shells and secret reveals answer
 * `STEP_UP_REQUIRED` until a code from the last 10 minutes was entered.
 * `withStepUp` asks for one once (through `StepUpDialog`, mounted in the
 * shell), then runs the request again.
 */

export type TStepUpAsk = {
  twoFactorEnabled: boolean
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
    data?: { code?: string; twoFactorEnabled?: boolean }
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
    const twoFactorEnabled = !!(error as TStepUpError).response?.data
      ?.twoFactorEnabled
    const confirmed = await new Promise<boolean>((resolve) =>
      ask!({ twoFactorEnabled, resolve })
    )
    if (!confirmed) throw error
    return await run()
  }
}
