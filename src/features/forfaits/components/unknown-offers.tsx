"use client";

import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatNumber } from "@/lib/format";
import type { UnknownOffer } from "../service";
import { ForfaitDialog } from "./forfait-dialog";
import type { OfferChoice } from "./offer-choices";

/** Offers the followed agencies sold that the list does not know, each one a click away from being added. */
export function UnknownOffers({ offers, choices }: { offers: UnknownOffer[]; choices: OfferChoice[] }) {
  if (offers.length === 0) return null;
  return (
    <Card size="sm">
      <CardContent className="grid gap-2">
        <p className="flex items-start gap-2 font-medium">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-status-serious" aria-hidden />
          {offers.length === 1
            ? "1 offre vendue dans vos agences ne figure pas dans la liste : ses commandes ne sont pas comptées."
            : `${formatNumber(offers.length)} offres vendues dans vos agences ne figurent pas dans la liste : leurs commandes ne sont pas comptées.`}
        </p>
        <ul className="max-h-60 divide-y overflow-y-auto">
          {offers.map((o) => (
            <li key={o.offer} className="flex items-center gap-3 py-1.5">
              <span className="min-w-0 flex-1 wrap-break-word">
                {o.offer}
                <span className="text-muted-foreground tabular">
                  {" · "}
                  {formatNumber(o.orders)} commande{o.orders > 1 ? "s" : ""}
                </span>
              </span>
              <ForfaitDialog
                designation={o.offer}
                offers={choices}
                trigger={
                  <Button variant="outline" size="sm" aria-label={`Ajouter « ${o.offer} » à la liste`}>
                    Ajouter
                  </Button>
                }
              />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
