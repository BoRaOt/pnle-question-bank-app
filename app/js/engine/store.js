// Profiles, progress and settings, kept on this device only.
// localStorage is used (no cookies). Tests use memoryStorage().

import { applyReview } from './review.js';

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

export function newProgress() {
  return { v: 1, answers: {}, history: {}, counts: {}, sessions: [], examDate: null };
}

export const DEFAULT_SETTINGS = {
  textSize: 'medium', // small | medium | large
  theme: 'system', // system | light | dark
  reduceMotion: false,
  confidence: false,
};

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
      return p && typeof p === 'object' && p.answers ? { ...newProgress(), ...p } : newProgress();
    },
    saveProgress(id, progress) {
      write(`progress:${id}`, progress);
    },
    settings() {
      return { ...DEFAULT_SETTINGS, ...read('settings', {}) };
    },
    saveSettings(s) {
      write('settings', { ...DEFAULT_SETTINGS, ...s });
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

// Record one answer. Returns a new progress object.
// `sure` is true/false when the confidence tap is on, else undefined.
export function recordAnswer(progress, q, { correct, now = Date.now(), ms = 0, sure } = {}) {
  const p = { ...progress, answers: { ...progress.answers }, history: { ...progress.history }, counts: { ...progress.counts } };
  const prev = p.answers[q.id] || { s: q.subject, l: q.tos_line, n: 0, r: 0, w: 0, b: 0, d: null };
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
  if (ms) rec.ms = Math.round(ms);
  rec = applyReview(rec, correct, now);
  if (!correct && sure === true) {
    rec.sw = 1; // sure but wrong: flagged for review
    rec.f = 1;
  }
  p.answers[q.id] = rec;
  const h = (p.history[q.subject] || []).concat([[now, q.tos_line, correct ? 1 : 0]]);
  p.history[q.subject] = h.slice(-HISTORY_CAP);
  p.counts[q.subject] = (p.counts[q.subject] || 0) + 1;
  return p;
}

export function setFlag(progress, q, on) {
  const p = { ...progress, answers: { ...progress.answers } };
  const prev = p.answers[q.id] || { s: q.subject, l: q.tos_line, n: 0, r: 0, w: 0, b: 0, d: null };
  p.answers[q.id] = { ...prev, f: on ? 1 : 0 };
  return p;
}

export function setNote(progress, q, text) {
  const p = { ...progress, answers: { ...progress.answers } };
  const prev = p.answers[q.id] || { s: q.subject, l: q.tos_line, n: 0, r: 0, w: 0, b: 0, d: null };
  const note = String(text || '').slice(0, NOTE_CAP);
  p.answers[q.id] = { ...prev, note };
  return p;
}

export function addSession(progress, summary) {
  return { ...progress, sessions: [summary, ...(progress.sessions || [])].slice(0, 20) };
}
