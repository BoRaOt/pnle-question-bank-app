# Stage 9 report: new questions in the app

The question files were replaced with a new export from the publish tool (published 2026-11-30). Nothing in them
was edited by hand. Four new files came in; no old file was left behind.

## Questions, before and after

| Subject | Before | After |
|---|---|---|
| NP1 | 2,767 | 2,767 |
| NP2 | 829 | 987 |
| NP3 | 796 | 957 |
| NP4 | 715 | 991 |
| NP5 | 811 | 969 |
| All | 5,918 | 6,671 |

Flashcards: 764 (all NP1, as before). Diagrams: 43 (as before). "Covered in" lines: 1,093 videos.

## Full sets of 100

| Subject | Diagnostic | Mock 1 | Mock 2 | Mock 3 |
|---|---|---|---|---|
| NP1 | 100 | 100 | 99 | 99 |
| NP2 | 100 | 100 | 100 | 100 |
| NP3 | 100 | 100 | 100 | 100 |
| NP4 | 100 | 100 | 100 | 100 |
| NP5 | 99 | 96 | 98 | 99 |

A set of 99, 98 or 96 is not used as it is. The app then uses 100 questions picked by the Table of Specifications (TOS)
weights instead, and says so: the diagnostic button for NP5 reads "no full diagnostic set (99 of 100)", and the mock
result names the subjects that did not use the mock set. That text appears only for the sets in this table that
are not 100.

## Left out

The publish tool left out 43 questions, the same 43 as last time. 30 name a source with a website in its name,
2 use a word the app does not allow, 1 is too close to a private reference text, and 10 sit under a lesson title
the app cannot show. 8 of them are in the sets above (NP1 Mock 2 and 3, and NP5's four sets). They are fixed in the
private bank, not here. Another 43 questions were left out as duplicates of questions that are in the app.

## Modes checked, for every subject

- Diagnostic: NP1 to NP4 start with 100 questions; NP5 is not offered (99 of 100).
- Mock exam 1, 2 and 3 as a timed part exam of 100: the mock set where it has exactly 100, otherwise TOS-weighted 100.
- Full mock Day 1 (NP1, NP2, NP3) and Day 2 (NP4, NP5) for Mock 1, 2 and 3: 100 questions in every subject.
  NP1 uses TOS-weighted questions for Mock 2 and 3; NP5 does for all three mocks.
- Timed part exam of 25: works for every subject.
- Calculation practice (at least 10 calculation questions): NP1 has 80, so it is offered; NP2 has 1, NP3 0, NP4 0 and
  NP5 1, so they are not.
- Topic drill on the first TOS line of each subject, rapid fire, smart review and quick quiz: all work.

## Other changes

- About now shows the questions per subject, flashcards and diagrams, read from the published counts.
- The README counts are written by `node tools/readme-counts.mjs` from the published counts; a test fails when they
  are out of date.
- App version 2.2.0. The offline copy also gets a new name because the published counts changed, so phones fetch
  the new questions.
- Download for offline use: 395 files, about 10.4 MB (the app shows about 10.5 MB before the download).
- One test had the old set counts typed in. It now reads them from the data.

## Tests

All 88 checks pass, including the browser test in Chromium: open the app, quick quiz with an answer and a rating,
results, the NP3 diagnostic with 100 questions, a flashcard flip, a diagram, the service worker, and offline use.
