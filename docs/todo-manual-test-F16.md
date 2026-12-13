# To-do: manual test of F_16-phases-in-timeline (13 Dec 2026)

Found by hand in Chrome, 1440×900, as an admin with the PC role, on a freshly seeded e2e database. No code has been changed yet. Pick the items to do; tick them off as they land.

Priority: **P1** loses data or breaks a hard rule · **P2** a real bug or blocks keyboard use · **P3** polish.

## Suggested model and effort for the fixes

This follows Anthropic's published model guidance; it has not been measured on this repo. Switch models in Claude Code with `/model`.

| Items | Model | Effort | Why |
| --- | --- | --- | --- |
| P1, items 1–3 | Claude Opus 5.5 | `xhigh` | Data integrity and the undo log (`changes.ts`); each fix needs new tests, and a wrong fix silently corrupts the plan |
| P2 bugs, items 4–9 | Claude Opus 5.5 | `high` | Small, well-defined bugs with repro steps and known code locations |
| P2 keyboard and focus, items 10–16 | Claude Opus 5.5 | `high` | Cross-cutting; do them in one session so the menu, dialog, drawer and focus-return code share one pattern |
| P3, items 17–33 | Claude Sonnet 5.5 | `medium` | Mostly CSS, wording and small UI changes, at about half the price of Opus; check the results in the browser |

- Opus 5.5 defaults to `medium` effort, so set the level explicitly.
- If Opus 5.5 at `xhigh` stalls on item 3 (redesigning how the undo log treats phase changes), try Claude Fable 5.2 at `high`. It costs twice as much ($8/$40 vs $4/$20 per million input/output tokens), and Anthropic advises starting it at `high`.
- `max` effort and Haiku aren't worth it here.
- Run one session per row, give it this file and the item numbers up front, and commit after each item.
- Afterwards, rerun the matching steps in [test-protocol-F16.md](test-protocol-F16.md).

## P1: data loss and hard rules

- [x] **1. One key press unschedules a date, even a pinned public deadline** (F_17: date fields save on blur or Enter, or at once from the calendar; an explicit Unschedule asks first for pinned or public items)
  - Repro: drawer of "Rebuttal Due" → focus Date → Backspace. The milestone goes to the Unscheduled tray, with no dialog; the toast says "Dates saved". The same happens in the Tasks table Start/End cells, and while typing a full date.
  - Cause: Chrome fires `change` with `""` when any part of a date is cleared or half-typed; an empty value is treated as "unschedule" in [Drawer.svelte:61](../src/lib/ui/Drawer.svelte#L61) and [tasks/+page.svelte:66](../src/routes/tasks/+page.svelte#L66).
  - Fix: ignore empty or incomplete values from `change`; commit on blur or Enter only when the value is a valid date. Unschedule only through an explicit "Unschedule" control, and confirm it for pinned or public items. Add an e2e test that presses Backspace in the date field.

- [x] **2. Escape in Notes throws the note away** (F_17: closing the drawer saves the focused field first)
  - Repro: drawer → type in Notes → Escape. The drawer closes, and the note is empty on reopening.
  - Fix: save Notes (and Title) on Escape-close, as blur does; or ask before discarding typed text.

- [x] **3. Undo after deleting a phase fails with a 500** (F_17: phase changes are undoable; Ctrl+Z brings the phase back, then the task)
  - Repro: Tasks view → delete the only task of a phase → delete the phase → Ctrl+Z. The toast says "Something went wrong on our side."; the server log shows `SqliteError: FOREIGN KEY constraint failed` at `insertTask` ([changes.ts:113](../src/lib/server/changes.ts#L113)).
  - Cause: phase actions are logged with `undone_at = at`, so Undo skips them and tries to restore the older task delete into the deleted phase. As a side effect, the Changes page labels every phase action "… undone".
  - Fix: either make phase actions properly undoable, or keep them off the undo stack with a separate flag (not `undone_at`). Then refuse an undo whose phase is gone, and say why. Show phase actions in the log without "undone".

## P2: bugs

- [x] **4. A Task → Milestone → Task round trip drops the roles without saying so** (F_18: the drawer and the Tasks view ask first and name what goes, e.g. "removes its roles PC and APC"; the log says the same, and Undo brings them back)
  - Repro: drawer → Kind: Milestone (the roles are removed; only the change log says so) → Tasks view → Kind: Task. The task has no role and vanishes from its role's filtered timeline.
  - Fix: say "Roles PC will be removed" before the change, or keep the roles in the database and hide them for milestones so they come back.

- [x] **5. Task ids are reused after a delete** (F_18: `plans.task_seq` only grows; migration 008 starts it from every id the log or a snapshot mentions)
  - Repro: delete t087, then add a new item: it gets t087 again, and both items share one history.
  - Fix: allocate ids from a monotonic counter (for example in `app_settings`), never from the current maximum. This keeps the audit trail trustworthy.

- [x] **6. "History of this item" shows the whole log** (F_18: `/log?task=…` lists the item's own changes and its dependencies, under "History of …", with "Show all changes")
  - `/log?task=t087` is not filtered; [routes/log](../src/routes/log) never reads `task`.
  - Fix: filter the entries by `task` in `+page.server.ts`, show a "History of …" heading, and add a "Show all" link.

- [x] **7. Duplicate phase names are accepted** (F_18: refused case-insensitively by the server, by undo, and inline while typing in the timeline, the Tasks view and the drawer; new phases get a free default name)
  - Repro: rename a phase to "Prepare" → two phases called "Prepare" (the filter and menus become ambiguous).
  - Fix: refuse the name (case-insensitive) with an inline message, on both client and server.

- [x] **8. Broken dependencies get no message in the dependency editor** (F_18: adding a link or changing a lag that leaves it broken shows "Linked · 1 dependency left broken (see Checks): …" with Undo)
  - Repro: drawer → add "comes after" a later item, or set a lag of 400 days. Only the Checks badge changes (18 → 20); there's no toast.
  - Fix: show the same toast as the drag flow ("1 dependency left broken (see Checks)"), or route the change through the Resolve dialog.

- [x] **9. A rejected date stays in the field** (F_17, with item 1: the field shows the stored date again)
  - Repro: drawer → End earlier than Start. The toast refuses it, but the field keeps the bad date, the length still says 4 days, and the footer says "Saved".
  - Fix: reset the field to the stored value, or keep it with `aria-invalid` and an inline message.

## P2: keyboard and focus

- [ ] **10. The phase menu can't be used with the keyboard**
  - [PhaseMenu.svelte](../src/lib/gantt/PhaseMenu.svelte) is moved to `<body>`, but focus stays on the trigger: arrow keys do nothing, and Tab skips the menu. Rename, Move up/down, Colour and Delete are mouse-only (in the timeline and the Tasks view).
  - Fix: on open, focus the first enabled item; support Up/Down/Home/End; on Escape or Tab, close and return focus to the trigger.

- [ ] **11. The Resolve dialog doesn't take focus**
  - It has `aria-modal="true"`, but focus stays on the bar behind it.
  - Fix: focus the selected option or Apply on open, keep focus inside the dialog, and return it to the bar on close.

- [ ] **12. The drawer is 142 Tab presses away**
  - Fix: move focus to the drawer (its heading or Title) when it opens from Enter or a double-click; on close, return focus to the row or bar.

- [ ] **13. Focus is lost to `<body>` after many actions**
  - After: phase Move up/down, Enter or Escape in a phase rename, closing a filter popover with Escape, closing the drawer with Escape, and deleting a task or phase.
  - Fix: return focus to the triggering control, or to the nearest row after a delete or move.

- [ ] **14. The timeline grid doesn't tell screen readers which row is selected**
  - Arrow keys move the selection, but the grid sets no `aria-activedescendant` (and rows get no focus).
  - Fix: use a roving tabindex on rows, or `aria-activedescendant` with `aria-selected`.

- [ ] **15. Bars can't be moved with the keyboard**
  - The only keyboard path is the drawer's date fields (see item 1).
  - Optional fix: Alt+←/→ on a selected row moves it by a day, through the engine and the Resolve dialog.

- [ ] **16. Smaller accessibility gaps**
  - The dependency picker combobox has no `aria-activedescendant`.
  - "All roles" in Upcoming tasks isn't marked `aria-pressed` when it's active.
  - The History link is named only by its `title`; give it an `aria-label`.

## P3: behaviour polish

- [ ] **17.** Dragging a pinned or public milestone: say in the Resolve dialog that the item itself is a pinned, public deadline.
- [ ] **18.** Resolve dialog, option 1 when nothing downstream can give days: it says "Moves 0 downstream items", its "Take those days from…" note is followed by nothing, and the take-days table sits under option 3. Hide the empty parts, or say that option 1 here equals "Only this task".
- [ ] **19.** Checks does nothing while the drawer is open: close the drawer and show Checks, or disable the button.
- [ ] **20.** Holidays can be removed but not added back: add an "Add holiday" or "Restore defaults" control, or confirm before removing.
- [ ] **21.** Revoking an invite takes one click: ask for confirmation (it can't be undone).
- [ ] **22.** Heatmap cells with score 0 open an empty timeline: make them not clickable.
- [ ] **23.** The Tasks view header always says "58 items": show "N of 58" when filtered, hide empty phases, and add an empty-state message.
- [ ] **24.** In the Tasks filter, ids and roles match only exactly ("t04" finds nothing): allow an id prefix, or say "exact id" in the placeholder.
- [x] **25.** Each ArrowUp or ArrowDown in a date field saves a separate change and undo step: commit on blur or Enter instead. (F_17, with item 1)
- [ ] **26.** Heatmap → timeline filters are lost on reload: put the role and week in the URL so the view can be bookmarked.
- [x] **27.** Phase reorders and deletes have no undo (follows from item 3). (F_17, with item 3)
- [ ] **28.** Silence the Svelte warning `assignment_value_stale`: [FilterBar.svelte:11](../src/lib/gantt/FilterBar.svelte#L11), `set` should be `(patch) => { view.filters = { … }; }`.

## P3: visual

- [ ] **29.** The Tasks view is too wide at 1440 px: the Flags column is clipped ("Pinnec"), and the first Delete click scrolled the whole page sideways, cutting off the top bar. Keep the overflow inside the table's scroller and narrow the columns.
- [ ] **30.** The workload band (Layers → Workload band) sits over the last rows of the task list, and row text shows through under its role labels. Reserve space for it, or give the label column a solid background.
- [ ] **31.** Dependency lines run through bar labels and look like strikethrough: route them under the labels, or start after the label.
- [ ] **32.** The drawer Title cuts off long titles mid-word: use a textarea that grows, or wrap the text.
- [ ] **33.** The column-width separator shows focus only as a thin line: give it the standard focus ring.

## Not tested yet

- [ ] Archive and purge (it wipes the plan; test on a throwaway database), Export, Access & privacy, iCal feeds, snapshots, Print/import, Simple view, mobile layout.
