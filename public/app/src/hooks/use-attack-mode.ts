import * as React from "react"

import { useCached } from "@/hooks/use-cached"
import { queries } from "@/lib/queries"

const REFRESH_MS = 60_000

/** Attack mode's state (PLAN §31.1), refreshed every minute so every page follows a switch made elsewhere. */
export function useAttackMode() {
  const { data, reload } = useCached(queries.securityState())
  React.useEffect(() => {
    const timer = setInterval(() => reload().catch(() => {}), REFRESH_MS)
    return () => clearInterval(timer)
  }, [reload])
  return { state: data, reload }
}
