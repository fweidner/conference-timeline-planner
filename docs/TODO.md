# To-do

What is still open after the F_16 manual test and the follow-up rounds (F_17–F_22, merged 14 Dec 2026).
Finished items are in the git history; the to-do lists they came from (`todo-manual-test-F16.md`,
`AddiFunctionalReqTodo.md`) were removed. Keyboard/accessibility polish and drag-and-drop reordering of
tasks were dropped by decision.

## Decisions

- [x] **Archive and purge keeps no copy.** Admin → Plan → "Archive and purge" only deletes the change log and
  snapshots older than a date. Either download them first (for example as one JSON file), or rename the button
  to "Purge" so it doesn't promise an archive. --> rename to purge. **Done (F_24):** the button and heading say Purge; the page, privacy notice and DEPLOY.md say it keeps no copy.
- [x] **A purge leaves no trace.** Afterwards Changes says "No changes yet", with no record of who purged what.
  Log it as a settings entry ("Removed N change-log entries and M snapshots from before …")? --> yes. **Done (F_24):** logged as a settings entry (not undoable).

## Live plan (after the next deploy)

- [ ] Migrations 008, 009 and 010 run on deploy: check that the steering committee shows as `STC` (tasks, users'
  roles, calendar feeds) and that the `SPC` and `AUT` (Authors) roles are there.
- [ ] Give t020 (submission window) and t082 (camera-ready versions) the role `AUT`, as in the seed; the migration
  adds the role but changes no tasks.
- [ ] Bring the live plan in line with the seed; the seed only loads into an empty database. Since 14 Dec the
  seed follows the review cycle (`docs/review cycle.md`; changes listed in `docs/validation-2026.md`, "Phases"):
  11 phases instead of 8; new items n005 (PC invites the SPC), n006 and n008 (SPC checks), n009 (release the CfP),
  n010 and n011 (PC confirms the quality checks), n012 (conditional accepts); renamed items, changed roles and
  dependencies; the CfP draft on 4–6 Jan. Either re-seed before real use (if the live plan holds nothing worth
  keeping), or apply the changes by hand.
- [x] Check those dates with the committee: they are first guesses (each carries a "New … adjust if wrong" review
  flag), and the split with "Quality-check reviews and meta-reviews" (APC/PC) needs agreeing. --> remove "adjust is wrong". **Done (F_24):** the four flags now just say where each task sits.

## Features

- [ ] **SPC invitation message.** Write a message template on n005 once the wording is known.
- [x] **Re-import with updates.** Re-importing the tool's own export now skips rows the plan already has. Edits
  made to those rows in the spreadsheet are not applied; offer "update" for matched rows if that is wanted. --> yes. **Done (F_24):** the review step offers "Update N items … with the sheet's values" (off by default) and lists each change; dates go through the engine moving only that item; pinned items, the anchor, empty dates and kind changes are listed as not applied; one undo reverts the whole import.

## Checks by hand

- [ ] **Calendar apps.** Subscribe to a personal feed and the public feed once each in Outlook, Apple Calendar and
  Google Calendar; check an AoE deadline (all-day, with "= 11:59 UTC on …" in the description) and that a moved
  date updates. The feeds themselves are tested against RFC 5545 in `tests/e2e/feeds.spec.ts`.
- [x] **A real PDF.** Printed to PDF with Chromium at A4 and A3 landscape (8 mm margins, as the Print menu sets) and
  looked at: legend and header (printed date, zoom, filter) on top, the chart fits the page width, nothing is cut off
  at the right, no + or ⋯ buttons. (F_24)
- [ ] **Print: page breaks.** Found in that PDF: a row can be split across two pages (a sliver of it at the foot of
  page 1), and the month scale is printed only on the first page, so later pages are hard to read. Rows are
  absolutely positioned, so the browser can't keep them whole; fixing it needs a print layout with rows in normal
  flow (and the scale repeated, e.g. as a table header).
