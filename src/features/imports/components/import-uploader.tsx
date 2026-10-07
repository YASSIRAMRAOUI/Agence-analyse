"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import {
  CircleCheck,
  CircleX,
  ClipboardPaste,
  Copy,
  FileText,
  Loader2,
  OctagonX,
  TriangleAlert,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { ImportOutcome } from "@/features/imports/service";
import { OrderReportTable } from "@/features/orders/components/order-report-table";
import { rowsFromRecords } from "@/features/orders/report-rows";
import { formatDateTime, formatMoney, formatNumber, formatRange } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ImportEffect } from "./import-effect";

type Success = Extract<ImportOutcome, { ok: true }>;
type Status = "analyzing" | "ready" | "duplicate" | "error" | "importing" | "imported";

interface UploadItem {
  key: string;
  label: string;
  file?: File;
  text?: string;
  status: Status;
  outcome?: Success;
  error?: string;
  needsPeriod?: boolean;
  /** Dates entered by hand when the export does not state them. */
  period?: { start: string; end: string };
}

export function ImportUploader() {
  const router = useRouter();
  const [items, setItems] = useState<UploadItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [pasted, setPasted] = useState("");
  const [bulkImporting, setBulkImporting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextKey = useRef(0);

  const update = (key: string, patch: Partial<UploadItem>) =>
    setItems((list) => list.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  async function send(item: UploadItem, dryRun: boolean): Promise<ImportOutcome> {
    const form = new FormData();
    if (item.file) {
      form.append("file", item.file);
      form.append("capturedAt", String(item.file.lastModified));
    } else if (item.text) {
      form.append("text", item.text);
    }
    if (item.period) {
      form.append("periodStart", item.period.start);
      form.append("periodEnd", item.period.end);
    }
    try {
      const response = await fetch(`/api/imports${dryRun ? "?dryRun=1" : ""}`, { method: "POST", body: form });
      return (await response.json()) as ImportOutcome;
    } catch {
      return { ok: false, fileName: item.label, error: "Le serveur n'a pas répondu. Vérifiez qu'il est démarré." };
    }
  }

  async function analyze(item: UploadItem) {
    update(item.key, { status: "analyzing", error: undefined });
    const outcome = await send(item, true);
    if (!outcome.ok) {
      update(item.key, { status: "error", error: outcome.error, needsPeriod: outcome.needsPeriod, outcome: undefined });
    } else {
      update(item.key, { status: outcome.preview.duplicateOf ? "duplicate" : "ready", outcome, needsPeriod: false });
    }
  }

  function add(entries: Omit<UploadItem, "key" | "status">[]) {
    const created = entries.map((entry) => ({ ...entry, key: String(nextKey.current++), status: "analyzing" as const }));
    setItems((list) => [...created, ...list]);
    created.forEach((item) => void analyze(item));
  }

  async function commit(item: UploadItem): Promise<Success | null> {
    update(item.key, { status: "importing" });
    const outcome = await send(item, false);
    if (!outcome.ok) {
      update(item.key, { status: "error", error: outcome.error });
      toast.error(`${item.label} : import impossible`, { description: outcome.error });
      return null;
    }
    update(item.key, { status: outcome.committed ? "imported" : "duplicate", outcome });
    return outcome.committed ? outcome : null;
  }

  /** Other previews were computed before this import: refresh their statistics. */
  function refreshPending(except: string[]) {
    for (const other of items) {
      if (!except.includes(other.key) && (other.status === "ready" || other.status === "duplicate")) void analyze(other);
    }
  }

  async function importOne(item: UploadItem) {
    const result = await commit(item);
    if (!result) return;
    toast.success(`${item.label} importé`, { description: <ImportEffect stats={result.preview.stats} /> });
    router.refresh();
    refreshPending([item.key]);
  }

  async function importAll() {
    setBulkImporting(true);
    // Oldest capture first, so that statistics read naturally.
    const ready = items
      .filter((i) => i.status === "ready")
      .sort((a, b) => (a.file?.lastModified ?? Infinity) - (b.file?.lastModified ?? Infinity));
    let done = 0;
    for (const item of ready) if (await commit(item)) done++;
    setBulkImporting(false);
    if (done > 0) {
      toast.success(`${done} fichier${done > 1 ? "s" : ""} importé${done > 1 ? "s" : ""}`);
      router.refresh();
      refreshPending(ready.map((i) => i.key));
    }
  }

  const readyCount = items.filter((i) => i.status === "ready").length;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Importer un export</CardTitle>
          <CardDescription>
            Rapport « Commandes Distributeur » enregistré depuis Firefox (Fichier ▸ Enregistrer sous… ▸ « Fichiers texte »).
            Chaque fichier est analysé et vérifié avant import ; rien n&apos;est enregistré sans votre confirmation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="files">
            <TabsList>
              <TabsTrigger value="files">
                <Upload /> Fichiers
              </TabsTrigger>
              <TabsTrigger value="paste">
                <ClipboardPaste /> Coller le texte
              </TabsTrigger>
            </TabsList>
            <TabsContent value="files">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const files = Array.from(e.dataTransfer.files);
                  if (files.length) add(files.map((file) => ({ label: file.name, file })));
                }}
                className={cn(
                  "flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors",
                  dragging ? "border-primary bg-muted/60" : "border-border",
                )}
              >
                <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Upload className="size-5" />
                </span>
                <div className="space-y-1">
                  <p className="font-medium">Déposez vos fichiers .txt ici</p>
                  <p className="text-sm text-muted-foreground">Un ou plusieurs exports à la fois (rattrapage de plusieurs jours possible).</p>
                </div>
                <Button size="sm" onClick={() => inputRef.current?.click()}>
                  Choisir des fichiers
                </Button>
                <input
                  ref={inputRef}
                  type="file"
                  accept=".txt,text/plain"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    if (files.length) add(files.map((file) => ({ label: file.name, file })));
                    e.target.value = "";
                  }}
                />
              </div>
            </TabsContent>
            <TabsContent value="paste" className="grid gap-3">
              <Textarea
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                placeholder="Sur la page du rapport : Ctrl+A puis Ctrl+C, puis collez ici (Ctrl+V)…"
                rows={8}
                className="font-mono text-xs"
              />
              <div>
                <Button
                  size="sm"
                  disabled={!pasted.trim()}
                  onClick={() => {
                    add([{ label: "Texte collé", text: pasted }]);
                    setPasted("");
                  }}
                >
                  Analyser le texte
                </Button>
              </div>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      {items.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">
            {items.length} fichier{items.length > 1 ? "s" : ""} analysé{items.length > 1 ? "s" : ""}
          </span>
          <div className="ml-auto flex gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={bulkImporting}
              onClick={() => setItems((list) => list.filter((i) => i.status === "analyzing" || i.status === "importing"))}
            >
              Vider la liste
            </Button>
            <Button size="sm" disabled={readyCount === 0 || bulkImporting} onClick={importAll}>
              {bulkImporting ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Upload data-icon="inline-start" />}
              {readyCount === 0 ? "Aucun fichier prêt" : readyCount === 1 ? "Importer le fichier prêt" : `Importer les ${readyCount} fichiers prêts`}
            </Button>
          </div>
        </div>
      )}

      {items.map((item) => (
        <UploadCard
          key={item.key}
          item={item}
          busy={bulkImporting}
          onImport={() => importOne(item)}
          onRemove={() => setItems((list) => list.filter((i) => i.key !== item.key))}
          onPeriod={(period) => {
            const next = { ...item, period };
            update(item.key, { period });
            void analyze(next);
          }}
        />
      ))}
    </div>
  );
}

function UploadCard({
  item,
  busy,
  onImport,
  onRemove,
  onPeriod,
}: {
  item: UploadItem;
  busy: boolean;
  onImport: () => void;
  onRemove: () => void;
  onPeriod: (period: { start: string; end: string }) => void;
}) {
  const preview = item.outcome?.preview;
  const failedChecks = preview?.checks.filter((c) => !c.ok) ?? [];
  const working = item.status === "analyzing" || item.status === "importing";

  return (
    <Card size="sm" className="px-1">
      <CardHeader>
        <CardTitle className="flex min-w-0 items-center gap-2">
          <FileText className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate">{item.label}</span>
          <StatusBadge status={item.status} warnings={failedChecks.length > 0} />
        </CardTitle>
        {preview && (
          <CardDescription>
            {preview.reportTitle ?? preview.datasetLabel}
            {item.file && ` · enregistré le ${formatDateTime(new Date(item.file.lastModified))}`}
          </CardDescription>
        )}
        <CardAction className="flex gap-1">
          {item.status === "ready" && (
            <Button size="sm" onClick={onImport} disabled={busy}>
              Importer
            </Button>
          )}
          {item.status === "imported" && item.outcome?.importId && (
            <Button asChild size="sm" variant="outline">
              <Link href={`/imports/${item.outcome.importId}`}>Voir l&apos;import</Link>
            </Button>
          )}
          {!working && (
            <Button size="icon-sm" variant="ghost" onClick={onRemove} aria-label="Retirer de la liste">
              <CircleX />
            </Button>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-4">
        {item.status === "error" && (
          <Alert variant="destructive">
            <OctagonX />
            <AlertTitle>Fichier non importable</AlertTitle>
            <AlertDescription>{item.error}</AlertDescription>
          </Alert>
        )}
        {item.needsPeriod && <PeriodForm onSubmit={onPeriod} />}

        {preview && (
          <>
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <Fact label="Jour(s) couvert(s)">
                {preview.period ? formatRange(preview.period.start, preview.period.end) : "—"}
                {preview.period?.label && <span className="text-muted-foreground"> ({preview.period.label})</span>}
              </Fact>
              <Fact label="Commandes">
                {formatNumber(preview.rowCount)}
                {preview.expectedRowCount != null && preview.expectedRowCount !== preview.rowCount && (
                  <span className="text-delta-down"> / {formatNumber(preview.expectedRowCount)} annoncées</span>
                )}
              </Fact>
              <Fact label="Montant total">{formatMoney(preview.totalAmountCents)}</Fact>
              <Fact label={item.status === "imported" ? "Résultat" : "Effet de l'import"}>
                {preview.duplicateOf ? "aucun (déjà importé)" : <ImportEffect stats={preview.stats} />}
              </Fact>
            </dl>

            {preview.duplicateOf && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Copy className="size-4" /> Ce contenu a déjà été importé le {formatDateTime(preview.duplicateOf.importedAt)}.
                <Link href={`/imports/${preview.duplicateOf.id}`} className="underline">
                  Voir l&apos;import
                </Link>
              </p>
            )}

            {preview.checks.length > 0 && (
              <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
                {preview.checks.map((c) => (
                  <li key={c.label} className="flex items-center gap-1.5">
                    {c.ok ? (
                      <CircleCheck className="size-4 text-status-good" aria-label="Contrôle réussi" />
                    ) : (
                      <TriangleAlert className="size-4 text-status-serious" aria-label="Contrôle en échec" />
                    )}
                    {c.label}
                    {c.ok ? (
                      <span className="text-muted-foreground">: {c.actual}</span>
                    ) : (
                      <span className="text-delta-down">
                        : {c.actual} lu(s), {c.expected} attendu(s)
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {(preview.warnings.length > 0 || preview.rowIssues.length > 0) && (
              <Alert>
                <TriangleAlert />
                <AlertTitle>À vérifier</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc pl-4">
                    {preview.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                    {preview.rowIssues.map((i) => (
                      <li key={`row-${i.row}`}>
                        Ligne {i.row} ignorée : {i.message}
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            {preview.records.length > 0 && (
              <details className="group rounded-lg border">
                <summary className="cursor-pointer px-3 py-2 text-sm font-medium select-none">
                  Aperçu des lignes ({formatNumber(preview.rowCount)})
                </summary>
                <div className="border-t p-3">
                  <OrderReportTable
                    rows={rowsFromRecords(preview.records)}
                    exportName={`apercu_${preview.period?.start ?? "import"}`}
                    pageSize={25}
                  />
                  {preview.records.length < preview.rowCount && (
                    <p className="pt-2 text-xs text-muted-foreground">
                      {formatNumber(preview.records.length)} premières lignes affichées.
                    </p>
                  )}
                </div>
              </details>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function StatusBadge({ status, warnings }: { status: Status; warnings: boolean }) {
  switch (status) {
    case "analyzing":
    case "importing":
      return (
        <Badge variant="outline" className="font-normal">
          <Loader2 className="animate-spin" /> {status === "analyzing" ? "Analyse…" : "Import…"}
        </Badge>
      );
    case "ready":
      return warnings ? (
        <Badge variant="outline" className="font-normal">
          <TriangleAlert className="text-status-serious" /> Prêt, à vérifier
        </Badge>
      ) : (
        <Badge variant="outline" className="font-normal">
          <CircleCheck className="text-status-good" /> Prêt à importer
        </Badge>
      );
    case "duplicate":
      return (
        <Badge variant="secondary" className="font-normal">
          <Copy /> Déjà importé
        </Badge>
      );
    case "error":
      return (
        <Badge variant="outline" className="font-normal">
          <OctagonX className="text-status-critical" /> Illisible
        </Badge>
      );
    case "imported":
      return (
        <Badge className="font-normal">
          <CircleCheck /> Importé
        </Badge>
      );
  }
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function PeriodForm({ onSubmit }: { onSubmit: (period: { start: string; end: string }) => void }) {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (start) onSubmit({ start, end: end || start });
      }}
    >
      <label className="grid gap-1 text-sm">
        Du
        <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} required className="h-8" />
      </label>
      <label className="grid gap-1 text-sm">
        Au (facultatif)
        <Input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} className="h-8" />
      </label>
      <Button type="submit" size="sm">
        Analyser à nouveau
      </Button>
    </form>
  );
}
