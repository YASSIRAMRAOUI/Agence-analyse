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
- Real report exports contain customer personal data: never commit them. Tests
  use the anonymised fixture in `tests/fixtures/` and the generator in
  `tests/helpers/firefox-text.ts`.
- Schema changes: edit `src/db/schema.ts`, then `npm run db:generate`.
- Checks: `npm run typecheck`, `npm run lint`, `npm test`.
