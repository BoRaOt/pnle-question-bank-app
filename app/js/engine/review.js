// Spaced review.
// Misses, "unsure" and "guess" answers climb a ladder of 1, 3, 7 and 14 days.
// A "sure" and correct answer doubles the gap (at least 3 days), and after 3
// of those in a row the question retires from review.
// Two misses on the same TOS line within 7 days add 3 unseen questions from
// that line, one a day over the next 3 days.
// These gaps are a convention: research supports spacing practice out, but it
// does not prove one exact schedule.

import { DAY, endOfDay, startOfDay, dayKey, shuffle } from './util.js';

export const LADDER = [1, 3, 7, 14];
export const RETIRE_AFTER = 3;
export const SURE_MIN_DAYS = 3;
export const HIST_CAP = 12;
export const BOOST_WINDOW_DAYS = 7;
export const BOOST_COUNT = 3;
export const CONFIDENCE = ['sure', 'unsure', 'guess'];

// conf: 'sure' | 'unsure' | 'guess'. With the rating switched off, a
// correct answer counts as 'sure' and a wrong one as a miss.
export function normalConf(conf) {
  return CONFIDENCE.includes(conf) ? conf : 'sure';
}

// Reschedule one progress record after an answer (rec.h already holds it).
export function schedule(rec, correct, conf, now) {
  const r = { ...rec };
  const c = normalConf(conf);
  const step = typeof r.st === 'number' ? r.st : -1;
  const isNew = step < 0 && (r.h || []).length <= 1;
  if (!correct) {
    r.st = 0;
    r.iv = LADDER[0];
    r.k = 0;
    delete r.x;
  } else if (c !== 'sure') {
    r.st = isNew ? 0 : Math.min(Math.max(step, 0) + 1, LADDER.length - 1);
    r.iv = LADDER[r.st];
    r.k = 0;
    delete r.x;
  } else {
    r.k = (r.k || 0) + 1;
    r.iv = isNew ? SURE_MIN_DAYS : Math.max(SURE_MIN_DAYS, (r.iv || 1) * 2);
    if (step < 0) r.st = 1;
    if (r.k >= RETIRE_AFTER) r.x = 1;
  }
  r.d = r.x ? null : startOfDay(now) + r.iv * DAY;
  return r;
}

// Retired questions come back once 30 days before the exam date and once
// in the final week, when an exam date is set.
export function isDue(rec, now, examDate = null) {
  if (!rec) return false;
  if (rec.x) {
    if (!examDate) return false;
    const ex = Date.parse(`${examDate}T12:00:00`);
    if (Number.isNaN(ex)) return false;
    const last = rec.t || 0;
    const d30 = startOfDay(ex - 30 * DAY);
    const d7 = startOfDay(ex - 7 * DAY);
    return (now >= d7 && last < d7) || (now >= d30 && last < d30);
  }
  return typeof rec.d === 'number' && rec.d <= endOfDay(now);
}

export function dueIds(answers, now, examDate = null) {
  return Object.entries(answers || {})
    .filter(([, a]) => isDue(a, now, examDate))
    .sort((x, y) => (x[1].d || 0) - (y[1].d || 0) || (x[1].st || 0) - (y[1].st || 0))
    .map(([id]) => id);
}

// Due before today (not just today).
export function overdueCount(answers, now) {
  const start = startOfDay(now);
  return Object.values(answers || {}).filter((a) => a && !a.x && typeof a.d === 'number' && a.d < start).length;
}

// After a miss: note it per TOS line; on the second miss within 7 days
// (and no boost on that line in the last 7 days) add up to 3 unseen
// questions from the line, due over the next 3 days.
// pool: the questions of that TOS line. Returns { progress, boosted: [ids] }.
export function noteMiss(progress, q, pool, now, rng = Math.random) {
  const today = dayKey(now);
  const line = q.tos_line;
  const lineMiss = { ...(progress.lineMiss || {}) };
  const boosted = { ...(progress.boosted || {}) };
  const within = (key) => key && Math.round((startOfDay(now) - startOfDay(Date.parse(`${key}T12:00:00`))) / DAY) < BOOST_WINDOW_DAYS;
  const list = (lineMiss[line] || []).filter(within);
  list.push(today);
  lineMiss[line] = list.slice(-10);
  let p = { ...progress, lineMiss, boosted };
  if (list.length < 2 || within(boosted[line])) return { progress: p, boosted: [] };
  const answers = { ...p.answers };
  const fresh = shuffle((pool || []).filter((x) => x.id !== q.id && !(answers[x.id] && (answers[x.id].n || answers[x.id].d))), rng).slice(0, BOOST_COUNT);
  if (!fresh.length) return { progress: p, boosted: [] };
  boosted[line] = today;
  fresh.forEach((x, i) => {
    answers[x.id] = { s: x.subject, l: x.tos_line, n: 0, r: 0, w: 0, st: 0, iv: 0, d: startOfDay(now) + (i + 1) * DAY, k: 0, h: [], boost: 1 };
  });
  p = { ...p, answers, boosted };
  return { progress: p, boosted: fresh.map((x) => x.id) };
}
