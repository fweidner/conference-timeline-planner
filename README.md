# <img src="static/favicon.svg" width="28" height="28" alt=""> Conference Timeline Planner

A shared Gantt planner for the committee that organises a conference. It replaces the spreadsheet that gets passed from year to year. First used for ISMAR 2027.

![The timeline of an example conference: phases and tasks on the left, bars and deadline diamonds on the right, with today and the paper deadline marked](docs/screenshot.png)

<sub>Invented example data.</sub>

## What it does

- **Timeline:** drag, resize and link tasks, grouped by phase. Zoom from weeks to the whole plan, or switch to a simple view for the big picture.
- **Safe rescheduling:** when a date change affects other tasks, you see the options and a preview before anything is saved. Pinned deadlines never move silently.
- **Checks:** broken dependencies, deadlines on weekends or holidays, clashes with other conferences, and items without a role or a date.
- **Working together:** live updates, a merge dialog when two people edit the same item, a change log with undo, and snapshots to compare or restore.
- **For each role:** upcoming tasks, workload per week, message templates that fill in dates, and calendar feeds (iCal).
- **In and out:** import from Excel or CSV; export to Excel, CSV, JSON or PDF (through print).
- **Privacy:** accounts need only a username and a password. No email address or real name, no tracking, no third-party requests, and one session cookie.

Built with SvelteKit, TypeScript and SQLite. The chart is custom HTML and SVG, with no Gantt library.

## Run it locally

You need Node 22.6 or newer. Everything works from PowerShell and Git Bash.

```
npm install
npm run seed                        # loads the plan and holidays from seed/ into data/gantt.sqlite
npm run create-admin -- yourname    # asks for a password
npm run dev                         # http://localhost:5173
```

Database migrations run when the app starts. To use another database file, set `DATABASE_PATH` (see [.env.example](.env.example)).

| Script | What it does |
|---|---|
| `npm run check` | Type check, lint and unit tests |
| `npm run test:e2e` | Builds the app, then runs the browser tests, including an accessibility audit (WCAG 2.1 AA), on a throwaway database |
| `npm run seed -- --check` | Checks the seed files without writing anything |
| `npm run icons` | Renders the PNG and ICO icons again after a change to `static/favicon.svg` |

## Where things are

| Folder | Contents |
|---|---|
| `src/lib/core/` | Pure, unit-tested logic shared by browser and server: the rescheduling engine, checks, recurrence, import, iCal |
| `src/lib/server/` | Database, sign-in, change log and undo, live events, feeds, snapshots, Excel export |
| `src/lib/gantt/`, `src/lib/ui/` | The chart and its panels; the task drawer, dialogs and smaller components |
| `src/routes/` | Pages and API |
| `migrations/`, `seed/`, `scripts/` | SQL migrations, the starting plan, command-line tools |

## Documentation

- [UPDATE.md](UPDATE.md): update the live app
- [docs/DEPLOY.md](docs/DEPLOY.md): first deploy to Uberspace, backups, operations, privacy checklist
- [docs/validation-2026.md](docs/validation-2026.md): how the ISMAR 2027 plan was made from the 2026 one
- [docs/PROMPT.md](docs/PROMPT.md): the original brief, with the rules for rescheduling and design
- [docs/TODO.md](docs/TODO.md): what is still open
