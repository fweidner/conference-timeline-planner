# Conference Timeline Planner

A Gantt-based planning tool for a conference organising committee, first used for ISMAR 2027. Built with SvelteKit (adapter-node), TypeScript and SQLite. The chart is custom HTML and SVG, with no Gantt library.

- **Updating the live app: [UPDATE.md](UPDATE.md)**
- Brief: [docs/PROMPT.md](docs/PROMPT.md)
- First deploy to Uberspace, backups, operations: [docs/DEPLOY.md](docs/DEPLOY.md)
- Why the seed differs from the 2026 sheet: [docs/validation-2026.md](docs/validation-2026.md)
- Visual directions (milestone 3): [docs/mockups/directions.html](docs/mockups/directions.html). Screen mockups: [docs/mockups/screens.html](docs/mockups/screens.html). Rebuild both with `node docs/mockups/build.mjs`.

## Development

Requires Node 22 or newer. All scripts run from PowerShell and from Git Bash.

```
npm install
npm run seed                                # loads seed/ismar2027.json + seed/holidays.json into ./data/gantt.sqlite
npm run create-admin -- yourname           # prompts for a password
npm run dev                                 # http://localhost:5173
```

Set `DATABASE_PATH` to use a different database file (see `.env.example`). Migrations run automatically when the app starts; `npm run migrate` runs them by hand.

| Script | What it does |
|---|---|
| `npm run check` | Type check, lint and unit tests |
| `npm test` | Unit tests (Vitest): engine, validation, placeholders, version conflicts, recurrence, heatmap, import, iCal, snapshots, … |
| `npm run test:e2e` | Builds, then runs Playwright against a fresh seeded database: the smoke test and an axe WCAG 2.1 AA audit (light and dark) |
| `npm run seed -- --check` | Validates the seed files without writing anything |
| `npm run deploy` | See docs/DEPLOY.md. Not for the current live server: see UPDATE.md |

## Where things are

- `src/lib/core/`: pure logic, unit-tested and shared by browser and server. This includes the rescheduling engine (`engine.ts`), validation, filters, recurrence, heatmap, placeholders, markdown, the importer, CSV and iCal.
- `src/lib/server/`: database, auth, the change log with undo (`changes.ts`), live events, feeds and snapshots.
- `src/lib/gantt/`: the chart, simple view, panels, heatmap and print legend.
- `src/lib/ui/`: drawer, dialogs (resolve, merge, occurrence), template editor and small components.
- `migrations/`: plain SQL, applied in order.
- `scripts/`: CLI tools run with Node's TypeScript type stripping (no build step), plus the deploy and backup scripts.

## Rules kept throughout

- Every date change goes through the rescheduling engine. It never moves pinned milestones silently and never clamps silently.
- No third-party requests at runtime. The only cookie is the session cookie.
- No email addresses or real names are required. Passwords, session ids, and invite or feed tokens are never logged; only their hashes are stored.
