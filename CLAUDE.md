@AGENTS.md

# Project notes

Agency activity analytics built on daily Salesforce report exports (see README.md).

- UI text is French; code, comments and docs are English.
- Next.js 16 with Cache Components: data pages render a static shell and stream
  data inside `<Suspense>`. Server code that queries the database from a page or
  route handler must use `getRequestDb()` (`src/db/request.ts`), never `getDb()`
  directly — PGlite reads the clock during queries, which prerendering rejects.
  Scripts, tests and server actions use `getDb()` / `openDatabase()`.
- Timestamps shown in client components go through `<LocalDateTime>` (server and
  browser can disagree on Africa/Casablanca's offset). Calendar days are ISO
  strings formatted in UTC.
- Real report exports and the business workbooks (`data/`, `samples/`,
  `tables/`) contain customer and employee personal data: never commit them,
  never copy their names into code, tests or docs. Tests use the anonymised
  fixture in `tests/fixtures/` and the generators in `tests/helpers/`
  (`firefox-text.ts` for reports, `xlsx.ts` for workbooks).
- The tabs are the ones the user asked for and nothing more: Tableau de bord,
  Agences, Utilisateurs, Forfaits, Autres équipes, Comparaison, and under
  « Données » Objectifs and Rapport quotidien. Keep the UI minimal; no settings
  screens (defaults live in code).
- Autres équipes and Comparaison read the teams file of the month (objectives
  layout, one « DSM » per supervisor): each DSM is a team, the user's own is
  the one whose people are mostly users of the app (`src/features/teams`).
- Every figure is restricted to the followed agencies (`agencies.isActive`,
  "mes agences"); reports keep all agencies. A sale is defined once
  (`isSale` in `src/features/tracking/rules.ts` + an offer known to the
  forfaits list) and counted in TypeScript (`sales/pivot.ts`,
  `tracking/compute.ts`, both pure), never in SQL.
- Reference data (agencies, users, forfaits) lives in the database and is
  edited in the app; `src/db/seed.ts` loads the initial lists once. The
  spreadsheets in `tables/` explain the process: they are not data to import.
- A reference tab = service (throws `UserError` for what the user can fix) →
  `"use server"` actions built with `runFormAction` / `runAction`
  (`src/lib/form-action.ts`) → client table with `FormDialog` /
  `ConfirmAction` (`src/components/crud`). `src/features/forfaits` is the
  reference.
- Never type invisible characters (no-break spaces, BOM, combining accents)
  literally in source files: use `\u` escapes.
- Schema changes: edit `src/db/schema.ts`, then `npm run db:generate`.
- Checks: `npm run typecheck`, `npm run lint`, `npm test`.
