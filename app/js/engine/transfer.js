// Export and import of one profile's progress as a small JSON file.
// An imported file is only read as data: parsed, checked and copied
// field by field. Nothing in it is ever run.

import { cleanName, newProgress, migrateProgress, HISTORY_CAP, NOTE_CAP, PROGRESS_VERSION } from './store.js';
import { LADDER, HIST_CAP, CONFIDENCE } from './review.js';
import { isDayKey } from './util.js';
import { SUBJECTS } from './tos.js';
import { sanitizeCardRecord } from './cards.js';

export const FORMAT = 'pnle-question-bank-progress';
export const MAX_BYTES = 5 * 1024 * 1024;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const LINE = /^NP[1-5](-[A-Za-z0-9]{1,8}){0,8}$/;

export function exportProfile(profile, progress, now = Date.now()) {
  return {
    format: FORMAT,
    version: 2,
    exported: new Date(now).toISOString(),
    nickname: profile.name,
    progress: sanitizeProgress(progress),
  };
}

const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

function sanitizeRecord(a) {
  if (!a || typeof a !== 'object') return null;
  if (!SUBJECTS.includes(a.s) || typeof a.l !== 'string' || !LINE.test(a.l)) return null;
  const r = {
    s: a.s,
    l: a.l,
    n: num(a.n, 0, 1e6) ?? 0,
    r: num(a.r, 0, 1e6) ?? 0,
    w: num(a.w, 0, 1e6) ?? 0,
    st: num(a.st, -1, LADDER.length - 1) ?? -1,
    d: num(a.d, 0, 1e14),
  };
  const t = num(a.t, 0, 1e14);
  if (t !== null) r.t = t;
  if (a.c === 1 || a.c === 0) r.c = a.c;
  if (a.f === 1) r.f = 1;
  if (a.sw === 1) r.sw = 1;
  if (a.x === 1) r.x = 1;
  if (a.boost === 1) r.boost = 1;
  const iv = num(a.iv, 0, 3650);
  if (iv !== null) r.iv = iv;
  const k = num(a.k, 0, 1e4);
  if (k !== null) r.k = k;
  const ms = num(a.ms, 0, 1e8);
  if (ms !== null) r.ms = ms;
  if (typeof a.note === 'string' && a.note) r.note = a.note.slice(0, NOTE_CAP);
  r.h = Array.isArray(a.h)
    ? a.h.filter((e) => Array.isArray(e) && num(e[0], 0, 1e14) !== null && (e[1] === 0 || e[1] === 1))
      .map((e) => [e[0], e[1], CONFIDENCE.includes(e[2]) ? e[2] : '', num(e[3], 0, 1e8) ?? 0]).slice(-HIST_CAP)
    : [];
  if (r.x) r.d = null;
  return r;
}

const dayMap = (src, fn) => {
  const out = {};
  if (!src || typeof src !== 'object') return out;
  for (const [k, v] of Object.entries(src).slice(-2000)) if (isDayKey(k)) {
    const x = fn(v);
    if (x !== null) out[k] = x;
  }
  return out;
};

export function sanitizeProgress(raw) {
  const p = newProgress();
  if (!raw || typeof raw !== 'object') return p;
  // A version 1 file is first turned into version 2 (box to ladder step).
  const src = (raw.v || 1) < PROGRESS_VERSION && raw.answers && typeof raw.answers === 'object' ? migrateProgress(raw) : raw;
  if (src.answers && typeof src.answers === 'object') {
    for (const [id, a] of Object.entries(src.answers)) {
      if (!ID.test(id)) continue;
      const r = sanitizeRecord(a);
      if (r) p.answers[id] = r;
    }
  }
  for (const s of SUBJECTS) {
    const h = src.history && Array.isArray(src.history[s]) ? src.history[s] : [];
    const clean = h
      .filter((e) => Array.isArray(e) && num(e[0], 0, 1e14) !== null && typeof e[1] === 'string' && LINE.test(e[1]) && (e[2] === 0 || e[2] === 1))
      .map((e) => [e[0], e[1], e[2]]);
    if (clean.length) p.history[s] = clean.slice(-HISTORY_CAP);
    const c = src.counts && num(src.counts[s], 0, 1e7);
    if (c) p.counts[s] = Math.max(c, clean.length);
    else if (clean.length) p.counts[s] = clean.length;
  }
  if (Array.isArray(src.sessions)) {
    p.sessions = src.sessions
      .filter((x) => x && typeof x === 'object')
      .slice(0, 20)
      .map((x) => ({
        t: num(x.t, 0, 1e14) ?? 0,
        mode: typeof x.mode === 'string' ? x.mode.slice(0, 60) : '',
        right: num(x.right, 0, 1e4) ?? 0,
        total: num(x.total, 0, 1e4) ?? 0,
      }));
  }
  if (isDayKey(src.examDate)) p.examDate = src.examDate;
  if (isDayKey(src.startDate)) p.startDate = src.startDate;
  const mins = num(src.dailyMinutes, 15, 120);
  if (mins !== null) p.dailyMinutes = Math.round(mins);
  if (Array.isArray(src.restDays)) p.restDays = [...new Set(src.restDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].slice(0, 4);
  p.restDaysChosen = src.restDaysChosen === true;
  if (src.cards && typeof src.cards === 'object' && !Array.isArray(src.cards)) {
    for (const [id, a] of Object.entries(src.cards).slice(0, 20000)) {
      if (!/^FC-[A-Za-z0-9-]{3,40}$/.test(id)) continue;
      const r = sanitizeCardRecord(a, LINE, SUBJECTS);
      if (r) p.cards[id] = r;
    }
  }
  if (src.catchUp === 'replan' || src.catchUp === 'order') p.catchUp = src.catchUp;
  if (Array.isArray(src.bookmarks)) p.bookmarks = [...new Set(src.bookmarks.filter((id) => typeof id === 'string' && ID.test(id)))].slice(-500);
  p.days = dayMap(src.days, (v) => {
    if (!v || typeof v !== 'object') return null;
    const done = {};
    if (v.done && typeof v.done === 'object') for (const [k, on] of Object.entries(v.done).slice(0, 40)) if (/^[A-Za-z0-9:_-]{1,60}$/.test(k) && on === true) done[k] = true;
    return { ms: num(v.ms, 0, 864e5) ?? 0, n: num(v.n, 0, 1e5) ?? 0, ok: num(v.ok, 0, 1e5) ?? 0, done };
  });
  if (src.lineMiss && typeof src.lineMiss === 'object') {
    for (const [l, list] of Object.entries(src.lineMiss)) if (LINE.test(l) && Array.isArray(list)) p.lineMiss[l] = list.filter(isDayKey).slice(-10);
  }
  if (src.boosted && typeof src.boosted === 'object') {
    for (const [l, k] of Object.entries(src.boosted)) if (LINE.test(l) && isDayKey(k)) p.boosted[l] = k;
  }
  if (Array.isArray(src.exams)) p.exams = src.exams.map(sanitizeExamResult).filter(Boolean).slice(-50);
  // An unfinished exam is not moved between devices.
  return p;
}

function sanitizeExamResult(x) {
  if (!x || typeof x !== 'object') return null;
  const parts = Array.isArray(x.parts) ? x.parts.filter((p) => p && SUBJECTS.includes(p.subject)).slice(0, 5).map((p) => ({
    subject: p.subject,
    right: num(p.right, 0, 1e4) ?? 0,
    total: num(p.total, 0, 1e4) ?? 0,
    source: typeof p.source === 'string' && /^[a-z0-9]{1,12}$/.test(p.source) ? p.source : 'tos',
  })) : [];
  if (!parts.length) return null;
  const out = { t: num(x.t, 0, 1e14) ?? 0, kind: x.kind === 'mock' ? 'mock' : 'part', parts };
  const avg = num(x.average, 0, 100);
  if (avg !== null) out.average = avg;
  if (typeof x.pass === 'boolean') out.pass = x.pass;
  return out;
}

// Returns {ok:true, nickname, progress} or {ok:false, error}.
export function readImport(text) {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, error: 'The file is empty.' };
  if (text.length > MAX_BYTES) return { ok: false, error: 'The file is too big to be a progress file.' };
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This is not a progress file from this app.' };
  }
  if (!data || typeof data !== 'object' || data.format !== FORMAT) {
    return { ok: false, error: 'This is not a progress file from this app.' };
  }
  if (data.version !== 1 && data.version !== 2) return { ok: false, error: 'This progress file is from a newer version of the app.' };
  if (!data.progress || typeof data.progress !== 'object' || typeof data.progress.answers !== 'object') {
    return { ok: false, error: 'The progress file is damaged.' };
  }
  return { ok: true, nickname: cleanName(data.nickname) || 'Learner', progress: sanitizeProgress(data.progress) };
}

// Merge two progress records: for each question keep the latest answer
// state, add up nothing twice, keep flags and notes.
export function mergeProgress(mine, theirs) {
  const a = sanitizeProgress(mine);
  const b = sanitizeProgress(theirs);
  const out = newProgress();
  const ids = new Set([...Object.keys(a.answers), ...Object.keys(b.answers)]);
  for (const id of ids) {
    const x = a.answers[id];
    const y = b.answers[id];
    if (!x || !y) {
      out.answers[id] = { ...(x || y) };
      continue;
    }
    const later = (y.t || 0) > (x.t || 0) ? y : x;
    const other = later === x ? y : x;
    const r = { ...later, n: Math.max(x.n, y.n), r: Math.max(x.r, y.r), w: Math.max(x.w, y.w) };
    if (!r.h.length && other.h.length) r.h = other.h;
    if (x.f || y.f) r.f = 1;
    if (x.sw || y.sw) r.sw = 1;
    if (!r.note && other.note) r.note = other.note;
    out.answers[id] = r;
  }
  for (const s of SUBJECTS) {
    const seen = new Set();
    const h = [...(a.history[s] || []), ...(b.history[s] || [])]
      .filter((e) => {
        const k = `${e[0]}|${e[1]}|${e[2]}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .sort((p, q) => p[0] - q[0])
      .slice(-HISTORY_CAP);
    if (h.length) out.history[s] = h;
    const c = Math.max(a.counts[s] || 0, b.counts[s] || 0, h.length);
    if (c) out.counts[s] = c;
  }
  out.sessions = [...a.sessions, ...b.sessions].sort((p, q) => q.t - p.t).slice(0, 20);
  out.examDate = a.examDate || b.examDate;
  out.startDate = a.startDate || b.startDate;
  out.dailyMinutes = a.dailyMinutes;
  out.restDays = a.restDays;
  out.restDaysChosen = a.restDaysChosen;
  for (const id of new Set([...Object.keys(a.cards), ...Object.keys(b.cards)])) {
    const x = a.cards[id];
    const y = b.cards[id];
    out.cards[id] = !x || !y ? { ...(x || y) } : { ...((y.t || 0) > (x.t || 0) ? y : x), n: Math.max(x.n, y.n) };
  }
  out.catchUp = a.catchUp;
  out.bookmarks = [...new Set([...a.bookmarks, ...b.bookmarks])].slice(-500);
  out.days = { ...b.days };
  for (const [k, v] of Object.entries(a.days)) {
    const o = out.days[k];
    out.days[k] = o ? { ms: Math.max(o.ms, v.ms), n: Math.max(o.n, v.n), ok: Math.max(o.ok, v.ok), done: { ...o.done, ...v.done } } : v;
  }
  out.lineMiss = { ...b.lineMiss, ...a.lineMiss };
  out.boosted = { ...b.boosted, ...a.boosted };
  const seenExam = new Set();
  out.exams = [...a.exams, ...b.exams].filter((e) => {
    const k = `${e.t}|${e.kind}|${e.parts.map((p) => p.subject + p.right).join()}`;
    if (seenExam.has(k)) return false;
    seenExam.add(k);
    return true;
  }).sort((p, q) => p.t - q.t).slice(-50);
  return out;
}
