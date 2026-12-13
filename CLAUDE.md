# Conference Timeline Planner

A Gantt-based planning tool for a conference organising committee (first use: ISMAR 2027). Hosted on Uberspace.

- Full brief: `docs/PROMPT.md`. Follow its milestones in order and stop after each one.
- Seed data: `seed/ismar2027.json` (2027 draft, anchored on the paper deadline of 15 Mar 2027) and `seed/holidays.json`.
- Why the seed differs from the 2026 sheet: `docs/validation-2026.md`.

## Hard rules
- Looks matter: no default component-library look, and no Gantt library. Follow §6 of the brief.
- Every date change goes through the rescheduling engine (pure function, unit-tested). It never moves pinned milestones silently and never clamps silently.
- No third-party requests at runtime (fonts, CDNs, analytics) and no cookies beyond the session cookie.
- No email addresses or real names required. Never log passwords, session ids or iCal feed tokens.
- Never commit the real 2026/2027 spreadsheet, `.env`, or a database file. Test fixtures are synthetic.
- Node 22, TypeScript, SvelteKit (adapter-node), SQLite. Keep dependencies few.
- Developed on Windows: scripts must run from PowerShell and Git Bash (use Node scripts, not bash).
