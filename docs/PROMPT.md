# Build brief: Conference Timeline Planner

> This is the original brief. All ten milestones are built. Some details have changed since, such as roles, phases and workload levels; where the brief and the app differ, the app is right.

A small, good-looking web app for planning a conference's organising timeline (first user: ISMAR 2027) as a Gantt chart. It replaces last year's spreadsheet (`2027 Timeline - to be updated.xlsx`), and should feel familiar to people who used it.

Work through the milestones at the end **in order, and stop after each one** for review.

---

## 1. Users and access

- **Accounts are anonymous.** A username (pseudonym allowed), a password and an optional display name. No email address and no real name are required, and none is stored unless the user types one into the display name.
- **Registration is invite-only, or self-registration with manual approval.**
  - An admin creates one-time invite links (expiry 7 days, revocable). Opening one lets the person pick a username and password, and the account is active at once.
  - A "request access" form is available when the admin enables it. It creates a *pending* account that an admin approves or rejects. Pending accounts can't see anything, and rejected or long-pending ones (more than 30 days) are deleted.
- **Permissions:** every active user is an **editor**, unless an admin makes the account **read-only** (it sees the whole plan but changes nothing in it). On top of that, `admin` is a flag that adds invites, approvals, user deletion and plan settings. The first account is created through a CLI command (`npm run create-admin`).
- **Sessions** use one HttpOnly, Secure, SameSite=Lax session cookie. Nothing else: no analytics, no third-party scripts, fonts or CDNs. Everything is self-hosted.
- **Passwords** are hashed with argon2id. Login attempts are rate-limited.
- **Account self-service:** change password, download my data (JSON), delete my account. When an account is deleted, its entries in the change log are attributed to "deleted user".

## 2. Data model

One deployment holds **one plan** (a single conference); there's no need to support several plans. Model it so a `plan` table exists, but the UI does not expose plan switching.

- **Plan:** name, **anchor** (a reference to one milestone, by default "Paper submission deadline", 15 Mar 2027), conference dates (nullable; ISMAR 2027: 11-15 Oct 2027, drawn as a highlighted band).
- **Roles:** `TPC` Technical Program Chairs, `APC` Associate Program Chairs, `PC` Program Committee (1AC/2AC), `TVCG` TVCG liaison, `STC` Steering Committee, `SPC` Supercommittee, `AUT` Authors. Each role has a colour. Roles are labels on tasks, **not** user permissions. A user may optionally say which roles they belong to, which only sets their default filter.
- **Phase:** name, colour, order. Seed phases come from the sheet: Call for Proposals, Configure PCS, Form IPC, Communication, Prepare PCS, Open PCS, Review Process, Conference, Hand-offs (always last). Phases can be added, renamed, recoloured and reordered.
- **Task:** `kind` = `task` | `milestone` | `buffer`
  - title, phase, roles (0..n), start, end (inclusive dates; a single-day task has `start == end`), notes (markdown), `pcs_note`, `workload` (normal / high / very high), `track` (conference / journal / both), done (checkbox), order within phase
  - `duration_locked` (bool, see §4)
  - `version` (integer, increases on every save; see §3a, concurrent editing)
  - `checklist`: ordered items, each with text and done. The bar shows `3/7` when there is a checklist.
  - `links`: label + URL (PCS, shared documents). Links only, no file uploads.
  - `recurrence` (optional): every N weeks between two dates, for example the weekly reminder newsletter during reviewing. It is stored as one series and drawn as repeated pills. Editing one occurrence asks "this one / this and following / all".
  - `message_template` (optional, mainly for Communication tasks): see §3a.
  - `handoff` (optional): `direction` (out = I deliver, in = I receive), `counterpart` (free text, for example "Program chairs"), `what`. Hand-offs live in their own **Hand-offs** lane at the bottom of the chart, drawn as an arrow-milestone (→ out, ← in) labelled with the counterpart. This shows other chairs' deadlines that affect the papers process, without managing their work.
  - **Buffer** tasks are drawn as a hatched, low-contrast bar labelled "buffer". In the resolve dialog (§4, option 3) buffers are listed first and suggested first as the place to take days from.
  - **Milestones** also have: `visibility` = public | internal (a checkbox in the UI: "Public, author-facing deadline"), `aoe` (bool: Anywhere on Earth, 23:59 UTC−12), `pinned` (bool: this date is fixed and is never moved by a cascade, only by direct editing)
  - **Unscheduled items** have no dates. They're listed under the chart in an "Unscheduled" tray and can be dragged onto it.
- **Dependency:** `from_task` → `to_task`, finish-to-start, with lag in days (default 0, and a successor may start on the predecessor's end day). Drawn as subtle connectors, shown only on hover or when the task is selected.
- **Calendar layers:**
  - Holidays: name, tradition, start, end, `approximate`, kind (holiday / observance). Seeded from `seed/holidays.json`. Each tradition can be toggled on or off.
  - Other conferences: name, type (submission deadline / notification / conference dates), start, end, optional URL, optional note. Entered by hand; there is **no automatic fetching** of anything.
  - Weekends: shaded, with a toggle.
- **Snapshot:** a named copy of all tasks and dependencies, including when it was made and by whom. Can be restored, which first makes a snapshot of the current state. Can be compared with now: changed dates are highlighted, and the old position appears as a ghost bar.
- **Change log:** who, when, what (field, old value, new value), grouped per user action. A reschedule that moved 14 tasks is one entry and can be expanded. **Undo** applies to the last action made by the current user.

## 3. Gantt view (main screen)

It must look like it belongs to last year's sheet (phase-grouped rows, task names on the left, dates on the right) but **polished**. Look and feel is a top priority.

- **Left column:** phase groups (collapsible, coloured header with progress `done / total`), then task rows with title, role chips, a done checkbox, and the duration in days.
- **Timeline:** zoom levels are week, month and quarter, plus "fit plan". Sticky month and week headers, and ISO week numbers in week zoom.
  - **Bars** use the phase colour. A single-day task is a short, rounded pill. A done task fades to about 45% and shows a check mark. Workload "high" or "very high" is a small flame marker plus a thin striped underlay across those days, so crunch periods stand out.
  - **Milestones** are diamonds. A public one is filled with a label, and an internal one is outlined. Pinned milestones have a small pin. AoE has a tiny "AoE" tag.
  - A **today line** is drawn, and a countdown shows on hover ("in 12 days", "3 days overdue"). The anchor milestone gets a vertical guideline across the whole chart.
  - **Layers:** holidays are soft vertical bands with the label on hover, and approximate ones are hatched. Other conferences are a separate thin lane at the top. Weekends are a faint shade. A layer panel has toggles per tradition and per conference.
- **Filters:** role (multi-select), phase, track, visibility (public / internal), "hide done", and "only overdue / this week".
- **Validation panel** (collapsible, with a badge count). It is computed live:
  - start after end
  - a dependency violated
  - a milestone or a task of two days or less on a weekend or on a holiday from an *enabled* layer
  - an author-facing deadline within ±3 days of another conference's deadline
  - an item with no role
  - an unscheduled item
  - a message-template placeholder that points to a missing item
  - a hand-off with no date
  
  Clicking an item scrolls to the task.
- **Task drawer** (side panel on click) edits every field. Inline editing on the chart: drag a bar to move it, drag either edge to resize, and double-click a title to rename.
- **Keyboard:** arrows move the selection, Enter opens the drawer, Ctrl+Z undoes. The chart and the tables are accessible (ARIA rows, visible focus rings), and colour contrast meets WCAG AA.
- **Responsive:** read-only on mobile (a list grouped by phase, with dates), editing from 1024 px up.

### Simplified view

For committee members who only need the big picture (and for showing the plan to the Steering Committee). A **Simple / Full** switch sits next to the zoom control. Each user's choice is remembered, and new accounts start in Full.

- **Timeline:** one row per phase. Each row shows the phase's span as a bar, its `done / total`, and its milestones as diamonds. A top row shows the public, author-facing deadlines, each labelled with its date. The conference band and the today line stay. Single tasks, weekends, holidays, dependencies and workload markers are hidden. The whole plan fits the width without scrolling.
- **Deadline cards:** a countdown to the next public deadlines (AoE shown).
- **Checks:** only a count, linking to the validation panel in the Full view.
- It is read-only. Clicking a phase row opens the Full view filtered to that phase, and clicking a milestone scrolls to it there.
- When printed, it fits one landscape A4 page.

## 3a. Working views and collaboration

- **"Next 14 days" (the landing page after login).** It is filtered by the user's roles, which can be changed in one click, and has three sections: *Overdue* (not done, end before today), *Due* (ends in the window) and *Starting* (starts in the window). Each row shows the title, role chips, dates, a countdown and the done checkbox, and opens the task drawer. Hand-offs appear with their counterpart. The window can be 7, 14 or 30 days.
- **Workload heatmap.** A band under the timeline (toggleable), and a full view with one row per role and one column per ISO week.
  - Each cell's score is the sum of the task-days that fall in that week, weighted by workload: normal ×1, high ×2, very high ×3.
  - A single sequential colour ramp is used, with a legend, and the value appears on hover.
  - Clicking a cell filters the chart to that role and week.
  - It replaces the free-text "APC workload" column in last year's sheet.
- **Message templates.**
  - Any task can hold a markdown draft (subject and body) for an email or newsletter. Placeholders refer to other items by id, for example `{{date:t063}}`, `{{date:t063|long}}` or `{{title:t063}}`, and `{{aoe:t063}}` renders "Sunday 30 May 2027, 23:59 AoE".
  - In the editor, typing `{{` opens a picker that searches tasks and milestones.
  - The drawer shows a rendered preview and a **Copy** button (as plain text and as rich text). The tool never sends email.
  - When a referenced date changes after the text was last copied, the task shows "dates changed since last copy" and highlights the changed values in the preview.
  - A placeholder pointing to a deleted item is a validation error.
  - Templates can be exported as one markdown file.
- **Concurrent editing.**
  - Every save sends the task's `version`. If the server's version is newer, the save is rejected and a merge dialog shows, field by field, *yours* and *theirs* (with who made the change and when). The user chooses per field, or "keep all mine" or "take all theirs".
  - A rescheduling resolution (§4) is checked as a whole: if any task it touches changed in the meantime, the preview is recomputed and shown again before it applies.
  - **Live updates** use server-sent events from the app itself (no third party). Other users' changes appear within a few seconds, with a brief highlight on changed bars.
  - A subtle indicator in the drawer warns "*name* is also viewing this task".
  - These presence signals are held in memory only and never logged.

## 4. Changing dates: duration lock and the resolve dialog

Every date change (drag, resize, drawer or table) goes through one rescheduling engine. It is a **pure function**: `(plan, change) → proposed changes + conflicts`. The UI previews its result and applies it only after confirmation.

**Per task: `duration_locked`** (a lock icon on the bar and in the drawer).
- Locked: changing the start moves the end by the same amount, and the length stays as it is.
- Unlocked: changing the start changes the length, and the end stays where it is (unless the user drags the whole bar).

**When a change affects other tasks**, either because a successor would now start before its predecessor ends or because days freed up, open a **"Resolve change" dialog**. It shows a mini-timeline preview of before and after, and offers these options:

1. **Shift everything after it.** Move all downstream tasks (through dependencies) by Δ days, keeping their durations. Pinned milestones don't move. If the shift would push something past a pinned milestone, the dialog shows a warning and switches to option 3 for that stretch.
2. **Absorb in this task.** Shorten or lengthen the edited task so that its other end stays where it was. Not available when its duration is locked, or when it would fall below 1 day.
3. **Take days from, or give days to, specific tasks.** Lists the downstream, unlocked tasks with their current length and how much each can give (length minus 1, or a minimum the user sets). The user picks which task or tasks compress or expand, and by how many days. A "distribute evenly" button helps, and a counter shows the days that are still unassigned. The engine fills in a suggestion first: take from the longest unlocked task between the change and the next pinned milestone.
4. **Only this task.** Apply the change and leave the dependency violated. It then shows in the validation panel.

The dialog remembers the last option chosen, but it always asks. A setting allows "always shift" for power users. Every resolution is **one** change-log entry and **one** undo step.

**Moving the anchor** (the paper submission deadline) offers the same dialog, with "shift the whole plan" as the default. Pinned milestones are listed separately, with a choice to keep them or move them too.

The engine needs unit tests that cover:
- locked and unlocked durations
- a chain that crosses a pinned milestone
- taking from several tasks
- days that can't be distributed (an error, never a silent clamp)
- cycles in dependencies (rejected when they are created)
- undo restoring exactly the previous state

## 5. Import, export, calendar feeds

- **Import xlsx and CSV** using a column-mapping step. It recognises last year's columns: Task → phase, Tasks → title, Responsible → roles, Start/End Date, Completed, Comments, PCS, APC. A title starting with "Deadline:" becomes a milestone. Excel serial dates and broken cells (`####`) are handled, and anything it can't parse is listed rather than dropped.
- **Seed defaults:** the five public (author-facing) deadlines are `pinned`. The author, reviewer, rebuttal and discussion windows are `duration_locked`. The seed also contains:
  - the papers-chair additions: confirming journal vs conference timing, conflict-of-interest handling for chairs' own submissions, similarity and dual-submission screening, and best-paper nominations
  - five hand-offs
  - one unplaced buffer
  
  Message templates are empty; the chairs write them.
- **Seed:** `npm run seed` loads `seed/ismar2027.json` and `seed/holidays.json`. These hold the validated 2027 draft, with offsets relative to the anchor and a `review_flags` field per task. Flags are shown as a small "review" badge until a user dismisses them. See `docs/validation-2026.md` for what was changed and why.
- **Export:**
  - xlsx, as the committee's 2027 workbook: How to edit, Timeline, a formula-driven Gantt and Phases. The planner's own details (id, kind, visibility, pinned, AoE, locked) are folded columns at the right, so the file can be imported again
  - CSV
  - JSON (a full backup)
  - **PDF** through a print stylesheet. Landscape A3 or A4, the current zoom and filters, and a legend.
- **iCal feeds (.ics):**
  - Every user can create feed URLs with a filter: roles (one or several), public / internal / both, milestones only, or milestones plus tasks.
  - Each feed has its own random, unguessable token in the URL path (not in a query string). It can be revoked and regenerated, and it is never logged.
  - Event UIDs are stable, so calendar clients update events instead of duplicating them.
  - Single-day items are all-day events. Multi-day tasks are all-day spans. An AoE milestone gets "AoE" in its title and in the description.
  - A **public feed** (public milestones only, no roles, no notes) is available to admins, for posting on the conference website.

## 6. Look and feel

"Should look nice" is a hard requirement. Concretely:

- **Calm and editorial, not corporate.** Mostly white space, one neutral grey scale, and colour carried by the phases and roles. Base 14 px, a self-hosted variable font (for example Inter), tabular numbers for dates.
- Phase colours are muted pastels, so bars don't shout. Role colours are distinct and colour-blind-safe; check them with a simulator. Light and dark themes follow the OS setting and can be switched by hand.
- Corners are 4–6 px, shadows only on popovers and the dialog, and hairlines (1 px, low contrast) for the grid.
- Motion is subtle: 150 ms ease on hover and on drag snapping, and the preview in the resolve dialog animates bars from their old to their new position. Honour `prefers-reduced-motion`.
- The empty, loading and error states are designed rather than default.
- Before milestone 3 is accepted, show 2–3 static visual directions (HTML mockups using the real seed data) and let the user pick one.

## 7. Stack and hosting (Uberspace)

- **Node 22, TypeScript, SvelteKit** with `adapter-node`, and **SQLite** (`better-sqlite3`) with plain SQL migrations. The Gantt is **custom SVG and HTML**, with no Gantt library: the libraries look dated and fight custom interactions.
- Keep dependencies few: `exceljs` for xlsx import and export, `ics` (or a small hand-written generator) for feeds, `@node-rs/argon2` for passwords. Justify anything more.
- Dates are calendar dates (`YYYY-MM-DD`) with no time zone. Only AoE milestones carry the deadline-time semantics, and only in exports.
- **Hosting is Uberspace** (shared hosting, servers in Germany). There's no Docker.
  - The app runs as a supervisord service (`~/etc/services.d/gantt.ini`) and listens on a local port.
  - It is exposed with `uberspace web backend set / --http --port <port>`.
  - Select Node 22 with `uberspace tools version use node 22`.
  - The SQLite file lives outside the web root, in `~/gantt-data/`.
  - Nightly backup: a cron job runs `sqlite3 .backup` and keeps 14 days of copies.
  - Deploy is a script: `npm run build`, rsync the build to the server, `npm ci --omit=dev` there, then restart the service.
  - **Check these commands against the current Uberspace manual** (U7 vs the newer U8 differ) before writing the deploy script, and document the final steps in `docs/DEPLOY.md`.
- Development happens on Windows. Scripts must work in PowerShell and Git Bash, so use Node scripts, not bash-only ones.

## 8. Privacy (GDPR)

- Minimal data: pseudonymous accounts, no email, no IP addresses stored beyond the in-memory rate limiter, and no tracking.
- Assign tasks to **roles, not named people**. The notes editor shows a hint: "Avoid personal data about people outside the committee." The seed names nobody.
- A short privacy notice page covers what is stored, why (organising the conference), where (Uberspace, Germany), for how long, and who to contact (filled in by the admin).
- Retention: deleting a user removes their account and turns their log entries into "deleted user". A plan-level "archive and purge" removes the change log and snapshots older than a date the admin chooses, intended for after the conference.
- Feed tokens, session ids and password hashes never appear in logs.

## 9. Tests and checks

- Unit tests (Vitest): the rescheduling engine (§4), validation rules, placeholder rendering and change detection, version conflicts (a stale save is rejected), recurrence expansion, heatmap scores, xlsx import of the real 2026 column layout (with a **synthetic** fixture, not the real file), iCal output (stable UIDs, filters).
- One Playwright smoke test: log in, drag a bar, resolve with "shift", undo, export xlsx.
- CI is not required, but provide `npm run check` (types + lint + tests).

## 10. Milestones 
- go through each, test locally
- branch for each (prefix: F_); after each, merge into main.
- as little interruptions as possible.

1. **Scaffold and auth:** SvelteKit, SQLite and migrations, admin CLI, invite links, request-and-approve flow, login and logout, account page with export and delete, privacy page.
2. **Data and seed:** schema for plans, phases, roles, tasks, dependencies, layers, snapshots and the log; `npm run seed`; a plain table view of the tasks with editing.
3. **Gantt (read):** show 2–3 visual directions first. Then the chosen design: zoom, today line, phases, milestones, layers with toggles, filters, the validation panel, review badges, and the simplified view.
4. **Editing and rescheduling:** drag, resize, the drawer, duration lock, pinned milestones, the resolve dialog with all four options, anchor moves, the change log and undo. Engine tests.
5. **Collaboration and working views:** version checks and the merge dialog, live updates over SSE, presence, the "Next 14 days" view, the workload heatmap, checklists, links, recurring tasks, buffers and the Hand-offs lane.
6. **Message templates:** editor with the placeholder picker, preview, copy, change detection, export.
7. **Import and export:** xlsx and CSV import with mapping, xlsx, CSV and JSON export, print-to-PDF.
8. **iCal feeds:** per-user filtered feeds, the public feed, revoke and regenerate.
9. **Snapshots and polish:** snapshots with compare, dark mode, the mobile read view, accessibility pass, empty states.
10. **Deploy:** an Uberspace deploy script and backup cron, `docs/DEPLOY.md`, and a first deploy.
