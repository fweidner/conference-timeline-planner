# Validation of the 2026 timeline and the 2027 draft

Source: `2027 Timeline - to be updated.xlsx`, sheet *ISMAR 2026 - Timeline* (the sheet *Copy of…* is a variant with some mid-April dates 2 days earlier, and was not used).

**How the 2027 draft was made:** every 2026 date was shifted by 364 days (52 weeks). The paper deadline moves from Mon 16 Mar 2026 to **Mon 15 Mar 2027** and every task keeps its weekday. The fixes below were then applied, and the draft was re-checked: 0 dependency violations remain.

Result: `seed/ismar2027.json` (94 items: 84 from the sheet after merges, plus 10 papers-chair additions). Holidays: `seed/holidays.json`.

## Fixed in the 2027 draft

- Row 2: Start date cell is corrupt (####); end date kept, made single-day.
- Row 4: Templates were checked 2 days AFTER the CfP release (and in 2027 that lands on Christmas Day). Moved before release: Mon 21 Dec 2026.
- Row 3: Circulating the CfP fell on Christmas Eve. Moved to first working Monday, 4 Jan 2027.
- Row 21: Responsible was "AUT" (authors) but this is chair work: "Advance Phase for Journal Early Submissions in PCS". Reassigned to TPC.
- Row 22: Responsible was "AUT" (authors) but this is chair work: "Send Personal Reminders to invited IPC members". Reassigned to TPC.
- Row 23: Responsible was "AUT" (authors) but this is chair work: "IPC Finialized; send final IPC list to web-chairs". Reassigned to TPC.
- Row 24: Responsible was "AUT" (authors) but this is chair work: "Email to IPC: Welcome and Instructions (sample pap". Reassigned to TPC.
- Row 25: Responsible was "AUT" (authors) but this is chair work: "Send reminders to IPC regarding uploading sample p". Reassigned to TPC.
- Row 26: Responsible was "AUT" (authors) but this is chair work: "Draft the desk reject policies". Reassigned to TPC.
- Row 11: Task text asked for IPC responses "by Feb 16th", but the IPC was finalised on 10 Feb (row 23), before responses were due. Replaced the hard-coded date with an internal milestone on Mon 8 Feb 2027, the day before finalisation.
- Row 51: Early-reject decision deadline (13 Apr) was BEFORE 1AC reviewing ended (14 Apr) and before early-reject requests were handled (15-16 Apr). Moved to the end of handling: Thu 15 Apr 2027.
- Row 52: Desk/early-reject notices went to authors (16 Apr) before early rejects were labelled in PCS (16-17 Apr). Moved this and the matching newsletter to Sat 17 Apr 2027. Consider Mon 19 Apr instead.
- Row 85: "1 AC checks revised version" had a start but no end. Placeholder 21-25 Jul 2027 (5 days). Confirm.
- Row 86: "CPS upload deadline" has no date. Left UNSCHEDULED (shown in the unscheduled list, not on the chart).

## Decisions (13 Dec 2026)

- Rebuttal: **keep** the 7-day rebuttal phase (the "revise and resubmit" note in row 8 no longer applies).
- Final decisions: **sent after TVCG approval**. "Send out Final Decision" moved from 28 Jun to Sun 4 Jul 2027, the day TVCG approval ends and the final-notification deadline.
- Merged rows 18+19 into "Open PCS submission system and add links to the CfP".
- Merged rows 68, 71 and 72 into one quality-check and sign-off task (7-13 Jun 2027, TPC and APC).
- Rows 38 and 39 (desk-reject handling) stay separate.
- Publicity Chairs map to TPC; five roles total.
- Row 7 keeps the external contact's name (owner's decision).
- "PCS Advance Phase PC Meeting ??" kept, renamed "PCS: advance phase to PC Meeting".
- External review assignment keeps starting 15 Apr, overlapping early-reject labelling.
- ISMAR 2027 conference: **Mon 11 - Fri 15 Oct 2027**. Note: the first day is the day Yom Kippur ends (sundown 10 Oct to nightfall 11 Oct).

## Papers-chair additions (13 Dec 2026)

All new items carry a review flag in the seed.

- **Confirm journal (TVCG) vs conference track timing:** 14-18 Dec 2026, TPC and TVCG. It has to be settled before the CfP goes out on 23 Dec.
- **Conflict-of-interest handling for chairs' and APCs' own submissions:** 1-5 Mar 2027, TPC and SC. Must be done before assignment to APCs on 16 Mar.
- **Similarity / plagiarism and dual-submission screening:** 16-19 Mar 2027, TPC and APC. Runs alongside the desk-reject recommendations and feeds into processing them.
- **Best-paper nominations:** 17-20 Jun 2027 (placeholder).
- **Hand-offs:**
  - Out: public deadline list to web chairs, 22 Dec 2026
  - Out: final IPC list to web chairs (existing task, 9 Feb)
  - Out: accepted papers to program chairs, 5 Jul 2027
  - Out: camera-ready files to publication chair / CPS, 26 Jul 2027 (placeholder)
  - In: author registration deadline from the registration chair (date unknown)
  - Out: hand over to the 2028 papers chairs, 1-5 Nov 2027 (placeholder)
- **Buffer for late and emergency reviews:** not placed. The weeks before the PC meeting have no free days unless pinned deadlines move, so drag it in and use the resolve dialog to choose where the days come from.

## Deadlines on a weekend

- Row 58: Deadline 'Reviews Due' falls on a Sunday (2027-05-16).
- Row 63: Deadline 'Rebuttal Due' falls on a Sunday (2027-05-30).
- Row 66: Deadline 'Recommendations - Discussion Finished and Meta-Reviews Due' falls on a Sunday (2027-06-06).
- Row 77: Deadline 'Final Notification (Including TVCG)' falls on a Sunday (2027-07-04).

## Holiday collisions (check)

- Row 27: 'Abstract Submission' (2027-03-08) overlaps Ramadan (2027-02-08 to 2027-03-08, approx.).
- New: 'IPC invitation response deadline' (2027-02-08) overlaps Ramadan (2027-02-08 to 2027-03-08, approx.).
- Row 30: 'PCS: Advance Phase Submissions; calculate bidding score' (2027-03-09) overlaps Eid al-Fitr (2027-03-09 to 2027-03-10, approx.).
- Row 31: 'Bidding opens for IPC; IPC declares conflicts' (2027-03-10 to 2027-03-12) overlaps Eid al-Fitr (2027-03-09 to 2027-03-10, approx.).
- Row 45: 'Send out reminder to do 2AC reviews with updates on com' (2027-03-29) overlaps Easter (Good Friday to Easter Monday) (2027-03-26 to 2027-03-29).
- Row 58: 'Reviews Due' (2027-05-16) overlaps Eid al-Adha (2027-05-16 to 2027-05-17, approx.).
- Row 59: 'Send Out Newsletter instructions incomplete reviews cha' (2027-05-17) overlaps Eid al-Adha (2027-05-16 to 2027-05-17, approx.).

## Notes

- Islamic holiday dates are astronomical forecasts; they are confirmed by moon sighting (±1 day).
- **Eid al-Fitr (about 9-10 Mar 2027) falls between the abstract deadline (8 Mar) and the paper deadline (15 Mar)**, and the abstract deadline is the last day of Ramadan. Worth considering for authors.
- Easter 2027 (26-29 Mar) falls inside 2AC reviewing (23 Mar - 6 Apr), just as Easter 2026 did.
- Rosh Hashanah (1-3 Oct 2027) and Diwali (29 Oct) are clear of the conference week; Yom Kippur ends on its first day.
- The 2027 release of the CfP is **Wed 23 Dec 2026**, 10 days from today (13 Dec 2026).
- Roles were mapped as: PCC → TPC; Publicity Chairs → TPC; author and external-reviewer activities → no role (shown as public periods). The tasks that were blank in the sheet were inferred from their titles. Please skim the role column.

Holiday sources (checked 13 Dec 2026): Gulf News/Khaleej Times (Ramadan, Eids, forecast), officeholidays.com (Lunar New Year), hebcal.com and chabad.org (Jewish holidays), drikpanchang.com (Diwali). Easter dates are computed (Gregorian and Julian computus).