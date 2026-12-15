# To-do

What is still open. Finished items are in the git history.

## Live plan (after the next deploy)

- [ ] Check that the steering committee shows as `STC` (tasks, users' roles, calendar feeds) and that the roles `SPC` and `AUT` (Authors) are there. Migrations 008 to 010 do this.
- [ ] Give t020 (submission window) and t082 (camera-ready versions) the role `AUT`, as in the seed. The migration adds the role but changes no tasks.
- [ ] Bring the live plan in line with the seed, which only loads into an empty database. Since 14 Dec 2026 the seed follows the review cycle (see [validation-2026.md](validation-2026.md#phases)):
  - 11 phases instead of 8
  - new items: n005 (PC invites the SPC), n006 and n008 (SPC checks), n009 (release the CfP), n010 and n011 (PC confirms the quality checks), n012 (conditional accepts)
  - renamed items, and changed roles and dependencies
  - the CfP draft on 4–6 Jan

  Either seed again before real use, if the live plan holds nothing worth keeping, or make the changes by hand.

## Seed

- [ ] The note on t008 (IPC list) still says "revise and resubmit instead of rebuttal", but the decision was to keep the rebuttal. Correct the note, in the live plan too.

## Features

- [ ] **SPC invitation message.** Write a message template on n005 once the wording is known.
- [ ] **Page breaks in print.** A row can be split across two pages, and only the first page shows the month scale. Rows are absolutely positioned, so the browser can't keep them whole. This needs a print layout with rows in normal flow and a repeated scale, for example as a table header.

## Checks by hand

- [ ] **Calendar apps.** Subscribe to a personal feed and the public feed in Outlook, Apple Calendar and Google Calendar. Check an AoE deadline (all-day, with "= 11:59 UTC on …" in the description) and that a moved date updates. `tests/e2e/feeds.spec.ts` already tests the feeds against RFC 5545.
