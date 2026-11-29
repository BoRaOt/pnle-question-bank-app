// Profiles, progress and settings, kept on this device only.
// localStorage is used (no cookies). Tests use memoryStorage().

import { schedule, LADDER, HIST_CAP, normalConf } from './review.js';
import { dayKey, isDayKey } from './util.js';

const NS = 'pnleqb';
export const HISTORY_CAP = 300; // answers kept per subject for the meter
export const NOTE_CAP = 2000;
export const NAME_CAP = 30;

export function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

export function cleanName(name) {
  const t = String(name ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_CAP);
  return t;
}

export const PROGRESS_VERSION = 3;
export const DAY_TIME_CAP = 5 * 60 * 1000; // one answer adds at most 5 minutes of study time

// One profile's progress.
// answers[id]: s subject, l TOS line, n tries, r right, w wrong, t last time,
//   c last right (1/0), f flag, sw sure but wrong, ms time, note,
//   st ladder step (-1 none), iv gap in days, d due time or null, k sure-right
//   streak, x retired, h last answers [[time, ok, conf, ms]], boost added by a boost.
// cards[id]: the same ladder fields for one flashcard (see engine/cards.js).
// restDays: none at first, so a new learner sees a plan on day one;
//   restDaysChosen is set once the learner edits them.
export function newProgress() {
  return {
    v: PROGRESS_VERSION,
    answers: {},
    history: {},
    counts: {},
    sessions: [],
    examDate: null,
    startDate: null,
    dailyMinutes: 60,
    restDays: [],
    restDaysChosen: false,
    cards: {},
    catchUp: 'order',
    bookmarks: [],
    exams: [],
    exam: null,
    days: {},
    lineMiss: {},
    boosted: {},
    planCache: null,
  };
}

// Version 1 kept a box (b = 1 to 4, gaps 1, 3, 7, 30 days) and a due time d.
// The box becomes a ladder step; the due time is kept. Nothing is dropped.
export function migrateProgress(src) {
  const base = newProgress();
  if (!src || typeof src !== 'object' || !src.answers || typeof src.answers !== 'object') return base;
  const p = { ...base, ...src };
  if ((src.v || 1) < 2) {
    const answers = {};
    for (const [id, a] of Object.entries(src.answers)) {
      if (!a || typeof a !== 'object') continue;
      const r = { ...a };
      const box = typeof r.b === 'number' ? r.b : 0;
      if (box > 0 && typeof r.d === 'number') {
        r.st = Math.min(box - 1, LADDER.length - 1);
        r.iv = LADDER[r.st];
      } else {
        r.st = -1;
        r.d = null;
      }
      delete r.b;
      r.h = Array.isArray(r.h) ? r.h : [];
      answers[id] = r;
    }
    p.answers = answers;
  }
  for (const k of ['bookmarks', 'exams', 'sessions', 'restDays']) if (!Array.isArray(p[k])) p[k] = base[k];
  for (const k of ['days', 'lineMiss', 'boosted', 'history', 'counts', 'cards']) if (!p[k] || typeof p[k] !== 'object' || Array.isArray(p[k])) p[k] = base[k];
  // Version 2 gave every profile Sunday as an automatic rest day. A profile
  // that still holds exactly that, and never chose its rest days, gets none.
  if ((src.v || 1) < 3 && !src.restDaysChosen && p.restDays.length === 1 && p.restDays[0] === 0) p.restDays = [];
  p.restDaysChosen = !!src.restDaysChosen;
  if (!isDayKey(p.examDate)) p.examDate = null;
  if (!isDayKey(p.startDate)) p.startDate = null;
  p.v = PROGRESS_VERSION;
  return p;
}

export const DEFAULT_SETTINGS = {
  textSize: 'medium', // small | medium | large
  theme: 'system', // system | light | dark
  reduceMotion: false,
  confidence: true, // Sure / Unsure / Guess before the answer is shown
};
export const SETTINGS_VERSION = 2;

export function createStore(storage) {
  const read = (k, fallback) => {
    try {
      const v = storage.getItem(`${NS}:${k}`);
      return v == null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  };
  const write = (k, v) => storage.setItem(`${NS}:${k}`, JSON.stringify(v));

  function profiles() {
    const list = read('profiles', []);
    return Array.isArray(list) ? list.filter((p) => p && typeof p.id === 'string') : [];
  }
  function newId() {
    return `p${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  }

  return {
    profiles,
    current() {
      const id = read('current', null);
      return profiles().find((p) => p.id === id) || profiles()[0] || null;
    },
    setCurrent(id) {
      write('current', id);
    },
    createProfile(name) {
      const nick = cleanName(name) || 'Learner';
      const p = { id: newId(), name: nick, created: Date.now() };
      write('profiles', [...profiles(), p]);
      write(`progress:${p.id}`, newProgress());
      write('current', p.id);
      return p;
    },
    renameProfile(id, name) {
      const nick = cleanName(name);
      if (!nick) return false;
      write('profiles', profiles().map((p) => (p.id === id ? { ...p, name: nick } : p)));
      return true;
    },
    deleteProfile(id) {
      write('profiles', profiles().filter((p) => p.id !== id));
      storage.removeItem(`${NS}:progress:${id}`);
      if (read('current', null) === id) {
        const next = profiles()[0];
        write('current', next ? next.id : null);
      }
    },
    progress(id) {
      const p = read(`progress:${id}`, null);
      return migrateProgress(p);
    },
    saveProgress(id, progress) {
      write(`progress:${id}`, progress);
    },
    settings() {
      const raw = read('settings', {}) || {};
      const s = { ...DEFAULT_SETTINGS, ...raw };
      // Version 1 had the rating off by default; the new question flow has it on.
      if (raw.sv !== SETTINGS_VERSION) s.confidence = true;
      s.sv = SETTINGS_VERSION;
      return s;
    },
    saveSettings(s) {
      write('settings', { ...DEFAULT_SETTINGS, ...s, sv: SETTINGS_VERSION });
    },
    getMeta(k) {
      return read(`meta:${k}`, null);
    },
    setMeta(k, v) {
      write(`meta:${k}`, v);
    },
    resetAll() {
      const keys = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && k.startsWith(`${NS}:`)) keys.push(k);
      }
      keys.forEach((k) => storage.removeItem(k));
    },
    bytesUsed() {
      let n = 0;
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && k.startsWith(`${NS}:`)) n += (k.length + (storage.getItem(k) || '').length) * 2;
      }
      return n;
    },
  };
}

function blankRecord(q) {
  return { s: q.subject, l: q.tos_line, n: 0, r: 0, w: 0, st: -1, d: null, h: [] };
}

function dayLog(progress, now) {
  const key = dayKey(now);
  const days = { ...(progress.days || {}) };
  days[key] = { ms: 0, n: 0, ok: 0, done: {}, ...(days[key] || {}) };
  return { days, key };
}

// Record one answer. Returns a new progress object.
// conf: 'sure' | 'unsure' | 'guess' (or null when the rating is off).
// The older form { sure: true/false } is still accepted.
export function recordAnswer(progress, q, { correct, now = Date.now(), ms = 0, conf = null, sure } = {}) {
  if (conf == null && sure !== undefined) conf = sure ? 'sure' : 'unsure';
  const p = { ...progress, answers: { ...progress.answers }, history: { ...progress.history }, counts: { ...progress.counts } };
  const prev = p.answers[q.id] || blankRecord(q);
  let rec = {
    ...prev,
    s: q.subject,
    l: q.tos_line,
    n: (prev.n || 0) + 1,
    r: (prev.r || 0) + (correct ? 1 : 0),
    w: (prev.w || 0) + (correct ? 0 : 1),
    t: now,
    c: correct ? 1 : 0,
  };
  delete rec.boost;
  if (ms) rec.ms = Math.round(ms);
  rec.h = [...(prev.h || []), [now, correct ? 1 : 0, conf ? normalConf(conf) : '', Math.round(ms || 0)]].slice(-HIST_CAP);
  rec = schedule(rec, correct, conf, now);
  if (!correct && conf === 'sure') {
    rec.sw = 1; // sure but wrong: flagged for review
    rec.f = 1;
  }
  p.answers[q.id] = rec;
  const h = (p.history[q.subject] || []).concat([[now, q.tos_line, correct ? 1 : 0]]);
  p.history[q.subject] = h.slice(-HISTORY_CAP);
  p.counts[q.subject] = (p.counts[q.subject] || 0) + 1;
  const { days, key } = dayLog(p, now);
  days[key] = { ...days[key], n: days[key].n + 1, ok: days[key].ok + (correct ? 1 : 0) };
  p.days = days;
  return p;
}

// Study time, in milliseconds, added to today.
export function addTime(progress, ms, now = Date.now()) {
  const { days, key } = dayLog(progress, now);
  days[key] = { ...days[key], ms: (days[key].ms || 0) + Math.max(0, Math.min(ms, DAY_TIME_CAP)) };
  return { ...progress, days };
}

// Tick a plan task done (or not done) for today.
export function markDone(progress, taskKey, now = Date.now(), on = true) {
  if (!taskKey) return progress;
  const { days, key } = dayLog(progress, now);
  days[key] = { ...days[key], done: { ...days[key].done, [taskKey]: !!on } };
  return { ...progress, days };
}

export function isDone(progress, taskKey, now = Date.now()) {
  const d = (progress.days || {})[dayKey(now)];
  return !!(d && d.done && d.done[taskKey]);
}

export function toggleBookmark(progress, id) {
  const list = (progress.bookmarks || []).slice();
  const i = list.indexOf(id);
  if (i >= 0) list.splice(i, 1);
  else list.push(id);
  return { ...progress, bookmarks: list.slice(-500) };
}

export function addExamResult(progress, result) {
  return { ...progress, exams: [...(progress.exams || []), result].slice(-50) };
}

export function setFlag(progress, q, on) {
  const p = { ...progress, answers: { ...progress.answers } };
  const prev = p.answers[q.id] || blankRecord(q);
  p.answers[q.id] = { ...prev, f: on ? 1 : 0 };
  return p;
}

export function setNote(progress, q, text) {
  const p = { ...progress, answers: { ...progress.answers } };
  const prev = p.answers[q.id] || blankRecord(q);
  const note = String(text || '').slice(0, NOTE_CAP);
  p.answers[q.id] = { ...prev, note };
  return p;
}

export function addSession(progress, summary) {
  return { ...progress, sessions: [summary, ...(progress.sessions || [])].slice(0, 20) };
}
