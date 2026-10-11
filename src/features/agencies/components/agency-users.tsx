"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/crud/confirm-action";
import { SelectField, TextField } from "@/components/crud/fields";
import { FormDialog } from "@/components/crud/form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import type { AgencySales } from "@/features/sales/pivot";
import { attachUserAction, detachUserAction, saveUserAction } from "@/features/sellers/actions";
import { INITIAL_FORM_STATE } from "@/lib/form-state";
import { cn } from "@/lib/utils";
import { PINNED_CELL, PINNED_TEXT, SalesCells, type OfferColumn } from "./cells";

/** A user that can be associated to an agency, with the agency they are in. */
export interface UserChoice {
  id: number;
  name: string;
  agencyId: number | null;
  agencyName: string | null;
}

/**
 * Rows under an expanded agency: its users, then the people who sold there
 * without being attached, then the buttons that add a user to the agency.
 */
export function AgencyUsers({
  agency,
  types,
  showTotal,
  users,
  columnCount,
}: {
  agency: AgencySales;
  types: OfferColumn[];
  showTotal: boolean;
  /** Every user the app shows, whatever their agency. */
  users: UserChoice[];
  /** Columns of the table, for the row that spans them. */
  columnCount: number;
}) {
  const agencyOf = new Map(users.map((u) => [u.id, u.agencyName]));
  const candidates = users.filter((u) => u.agencyId !== agency.agencyId);

  return (
    <>
      {agency.sellers.map((seller) => {
        const { sellerId } = seller;
        // Agency of someone who sold here without being attached, when they are a user of another one.
        const home = sellerId == null ? null : (agencyOf.get(sellerId) ?? null);
        return (
          <TableRow key={sellerId ?? "unknown"} className={cn("group/row", !seller.attached && "text-muted-foreground")}>
            <TableCell className={cn(PINNED_CELL, "pl-11")}>
              <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-0.5", PINNED_TEXT)}>
                <span>{seller.name}</span>
                {seller.login && <span className="hidden text-xs text-muted-foreground md:inline">{seller.login}</span>}
                {!seller.attached && sellerId != null && (
                  <Badge variant="outline" className="font-normal text-muted-foreground">
                    {home ?? "non rattaché"}
                  </Badge>
                )}
              </div>
            </TableCell>
            <TableCell />
            <SalesCells line={seller} types={types} showTotal={showTotal} />
            <TableCell className="text-right">
              {sellerId != null &&
                (seller.attached ? (
                  <ConfirmAction
                    trigger={
                      <Button variant="ghost" size="sm" className="text-muted-foreground" aria-label={`Retirer ${seller.name} de l'agence`}>
                        Retirer
                      </Button>
                    }
                    title="Retirer de l'agence"
                    description={`« ${seller.name} » reste dans vos utilisateurs, sans agence.`}
                    confirmLabel="Retirer"
                    destructive={false}
                    action={detachUserAction.bind(null, sellerId)}
                  />
                ) : (
                  // A user of another agency changes agency through the dialog below, not in one click.
                  home == null && <AttachButton agencyId={agency.agencyId} userId={sellerId} name={seller.name} />
                ))}
            </TableCell>
          </TableRow>
        );
      })}
      <TableRow className="hover:bg-transparent">
        <TableCell colSpan={columnCount} className="py-3">
          {/* Stuck to the left edge: the cell spans the whole table, wider than a phone. */}
          <div className="sticky left-2 flex w-fit flex-col items-start gap-2 pl-9 sm:flex-row sm:items-center">
            {agency.sellers.length === 0 && <span className="text-muted-foreground">Aucun utilisateur.</span>}
            {candidates.length > 0 && (
              <FormDialog
                trigger={
                  <Button variant="outline" size="sm">
                    Associer un utilisateur
                  </Button>
                }
                title="Associer un utilisateur"
                description={agency.name}
                action={attachUserAction.bind(null, agency.agencyId)}
                submitLabel="Associer"
              >
                {(errors) => (
                  <SelectField
                    name="userId"
                    label="Utilisateur"
                    options={candidates.map((u) => ({ value: u.id, label: `${u.name} — ${u.agencyName ?? "sans agence"}` }))}
                    emptyLabel="Choisir…"
                    required
                    error={errors.userId}
                  />
                )}
              </FormDialog>
            )}
            <FormDialog
              trigger={
                <Button variant="outline" size="sm">
                  Nouvel utilisateur
                </Button>
              }
              title="Nouvel utilisateur"
              description={agency.name}
              action={saveUserAction.bind(null, null)}
              submitLabel="Ajouter"
            >
              {(errors) => (
                <>
                  <input type="hidden" name="agencyId" value={agency.agencyId} />
                  <TextField name="name" label="Nom" error={errors.name} required maxLength={200} autoComplete="off" />
                  <TextField name="login" label="Login" error={errors.login} maxLength={200} autoComplete="off" />
                </>
              )}
            </FormDialog>
          </div>
        </TableCell>
      </TableRow>
    </>
  );
}

/** Associates someone who sold at the agency to it, in one click. */
function AttachButton({ agencyId, userId, name }: { agencyId: number; userId: number; name: string }) {
  const [pending, startTransition] = useTransition();
  const attach = () =>
    startTransition(async () => {
      const formData = new FormData();
      formData.set("userId", String(userId));
      try {
        const result = await attachUserAction(agencyId, INITIAL_FORM_STATE, formData);
        if (result.ok) toast.success(result.message ?? "Fait.");
        else toast.error(result.message ?? "Action impossible.");
      } catch {
        toast.error("Action impossible.", { description: "Une erreur inattendue s'est produite." });
      }
    });
  return (
    <Button
      variant="outline"
      size="sm"
      className="text-foreground"
      disabled={pending}
      onClick={attach}
      aria-label={`Associer ${name} à l'agence`}
    >
      Associer
    </Button>
  );
}
