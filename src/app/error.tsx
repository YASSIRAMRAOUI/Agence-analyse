"use client";

import { OctagonX } from "lucide-react";
import { useEffect } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Alert variant="destructive" className="max-w-2xl">
      <OctagonX />
      <AlertTitle>Une erreur est survenue</AlertTitle>
      <AlertDescription className="grid gap-3">
        <p>{error.message || "Erreur inattendue."}</p>
        <div>
          <Button size="sm" variant="outline" onClick={() => retry()}>
            Réessayer
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}
