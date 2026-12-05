import { useTranslation } from "react-i18next"

import { StatusBadge } from "@/components/console/status"
import type { TCloud } from "./labels"

/** Verified, waiting for its role, or what went wrong. */
export function ConnectionStatus({ connection }: { connection: TCloud }) {
  const { t } = useTranslation()
  if (connection.verifiedAt) {
    return <StatusBadge state="active" label={t("Connected")} />
  }
  if (connection.error) {
    return <StatusBadge state="failed" label={t("Can't sign in")} />
  }
  return <StatusBadge state="pending" label={t("Needs setup")} />
}
