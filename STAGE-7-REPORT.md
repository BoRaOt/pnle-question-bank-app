# Stage 7 report: pre-launch fixes, flashcards and diagrams

## 1. What changed

| Part | Change |
|---|---|
| Data | A new export from the publish tool is copied in: `data/`, `images/`, `docs/ATTRIBUTION.md`, `docs/NOT-OFFICIAL.md` and `PUBLISHED-FROM.json`. It adds `lesson_id` to every question, `data/videos.json` (the "Covered in" pointers), `data/flashcards/NP1.json` (764 cards) and 43 diagrams (SVG). The questions are unchanged. A leak check of the copied files found no source IDs, private field names, private paths or outside addresses (the only address is the SVG namespace) |
| B1 | The full mock has two days, as in the PRC programs we found: Day 1 is NP1, NP2 and NP3, and Day 2 is NP4 and NP5. There is also one subject at a time. Each way can be started on its own and counts toward the same mock and pass rule. A break screen between subjects suggests 90 minutes, with a countdown, and can be skipped. After a sitting, a screen shows what is done and starts the rest. A mock saved by the earlier version still runs in order. The "about 10 hours" wording is removed |
| B2 | A "Covered in: playlist …, video …, …" line goes under every explanation and on every flashcard back. It is not a link and shows nothing when the pointer is missing. `data/videos.json` is loaded once and kept, and it is in the offline cache. About has the line "Videos are released over time…" and one link, "PNLE Reviewer on YouTube" (new tab, `noopener noreferrer`) |
| B3 | New profiles have no rest days. A profile that still holds the earlier automatic Sunday and never chose its rest days is moved to none, once. Editing the setting sets `restDaysChosen` |
| B4 | The diagram sits under the stem with its alt text written out and a "Hide picture" toggle. It fits the screen width and shows with the question in exams and in the exam review. The SVGs are kept for offline use: the service worker stores the files listed in the index at install, and "Download for offline use" counts them |
| B5 | Flashcards: Learn has a section per subject and per TOS line with counts. Study mode: flip with a tap or Space, then rate Knew it (1), Not sure (2) or Missed (3). The ladder is 1, 3, 7, 14 days; Knew it doubles the gap (at least 3 days); a card retires after 3 Knew it in a row. Cards are stored per profile and included in export and import. Rapid fire puts a card after every two questions, due cards first. Review has the due-card list with a start button. Today adds a "10 flashcards" task when cards are due or new ones exist. Progress shows cards seen, due and retired. The card back shows the sources with origin labels, the TOS line and the "Covered in" line. Learn now says "Lessons are coming later", and the lessons plug-in point is kept |
| B6 | Wording checks still pass. The service worker and app version is 2.1.0 |

New files: `app/js/engine/cards.js`, `app/js/ui/cards.js`, `tests/stage7.test.mjs`.

## 2. Where the work differs from the prompt

1. **Branch.** The work is on `claude/stoic-hopper-2fi7ja`, not `app-prelaunch`: this session may push only to that branch.
2. **Flashcards exist for NP1 only** (764 cards from 115 videos). The other subjects show "No flashcards for NPx yet".
3. **"Covered in"** is missing for 275 of 5918 questions. The publish tool left those pointers out and lists them for a rename. As the prompt asks, nothing is shown for them.
4. **Progress version 3.** Version 3 is needed for the rest-day migration and the cards. One existing test checked `v === 2`; it now checks 3. The export file format stays version 2, with an optional `cards` field, so older files still import.
5. **The mock's day sittings** run the subjects of that day that are not done yet. "Start Day 1" after NP2 was done alone runs only NP1 and NP3.
6. **Today's card task** is left out of a dated plan when less than 15 minutes of the day's budget remains. It is also left out on the last day before the exam.
7. **The about-ten-hours wording** was in the Full mock picker only (no help, README, About or test text had it). It is replaced, and a test checks that it is gone.

## 3. Data notes (listed, not fixed)

1. "Shelf/shelves" appears in 4 questions about household or supply shelves. This is a normal use and is kept.
2. The word for a school educator appears in 36 questions (school health and teaching). It is kept, and the content scan notes it in `data/` only.
3. 35 source entries (4 United Nations sources) have origin `other`. They are labelled "Other source".

## 4. Tests

`node --test tests/*.test.mjs`: 85 tests, all pass, none skipped (Playwright and Chromium were installed here).

- New `tests/stage7.test.mjs`:
  - the two-day mock: Day 1 then Day 2, Day 2 first, one subject at a time, breaks, and resume across days
  - the pass rule across two days
  - the "Covered in" line for every question and card with a pointer
  - rest-day migration and import
  - pictures: every file exists, has alt text and is used once; the picture sits under the stem, can be hidden and is sized for a phone
  - flashcard ladder and retirement; migration, an old export file, round trip and merge
  - the rapid-fire mix order
  - flashcards and diagrams in the offline cache and the download count
  - a flashcard text scan
  - screen-reader and keyboard hooks
  - the Today card task
  - the new data files: no private field, valid IDs, every card has sources
- The privacy test allows exactly one outside address, the channel link in About: written once, an `<a>` with `target="_blank"` and `rel="noopener noreferrer"`, never fetched or preloaded. CSP stays `connect-src 'self'` and `img-src 'self'`.
- The browser smoke test now also does these checks:
  - on a 360-pixel-wide screen it opens a question with a diagram and checks that the diagram is under the stem, fits the width with no sideways scroll, has its alt text, and hides and shows
  - checks the "Covered in" line
  - flips two flashcards with Space, 1 and a click
  - starts Day 1 of the mock, answers, saves and leaves, reloads and resumes
  - checks the About channel link
  - offline, opens flashcards and a diagram

## 5. Check by hand on a phone

- A question with a diagram: the picture is readable, and the alt text is under it.
- Flip a few flashcards with a tap.
- The "Covered in" line.
- Day 1 of the full mock: leave and resume.
- Airplane mode after one visit with a connection.
- The break countdown over a real 90 minutes.
