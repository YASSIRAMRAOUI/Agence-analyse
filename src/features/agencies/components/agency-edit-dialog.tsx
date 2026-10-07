"use client";

import { Pencil } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { updateAgencyAction, type AgencyFormState } from "@/features/agencies/actions";

export interface EditableAgency {
  id: number;
  name: string;
  label: string;
  zone: string | null;
  city: string | null;
  manager: string | null;
  phone: string | null;
  monthlyTarget: number | null;
  notes: string | null;
  isActive: boolean;
}

const INITIAL: AgencyFormState = { ok: false, message: null, errors: {} };

export function AgencyEditDialog({ agency }: { agency: EditableAgency }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Pencil data-icon="inline-start" /> Modifier la fiche
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Fiche agence</DialogTitle>
          <DialogDescription>
            Informations fixes de l&apos;agence, conservées d&apos;un import à l&apos;autre. Libellé Salesforce : {agency.label}
          </DialogDescription>
        </DialogHeader>
        {/* Remounted at each opening so the fields start from the saved values. */}
        {open && <AgencyForm agency={agency} onSaved={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function AgencyForm({ agency, onSaved }: { agency: EditableAgency; onSaved: () => void }) {
  const [state, formAction, pending] = useActionState(updateAgencyAction.bind(null, agency.id), INITIAL);

  useEffect(() => {
    if (state.ok) {
      toast.success(state.message);
      onSaved();
    } else if (state.message) {
      toast.error(state.message);
    }
  }, [state, onSaved]);

  return (
    <form action={formAction} className="grid gap-4">
      <Field label="Nom affiché" name="name" defaultValue={agency.name} error={state.errors.name} required />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Zone" name="zone" defaultValue={agency.zone} error={state.errors.zone} placeholder="ex. Nord" />
        <Field label="Ville" name="city" defaultValue={agency.city} error={state.errors.city} />
        <Field label="Responsable" name="manager" defaultValue={agency.manager} error={state.errors.manager} />
        <Field label="Téléphone" name="phone" defaultValue={agency.phone} error={state.errors.phone} type="tel" />
        <Field
          label="Objectif mensuel (commandes)"
          name="monthlyTarget"
          defaultValue={agency.monthlyTarget?.toString() ?? ""}
          error={state.errors.monthlyTarget}
          inputMode="numeric"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="notes">Notes</Label>
        <Textarea id="notes" name="notes" defaultValue={agency.notes ?? ""} rows={4} />
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id="isActive" name="isActive" defaultChecked={agency.isActive} />
        <Label htmlFor="isActive" className="font-normal">
          Agence suivie (décocher pour une agence fermée : elle n&apos;apparaîtra plus dans les alertes)
        </Label>
      </div>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? "Enregistrement…" : "Enregistrer"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Field({
  label,
  name,
  defaultValue,
  error,
  ...props
}: { label: string; name: string; defaultValue: string | null; error?: string } & Omit<React.ComponentProps<typeof Input>, "defaultValue">) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} defaultValue={defaultValue ?? ""} aria-invalid={!!error} {...props} />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
