// Loads the question data lazily. Only this module (and sw.js) requests
// files, and only files of this site, by relative path.
//
// A loader is made with a `getJson(path)` function so tests can run it in
// Node without a network. In the browser, browserGetJson() is used.

import { hashHex } from './util.js';

export const PATHS = {
  published: 'PUBLISHED-FROM.json',
  index: 'data/questions/index.json',
  tos: 'data/outline/tos.json',
  notOfficial: 'docs/NOT-OFFICIAL.md',
  lessonsIndex: 'data/lessons/index.json',
  attribution: 'docs/ATTRIBUTION.md',
  line: (subject, line) => `data/questions/${subject}/${line}.json`,
};

const SAFE_PATH = /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:json|md)$/;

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

  return {
    getIndex,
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

// Every data file the app can use, from the index.
export function allDataPaths(index) {
  const out = [PATHS.index, PATHS.tos];
  for (const [s, v] of Object.entries((index && index.subjects) || {})) {
    for (const line of Object.keys(v.tos_lines || {})) out.push(PATHS.line(s, line));
  }
  return out;
}
