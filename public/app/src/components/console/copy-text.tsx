import * as React from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { IconCheck, IconCopy } from "@tabler/icons-react"

import { Button } from "@/components/ui/button"

/**
 * "Copy" for logs and terminals: `text` is read when clicked, so a long or
 * live log is never copied into state. The icon turns into a check briefly.
 */
export function CopyText({
  text,
  label,
  className,
}: {
  text: () => string
  label?: string
  className?: string
}) {
  const { t } = useTranslation()
  const [copied, setCopied] = React.useState(false)

  const copy = async () => {
    const value = text()
    if (!value) return toast.info(t("Nothing to copy yet"))
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1_400)
    } catch {
      toast.error(t("The browser didn't allow copying"))
    }
  }

  return (
    <Button
      type="button"
      size="xs"
      variant="outline"
      className={className}
      onClick={copy}
    >
      {copied ? <IconCheck aria-hidden /> : <IconCopy aria-hidden />}
      {copied ? t("Copied") : (label ?? t("Copy"))}
    </Button>
  )
}
