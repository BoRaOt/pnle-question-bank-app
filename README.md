# PNLE Question Bank

A free study app for the Philippine Nurse Licensure Examination (PNLE), Nursing Practice I to V, with original
practice questions.

- **Not official.** Not made by, endorsed by or affiliated with the Professional Regulation Commission (PRC) or its
  Board of Nursing. See [docs/NOT-OFFICIAL.md](docs/NOT-OFFICIAL.md).
- **Free.** Shared by link only. Not sold, no ads, no accounts, no tracking. Progress stays on the learner's device.
- **Original practice questions.** None is taken from a licensure examination. Each question names its sources. The full list of
  sources and licences is in [docs/ATTRIBUTION.md](docs/ATTRIBUTION.md).
- **Works offline** once opened, and can be installed on a phone like an app.

<!-- counts: written by tools/readme-counts.mjs from PUBLISHED-FROM.json and data/questions/index.json -->
This version: 6,713 questions, 771 flashcards and 43 diagrams, published on 2026-11-30.

| Subject | Questions | Flashcards | Diagrams |
|---|---|---|---|
| NP1 | 2,788 | 771 | 39 |
| NP2 | 987 | 0 | 1 |
| NP3 | 957 | 0 | 2 |
| NP4 | 992 | 0 | 1 |
| NP5 | 989 | 0 | 0 |
<!-- end of counts -->

## What is in it

Five tabs at the bottom of the screen:

- **Today**: a daily plan. Set your exam date and the time you have each day (15 to 120 minutes) and your rest days (none at first);
  the plan moves through four phases up to the exam: Build, Mix and space, Timed practice and Final week. If you
  fall behind, you choose to catch up in order or to re-plan the days left; nothing is deleted. With no exam date,
  the plan is due reviews, then your weakest Table of Specifications (TOS) lines, then new questions.
- **Learn**: the TOS by subject, with each line's exam items, its questions, your accuracy and a "Drill 10" button,
  search by line name or question topic, and flashcards per subject and per TOS line (flip, then rate Knew it,
  Not sure or Missed; Space and 1, 2, 3 on a keyboard). Lessons are coming later.
- **Practice**: quick quiz, topic drill, interleaved mix, rapid fire (60-second rounds), smart review, timed part
  exam (one subject, 25, 50 or 100 questions at 72 seconds each), full mock (five subjects, 100 questions and 2
  hours each, on two days, scored with the pass rule), review mistakes, flagged questions and notes, calculation practice and diagnostic
  where a subject has enough questions for them. The full mock follows the two-day pattern of the PRC programs we
  found: Day 1 is NP1, NP2 and NP3 (6 hours of testing with breaks), Day 2 is NP4 and NP5. Each day can be started on
  its own, or one subject at a time; all of it counts toward the same mock and the same pass rule. The PRC sets each
  year's schedule; check your notice of admission. Rapid fire mixes in a flashcard after every two questions.
- **Review**: due reviews, due flashcards, smart review, mistakes, flagged questions and notes, bookmarks, weak spots.
- **Progress**: practice score per subject (a readiness meter weighted by the TOS, not a prediction), warning lines,
  accuracy by TOS line, streak, study time and exam history.

On each question you choose an answer, then rate it Sure, Unsure or Guess (this can be switched off), then see why
the right answer is right and why each other option is not, with the sources and a "Covered in" line naming the
playlist and video where the topic is taught (no link; videos are released over time). Some questions have a
diagram under the stem, with its alt text written out and a "Hide picture" button. Missed, unsure and
guessed questions come back after 1, 3, 7 and 14 days.

The "?" button gives short help for the tab you are on; the gear opens Settings (profile, study plan, text size,
dark mode, reduce motion, the rating, download for offline use, export and import, reset). Several profiles can
share one device (a nickname only). Progress from the first version of the app, and its progress files, carry over.

## Run it on your computer

Any static file server works. From this folder:

```
python3 -m http.server 8000
```

Then open http://localhost:8000 in a browser.

## Tests

Needs Node 22 or newer, and nothing to install:

```
node --test tests/*.test.mjs
```

If Playwright and Chromium are on the machine, `node tests/smoke.mjs` also opens the app in a headless browser.

## Update the questions

The `data/` and `images/` folders, `docs/ATTRIBUTION.md`, `docs/NOT-OFFICIAL.md` and `PUBLISHED-FROM.json` come
from the publish tool. To update the questions, replace them with a new export, change nothing else in them, and run
`node tools/readme-counts.mjs` to rewrite the counts at the top of this file (a test fails when they are out of date). The app
sees the new `PUBLISHED-FROM.json`, refreshes its offline copy, and keeps every learner's progress.

If you change the app's own files (`index.html`, `app/`, `sw.js`), raise `APP_VERSION` in both `sw.js` and
`app/js/app.js`, so phones fetch the new version. After an update, a phone may show the old version once: reload,
or remove and add the home-screen icon again.

## Put it on GitHub Pages

In the repository on GitHub: Settings, Pages, "Deploy from a branch", branch `main`, folder `/ (root)`. The app is
then at the Pages address GitHub shows. It asks search engines not to list it (`robots.txt` and a `noindex` tag),
because it is shared by link.

## Folders

- `index.html`, `app/` (JavaScript modules and CSS), `sw.js`, `manifest.webmanifest`, `icons/`: the app
- `data/`, `images/`, `docs/`, `PUBLISHED-FROM.json`: the questions and notices from the publish tool
- `tests/`: checks of the data, the engine (review ladder, modes, exams, plan, moving old progress), the wording,
  privacy, file names and colour contrast, and a browser test
- `tools/`: small helper scripts (plain Node, no packages)
