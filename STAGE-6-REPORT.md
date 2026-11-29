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

(Filled in at the end of the stage.)
