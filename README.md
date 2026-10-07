# Agence Analyse

Web platform to follow the daily activity of points of sale (agences) from the
Salesforce report **« Commandes Distributeur »**. Each day you upload the report
export (`.txt`); the platform checks it, stores it with its history, and shows
progress per day, per agency and per seller.

The interface is in French; code and documentation are in English.

## Quick start

Requirements: Node.js 22 or later (developed on Node 24).

```bash
npm install
npm run dev
```

Open http://localhost:3000, go to **Imports** and drop the day's export. No
database to install: an embedded PostgreSQL (PGlite) is created in `./data/`
on first use. The first page load after starting the server takes a few
seconds while it starts.

## Daily workflow

1. In Salesforce, open the report « Commandes Distributeur Aujourd'hui ».
2. In **Firefox**: *Fichier ▸ Enregistrer sous…* and choose the type
   **« Fichiers texte »**. (Alternative: select the whole page with Ctrl+A,
   copy it, and paste it into the **Coller le texte** tab.)
3. In the app, **Imports ▸ Fichiers**: drop the file. It is analysed first:
   - the rows found are compared with the totals printed in the report
     (number of records, *Total Montant*, *Avec portabilité*);
   - the preview shows what the import will change (new, updated, removed orders);
   - a file that was already imported is detected and ignored.
4. Click **Importer**. Several files can be imported at once (catching up on
   several days).

Rules worth knowing:

- **The most recent export of a day wins.** Re-uploading a later export of the
  same day updates statuses (e.g. *Activation* → *Activée*) and flags orders
  that disappeared from the report as *retirées* (cancelled during the day).
  An older export uploaded afterwards does not override a newer one; the
  export time is the file's modification time.
- **A day without an export is "no data", not "zero orders"**: charts show a
  gap and averages only use days that have data.
- Deleting an import (Imports ▸ the file ▸ *Supprimer l'import*) recomputes the
  orders from the remaining imports. Agency details are never touched.
- The original file of every import is kept and can be downloaded again.

## What you can see

| Tab | Content |
| --- | --- |
| **Tableau de bord** | The day's orders, amount, active agencies and sellers, pending activations, each compared with the previous day and the 7-day average; 30-day chart; ranking of the day's agencies; alerts (agencies active recently but silent today, agencies without orders for 7+ days, first orders, pending activations); offers; month to date vs last month. |
| **Agences** | One row per agency over any period (presets or custom dates): orders and change vs the previous period, daily trend, acquisitions/migrations, amount, active days, last order, monthly target. Click an agency for its page: KPIs, daily chart, offers, sellers, orders, and its editable **fiche** (zone, city, manager, phone, monthly target, notes, followed or not). |
| **Vendeurs** | The same per seller (the report's *Créé par*), with the agencies they sell for. |
| **Commandes** | Every order with filters (period, type, status, offer family, agency, seller) and search. |
| **Imports** | Upload, preview, history, checks and original files. |

Every table can be sorted, searched, its columns chosen, and exported to CSV
(opens in Excel). Every chart has a table view.

## Data storage

- **Default — embedded PostgreSQL (PGlite)** in `./data/pglite`. Nothing to
  install. One process at a time: stop `npm run dev` before using the
  command-line import. Back it up by copying `./data/` while the app is stopped.
- **PostgreSQL server** — recommended for durable or shared use:

  ```bash
  docker compose up -d
  # .env.local
  DATABASE_URL=postgres://agenc:agenc@localhost:5432/agenc
  ```

  Migrations are applied automatically when the app starts using the database.

`./data/` and `./samples/` are ignored by git: exports contain customer names
and phone numbers. **There is no login yet** — do not expose the app on the
internet before adding authentication.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server on http://localhost:3000 |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Unit and integration tests (Vitest) |
| `npm run typecheck` / `npm run lint` | Static checks |
| `npm run import -- [--dry-run] <files…>` | Import exports from the command line (same checks as the web page) |
| `npm run db:generate` | Create a migration after editing `src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations explicitly |

Environment variables: `DATABASE_URL` (PostgreSQL), `PGLITE_DATA_DIR`
(embedded database folder), `APP_TIME_ZONE` (business time zone used to turn
timestamps into days on the server, default `Africa/Casablanca`).

## Deploying on a server

`deploy/` runs the app on an Ubuntu/Debian server with Docker: PostgreSQL, the
app, and Caddy in front for HTTPS (automatic certificate) and a login on every
page. On the server, from a clone of this repository:

```bash
bash deploy/install.sh   # asks for the domain, login and password; installs Docker if needed
bash deploy/update.sh    # later: pull the latest code and restart
```

On a server that already runs **k3s** (its Traefik owns ports 80/443), use
`bash deploy/k3s/install.sh` and `bash deploy/k3s/update.sh` instead: the app
and its PostgreSQL run in the `agence-analyse` namespace, the cluster's Traefik
serves the domain behind the same login, and cert-manager issues the
certificate (the first ClusterIssuer whose name contains "prod", or `ISSUER=…`).

The domain must point to the server (DNS `A` record) before the first start.
The database is dumped every night to `deploy/backups/` (30 days kept);
`deploy/.env` holds the generated passwords and is never committed.

## Architecture

| Layer | Choice |
| --- | --- |
| App | Next.js 16 (App Router, Cache Components), React 19, TypeScript |
| UI | Tailwind CSS 4, shadcn/ui (Radix), TanStack Table, Recharts |
| Data | PostgreSQL through Drizzle ORM (PGlite embedded, or any PostgreSQL server) |
| Tests | Vitest, with an in-memory PGlite for database tests |

```
src/
  app/                    Pages (one folder per tab) and API routes
  components/             Shared UI: app shell, data table, charts, KPI tiles, filters
  db/                     Drizzle schema, database client, migrations helper
  features/
    imports/              Upload pipeline: decode → parse → check → preview/commit, history
    orders/               "Commandes Distributeur" report mapping, persistence, analytics
    agencies/ sellers/    Per-entity queries, agency form
  lib/
    salesforce/           Parser for Salesforce reports saved as text, value parsers
    dates.ts format.ts    ISO dates, French formatting
drizzle/                  SQL migrations (generated)
scripts/                  Command-line import and migrations
tests/                    Anonymised fixture and test helpers
```

**Parsing.** Firefox's text export wraps lines at 72 columns and writes links as
`text <url>`, so a wrapped line looks like a new row. The parser
(`src/lib/salesforce/report-parser.ts`) rebuilds rows from the tab structure:
every row has `columns − 1` tabs, and the real row break inside each
boundary cell is the newline that is outside a link, could not have been
produced by wrapping, and is followed by an order number. It also reads the
report title, date filter, summary totals and filters. The tests check it
against an anonymised copy of a real export (byte-for-byte wrapping model)
and against randomly generated exports.

**Storage.** Each import keeps its file and its rows (`order_snapshots`, the
history). The `orders` table is a projection of the snapshots — latest capture
wins, absent from the latest export of its day = removed — recomputed after
each import or deletion. `agencies`, `sellers` and `customers` are created
automatically from the reports; agencies carry the static information edited
in the app (plus an `attributes` JSON column reserved for custom fields).

## Extending

- **A new tab**: add a folder under `src/app/` and an entry in
  `src/components/app-shell/navigation.ts`. Data pages read the database with
  `getRequestDb()` inside a `<Suspense>` boundary (see existing pages).
- **A new column in a table**: edit `src/db/schema.ts`, run
  `npm run db:generate`, commit the generated migration.
- **A new kind of daily file** (another Salesforce report): describe its
  columns like `src/features/orders/report.ts` (the parser is generic), store
  it like `src/features/orders/ingest.ts`, and route it in
  `src/features/imports/service.ts`.
- **Report columns changed in Salesforce**: columns are matched by their
  header label; unknown columns are kept (and reported as a warning), missing
  optional ones are reported, missing key columns block the import.
