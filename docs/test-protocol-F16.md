# Manual test protocol: F_16-phases-in-timeline

A by-hand test of phases, the task drawer, filters, rescheduling, keyboard use and create/read/update/delete (CRUD), clicking and typing as a user would. The first part lets anyone repeat the test; the record at the end holds the results of the first run. The fixes were made in F_17–F_19 (see the git history); what is still open is in [TODO.md](TODO.md).

## Run record

| | |
|---|---|
| Date | 13 Dec 2026 |
| Branch / commit | `F_16-phases-in-timeline` @ `39ea7e7` |
| Browser | Chromium (Playwright), viewport 1440×900, locale en-GB (dates dd/mm/yyyy) |
| Server | `vite dev` on port 5199 (a second instance, because another dev server held :5173) |
| Data | throwaway e2e database, seeded from `seed/ismar2027.json` and `seed/holidays.json`; only synthetic data |
| Account | `e2e-pc`: an admin with the PC role (so the timeline opens filtered to PC) |
| Tester | Claude Code, driving the browser through Playwright MCP |

## 1. Setup (to repeat the test)

1. Check that the local database holds no real names or emails. If it does, stop.
2. Create a throwaway database. The path must contain `e2e`, or the script refuses to run:
   ```sh
   DATABASE_PATH=<scratch>/e2e-manual.sqlite node --experimental-strip-types --no-warnings scripts/e2e-prepare.ts
   ```
   This seeds the plan and creates the test admins `e2e-admin` and `e2e-pc` (with the PC role). Their passwords are in `scripts/e2e-prepare.ts`; don't copy them into notes or tickets.
3. Start the server against that database:
   ```sh
   DATABASE_PATH=<scratch>/e2e-manual.sqlite ORIGIN=http://localhost:5199 npm run dev -- --port 5199 --strictPort --bypass-lock
   ```
   Use `--bypass-lock` only if another dev server is already running.
4. Open `http://localhost:5199/login` at 1440×900 and sign in as `e2e-pc`.
5. Keep the browser console and the network log open for the whole run.
6. Afterwards, stop the server (on Windows, also the `node …vite.js` child process on the port), close the browser, and delete the throwaway database.

Seed facts the expected results below rely on (as of the first run, 13 Dec 2026; since 14 Dec the seed has 11 phases and 65 items, see validation-2026.md): 8 phases; 58 items, 3 of them unscheduled; the anchor is Paper Submission on 15 Mar 2027; "Rebuttal phase" (t062, 23–30 May) leads into the pinned public milestone "Rebuttal Due" (30 May).

## 2. Test cases

Result codes: **P** pass · **F** fail · **P*** pass with remarks (see the to-do list).

### T1: Phases in the timeline

| ID | Steps | Expected | Result |
|---|---|---|---|
| T1.1 | Open Timeline | Phase rows show a colour, name, done count ("0 / 7") and a summary bar; the items sit under their phase | P |
| T1.2 | ⋯ on the first phase → Move down | It swaps with the next phase; the order persists | P |
| T1.3 | Phase filter = Call for Papers + Submission (Prepare is hidden between them) → ⋯ Submission → Move up | Submission moves above Call for Papers; the stored order is Submission, Call for Papers, Prepare (the hidden phase keeps its place) | P |
| T1.4 | Look for drag handles on phase rows | Reordering is by the menu only (none are draggable) | P (by design) |
| T1.5 | After a move, check where the focus is | Focus is on the menu button, or announced | **F**: focus goes to `<body>`, nothing is announced |

### T2: Phases in the Tasks view

| ID | Steps | Expected | Result |
|---|---|---|---|
| T2.1 | + Phase → type a name → Enter | A new phase appears with its name field focused and selected, and is saved | P* (focus then goes to `<body>`) |
| T2.2 | Type an item in "Add an item to …" → Enter | The item is created, unscheduled; focus stays in the field | P |
| T2.3 | Double-click the phase name → type → Escape | The rename is cancelled | P |
| T2.4 | ⋯ → Rename → type → Enter | It is renamed | P |
| T2.5 | Rename to an empty name | Refused, old name kept | P (reverts silently) |
| T2.6 | Rename to an existing name ("Prepare") | Refused | **F**: duplicate accepted |
| T2.7 | ⋯ → Move up, then Move down | Both work; Move down is disabled above Hand-Off | P |
| T2.8 | ⋯ on a phase with items | Delete is disabled with "Holds N items. Move or delete them first." | P |
| T2.9 | Delete its only item, then ⋯ → Delete phase | The phase is removed | P* (no confirmation, no undo) |
| T2.10 | Ctrl+Z after T2.9 | The phase delete is undone, or Undo is disabled | **F**: toast "Something went wrong on our side.", `POST /api/undo` 500 (FOREIGN KEY) |
| T2.11 | Keyboard: focus ⋯ → Enter → ↓ / Tab | Focus moves into the menu | **F**: focus stays on the button; Tab skips the menu |

### T3: Task drawer

| ID | Steps | Expected | Result |
|---|---|---|---|
| T3.1 | Single-click a bar | Selects the row and shows its dependency lines | P |
| T3.2 | Double-click a bar (or select it and press Enter) | The drawer "Task details" opens | P* (focus isn't moved into the drawer) |
| T3.3 | Edit the Title and Notes, then Tab out | Saved; the row updates; the footer says "Saved · changed …" | P |
| T3.4 | Kind → Milestone | Fields switch to Date / Public / AoE / Pinned; the bar becomes a diamond; saved | P* (roles removed with no notice in the drawer) |
| T3.5 | Escape with focus in the drawer | The drawer closes | P* (focus goes to `<body>`) |
| T3.6 | Escape with focus in the Kind select | The drawer closes | P |
| T3.7 | Type in the Title (not saved yet) → Escape | Unsaved title discarded | P (acceptable) |
| T3.8 | Type in Notes (not saved yet) → Escape | The note is kept, or you are asked first | **F**: the note is silently lost |
| T3.9 | Roles popover open → Escape, Escape | The first Escape closes the popover, the second the drawer | P |

### T4: Edited items and heatmap filters

| ID | Steps | Expected | Result |
|---|---|---|---|
| T4.1 | With the PC filter, change a PC task's roles to APC only (drawer) | The row stays visible | P |
| T4.2 | Then change any filter (e.g. Phase = Prepare) | The edited row disappears | P |
| T4.3 | Fresh load → Workload → click APC, week 22–28 Feb (score 0) | Timeline shows Role = APC and "Week of 22 Feb", not the PC default | P* (empty result; the empty state is shown) |
| T4.4 | Workload → APC, week 15–21 Mar (score 32) | Role APC, week chip, Full view, 3 items (2 APC tasks × 4 days × workload 4 = 32) | P |
| T4.5 | Tick an item done → go to Tasks → back to Timeline | The heatmap filters are kept | P |
| T4.6 | Reload | (no requirement) | Note: reverts to PC and the week chip is gone |

### T5: Date changes

| ID | Steps | Expected | Result |
|---|---|---|---|
| T5.1 | Drag "Rebuttal phase" 7 days later (into the pinned "Rebuttal Due") | The Resolve dialog explains the conflict; the pinned milestone stays; nothing is saved before Apply | P* (option 1 text and layout confusing) |
| T5.2 | Escape in the dialog | Cancelled, the dates are unchanged | P |
| T5.3 | Repeat T5.1 → Apply | Task 30 May – 6 Jun; Rebuttal Due stays 30 May; toast "1 dependency left broken"; Checks 17 → 18 | P |
| T5.4 | Ctrl+Z | Restored; toast "Undone: …"; Checks back to 17 | P |
| T5.5 | Drag "Discussion" 3 days earlier (before its predecessor) | The dialog says it starts before "Rebuttal Due" ends | P |
| T5.6 | Drawer: End earlier than Start | Refused with a message, nothing clamped | P* (the field keeps the bad date; the footer says "Saved") |
| T5.7 | Drag a bar's right edge past its start | Refused ("would end before it starts"), not clamped | P |
| T5.8 | Drag the pinned milestone "Rebuttal Due" 2 days later | A dialog appears; the downstream pinned "Final Notification" stays put | P* (no warning that the item itself is pinned or public) |
| T5.9 | Drawer of a pinned public milestone → focus Date → Backspace | Nothing is saved until a full date is entered, or a confirmation | **F**: unscheduled immediately, no dialog, toast "Dates saved" |
| T5.10 | Tasks view → focus a Start cell → Backspace | As T5.9 | **F**: both dates cleared |
| T5.11 | Tasks view → Start cell → ArrowUp | +1 day, through the engine | P* (one save and one undo step per key press) |

### T6: Keyboard only and visible focus

| ID | Steps | Expected | Result |
|---|---|---|---|
| T6.1 | Tab through the header and toolbar | Every stop has a visible focus ring | P |
| T6.2 | Tab to the column-width separator | A visible focus ring; arrow keys resize | P* (only a thin line) |
| T6.3 | Focus the timeline grid → ↓ ↓ ↓ → Enter | Rows are selected, Enter opens the drawer | P* (no `aria-activedescendant`) |
| T6.4 | Tab from the grid into the open drawer | A few presses | **F**: 142 presses |
| T6.5 | Filter popover: Enter → Tab → Space → Escape | Opens, toggles, closes and returns focus to the trigger | P* (focus goes to `<body>`) |
| T6.6 | Phase menu by keyboard | Usable | **F** (see T2.11) |
| T6.7 | Resolve dialog by keyboard | Focus moves into the dialog | **F**: stays on the bar behind it |
| T6.8 | Move a bar by keyboard | Possible | **F**: only through the drawer's date fields (see T5.9) |
| T6.9 | Dependency picker: type → ↓ → Enter | Adds the dependency | P* (no `aria-activedescendant`) |

### T7: CRUD

| ID | Area | Steps | Expected | Result |
|---|---|---|---|---|
| T7.1 | Item create | Timeline → + Item → type a name → Enter | Created after the selected row, with the drawer open | P* (got a reused id, t087) |
| T7.2 | Item update | Tasks view inline: Title, Kind, Workload, Locked, Done, dismiss review flag | Each one is saved | P |
| T7.3 | Item delete | Tasks view: Delete → inline confirm → Delete | Deleted; toast with Undo; Ctrl+Z restores | P |
| T7.4 | Item delete | Drawer: Delete item → Delete | Deleted; toast with Undo | P* (focus goes to `<body>`) |
| T7.5 | Dependency | Add "comes after", change the lag, remove | Each one is saved and logged | P |
| T7.6 | Dependency | Add one that creates a cycle | Refused with a message | P ("That dependency would create a cycle.", 422) |
| T7.7 | Dependency | Add one that is already broken, or set lag 400 | Broken dependency announced | **F**: only the Checks badge changes |
| T7.8 | History | Drawer → History link (`/log?task=…`) | Only this item's changes | **F**: the whole log is shown |
| T7.9 | Change log | Changes page after phase actions | They are listed correctly | **F**: shown as "… undone" |
| T7.10 | User | Admin → People → change a user's roles | Saved | P |
| T7.11 | Invite | Admin → Invites → create, then revoke | A row is created, then shown as revoked; the link is hidden after revoke | P* (revoke is one click) |
| T7.12 | Conference | Plan settings → add, check it on the timeline, remove | Works | P |
| T7.13 | Holiday | Plan settings → remove one | Removed | P* (can't be added back) |
| T7.14 | Kind round trip | Task → Milestone → Task | Roles restored, or a warning | **F**: roles lost |

### T8: Filters

Item counts were checked against a count taken directly from the database.

| ID | Steps | Expected | Result |
|---|---|---|---|
| T8.1 | Default (PC) | 43 items (PC tasks plus all milestones, scheduled) | P |
| T8.2 | More → Hide done | 42 | P |
| T8.3 | More → Only overdue / Overdue or this week (today 13 Dec 2026, before the plan starts) | 0 | P |
| T8.4 | Role PC + APC | 47 | P |
| T8.5 | Show all roles | 55 (58 − 3 unscheduled) | P |
| T8.6 | Phase = Submission + Hand-Off | 11 | P |
| T8.7 | Clear | 55; the Clear button disappears | P (also removes the default role) |
| T8.8 | Layers: Weekends off → reload | The setting persists | P |
| T8.9 | Layers: Workload band | The band is shown | P* (it sits over the last rows) |
| T8.10 | Tasks view: "camera", "TVCG", "apc", "t040" | Matching rows | P |
| T8.11 | Tasks view: "t04" | (placeholder says "title, id or role") | Note: ids match only exactly |
| T8.12 | Tasks view: no match | An empty-state message | **F**: phase headers with "0 / 0"; the header still says 58 items |
| T8.13 | Tasks view: edit a matching row so it no longer matches | It stays until you type in the filter again | P |
| T8.14 | Upcoming: 14/30 days, PC, All roles, APC | The counts change; the window persists after reload | P* ("All roles" isn't `aria-pressed`) |

## 3. Console, network, privacy

| Check | Result |
|---|---|
| Third-party requests | None: all 2,044 requests went to `localhost` |
| Failed requests | `POST /api/undo` 500 (T2.10); `POST /api/deps` 422 (T7.6, expected) |
| Console | 15× Svelte warning `assignment_value_stale` (FilterBar.svelte:11); the two errors above |
| Cookies / storage | One cookie, `sid` (HttpOnly, Secure, SameSite=Lax); nothing in localStorage |
| Server log | No passwords, session ids, invite or feed tokens; invites are logged only as routes |
| Personal data | The Notes field shows the hint "Avoid personal data about people outside the committee" |

## 4. Visual check

- The look is custom and consistent; it doesn't look like a stock component library.
- Problems found: the Tasks view overflows sideways at 1440 px (Flags clipped; the page scrolls and cuts off the top bar); the workload band sits over the rows; dependency lines run through labels; the drawer title is cut off; the separator's focus ring is weak. Details are in the to-do list, items 29–33.

## 5. Summary of the first run

| Area | Result |
|---|---|
| T1 Phases in timeline | Pass |
| T2 Phases in Tasks view | Fail (T2.6, T2.10, T2.11) |
| T3 Task drawer | Fail (T3.8) |
| T4 Edited items and heatmap filters | Pass |
| T5 Date changes | Drag: pass · keyboard date entry: fail (T5.9, T5.10) |
| T6 Keyboard only | Fail |
| T7 CRUD | Fail (T7.7, T7.8, T7.9, T7.14) |
| T8 Filters | Pass (T8.12 cosmetic) |

Not covered: archive and purge, Export, Access & privacy, iCal feeds, snapshots, Print/import, Simple view, mobile.

The screenshots from this run (62 files) are in the session scratchpad, which is temporary; they are not committed.
