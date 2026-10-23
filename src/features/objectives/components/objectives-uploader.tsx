"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import { FileSpreadsheet, Loader2, OctagonX, Upload } from "lucide-react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/crud/fields";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { formatMonth } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ObjectivesOutcome, ObjectivesPreview } from "../service";
import { ObjectivesPreviewPanel, plural } from "./objectives-preview";

/** What the month field holds once a month is chosen: "2026-10". */
const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;

const NO_ANSWER = "Le serveur n'a pas répondu. Réessayez.";

const subscribe = () => () => {};

/** The current month on the viewer's clock, as the month field writes it. */
function browserMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/** Months offered around `current` ("2026-10"): a year back, a quarter ahead, most recent first. */
function monthChoices(current: string): string[] {
  if (!MONTH.test(current)) return [];
  const [year, month] = current.split("-").map(Number);
  return Array.from({ length: 16 }, (_, i) => {
    const date = new Date(Date.UTC(year, month - 1 + 3 - i, 1));
    return date.toISOString().slice(0, 7);
  });
}

/** True for an answer of the upload route; a proxy or a login page in front of it answers something else. */
function isOutcome(value: unknown): value is ObjectivesOutcome {
  if (typeof value !== "object" || value === null) return false;
  const outcome = value as { ok?: unknown; error?: unknown; preview?: unknown };
  if (outcome.ok === true) return typeof outcome.preview === "object" && outcome.preview !== null;
  return outcome.ok === false && typeof outcome.error === "string";
}

async function send(endpoint: string, file: File, month: string, dryRun: boolean): Promise<ObjectivesOutcome> {
  const form = new FormData();
  form.append("file", file);
  form.append("month", month);
  try {
    const response = await fetch(`${endpoint}${dryRun ? "?dryRun=1" : ""}`, { method: "POST", body: form });
    const outcome: unknown = await response.json();
    return isOutcome(outcome) ? outcome : { ok: false, error: NO_ANSWER };
  } catch {
    return { ok: false, error: NO_ANSWER };
  }
}

/**
 * Upload of the objectives workbook of a month: the file is analysed as soon
 * as it is chosen, and nothing is saved before « Enregistrer ».
 */
export function ObjectivesUploader({
  endpoint = "/api/objectifs",
  page = "/objectifs",
  title = "Importer les objectifs du mois",
}: {
  /** Route the workbook is sent to. */
  endpoint?: string;
  /** Page shown once the file is saved, on its month. */
  page?: string;
  title?: string;
} = {}) {
  const router = useRouter();
  const monthId = useId();
  // The server does not know the viewer's clock: the default month appears once the page runs in the browser.
  const currentMonth = useSyncExternalStore(subscribe, browserMonth, () => "");
  const [chosenMonth, setChosenMonth] = useState<string | null>(null);
  const month = chosenMonth ?? currentMonth;
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<"analyzing" | "saving" | null>(null);
  const [preview, setPreview] = useState<ObjectivesPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  /** Number of the latest request: the answer to an older one is dropped. */
  const latest = useRef(0);

  async function analyze(target: File, forMonth: string) {
    const request = ++latest.current;
    setError(null);
    if (!MONTH.test(forMonth)) {
      setBusy(null);
      setPreview(null);
      setError("Choisissez le mois de ces objectifs.");
      return;
    }
    setBusy("analyzing");
    const outcome = await send(endpoint, target, forMonth, true);
    if (request !== latest.current) return;
    setBusy(null);
    setPreview(outcome.ok ? outcome.preview : null);
    setError(outcome.ok ? null : outcome.error);
  }

  function choose(target: File) {
    setFile(target);
    setPreview(null);
    void analyze(target, month);
  }

  function changeMonth(value: string) {
    setChosenMonth(value);
    if (file) void analyze(file, value);
  }

  function reset() {
    latest.current++;
    setFile(null);
    setBusy(null);
    setPreview(null);
    setError(null);
  }

  async function save() {
    if (!file || !preview) return;
    const request = ++latest.current;
    setBusy("saving");
    setError(null);
    const outcome = await send(endpoint, file, month, false);
    if (request !== latest.current) return;
    setBusy(null);
    if (!outcome.ok) {
      setError(outcome.error);
    } else if (!outcome.committed) {
      // Saved from another window in the meantime: the preview now says so.
      setPreview(outcome.preview);
    } else {
      toast.success("Objectifs enregistrés", {
        description: `${formatMonth(outcome.preview.month)} · ${plural(outcome.preview.rows.length, "utilisateur", "utilisateurs")}`,
      });
      // Show the month that was just saved.
      router.push(`${page}?mois=${month}`, { scroll: false });
      router.refresh();
      reset();
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-1.5 justify-self-start">
          <Label htmlFor={monthId}>Mois</Label>
          {/* A list rather than a month field: Firefox has no month picker. */}
          <NativeSelect
            id={monthId}
            value={month}
            onChange={(event) => changeMonth(event.target.value)}
            disabled={busy === "saving"}
            className="w-44"
          >
            {monthChoices(currentMonth).map((choice) => (
              <option key={choice} value={choice}>
                {formatMonth(`${choice}-01`).replace(/^./, (c) => c.toUpperCase())}
              </option>
            ))}
          </NativeSelect>
        </div>

        {file ? (
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <FileSpreadsheet className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="truncate font-medium">{file.name}</span>
            {busy === "analyzing" && (
              <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" aria-hidden /> Analyse…
              </span>
            )}
          </div>
        ) : (
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              const dropped = event.dataTransfer.files[0];
              if (dropped) choose(dropped);
            }}
            className={cn(
              "flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors",
              dragging ? "border-primary bg-muted/60" : "border-border",
            )}
          >
            <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Upload className="size-5" aria-hidden />
            </span>
            <p className="font-medium">Déposez le fichier .xlsx ici</p>
            <Button size="sm" onClick={() => inputRef.current?.click()}>
              Choisir un fichier
            </Button>
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={(event) => {
            const picked = event.target.files?.[0];
            if (picked) choose(picked);
            // The same file can be chosen again after « Annuler ».
            event.target.value = "";
          }}
        />

        {error && (
          <Alert variant="destructive">
            <OctagonX />
            <AlertTitle>Import impossible</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {preview && <ObjectivesPreviewPanel preview={preview} stale={busy === "analyzing"} />}

        {file && (
          <div className="flex flex-wrap items-center gap-2">
            {preview && !preview.duplicateOf && (
              <Button size="sm" onClick={save} disabled={busy != null}>
                {busy === "saving" && <Loader2 className="animate-spin" data-icon="inline-start" />}
                Enregistrer
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={reset} disabled={busy === "saving"}>
              Annuler
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
