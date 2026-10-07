import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/empty-state";

export default function NotFound() {
  return (
    <EmptyState
      icon={SearchX}
      title="Page introuvable"
      description="Cette agence, cet import ou cette page n'existe pas (ou plus)."
      action={{ label: "Retour au tableau de bord", href: "/" }}
    />
  );
}
