"use client";

import { Plus } from "lucide-react";
import { useId, useState } from "react";
import { TextField } from "@/components/crud/fields";
import { FormDialog } from "@/components/crud/form-dialog";
import { Button } from "@/components/ui/button";
import { normalizeLabel } from "@/lib/text";
import { saveForfaitAction } from "../actions";
import type { ForfaitRow } from "../service";
import type { OfferChoice } from "./offer-choices";

interface ForfaitFormProps {
  /** The line to edit; omit to add one. */
  forfait?: ForfaitRow;
  /** Designation a new line starts with (an offer met in the report). */
  designation?: string;
  /** Offers and forfaits of the list, suggested while typing. */
  offers: OfferChoice[];
}

/** Adds a line to the forfaits list, or edits `forfait`. */
export function ForfaitDialog({ trigger, forfait, ...form }: ForfaitFormProps & { trigger: React.ReactNode }) {
  return (
    <FormDialog
      trigger={trigger}
      title={forfait ? "Modifier le forfait" : "Ajouter un forfait"}
      action={saveForfaitAction.bind(null, forfait?.id ?? null)}
      submitLabel={forfait ? "Enregistrer" : "Ajouter"}
    >
      {(errors) => <ForfaitFields errors={errors} forfait={forfait} {...form} />}
    </FormDialog>
  );
}

/** The page's main action; disabled until the list it suggests from is there. */
export function AddForfaitButton({ offers }: { offers?: OfferChoice[] }) {
  const button = (
    <Button disabled={!offers}>
      <Plus data-icon="inline-start" /> Ajouter un forfait
    </Button>
  );
  return offers ? <ForfaitDialog trigger={button} offers={offers} /> : button;
}

function ForfaitFields({ errors, forfait, designation, offers }: ForfaitFormProps & { errors: Record<string, string> }) {
  const id = useId();
  const [offer, setOffer] = useState(forfait?.type ?? "");
  // The forfaits of the offer being typed; those of every offer as long as it is a new one.
  const typed = normalizeLabel(offer);
  const known = offers.find((o) => normalizeLabel(o.name) === typed);
  const plans = known ? known.plans : [...new Set(offers.flatMap((o) => o.plans))];

  return (
    <>
      <TextField
        name="designation"
        label="Désignation"
        defaultValue={forfait?.designation ?? designation}
        error={errors.designation}
        help="Le libellé exact de la colonne « Offre » du rapport."
        maxLength={300}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          name="type"
          label="Offre"
          defaultValue={forfait?.type}
          error={errors.type}
          list={`${id}-offers`}
          onChange={(event) => setOffer(event.target.value)}
          maxLength={100}
          autoComplete="off"
        />
        <TextField
          name="plan"
          label="Forfait"
          defaultValue={forfait?.plan}
          error={errors.plan}
          list={`${id}-plans`}
          placeholder="Facultatif"
          maxLength={100}
          autoComplete="off"
        />
      </div>
      <datalist id={`${id}-offers`}>
        {offers.map((o) => (
          <option key={o.id} value={o.name} />
        ))}
      </datalist>
      <datalist id={`${id}-plans`}>
        {plans.map((plan) => (
          <option key={plan} value={plan} />
        ))}
      </datalist>
    </>
  );
}
