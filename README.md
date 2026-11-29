# PNLE Question Bank

A free study app for the Philippine Nurse Licensure Examination (PNLE), Nursing Practice I to V, with original
practice questions.

- **Not official.** Not made by, endorsed by or affiliated with the Professional Regulation Commission (PRC) or its
  Board of Nursing. See [docs/NOT-OFFICIAL.md](docs/NOT-OFFICIAL.md).
- **Free.** Shared by link only. Not sold, no ads, no accounts, no tracking. Progress stays on the learner's device.
- **Original practice questions.** None is taken from a licensure examination. Each question names its sources. The full list of
  sources and licences is in [docs/ATTRIBUTION.md](docs/ATTRIBUTION.md).
- **Works offline** once opened, and can be installed on a phone like an app.

## What is in it

- Practice: quick quiz, topic drill by Table of Specifications (TOS) line, subject practice, full practice set of
  100, diagnostic, mock exams 1 to 3, calculation practice, review of mistakes, and today's plan.
- Spaced review, a readiness meter (a practice score, not a prediction), progress by TOS line, flags and notes.
- Several profiles on one device (a nickname only), export and import of progress, text size and dark mode.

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
from the publish tool. To update the questions, replace them with a new export and change nothing else. The app
sees the new `PUBLISHED-FROM.json`, refreshes its offline copy, and keeps every learner's progress.

If you change the app's own files (`index.html`, `app/`, `sw.js`), raise `APP_VERSION` in both `sw.js` and
`app/js/app.js`, so phones fetch the new version.

## Put it on GitHub Pages

In the repository on GitHub: Settings, Pages, "Deploy from a branch", branch `main`, folder `/ (root)`. The app is
then at the Pages address GitHub shows. It asks search engines not to list it (`robots.txt` and a `noindex` tag),
because it is shared by link.

## Folders

- `index.html`, `app/` (JavaScript modules and CSS), `sw.js`, `manifest.webmanifest`, `icons/`: the app
- `data/`, `images/`, `docs/`, `PUBLISHED-FROM.json`: the questions and notices from the publish tool
- `tests/`: checks of the data, the engine, the wording, privacy and file names
- `tools/`: small helper scripts (plain Node, no packages)
