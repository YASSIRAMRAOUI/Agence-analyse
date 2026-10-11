"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Form fields for <FormDialog>: uncontrolled, named, with their label, help and error. */

interface FieldProps {
  name: string;
  label: string;
  error?: string;
  /** Short explanation under the field. */
  help?: React.ReactNode;
  className?: string;
}

/** Id of the text that describes a control: its error when there is one, else its help. */
const describedBy = (id: string, error?: string, help?: React.ReactNode) =>
  error ? `${id}-error` : help ? `${id}-help` : undefined;

function Field({ id, label, error, help, className, children }: Omit<FieldProps, "name"> & { id: string; children: React.ReactNode }) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {help && !error && (
        <p id={`${id}-help`} className="text-xs text-muted-foreground">
          {help}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextField({
  name,
  label,
  error,
  help,
  className,
  defaultValue,
  ...props
}: FieldProps & { defaultValue?: string | number | null } & Omit<React.ComponentProps<typeof Input>, "defaultValue" | "name">) {
  const id = useId();
  return (
    <Field id={id} label={label} error={error} help={help} className={className}>
      <Input id={id} name={name} defaultValue={defaultValue ?? ""} {...props} aria-invalid={!!error} aria-describedby={describedBy(id, error, help)} />
    </Field>
  );
}

export interface Option {
  value: string | number;
  label: string;
}

const selectClass =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-sm dark:bg-input/30 [&>option]:bg-popover [&>option]:text-popover-foreground";

/** Native select: reliable in forms and comfortable with long lists. */
export function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return <select className={cn(selectClass, className)} {...props} />;
}

export function SelectField({
  name,
  label,
  error,
  help,
  className,
  options,
  defaultValue,
  emptyLabel,
  ...props
}: FieldProps & {
  options: Option[];
  defaultValue?: string | number | null;
  /** Label of the "none" choice; omit to force a choice among `options`. */
  emptyLabel?: string;
} & Omit<React.ComponentProps<"select">, "defaultValue" | "name">) {
  const id = useId();
  return (
    <Field id={id} label={label} error={error} help={help} className={className}>
      <NativeSelect
        id={id}
        name={name}
        defaultValue={defaultValue ?? ""}
        {...props}
        aria-invalid={!!error}
        aria-describedby={describedBy(id, error, help)}
      >
        {emptyLabel != null && <option value="">{emptyLabel}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
}

