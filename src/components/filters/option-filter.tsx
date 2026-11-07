"use client";

import { NativeSelect } from "@/components/crud/fields";
import { useChosen, usePendingNavigation } from "@/components/navigation-pending";
import type { SearchParams } from "@/lib/search-params";

/**
 * A choice among a list (offers, agencies…), or all of it: writes
 * `?<param>=<id>` to the URL, keeping the other filters.
 */
export function OptionFilter({
  param,
  label,
  allLabel,
  options,
  value,
  params,
}: {
  param: string;
  /** Name of the control, for screen readers. */
  label: string;
  /** The first option, which keeps the whole list. */
  allLabel: string;
  options: { id: number; name: string }[];
  /** Selected id, or null for all of them. */
  value: number | null;
  params: SearchParams;
}) {
  const { setParams } = usePendingNavigation();
  const [shown, setShown] = useChosen(value == null ? "" : String(value));
  return (
    <NativeSelect
      value={shown}
      onChange={(e) => {
        setShown(e.target.value);
        setParams(params, { [param]: e.target.value || null });
      }}
      aria-label={label}
      className="w-44"
    >
      <option value="">{allLabel}</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </NativeSelect>
  );
}
