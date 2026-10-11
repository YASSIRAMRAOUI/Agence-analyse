"use client";

import { startTransition, useActionState, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { INITIAL_FORM_STATE, type FormAction, type FormState } from "@/lib/form-state";
import { cn } from "@/lib/utils";

/**
 * Dialog around a form bound to a server action: shows the action's message,
 * the errors per field, and closes on success. The fields are rendered by
 * `children` with the errors of the last submission (see ./fields.tsx).
 */
export function FormDialog({
  trigger,
  title,
  description,
  action,
  submitLabel = "Enregistrer",
  className,
  children,
}: {
  /** Element that opens the dialog (a button). */
  trigger: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  action: FormAction;
  submitLabel?: string;
  className?: string;
  children: (errors: Record<string, string>) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className={cn("max-h-[90dvh] overflow-y-auto sm:max-w-lg", className)}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {/* Remounted at each opening so the fields start from the saved values. */}
        {open && (
          <ActionForm action={action} submitLabel={submitLabel} onSaved={() => setOpen(false)}>
            {children}
          </ActionForm>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ActionForm({
  action,
  submitLabel,
  onSaved,
  children,
}: {
  action: FormAction;
  submitLabel: string;
  onSaved: () => void;
  children: (errors: Record<string, string>) => React.ReactNode;
}) {
  // Feedback is given when the action resolves rather than in an effect: a successful
  // action refreshes the page, which can unmount this form before an effect would run.
  const [state, dispatch, pending] = useActionState<FormState, FormData>(async (previous, formData) => {
    let next: FormState;
    try {
      next = await action(previous, formData);
    } catch {
      next = { ok: false, message: "Une erreur inattendue s'est produite. Réessayez.", errors: {} };
    }
    if (next.message) (next.ok ? toast.success : toast.error)(next.message);
    if (next.ok) onSaved();
    return next;
  }, INITIAL_FORM_STATE);

  return (
    <form
      className="grid gap-4"
      // Submitted by hand: a form `action` would reset the fields after an error.
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => dispatch(formData));
      }}
    >
      {children(state.errors)}
      {state.errors.form && <p className="text-sm text-destructive">{state.errors.form}</p>}
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? "Enregistrement…" : submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
