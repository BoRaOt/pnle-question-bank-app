// Loads the question data lazily. Only this module (and sw.js) requests
// files, and only files of this site, by relative path.
//
// A loader is made with a `getJson(path)` function so tests can run it in
// Node without a network. In the browser, browserGetJson() is used.

import { hashHex } from './util.js';
import { isUsableCard } from './cards.js';

export const PATHS = {
  published: 'PUBLISHED-FROM.json',
  index: 'data/questions/index.json',
  tos: 'data/outline/tos.json',
  notOfficial: 'docs/NOT-OFFICIAL.md',
  lessonsIndex: 'data/lessons/index.json',
  attribution: 'docs/ATTRIBUTION.md',
  videos: 'data/videos.json',
  line: (subject, line) => `data/questions/${subject}/${line}.json`,
  cards: (subject) => `data/flashcards/${subject}.json`,
};

const SAFE_PATH = /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:json|md|svg)$/;
// A picture file of the data: images/<subject>/<TOS line>/<question id>.svg
export const PICTURE_PATH = /^images\/NP[1-5]\/[A-Za-z0-9-]{1,40}\/[A-Za-z0-9-]{1,40}\.(?:svg|webp|png|jpe?g)$/;

export function isSafePath(p) {
  return typeof p === 'string' && SAFE_PATH.test(p) && !p.includes('..');
}

export function browserGetJson(version) {
  return async function getJson(path, { text = false } = {}) {
    if (!isSafePath(path)) throw new Error(`Not a file of this app: ${path}`);
    const url = version ? `${path}?v=${encodeURIComponent(version)}` : path;
    const res = await fetch(url, { credentials: 'omit' });
    if (!res.ok) throw new Error(`Could not open ${path} (${res.status})`);
    return text ? res.text() : res.json();
  };
}

export function dataVersion(publishedText, appVersion) {
  return `${appVersion}-${hashHex(String(publishedText || ''))}`;
}

export function createLoader(getJson) {
  const lineCache = new Map(); // line id -> Promise<question[]>
  const done = new Map(); // line id -> question[] once loaded
  const qById = new Map();
  let index = null;

  async function getIndex() {
    if (!index) index = await getJson(PATHS.index);
    return index;
  }

  function subjectOf(line) {
    return String(line).split('-')[0];
  }

  async function loadLine(line) {
    if (!lineCache.has(line)) {
      const p = (async () => {
        const idx = await getIndex();
        const s = subjectOf(line);
        const known = idx && idx.subjects && idx.subjects[s] && idx.subjects[s].tos_lines;
        if (!known || !(line in known)) return [];
        const file = await getJson(PATHS.line(s, line));
        const list = Array.isArray(file && file.questions) ? file.questions : [];
        const ok = list.filter(isUsableQuestion);
        for (const q of ok) qById.set(q.id, q);
        done.set(line, ok);
        return ok;
      })();
      lineCache.set(line, p);
      p.catch(() => lineCache.delete(line));
    }
    return lineCache.get(line);
  }

  async function linesOf(subject) {
    const idx = await getIndex();
    const s = idx && idx.subjects && idx.subjects[subject];
    return s ? Object.keys(s.tos_lines || {}) : [];
  }

  // Load every line of a subject. onProgress(done, total) is optional.
  async function loadSubject(subject, onProgress) {
    const lines = await linesOf(subject);
    let done = 0;
    const out = {};
    await Promise.all(
      lines.map(async (l) => {
        out[l] = await loadLine(l);
        done += 1;
        if (onProgress) onProgress(done, lines.length);
      }),
    );
    return out;
  }

  // "Covered in" pointers: loaded once, then kept.
  let videos = null;
  async function getVideos() {
    if (!videos) {
      videos = (async () => {
        const doc = await getJson(PATHS.videos);
        return doc && doc.by_lesson && typeof doc.by_lesson === 'object' ? doc.by_lesson : {};
      })();
      videos.catch(() => { videos = null; });
    }
    return videos;
  }

  // Flashcards, one file per subject that has them (listed in the index).
  const cardCache = new Map();
  const cardById = new Map();
  async function loadCards(subject) {
    if (!cardCache.has(subject)) {
      const p = (async () => {
        const idx = await getIndex();
        const fc = idx && idx.flashcards && idx.flashcards.subjects && idx.flashcards.subjects[subject];
        if (!fc || !(fc.cards > 0)) return [];
        const file = await getJson(PATHS.cards(subject));
        const ok = (Array.isArray(file && file.cards) ? file.cards : []).filter(isUsableCard);
        for (const c of ok) cardById.set(c.id, c);
        return ok;
      })();
      cardCache.set(subject, p);
      p.catch(() => cardCache.delete(subject));
    }
    return cardCache.get(subject);
  }
  async function allCards() {
    const idx = await getIndex();
    const subs = Object.keys((idx && idx.flashcards && idx.flashcards.subjects) || {}).sort();
    const out = [];
    for (const s of subs) out.push(...(await loadCards(s)));
    return out;
  }

  return {
    getIndex,
    getVideos,
    loadCards,
    allCards,
    card: (id) => cardById.get(id) || null,
    loadLine,
    loadSubject,
    linesOf,
    loaded: (line) => done.has(line),
    cached: (line) => done.get(line) || null,
    question: (id) => qById.get(id) || null,
  };
}

// A record the app can show safely. Anything else is skipped, never shown.
export function isUsableQuestion(q) {
  if (!q || typeof q !== 'object') return false;
  if (typeof q.id !== 'string' || typeof q.stem !== 'string') return false;
  if (!Array.isArray(q.options) || q.options.length !== 4) return false;
  const keys = q.options.map((o) => o && o.key);
  if (keys.join('') !== 'ABCD') return false;
  if (!keys.includes(q.answer)) return false;
  return q.options.every((o) => typeof o.text === 'string');
}

// Fetch one file of this site to store it for offline use. Returns its size.
export function browserFetchSize(version) {
  return async function fetchSize(path) {
    if (!isSafePath(path)) throw new Error(`Not a file of this app: ${path}`);
    const url = version ? `${path}?v=${encodeURIComponent(version)}` : path;
    const res = await fetch(url, { credentials: 'omit' });
    if (!res.ok) throw new Error(`Could not open ${path} (${res.status})`);
    const blob = await res.blob();
    return blob.size;
  };
}

// Every data file the app can use, from the index: the questions, the
// "Covered in" pointers, the flashcards and the diagrams.
export function allDataPaths(index) {
  const out = [PATHS.index, PATHS.tos];
  for (const [s, v] of Object.entries((index && index.subjects) || {})) {
    for (const line of Object.keys(v.tos_lines || {})) out.push(PATHS.line(s, line));
  }
  if (index && index.video_pointers && index.video_pointers.total > 0) out.push(PATHS.videos);
  for (const [s, v] of Object.entries((index && index.flashcards && index.flashcards.subjects) || {})) {
    if (v && v.cards > 0) out.push(PATHS.cards(s));
  }
  out.push(...picturePaths(index));
  return out;
}

export function picturePaths(index) {
  const files = (index && index.diagrams && Array.isArray(index.diagrams.files)) ? index.diagrams.files : [];
  return files.filter((f) => typeof f === 'string' && PICTURE_PATH.test(f));
}

// The "Covered in" line of a question or a flashcard, from data/videos.json.
// No link: the learner finds the video on the channel. Missing: null.
export function coveredText(lessonId, videos) {
  const v = lessonId && videos ? videos[lessonId] : null;
  if (!v || typeof v.title !== 'string' || typeof v.playlist !== 'string') return null;
  return `Covered in: playlist ${v.playlist}, video ${typeof v.video_id === 'string' ? v.video_id : lessonId}, ${v.title}`;
}
