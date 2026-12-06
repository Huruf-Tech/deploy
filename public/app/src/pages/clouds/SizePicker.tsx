import * as React from "react"
import { useTranslation } from "react-i18next"

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import { sizeDetails, type TSize } from "./labels"

/**
 * Every size the cloud offers in the region (hundreds on AWS), searchable by
 * name: type "t3" or "m7g" to narrow it. Each row says its vCPUs, memory and
 * monthly price.
 */
export function SizePicker({
  id,
  sizes,
  value,
  onChange,
  disabled,
  placeholder,
}: {
  id: string
  sizes: TSize[]
  value: string
  onChange: (type: string) => void
  disabled?: boolean
  placeholder?: string
}) {
  const { t } = useTranslation()
  const byType = React.useMemo(
    () => new Map(sizes.map((s) => [s.type, s])),
    [sizes]
  )
  const types = React.useMemo(() => sizes.map((s) => s.type), [sizes])

  return (
    <Combobox
      items={types}
      value={value || null}
      onValueChange={(type: string | null) => type && onChange(type)}
      disabled={disabled}
    >
      <ComboboxInput
        id={id}
        dir="ltr"
        className="w-full"
        placeholder={placeholder ?? t("Search sizes, e.g. t3 or m7g")}
      />
      <ComboboxContent>
        <ComboboxEmpty>{t("No size found.")}</ComboboxEmpty>
        <ComboboxList>
          {(type: string) => {
            const size = byType.get(type)
            return (
              <ComboboxItem key={type} value={type}>
                <span dir="ltr" className="font-mono text-xs">
                  {type}
                </span>
                {size && (
                  <span className="ms-auto ps-3 text-xs text-muted-foreground">
                    {sizeDetails(t, size)}
                  </span>
                )}
              </ComboboxItem>
            )
          }}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
