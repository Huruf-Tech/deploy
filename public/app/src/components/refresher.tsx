import { Capacitor } from "@capacitor/core"
import React from "react"
import PullToRefresh from "react-simple-pull-to-refresh"
import { Spinner } from "./ui/spinner"

interface RefresherProps {
  onRefresh?: () => Promise<any>
  children: React.ReactNode
  pullDownThreshold?: number
}

export const Refresher: React.FC<RefresherProps> = ({
  onRefresh,
  children,
  pullDownThreshold = 80,
}) => {
  const pullable =
    Capacitor.getPlatform() !== "web" && typeof onRefresh === "function"
  // Its wrappers are `height: 100%; overflow: hidden`: in the browser, where
  // pulling is off, they only clip the page (core's lists and Wallet didn't
  // scroll in the console shell, 2026-12-09). Without pulling, no wrapper.
  if (!pullable) return <>{children}</>
  return (
    <PullToRefresh
      isPullable={pullable}
      refreshingContent={
        <div className="flex w-full items-center justify-center pt-3">
          <Spinner />
        </div>
      }
      pullingContent={<></>}
      pullDownThreshold={pullDownThreshold}
      maxPullDownDistance={120}
      onRefresh={async () => await onRefresh?.()}
    >
      <React.Fragment>{children}</React.Fragment>
    </PullToRefresh>
  )
}
