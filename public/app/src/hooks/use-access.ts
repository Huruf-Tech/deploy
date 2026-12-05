import * as React from "react"
import type { ThunderSDK } from "thunder-sdk"

import { useCached } from "@/hooks/use-cached"
import { queries } from "@/lib/queries"

const REFRESH_MS = 60_000

type TMe = Awaited<ReturnType<typeof ThunderSDK.access.me>>

/** The last access read, for nav `display` checks that can't use hooks. */
let latest: TMe | null | undefined

/** Whether the caller is the workspace owner, as last read (true until known). */
export const isOwnerNow = () => !latest || latest.owner

/**
 * What the caller may do here (PLAN §32), refreshed every minute so working
 * hours open and close on their own. The server checks everything; this only
 * hides what would be refused. The owner may do everything.
 */
export function useAccess() {
  const { data, reload } = useCached(queries.accessMe())
  React.useEffect(() => {
    latest = data
  }, [data])
  React.useEffect(() => {
    const timer = setInterval(() => reload().catch(() => {}), REFRESH_MS)
    return () => clearInterval(timer)
  }, [reload])

  // Unknown yet, or not readable (before `setup:prod` grants `access` to
  // everyone): as the owner. The server refuses what isn't allowed.
  const owner = !data || data.owner
  const server = (id: string) => data?.servers.find((s) => s._id === id)
  const project = (id: string) => data?.projects.find((p) => p._id === id)
  return {
    loaded: data !== undefined,
    owner,
    open: data?.open ?? true,
    opensAt: data?.opensAt,
    canManage: owner || !!data?.canInvite,
    canEditSharedVariables: owner || data?.sharedVariables === "edit",
    canUseAnyServer: owner || !!data?.servers.some((s) => s.use),
    canDeployServer: (id: string) => owner || !!server(id)?.deploy,
    canShell: (id: string) => owner || !!server(id)?.shell,
    canDeployProject: (id: string) => owner || !!project(id)?.deploy,
    canSeeSecrets: (id: string) => owner || !!project(id)?.secrets,
    /** A cloud operator with Launch on a shared connection (PLAN §33.8). */
    canLaunchCloud: !owner && !!data?.clouds?.some((c) => c.launch),
  }
}
