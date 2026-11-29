# APP Stage 6 report: study modes, layout and daily plan

This stage gives the PNLE Question Bank the five-tab layout, study modes, spaced review and daily plan of the
LET app (BoRaOt/let-reviewer-app, read only; its code is MIT and by the same owner). Only the design, the
structure and the logic were adapted and rewritten in this app's code style (ES modules, DOM built as text,
no HTML strings). No question, lesson, flashcard, glossary entry, source, cheat sheet, topic list, exam-day text or
exam wording of the LET app was copied.

## 1. Feature map

| LET app feature | PNLE Question Bank | Notes |
|---|---|---|
| Header with name, "?" help, gear | Same: "PNLE Question Bank", "?" opens help for the current tab, gear opens Settings | Profile nickname shown as a chip |
| Five tabs: Today, Learn, Practice, Review, Progress | Same five tabs, bottom bar | Footer notice kept on every screen |
| Design tokens, cards, mode tiles, banners, toasts, modals | Same layout and spacing; PNLE teal `#006D77` (dark mode `#7FD1D8`) as accent | Contrast test kept (4.5 to 1) |
| Questions first; choose, then rate Sure / Unsure / Guess, then see the result | Same; a setting turns the rating off (default on) | Replaces the old optional "Sure / Not sure" |
| Why each option is right or wrong; correction line when sure and wrong | Same, from `rationale` and `wrong_option_rationales` | |
| Mini-lesson after a miss | **Left out**: PNLE has no mini-lessons. Rationale and topic (`lesson_title`) are shown; one marked plug-in point in `app/js/lessons.js` | |
| Spaced review 1, 3, 7, 14 days; sure-and-correct doubles (min 3); retire after 3 sure-and-correct in a row | Same | Gaps called a convention in About |
| Two misses on a subtopic in 7 days: lesson plus 3 extra items over 3 days | Two misses on the same **TOS line** in 7 days add 3 unseen questions from that line over the next 3 days | PNLE has no subtopics; no lesson to open |
| Quick quiz (10: due first, then new) | Same | |
| Topic drill (line, subtopic; 5/10/20) | Subject, TOS line (grouped under its parent heading); 5, 10 or 20 | |
| Interleaved mix weighted to a hand-made list of easily confused topics | 20 questions across TOS lines, weighted to weak lines and to lines with more exam items; never the same line more than twice in a row | **No confusable list** (none exists for PNLE; none invented). Marked place: `CONFUSABLE_SETS` in `app/js/engine/select.js` |
| Rapid fire: 60-second rounds of questions and flashcards | 60-second rounds of questions only; misses due tomorrow | **No flashcards** yet; marked place in `app/js/ui/rapid.js` |
| Smart review (missed, guessed, slow, twice missed) | Same ranking; "answer some questions first" when empty | Slow = over 1.5 times the 72-second pace |
| Timed part exam at exam pace, TOS-weighted | One subject (NP1 to NP5); 25, 50 or 100 questions; 72 s per question; official-style set when exactly that many exist, else TOS-weighted; pacing notes; pause only in practice mode; save and resume; result with score, score by TOS line, flagged, time per question, drill weakest lines | |
| Full mock (three parts, breaks, passing rule) | Five subjects, 100 questions and 2 hours each, break screen, save and resume, "one subject at a time over several days" option, pass rule (average 75 percent, no subject below 60 percent, RA 9173 Section 15, shown as reported) | Fallback to TOS-weighted questions is named on the result screen |
| Review mistakes, flagged, bookmarks | Review mistakes, Flagged questions and my notes, Bookmarks (new) | |
| Calculation practice | Kept for subjects with at least 10 calculation questions (NP1 only: 80) | NP2 and NP5 have 1 each, NP3 and NP4 none |
| Diagnostic | Kept only where a subject has exactly 100 diagnostic questions (NP1 only) | |
| Daily plan, 1 to 2 hours, rest days, phases to an editable exam date, behind-schedule banner with two choices | 15 to 120 minutes (default 60), rest days, phases Build / Mix and space / Timed practice / Final week; no exam date by default ("Set your exam date to get a daily plan"), then the plain plan of the first app | Exam-day card written fresh; follow the PRC notice of admission |
| Placeholder exam date | **Left out**: the PNLE date is not known, so no placeholder | |
| Learn: lessons, cheat sheets, glossary, common mistakes, memory aids, flashcards, search | Table of Specifications (TOS) browser by subject with items, questions, accuracy and "Drill 10"; search by line name or question topic; one card "Lessons and flashcards are coming later" | **Left out**: no lessons, cheat sheets, flashcards or glossary exist for PNLE. One plug-in point reads `data/lessons` when the index says it has lessons |
| Review tab: due, flashcards, smart review, weak spots, bookmarks, recently missed | Due (list and start), Smart review, Review mistakes, Flagged and notes, Bookmarks, weak spots by TOS line | No flashcards |
| Progress: readiness per part with range, streak, minutes per day, accuracy by line, exams | Per subject and all five: TOS-weighted readiness (hidden below 30 answers), warning lines (subject below 65, average below 80), streak, study time, accuracy by TOS line, exam history | "Practice score, not a prediction" kept |
| Settings | Profile, exam date, daily minutes, rest days, text size, dark mode, reduce motion, confidence rating, offline download, export/import, reset, About | |
| Onboarding walkthrough | Profile screen as before; "?" gives the short help | |
| Profiles, export/import, offline | Kept; old progress and old export files are migrated | |

## 2. Where the data or code differs from the prompt

1. **Content scan and the data.** One of the scanned words (the word for a school educator) appears in 20
   question files (NP1 to NP5), for example school health questions. The data belongs to the publish tool, so
   `tests/model-content.test.mjs` fails on the listed terms everywhere outside `tests/` **except `data/`**, where it
   only prints a note. Scanning `data/` as written would fail on legitimate nursing questions that this stage may
   not change. The three-letter term is matched as a whole word (the router has a word `TITLES`).
2. **Official-style sets of exactly 100.** NP1: mock1 and diagnostic. NP2: mock2. NP3: mock1, mock2, mock3.
   NP4: mock1, mock3. NP5: none (mock1 95, mock2 96, mock3 97). Every other case uses TOS-weighted questions, and
   the full mock's result screen names each subject that fell back.
3. **Diagnostic** has exactly 100 questions only in NP1 (NP2 38, NP3 40, NP4 40, NP5 39), so only NP1 offers it.
4. **Calculation practice.** Every record's `format` is `single_best_answer`; calculation questions are found by
   the first app's rule (numbers in the stem, numeric options, a "how many / what is the rate" question): 82 in
   all, NP1 80, NP2 1, NP5 1. Only subjects with at least 10 are offered. Because questions load one subject at a
   time, Calculation practice and Diagnostic check the subject when it is tapped and grey it out with the reason.
5. **Lessons.** `data/lessons/` holds only a README, and `data/questions/index.json` has no `lessons` field. The
   one plug-in point (`app/js/lessons.js`) reads `data/lessons/index.json` only when the index says
   `"lessons": {"count": n}` with n above 0.
6. **Exam date.** No date by default (no placeholder). The plan's start date is the day the exam date is set.
7. **Rating switched off, and rapid fire.** With the rating off, a right answer counts as "sure". In rapid fire
   (no rating) a right answer counts as "sure" and a miss as "guess" (due tomorrow); the model app counted right
   answers in rapid fire as "unsure".
8. **Smart review "slow"**: an answer over 1.5 times the 72-second pace (108 seconds), as in the model app's rule.
9. **Full mock average**: the plain average of the five subject scores (each subject has 100 items).
10. **Topic search** searches line names at once and question topics in the subjects already opened on the
    device; one button opens the other subjects (their questions are loaded) to search them too.
11. **Existing tests changed.** Two old engine tests checked the first app's 1, 3, 7, 30-day box; they now check
    the new 1, 3, 7, 14-day ladder. One old import test used "version 2" as a "newer version" file; version 2 is
    now this app's export format, so it uses version 3. The old browser test opened the old Home screen; it was
    replaced by the new smoke test. Every other existing test is unchanged and passes.
12. The first app's subject pages and "full practice set" are folded into the Learn tab and the Timed part exam
    (100 TOS-weighted questions). Old links (`#/`, `#/home`, `#/subject/NP1`) open the new tabs.

## 3. Data problems found (listed, not fixed)

1. Exam sets short of 100: NP1 mock2 99, mock3 99; NP2 mock1 98, mock3 97, diagnostic 38; NP3 diagnostic 40;
   NP4 mock2 98, diagnostic 40; NP5 mock1 95, mock2 96, mock3 97, diagnostic 39.
2. The word "shelf/shelves" (a banned word for app text) is in Q-NP1-0977, Q-NP1-1043, Q-NP1-1055 and Q-NP2-0247.
3. 35 sources have origin `other` (not philippine, who or us_open); they are labelled "Other source".
4. 20 question files contain one of the scanned words (see section 2, item 1).
5. Calculation questions are not marked in the data (`format` is always `single_best_answer`).

## 4. Tests

`node --test tests/*.test.mjs`: 64 tests, all pass, none skipped (Playwright and Chromium were installed here).

- New `tests/stage6.test.mjs`: ladder and retirement, the two-misses boost per TOS line, smart-review ranking,
  interleaved mix (no line more than twice in a row, weights), quick quiz due-first, build order, rapid-fire timing,
  exam pacing (72 seconds per question), official-style set or fallback, full-mock scoring with the pass rule and
  the fallback note, exam save and resume, plan phases, rest days and streak, catch-up choices, the no-exam-date
  plan, migration of old progress, import of an old export file.
- New `tests/model-content.test.mjs`: the content scan.
- New browser smoke test: carries over an old profile, five tabs with the footer, help, a quick quiz answered and
  rated, results, service worker, a timed part exam left, reloaded and resumed, rapid fire, other screens, offline.
- Kept: data, engine, files, privacy, text and contrast tests.

## 5. Check by hand on a phone

The browser test ran headless at desktop size. On a real phone, check: the tab bar sits above the home indicator,
the text size and dark mode settings, the date picker for the exam date, a full mock's break screen, and adding
the app to the home screen.
