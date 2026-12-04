import * as React from "react"
import { useTranslation } from "react-i18next"
import { IconClockPause } from "@tabler/icons-react"

import { Page } from "@/components/page"
import { EmptyState } from "@/components/console/empty-state"
import { useAccess } from "@/hooks/use-access"
import { dateTime } from "@/lib/format"

/**
 * Outside a member's working hours (PLAN §32.5) every request is refused, so
 * the pages give way to one notice. It opens again on its own: the access
 * check refreshes every minute.
 */
export function WorkingHours({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation()
  const { open, opensAt } = useAccess()
  if (open) return children
  return (
    <Page className="flex flex-1 items-center justify-center py-10">
      <EmptyState
        icon={IconClockPause}
        title={t("Outside your working hours")}
        description={
          opensAt
            ? t("Your access opens again {{when}}.", {
                when: dateTime(opensAt),
              })
            : t("Your access is closed for now. Ask the workspace owner.")
        }
      />
    </Page>
  )
}
