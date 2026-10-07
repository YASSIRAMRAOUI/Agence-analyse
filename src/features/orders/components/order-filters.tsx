"use client";

import { X } from "lucide-react";
import { usePendingNavigation } from "@/components/navigation-pending";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { withParams, type SearchParams } from "@/lib/search-params";

const ALL = "__all__";

export function OrderFilters({
  params,
  options,
  agencies,
  sellerName,
}: {
  params: SearchParams;
  options: { orderTypes: string[]; statuses: string[]; offerFamilies: string[] };
  agencies: { id: number; code: string | null; name: string }[];
  /** Name of the seller filter, when one is applied (set from the Vendeurs page). */
  sellerName: string | null;
}) {
  const { navigate } = usePendingNavigation();
  const value = (key: string) => {
    const v = params[key];
    return (Array.isArray(v) ? v[0] : v) ?? ALL;
  };
  const set = (key: string, v: string | null) => navigate(withParams(params, { [key]: v === ALL ? null : v }));

  return (
    <div className="flex flex-wrap items-center gap-2">
      <FilterSelect label="Type" value={value("type")} onChange={(v) => set("type", v)} options={options.orderTypes.map((t) => [t, t])} />
      <FilterSelect label="Statut" value={value("status")} onChange={(v) => set("status", v)} options={options.statuses.map((s) => [s, s])} />
      <FilterSelect
        label="Famille d'offre"
        value={value("family")}
        onChange={(v) => set("family", v)}
        options={options.offerFamilies.map((f) => [f, f])}
      />
      <FilterSelect
        label="Agence"
        value={value("agency")}
        onChange={(v) => set("agency", v)}
        options={agencies.map((a) => [String(a.id), a.code ? `${a.name} (${a.code})` : a.name])}
        className="w-56"
      />
      {sellerName && (
        <Button variant="secondary" size="sm" onClick={() => set("seller", null)}>
          Vendeur : {sellerName} <X data-icon="inline-end" />
        </Button>
      )}
      <div className="flex items-center gap-2 pl-1">
        <Checkbox
          id="include-removed"
          checked={value("removed") === "1"}
          onCheckedChange={(checked) => set("removed", checked === true ? "1" : null)}
        />
        <Label htmlFor="include-removed" className="text-sm font-normal">
          Inclure les commandes retirées
        </Label>
      </div>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  className = "w-40",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger size="sm" className={className} aria-label={label}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{label} : tous</SelectItem>
        {options.map(([v, text]) => (
          <SelectItem key={v} value={v}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
