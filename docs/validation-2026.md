# Validation of the 2026 timeline and the 2027 draft

Source: `2027 Timeline - to be updated.xlsx`, sheet *ISMAR 2026 - Timeline* (the sheet *Copy of…* is a variant with some mid-April dates 2 days earlier, and was not used).

**How the 2027 draft was made:** every 2026 date was shifted by 364 days (52 weeks). The paper deadline moves from Mon 16 Mar 2026 to **Mon 15 Mar 2027** and every task keeps its weekday. The fixes below were then applied, and the draft was re-checked: 0 dependency violations remain.

Result: `seed/ismar2027.json`, simplified on 13 Dec 2026 from 94 to 59 items (see *Simplification* below). Holidays: `seed/holidays.json`.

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
- **Conflict-of-interest handling for chairs' and APCs' own submissions:** 1-5 Mar 2027, TPC and STC. Must be done before assignment to APCs on 16 Mar.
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

## Simplification (13 Dec 2026)

The owner asked for fewer, coarser items with the same phases: 94 items became 59 and 62 dependencies became 46. Folded items keep their dates: the merged item spans all of them. Their notes are kept, and dependencies are moved to the merged item. The ids below are seed ids. Each folded item goes into the first one in its row.

| Kept as | Folded in | New title |
| --- | --- | --- |
| t002 | t004 | Check IEEE templates and release the CfP (starts 22 Dec, after the deadline list hand-off) |
| t005 | t006, t007 | Get PCS access, check phases and request changes from PCS support |
| t008 | t009 | Compile the IPC list (~150) and add members to PCS |
| t011 | t012 | Send formal IPC invitations; invite reviewers in PCS |
| t017 | t022 | Remind invited IPC members (informal, then personal) |
| t013 | t014, t015, t016 | Prepare PCS: submission and review forms, reviewer guidelines |
| t024 | t025 | Welcome the IPC: instructions, sample papers, reminders |
| t030 | t028 | Advance PCS to bidding, compute bidding scores, newsletter to IPC |
| t031 | t032, t033 | IPC bidding and conflict declarations (chairs too) |
| t036 | t035 | Remove incomplete submissions and assign papers to APCs |
| t038 | t039 | Decide desk-reject requests |
| t041 | t042, t043 | Label desk rejects, assign papers to IPC, advance to reviewing |
| t044 | t045 | 2AC reviewing (with reminders); further desk-reject requests |
| t048 | t047 | 1AC reviewing (with reminders); flag early rejects |
| t050 | t052 | Label early rejects in PCS; notify desk- and early-rejected authors |
| t054 | t053, t056 | External reviewer assignments by 1ACs and 2ACs (with newsletters) |
| t055 | t057 | External reviews (with reminder) |
| t060 | t059 | Chase incomplete or insufficient reviews |
| t062 | t061 | Rebuttal phase (advance PCS to rebuttal) |
| t065 | t064 | Discussion (advance PCS to discussion) |
| t068 | t067, t070 | Quality-check reviews and meta-reviews; chase missing recommendations |
| t073 | t069 | PC meeting, 3 days (advance PCS; emergency reviews by APCs) |
| t079 | t080, t081 | Advance PCS to camera-ready; send instructions; thank reviewers |
| t084 | t085 | Final quality check of camera-ready versions (1ACs, chairs) |

Removed:
- n001, the journal-vs-conference timing check, and t021, the journal early-submission phase. Conference and journal papers follow one process, so the Track field is gone.
- t029, the authors' window between the abstract and paper deadlines. The two pinned milestones already mark it.

Merging t007 also dropped the external contact's name from the seed.

**Roles, redefined by the owner:**
- **TPC**, Technical Program Chairs: interface with the steering committee, TVCG and the other chairs only.
- **PC**, now **Paper Chairs** (before: the IPC): run most of the process (PCS, the IPC, the APCs) and make the decisions.
- **APC**, Associate Program Chairs: support the heavy-workload steps, such as review checks, desk and early rejects, and chasing.
- **TVCG** and the steering committee are unchanged (the steering committee's code is `STC` since F_20; it was `SC`).

Milestones (deadlines and hand-off dates) carry no roles, workload or message: they concern everyone and stay visible under every role filter (owner's decision, 13 Dec 2026). Roles were reassigned to match. TPC keeps the items that face the steering committee (STC), TVCG or other chairs: the conflict-of-interest policy, the TVCG items, the IPC list for the web chairs and the hand-offs. APC takes the screening, the desk-reject recommendations, the chasing and the quality checks, together with PC where a decision follows. The IPC's own review periods are PC and APC, as they are monitored and chased. The authors' periods (t020, t082) have the role `AUT`, Authors, since F_29 (15 Dec 2026; before: no role). The conference itself has no role. Everything else is PC.

## Phases (14 Dec 2026: the review cycle)

The phases follow the review cycle as the committee runs it (owner's schedule, 14 Dec 2026). The 1ACs and 2ACs stay
in titles and notes; their periods are tagged PC and APC, who monitor and chase them (no separate IPC role).

| Phase | Items |
| --- | --- |
| Prepare | PCS set-up and forms, building the IPC: list, invitations, reminders, response deadline, final list, welcome; inviting the supercommittee |
| Call for Papers | draft the CfP and check the templates, release it (early January), circulate it, author guidelines |
| Submission | open PCS, submission window, abstract and paper deadlines, conflict-of-interest handling, bidding and conflicts |
| Desk Reject | desk-reject policy, screening, desk-reject recommendations (1ACs, APCs), PC confirms, desk-rejected authors notified |
| Early Reject | 2AC and 1AC reviewing, early-reject consolidation (APCs, PC), the decision, early-rejected authors notified |
| Review | external reviewers (the 1AC and 2AC each invite one per paper), external reviews, the reviews deadline, the review quality check (1ACs, 2ACs, APCs, supercommittee), PC confirms, the buffer for late reviews |
| Rebuttal | the rebuttal and its deadline |
| Discussion | discussion, meta-reviews and recommendations by the 1ACs, the discussion quality check incl. meta-reviews (APCs, supercommittee), PC confirms |
| PC Meeting and Decisions | PC meeting (APCs, PC), best papers, final decision, conditional accepts to authors, TVCG approval, TVCG decisions sent out |
| Camera-Ready | camera-ready instructions, authors' versions, deadline, final check, CPS upload |
| Hand-Off | hand-offs to and from other chairs |

New items for the cycle: "Release the CfP" (n009, 7 Jan), "Confirm the review quality check" (n010, 23 May),
"Confirm the discussion quality check" (n011, 14 Jun), "Send the conditional accepts to the authors" (n012, 21–22 Jun).
The supercommittee's separate post-rebuttal check (n007) became part of its discussion quality check (n008). The CfP
draft moved from 22–23 Dec to 4–6 Jan; no other item changed its dates.

Earlier (13 Dec 2026) the plan had eight phases: Prepare, Call for Papers, Submission, four "Review - …" phases
(Early Reject, Review, Rebuttal, Camera-Ready) and Hand-Off.

The "ISMAR 2027 conference" item was removed. The plan's conference dates (11-15 Oct 2027) already show it in the Conferences lane.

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
- Roles were mapped as: PCC → TPC; Publicity Chairs → TPC; author activities → no role at first, AUT since F_29; external-reviewer activities → no role (shown as public periods). The tasks that were blank in the sheet were inferred from their titles. Please skim the role column.

Holiday sources (checked 13 Dec 2026): Gulf News/Khaleej Times (Ramadan, Eids, forecast), officeholidays.com (Lunar New Year), hebcal.com and chabad.org (Jewish holidays), drikpanchang.com (Diwali). Easter dates are computed (Gregorian and Julian computus).