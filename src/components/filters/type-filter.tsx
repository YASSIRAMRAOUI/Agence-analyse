"use client";

import { NativeSelect } from "@/components/crud/fields";
import { useChosen, usePendingNavigation } from "@/components/navigation-pending";
import type { SearchParams } from "@/lib/search-params";

/** Offer selector (PSP, FTTH…): writes `?forfait=<id>` to the URL, keeping the other filters. */
export function TypeFilter({
  types,
  value,
  params,
}: {
  types: { id: number; name: string }[];
  /** Selected offer id, or null for all of them. */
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
        setParams(params, { forfait: e.target.value || null });
      }}
      aria-label="Forfait"
      className="w-44"
    >
      <option value="">Tous les forfaits</option>
      {types.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </NativeSelect>
  );
}
