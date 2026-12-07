import { useTranslation } from "react-i18next"

import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox"

/** `kind:id`, or `all`; the hint says what it is (a folder, a machine…). */
export type TTarget = { value: string; label: string; hint?: string }

/** Several servers, projects, folders or cloud connections at once, searchable by name. */
export function TargetPicker({
  id,
  items,
  value,
  onChange,
}: {
  id: string
  items: TTarget[]
  value: TTarget[]
  onChange: (value: TTarget[]) => void
}) {
  const { t } = useTranslation()
  const anchor = useComboboxAnchor()
  return (
    <Combobox
      multiple
      items={items}
      value={value}
      onValueChange={(next: TTarget[]) => {
        // "All" stands alone: picking it clears the rest, picking another clears it.
        const added = next.find((x) => !value.some((v) => v.value === x.value))
        onChange(
          added?.value === "all"
            ? [added]
            : next.filter((x) => x.value !== "all")
        )
      }}
      isItemEqualToValue={(a: TTarget, b: TTarget) => a.value === b.value}
    >
      <ComboboxChips ref={anchor} className="w-full">
        <ComboboxValue>
          {(picked: TTarget[]) => (
            <>
              {picked.map((x) => (
                <ComboboxChip key={x.value}>{x.label}</ComboboxChip>
              ))}
              <ComboboxChipsInput
                id={id}
                placeholder={picked.length ? "" : t("Search by name")}
              />
            </>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>{t("Nothing found.")}</ComboboxEmpty>
        <ComboboxList>
          {(x: TTarget) => (
            <ComboboxItem key={x.value} value={x}>
              <span className="truncate">{x.label}</span>
              {x.hint && (
                <span className="ms-auto ps-3 text-xs text-muted-foreground">
                  {x.hint}
                </span>
              )}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
