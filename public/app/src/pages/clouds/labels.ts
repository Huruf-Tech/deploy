import type { ThunderSDK } from "thunder-sdk"

export type TCloud = Awaited<ReturnType<typeof ThunderSDK.clouds.list>>[number]
export type TSize = Awaited<ReturnType<typeof ThunderSDK.clouds.sizes>>[number]

/** A cloud's name as people read it. */
export const providerName = (provider: string) =>
  ({ aws: "AWS" })[provider] ?? provider

/** "2 vCPU · 4 GB · $30/mo" for a size picker. */
export const sizeLabel = (
  t: (k: string, o?: Record<string, unknown>) => string,
  s: TSize
) =>
  [
    s.type,
    t("{{n}} vCPU", { n: s.vcpu }),
    `${Math.round((s.memMb / 1024) * 10) / 10} GB`,
    s.monthlyUsd !== undefined
      ? t("${{usd}}/mo", { usd: s.monthlyUsd.toFixed(2) })
      : undefined,
  ]
    .filter(Boolean)
    .join(" · ")

/** A machine's state in its cloud, as people read it. */
export const instanceStateLabel = (t: (k: string) => string, state: string) =>
  ({
    pending: t("Starting"),
    running: t("Running"),
    stopping: t("Stopping"),
    stopped: t("Stopped"),
    "shutting-down": t("Terminating"),
    terminated: t("Terminated"),
  })[state] ?? state
