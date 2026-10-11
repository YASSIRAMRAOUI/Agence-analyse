"use client";

import { Download, Loader2 } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadExcel, type ExcelSheet } from "@/lib/excel";
import { cn } from "@/lib/utils";

/** Saves a table as an Excel file. The sheet is built when the button is pressed, from what is shown at that moment. */
export function ExcelButton({
  fileName,
  sheet,
  label,
  className,
}: {
  /** Name of the file, without extension. */
  fileName: string;
  sheet: () => ExcelSheet;
  /** What is exported, for screen readers: "Exporter <label> en Excel". */
  label: string;
  className?: string;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      className={cn(className)}
      disabled={pending}
      aria-label={`Exporter ${label} en Excel`}
      onClick={() =>
        startTransition(async () => {
          try {
            await downloadExcel(fileName, sheet());
          } catch {
            toast.error("Export impossible", { description: "Le fichier Excel n'a pas pu être créé. Réessayez." });
          }
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Download data-icon="inline-start" />} Excel
    </Button>
  );
}
