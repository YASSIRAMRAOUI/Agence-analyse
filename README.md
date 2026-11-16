# Agence Analyse

Web platform for a supervisor to follow the sales of their points of sale
(agences) and of the people who work there (utilisateurs, "CDC"). It has two
inputs:

- the **daily report** « Commandes Distributeur » exported from Salesforce
  (`.txt`), uploaded every day: it is checked and stored with its history;
- the **monthly objectives** (an Excel workbook), uploaded once a month, also
  with their history.

The agencies, their users and the forfaits (the offers that are sold) are
stored in the database and edited in the app. From all this the dashboard
shows what each agency did each day and each week, by forfait, and how the
month stands against its objectives.

The interface is in French; code and documentation are in English.

## Quick start

Requirements: Node.js 22 or later (developed on Node 24).

```bash
npm install
npm run dev
```

Open http://localhost:3000. No database to install: an embedded PostgreSQL
(PGlite) is created in `./data/` on first use, with the agencies and the
forfaits list already in it (see *Reference data*). The first page load after
starting the server takes a few seconds while it starts.

## Daily workflow

1. In Salesforce, open the report « Commandes Distributeur Aujourd'hui ».
2. In **Firefox**: *Fichier ▸ Enregistrer sous…* and choose the type
   **« Fichiers texte »**. (Alternative: select the whole page with Ctrl+A,
   copy it, and paste it into the **Coller le texte** tab.)
3. In the app, **Rapport quotidien ▸ Fichiers**: drop the file. It is analysed first:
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
- Deleting an import (Rapport quotidien ▸ the file ▸ *Supprimer l'import*)
  recomputes the orders from the remaining imports.
- The original file of every import is kept and can be downloaded again.

## Tabs

| Tab | Content |
| --- | --- |
| **Tableau de bord** | One month, optionally one forfait: sales of the month, of the last day and of the week; sales per day or per week by agency (chart); sales per agency by forfait (chart); the detail table agency → user by forfait, for the month, a chosen day or a chosen week; beside it a donut by forfait for all the agencies or the one chosen, listing each forfait's désignations with their exact figures; and, when the month has objectives, realised / objective and the projected rate per agency and user (the main objectives, or all of them). Every table downloads as an Excel file. |
| **Agences** | My agencies only: name, number of users, sales by forfait over any period (presets or custom dates, one forfait or all). Click an agency to see the users who work there and what each sold; add, edit or remove an agency; associate or remove a user. |
| **Utilisateurs** | The users, their login and their agency: add, edit, merge (two spellings of the same person), delete. |
| **Forfaits** | The list « Désignation · Offre · Forfait »: add, edit, delete; offers sold but missing from the list are shown to be added. |
| **Objectifs** | Upload of the monthly objectives workbook (preview first), the objectives in force for a month, and the history of uploads. |
| **Rapport quotidien** | Upload, preview, history, checks and original files of the daily report. |

Rules worth knowing:

- **My agencies.** Reports list every agency of the distributor and stay
  complete in the database, but every figure is restricted to the agencies of
  the **Agences** tab. Removing an agency there only stops following it.
- **A sale** is an order whose « Offre » is in the forfaits list, except the
  migrations that are not sales (postpaid to postpaid or prepaid, FTTH to
  ADSL, 5G to 4G). An offer missing from the list is counted nowhere until it
  is added in **Forfaits**.
- **Dashboard offers.** Prépayé and Service stay in the forfaits list so that
  their orders are recognised, but the dashboard neither shows nor counts
  them (`SIDE_OFFERS` in `src/features/dashboard/view.ts`).
- **Who sold what.** An agency counts the orders made at its point of sale
  (the POS code of the order), whoever sold. Against objectives, a user counts
  all their orders, wherever they were made.
- **Users and report names.** The report names people by their Salesforce
  display name (« Créé par »). A user is recognised when the report writes the
  same words in another order; otherwise merge the two lines in
  **Utilisateurs**. Someone who sold at one of my agencies without being a
  user yet appears there without agency.
- **Objectives workbook.** One sheet with a header row `PDV` (and optionally
  `Code POS`), `Nom & Prénom`, `LOGIN`, then one column per objective
  (`PSP V`, `I-DAR`, `FTTH`…). Lines of other agencies are ignored; a user
  the app does not know yet is created in their agency. The latest upload of a
  month is the one in force; deleting it brings the previous one back.
- **Counting against objectives.** Each objective column counts the sales of
  the offer of the same name; the known columns have their rule in
  `src/features/objectives/defaults.ts` (FLEXI is PSP at the forfait 49, HOME
  is I-DAR + 5G + FTTH + ADSL…).
- **Pace.** Working days are Monday to Saturday. With sales known up to a
  day: *temps écoulé* = worked days ÷ working days of the month,
  *atterrissage* = realised ÷ temps écoulé, *TRO prévu* = atterrissage ÷
  objective.

## Reference data

A new database starts with the agencies and the forfaits list of
`src/db/seed-data.ts`. Each part is loaded once: what is changed or deleted in
the app afterwards never comes back. Users are personal data and are not in the
code: when `data/seed/utilisateurs.json` exists (git-ignored), it is loaded the
same way:

```json
[{ "agence": "ATLAS", "nom": "NOM PRÉNOM", "login": "p.nom@exemple" }]
```

Otherwise users are added in **Utilisateurs**, or created by the first
objectives upload.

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

`./data/`, `./samples/` and `./tables/` are ignored by git: exports contain
customer names and phone numbers, and the workbooks name employees. The app
itself has no login: the deployment below puts one in front of every page.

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
certificate (the first ClusterIssuer whose name contains "prod", or `ISSUER=…`;
on a cluster without any, install.sh installs cert-manager and the Let's
Encrypt issuer of `deploy/k3s/cluster/`). The image is built on the server by
BuildKit (installed as the `buildkit` service; Docker is not needed).
The resources are plain manifests in `deploy/k3s/manifests/` (kustomize); the
scripts write this server's domain, issuer and image tag to
`deploy/k3s/site/` (not committed) and run `kubectl apply -k deploy/k3s/site`.

The domain must point to the server (DNS `A` record) before the first start.
The database is dumped every night to `deploy/backups/` (30 days kept);
`deploy/.env` holds the generated passwords and is never committed.

### On a host shared with other projects

`deploy/shared-host/` runs the app as the Compose project `agence-analyse`
(its own network, CPU and memory limits on every container) behind the host's
Caddy, which owns ports 80/443 for every project:

```bash
bash deploy/shared-host/install.sh   # generates .env, builds, starts db + app on 127.0.0.1:8201, installs the timers
bash deploy/shared-host/restore.sh deploy/shared-host/backups/<file>.sql.gz   # replaces the data (backs up first)
```

The image is built by a builder of its own limited to 4 CPUs and 4 GB, so the
other projects keep the rest of the host. The site itself is
`/etc/caddy/sites/agence.caddy` (model: `agence.caddy.example`). Nothing else on
the host is touched: no port 80/443, no firewall rule, no global Docker cleanup.
`agence-backup.timer` dumps the database every night (30 days kept) and
`agence-deploy.timer` deploys `main` as below.

### CI/CD

- **CI** — `.github/workflows/ci.yml` runs typecheck, lint, tests and build on
  every push to `main` and every pull request.
- **CD** — on a k3s server, the `agence-deploy` systemd timer (set up by
  `install.sh`) runs `deploy/k3s/auto-deploy.sh` every 2 minutes: when `main`
  has moved, it backs up the database and runs `update.sh`. The image build
  runs the lint and the tests (`Dockerfile`), so a commit that fails them is
  never rolled out and the site keeps the previous version. Nothing connects
  into the server: it pulls with its read-only GitHub deploy key.
  Log: `/var/log/agence-deploy.log`; pause: `systemctl stop agence-deploy.timer`.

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
  components/             Shared UI: app shell, data table, CRUD kit, filters
  db/                     Drizzle schema, database client, seed
  features/
    imports/              Daily report: decode → parse → check → preview/commit, history
    orders/               "Commandes Distributeur" report mapping and persistence
    sales/                Sales of the followed agencies: query and pivots (agency, user, day, week)
    dashboard/            The dashboard's charts and tables
    agencies/ sellers/ forfaits/   The three reference tabs (service → actions → components)
    objectives/           Monthly workbook: reader, upload with history, counting rules
    tracking/             Month against objectives: working days, counting rules, computation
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
each import or deletion. Agencies and sellers met in reports are created
automatically (agencies unfollowed, sellers without agency). Objectives
uploads are stored the same way (`imports`, dataset "objectives") and the
`objectives` table is the projection of the latest upload of each month.

**Figures.** Sales are counted in TypeScript, not in SQL: each order is
classified through the forfaits list (`tracking/classify.ts`), then
`sales/pivot.ts` (dashboard, agencies) and `tracking/compute.ts` (objectives)
aggregate in one pass. Both are pure and unit-tested.

## Extending

- **A new reference tab**: copy `src/features/forfaits` (service → server
  actions → table with dialogs) and its page; `src/components/crud` and
  `src/lib/form-action.ts` hold the shared form plumbing.
- **A new objective column**: nothing to do when it is named like an offer of
  the forfaits list; otherwise add its rule to
  `src/features/objectives/defaults.ts`.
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
