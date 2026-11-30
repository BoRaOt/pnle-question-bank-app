# Stage 9 report: new questions in the app

The question files were replaced with a new export from the publish tool, twice: Stage 9 brought in the top-ups,
and Stage 9b brought back the questions that Stage 9 had left out. Nothing in the copied files was edited by hand;
each time the old copy was removed and the new one put in its place, so no old file is left behind.

## Questions, before and after

| Subject | Before Stage 9 | Stage 9 | Stage 9b (now) |
|---|---|---|---|
| NP1 | 2,767 | 2,767 | 2,788 |
| NP2 | 829 | 987 | 987 |
| NP3 | 796 | 957 | 957 |
| NP4 | 715 | 991 | 992 |
| NP5 | 811 | 969 | 989 |
| All | 5,918 | 6,671 | 6,713 |

Flashcards: 771 (all NP1; 764 before Stage 9b). Diagrams: 43. "Covered in" lines: 1,093 videos.

## Full sets of 100

| Subject | Diagnostic | Mock 1 | Mock 2 | Mock 3 |
|---|---|---|---|---|
| NP1 | 100 | 100 | 100 (was 99) | 100 (was 99) |
| NP2 | 100 | 100 | 100 | 100 |
| NP3 | 100 | 100 | 100 | 100 |
| NP4 | 100 | 100 | 100 | 100 |
| NP5 | 100 (was 99) | 100 (was 96) | 100 (was 98) | 100 (was 99) |

Every set now has exactly 100 questions, so the app uses the set itself everywhere and never falls back to
questions picked by the Table of Specifications (TOS) weights. The NP5 diagnostic is offered again.

## What came back in Stage 9b

Stage 9 left out 43 questions. 42 of them are back; the fixes were made in the private bank, not here:

- 30 named a source with a website in its name. The source is now named "Republic Act No. 11036, Mental Health
  Act, 2018 (Lawphil)", with no web address. These include the 8 that were missing from the sets above.
- 2 used a word the app does not allow in the reason a choice is wrong. The reason was reworded; the answer and
  the facts did not change.
- 10 sat under a lesson title the app cannot show. The lesson is now called "The home visit bag and clean
  technique in the home"; the questions did not change.
- 7 flashcards that named the same source came back too.

## Still left out

One question, Q-NP1-2293: it is too close to a private reference text. It is not in any diagnostic or mock set.
Another 43 questions are left out as duplicates of questions that are in the app (unchanged).

## Modes checked, for every subject

Checked with a script on the data and in Chromium:

- Diagnostic: NP1 to NP5 all start with 100 questions ("Question 1 of 100"), with no "no full diagnostic set" note.
- Mock exam 1, 2 and 3, one subject at a time: every subject starts with 100 questions from the mock set.
- Full mock Day 1 (NP1, NP2, NP3) and Day 2 (NP4, NP5) for Mock 1, 2 and 3: every part has 100 questions from the
  mock set itself (the official-style set), and no result screen shows the "TOS-weighted questions were used" note.
- Timed part exam of 25, calculation practice (NP1 only: the other subjects have fewer than 10 calculation
  questions), topic drill, rapid fire, smart review and quick quiz: covered by the test suite.

## Other changes

- About and the README show the new counts, read from the published counts (`node tools/readme-counts.mjs`).
- App version stays 2.2.0 (no app file changed in Stage 9b). The offline copy is named from the app version and the
  published counts, so it changed from 2.2.0-10f60b02 to 2.2.0-32078b18 and phones fetch the new questions.
- Download for offline use: 396 files, about 10.5 MB.

## Tests

All 88 checks pass, including the browser test in Chromium.
