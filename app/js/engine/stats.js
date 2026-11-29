// Practice scores, readiness meter and weak spots.
// These are practice scores, not a prediction of the exam result.

import { SUBJECTS } from './tos.js';

export const RECENT = 100; // answers per subject used for the meter
export const MIN_ANSWERS = 30; // meter hidden below this
export const SUBJECT_WARN = 65; // close to the 60 percent floor
export const AVERAGE_WARN = 80;
export const PASS_AVERAGE = 75;
export const PASS_FLOOR = 60;

// TOS-weighted share correct in the learner's recent answers of a subject.
export function subjectReadiness(progress, tos, subject) {
  const hist = (progress.history && progress.history[subject]) || [];
  const total = (progress.counts && progress.counts[subject]) || hist.length;
  if (total < MIN_ANSWERS || hist.length === 0) return { subject, ready: false, answers: total };
  const recent = hist.slice(-RECENT);
  const per = {};
  for (const [, line, ok] of recent) {
    if (!per[line]) per[line] = { n: 0, r: 0 };
    per[line].n += 1;
    per[line].r += ok ? 1 : 0;
  }
  let wsum = 0;
  let acc = 0;
  for (const [line, v] of Object.entries(per)) {
    const w = tos.weight[line] || 0;
    if (w <= 0) continue;
    wsum += w;
    acc += w * (v.r / v.n);
  }
  const plain = recent.filter((h) => h[2]).length / recent.length;
  const score = Math.round(100 * (wsum > 0 ? acc / wsum : plain));
  return { subject, ready: true, answers: total, score, warn: score < SUBJECT_WARN };
}

export function readiness(progress, tos) {
  const subjects = SUBJECTS.map((s) => subjectReadiness(progress, tos, s));
  const all = subjects.every((s) => s.ready);
  const average = all ? Math.round(subjects.reduce((a, s) => a + s.score, 0) / subjects.length) : null;
  return {
    subjects,
    average,
    averageWarn: average !== null && average < AVERAGE_WARN,
  };
}

// Per TOS line: questions seen and accuracy (all answers kept per question).
export function lineStats(progress, subject) {
  const per = {};
  for (const a of Object.values(progress.answers || {})) {
    if (!a || !a.n || (subject && a.s !== subject)) continue;
    if (!per[a.l]) per[a.l] = { line: a.l, seen: 0, right: 0, tries: 0 };
    const p = per[a.l];
    p.seen += 1;
    p.right += a.r || 0;
    p.tries += a.n || 0;
  }
  for (const p of Object.values(per)) p.accuracy = p.tries ? p.right / p.tries : 0;
  return per;
}

export function weakLines(progress, { subject = null, minTries = 3, limit = 5 } = {}) {
  return Object.values(lineStats(progress, subject))
    .filter((p) => p.tries >= minTries)
    .sort((a, b) => a.accuracy - b.accuracy || b.tries - a.tries)
    .slice(0, limit);
}

export function subjectTotals(progress, subject) {
  let seen = 0;
  let tries = 0;
  let right = 0;
  for (const a of Object.values(progress.answers || {})) {
    if (!a || !a.n || a.s !== subject) continue;
    seen += 1;
    tries += a.n;
    right += a.r || 0;
  }
  return { seen, tries, right, accuracy: tries ? right / tries : 0 };
}
