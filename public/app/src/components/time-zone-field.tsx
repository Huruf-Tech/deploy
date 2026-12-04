import { useTranslation } from "react-i18next"

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import { Field, FieldLabel } from "@/components/ui/field"

const ZONES = ["UTC", ...Intl.supportedValuesOf("timeZone")]

/** A searchable IANA time zone picker (Maintenance, working hours). */
export function TimeZoneField({
  id,
  value,
  onChange,
}: {
  id: string
  value: string
  onChange: (zone: string) => void
}) {
  const { t } = useTranslation()
  return (
    <Field>
      <FieldLabel htmlFor={id}>{t("Time zone")}</FieldLabel>
      <Combobox
        items={ZONES}
        value={value}
        onValueChange={(zone: string | null) => zone && onChange(zone)}
      >
        <ComboboxInput
          id={id}
          dir="ltr"
          className="w-full sm:max-w-sm"
          placeholder="UTC"
        />
        <ComboboxContent>
          <ComboboxEmpty>{t("No time zone found.")}</ComboboxEmpty>
          <ComboboxList>
            {(zone: string) => (
              <ComboboxItem key={zone} value={zone}>
                {zone}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Field>
  )
}
