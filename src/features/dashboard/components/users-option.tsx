"use client";

import { useId } from "react";

/** Whether the Excel file lists the users under each agency, or the agencies alone. */
export function UsersOption({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-1.5">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-4 shrink-0 rounded border-input accent-primary"
      />
      <label htmlFor={id} className="text-sm whitespace-nowrap text-muted-foreground select-none">
        Avec les utilisateurs
      </label>
    </div>
  );
}
