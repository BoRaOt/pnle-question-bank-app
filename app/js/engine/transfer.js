// Export and import of one profile's progress as a small JSON file.
// An imported file is only read as data: parsed, checked and copied
// field by field. Nothing in it is ever run.

import { cleanName, newProgress, HISTORY_CAP, NOTE_CAP } from './store.js';
import { SUBJECTS } from './tos.js';

export const FORMAT = 'pnle-question-bank-progress';
export const MAX_BYTES = 5 * 1024 * 1024;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const LINE = /^NP[1-5](-[A-Za-z0-9]{1,8}){0,8}$/;

export function exportProfile(profile, progress, now = Date.now()) {
  return {
    format: FORMAT,
    version: 1,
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
    b: num(a.b, 0, 4) ?? 0,
    d: num(a.d, 0, 1e14),
  };
  const t = num(a.t, 0, 1e14);
  if (t !== null) r.t = t;
  if (a.c === 1 || a.c === 0) r.c = a.c;
  if (a.f === 1) r.f = 1;
  if (a.sw === 1) r.sw = 1;
  const ms = num(a.ms, 0, 1e8);
  if (ms !== null) r.ms = ms;
  if (typeof a.note === 'string' && a.note) r.note = a.note.slice(0, NOTE_CAP);
  if (r.b > 0 && r.d === null) r.b = 0;
  return r;
}

export function sanitizeProgress(src) {
  const p = newProgress();
  if (!src || typeof src !== 'object') return p;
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
  if (typeof src.examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(src.examDate)) p.examDate = src.examDate;
  return p;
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
  if (data.version !== 1) return { ok: false, error: 'This progress file is from a newer version of the app.' };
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
  return out;
}
