# Additional functional requirements: to-do

## Supercommittee (SPC) role

Decided: the steering committee is `STC`, the supercommittee is `SPC`. Plain "SC" is no longer used, so the two can't be confused.

- [x] **Rename the steering committee's role code from `SC` to `STC`.** (F_20, migration 008) In `seed/ismar2027.json` (the role and "Agree conflict-of-interest handling…"), and a migration that renames the code in existing databases: the `roles` table, every task's `roles`, users' roles, and saved calendar-feed filters. Check the importer and exports still recognise it.
- [x] **Add the supercommittee role `SPC`** (F_20, migration 009) with a name ("Supercommittee") and a description (checks review and meta-review quality before the rebuttal and the final decision), in the seed and through the same migration.
- [x] **SPC: check review quality before the rebuttal.** (F_20: n006, 17–22 May 2027) A task in the Review phase, ending before the rebuttal opens ("Rebuttal phase (advance PCS to rebuttal…)"), with a dependency so the rebuttal comes after it.
- [x] **SPC: check meta-reviews before the final decision.** (F_20: n008, 7–13 Jun 2027; split noted on t068) A task after "Recommendations – Discussion Finished and Meta-Reviews Due" and before "Final Decision (Overall Conference)", with dependencies on both. Check whether it overlaps "Quality-check reviews and meta-reviews; chase missing recommendations" (APC/PC) and split the work clearly.
- [x] **SPC: check that all post-rebuttal reviews are of good quality.** (F_20: n007, 31 May–5 Jun 2027) A task after the rebuttal / discussion phase and before the recommendations are due.
- [x] **PC decides on and invites the SPC members.** A PC task early in Prepare (alongside the IPC invitations), with the SPC tasks above depending on it. (F_20: n005, 13–20 Jan 2027.) Not done: a message template; the IPC invitation tasks have none to copy, so write one when the wording is known.
- [x] Check the new tasks on the Workload view (SPC load per week) and in the role filter, and that SPC members get them in their calendar feed. (F_20: unit tests in `tests/unit/roles.test.ts`)

## Manual tests still to do (from the F_16 manual test)

Test in Chrome at 1440×900 on a freshly seeded throwaway database (`DATABASE_PATH=test-results/manual-e2e.sqlite`, prepared with `scripts/e2e-prepare.ts`), never on the real one. Note each problem found as a to-do with steps to reproduce.

- [x] **Archive and purge** (Admin → Plan): it deletes the change log and snapshots older than a date. Tested (F_21): `tests/unit/purge-export.test.ts` and `tests/e2e/purge-export.spec.ts`; the checks below pass.
  - The confirm field refuses anything but the exact plan name; nothing is deleted without it.
  - After a purge: older entries are gone from Changes and Snapshots, newer ones stay, the plan itself (items, dates, phases) is unchanged, and Undo no longer offers a purged action.
  - [ ] Open: "Archive" keeps no copy: the code only deletes. Decide whether it should first download the log and snapshots (for example as JSON), or whether the button should just say "Purge".
  - [ ] Open: the purge leaves no trace. Afterwards Changes says "No changes yet", with no record of who purged what or when. Consider logging it as a settings entry ("Removed N entries from before …").
- [x] **Export** (Admin → Export; the timeline menu is Print only now). Tested (F_21), same files. Excel, CSV, JSON, templates and print pass; re-importing fails (below).
  - Excel, CSV, JSON and PDF each download and open; dates, phases, roles, pinned and public flags match the plan. (PDF: A4 and A3 print scale the chart to the page width; checked by zoom, not by opening the PDF.)
  - Re-import the Excel export: it reads back without problems (passes), but it does **not** create nothing twice:
  - [ ] **Bug: re-importing an export duplicates the whole plan.** The importer has no duplicate check: given the Excel export, it offers every item again. Fix idea: export the item id, and on import match on it (or on phase + title + dates), offering "update" or "skip" for matches. The e2e test "re-importing the Excel export creates nothing twice" is marked `test.fail()` until then.
  - Templates export (Markdown) contains every message template, with its placeholders filled in (the seed has no templates; the test adds one).
- [ ] **Access and privacy**
  - Privacy notice is reachable without signing in and matches what is stored (no emails or real names required).
  - Account → Your data downloads JSON with the account, sessions, changes and feeds, and no password hash, session ids or feed tokens.
  - Delete account: the account goes, its log entries show as "deleted user", and its feeds stop working.
  - Request access → admin approves → user signs in; invite links work once and expire after 7 days; a revoked link is refused.
  - Only the session cookie is set; no third-party requests (check the Network tab).
- [ ] **iCal feeds** (Calendar feeds)
  - A personal feed (by role) and the public feed subscribe in a calendar app and show the right items; AoE deadlines show the correct time.
  - A date change shows in the feed after the next refresh; a revoked feed returns an error; the token never appears in server logs.
- [ ] **Snapshots**
  - Save a snapshot, change some dates, then Compare: ghost bars show the old dates, and the added / moved / removed counts are right.
  - Restore: a backup snapshot is made first, the plan returns to the snapshot exactly, and the restore is one undo step.
- [ ] **Print and import**
  - Print A4 and A3 (landscape): the chart fits the page width, the legend prints, filters and zoom are kept, nothing is cut off.
  - Import a spreadsheet (`tests/fixtures/timeline-synthetic.xlsx`): column mapping, problem list, unknown phases created; the whole import is one undo step that also removes the phases it created.
- [ ] **Simple view**
  - Every phase shows with the right progress; clicking a phase opens Full view filtered to it; it prints cleanly.
- [ ] **Mobile layout** (about 390×844, and a tablet around 800 px wide)
  - The list view replaces the chart; items, dates and the drawer can be read and edited; nothing scrolls sideways; the top bar and menus fit.
