// Timed part exams and the full mock.
// An exam is plain data (saved in the profile's progress as `exam`), so it
// can be left and resumed. Feedback is given only at the end.
// Exam pace: 100 items in 2 hours per subject, 72 seconds per question.

import { SUBJECTS } from './tos.js';
import { shuffle } from './util.js';
import { fullPracticeSet, examSetFrom, arrangeOptions, EXAM_SETS } from './select.js';
import { SECONDS_PER_ITEM, timeLimit } from './session.js';
import { PASS_AVERAGE, PASS_FLOOR } from './stats.js';

export const PART_SIZES = [25, 50, 100];
export const MOCK_SIZE = 100;
export const MOCK_SETS = ['mock1', 'mock2', 'mock3'];
export { SECONDS_PER_ITEM };

// Sets in which a subject has exactly `size` questions.
export function officialSets(subjectLines, size, sets = EXAM_SETS) {
  const count = {};
  for (const list of Object.values(subjectLines || {})) for (const q of list) count[q.exam_set] = (count[q.exam_set] || 0) + 1;
  return sets.filter((s) => count[s] === size);
}

function makePart(subject, qs, source, rng) {
  const keep = source !== 'tos'; // never shuffle options in an exam set
  const order = {};
  const lines = {};
  for (const q of qs) {
    order[q.id] = arrangeOptions(q, { allowShuffle: !keep, rng }).options.map((o) => o.origKey).join('');
    lines[q.id] = q.tos_line;
  }
  return {
    subject,
    source, // an exam set name, or 'tos' for TOS-weighted questions
    ids: qs.map((q) => q.id),
    lines,
    order,
    answers: {},
    flags: {},
    ms: {},
    i: 0,
    elapsed: 0,
    limit: timeLimit(qs.length),
    done: false,
  };
}

// One subject. `official` names an exam set to use when the subject has
// exactly `size` of them; otherwise questions follow the TOS weights.
export async function buildPart({ tos, loader, answers, rng = Math.random, subject, size = 100, official = null }) {
  if (official) {
    const lines = await loader.loadSubject(subject);
    if (officialSets(lines, size).includes(official)) return makePart(subject, examSetFrom(lines, tos, official), official, rng);
  }
  const qs = await fullPracticeSet({ tos, loader, answers, rng, subject, size });
  return makePart(subject, shuffle(qs, rng), 'tos', rng);
}

export function newPartExam(part, { allowPause = true, taskKey = null, now = Date.now() } = {}) {
  return { kind: 'part', set: null, allowPause, oneAtATime: false, parts: [part], pi: 0, started: now, onBreak: false, taskKey };
}

// The full mock: five subjects, 100 questions and 2 hours each. Parts are
// made when each subject starts, so nothing is loaded before it is needed.
export function newMock({ set = 'mock1', allowPause = false, oneAtATime = false, taskKey = null, now = Date.now() } = {}) {
  return {
    kind: 'mock',
    set: MOCK_SETS.includes(set) ? set : 'mock1',
    allowPause,
    oneAtATime,
    parts: SUBJECTS.map((subject) => ({ subject, ids: null, done: false })),
    pi: 0,
    started: now,
    onBreak: false,
    taskKey,
  };
}

// Fill the current mock part with questions: the mock set where the subject
// has exactly 100 of them, otherwise TOS-weighted questions (the fallback is
// named on the result screen).
export async function fillMockPart(exam, { tos, loader, answers, rng = Math.random }) {
  const cur = exam.parts[exam.pi];
  if (cur.ids) return exam;
  const part = await buildPart({ tos, loader, answers, rng, subject: cur.subject, size: MOCK_SIZE, official: exam.set });
  const parts = exam.parts.slice();
  parts[exam.pi] = part;
  return { ...exam, parts };
}

export function currentPart(exam) {
  return exam && exam.parts[exam.pi];
}

// Time passes only while a part is open and not paused.
export function tick(exam, seconds) {
  const p = currentPart(exam);
  if (!p || !p.ids || p.done || exam.onBreak) return exam;
  const parts = exam.parts.slice();
  parts[exam.pi] = { ...p, elapsed: p.elapsed + seconds };
  return { ...exam, parts };
}

export function canPause(exam) {
  return !!(exam && exam.allowPause);
}

export function answer(exam, id, origKey) {
  return patchPart(exam, (p) => ({ ...p, answers: { ...p.answers, [id]: origKey } }));
}
export function toggleFlag(exam, id) {
  return patchPart(exam, (p) => ({ ...p, flags: { ...p.flags, [id]: p.flags[id] ? 0 : 1 } }));
}
export function addMs(exam, id, ms) {
  return patchPart(exam, (p) => ({ ...p, ms: { ...p.ms, [id]: (p.ms[id] || 0) + Math.max(0, ms) } }));
}
export function goTo(exam, i) {
  return patchPart(exam, (p) => ({ ...p, i: Math.max(0, Math.min(p.ids.length - 1, i)) }));
}
function patchPart(exam, fn) {
  const parts = exam.parts.slice();
  parts[exam.pi] = fn(parts[exam.pi]);
  return { ...exam, parts };
}

// Submit the open part. Returns the exam with the next part waiting behind
// a break screen, or { finished: true } when every part is done.
export function submitPart(exam) {
  const parts = exam.parts.slice();
  parts[exam.pi] = { ...parts[exam.pi], done: true };
  const next = parts.findIndex((p) => !p.done);
  if (next < 0) return { ...exam, parts, finished: true, onBreak: false };
  return { ...exam, parts, pi: next, onBreak: true };
}

export function isFinished(exam) {
  return !!exam && exam.parts.every((p) => p.done);
}

// Pacing notes at 25, 50 and 75 percent of the time.
export function paceNote(part) {
  const n = part.ids.length;
  const expected = Math.min(n, Math.max(1, Math.ceil(part.elapsed / SECONDS_PER_ITEM)));
  const answered = Object.keys(part.answers).length;
  if (part.elapsed >= part.limit) return { level: 'over', expected: n, answered };
  return { level: answered + 2 < expected ? 'behind' : 'ok', expected, answered };
}

// getQ(id) gives the question (or null when it is gone from the data).
export function scorePart(part, getQ) {
  const byLine = {};
  const perQ = [];
  let right = 0;
  let total = 0;
  let ms = 0;
  let answered = 0;
  for (const id of part.ids || []) {
    const q = getQ(id);
    if (!q) continue; // a question gone from the data is ignored
    total += 1;
    const chosen = part.answers[id] || null;
    const correct = chosen === q.answer;
    if (correct) right += 1;
    if (chosen) answered += 1;
    ms += part.ms[id] || 0;
    const l = q.tos_line;
    if (!byLine[l]) byLine[l] = { line: l, right: 0, total: 0 };
    byLine[l].total += 1;
    if (correct) byLine[l].right += 1;
    perQ.push({ id, chosen, correct, ms: part.ms[id] || 0, flagged: !!part.flags[id] });
  }
  return {
    subject: part.subject,
    source: part.source,
    right,
    total,
    answered,
    percent: total ? Math.round((100 * right) / total) : 0,
    byLine: Object.values(byLine).sort((a, b) => a.right / a.total - b.right / b.total || b.total - a.total),
    flagged: perQ.filter((x) => x.flagged).map((x) => x.id),
    perQ,
    avgSeconds: answered ? Math.round(ms / answered / 1000) : 0,
    elapsed: part.elapsed,
    limit: part.limit,
  };
}

// The pass rule as reported (RA 9173, Section 15): a general average of
// 75 percent and no subject below 60 percent. The general average here is
// the plain average of the five subject scores.
export function scoreMock(partScores, set = 'mock1') {
  const done = partScores.filter(Boolean);
  const average = done.length ? Math.round((10 * done.reduce((a, p) => a + (p.total ? (100 * p.right) / p.total : 0), 0)) / done.length) / 10 : 0;
  const low = done.filter((p) => (p.total ? (100 * p.right) / p.total : 0) < PASS_FLOOR).map((p) => p.subject);
  const complete = done.length === SUBJECTS.length;
  return {
    average,
    pass: complete && average >= PASS_AVERAGE && low.length === 0,
    complete,
    low,
    fallbacks: done.filter((p) => p.source !== set).map((p) => ({ subject: p.subject, source: p.source })),
  };
}

// The short record kept in the exam history.
export function resultRecord(exam, scores, now = Date.now()) {
  const rec = { t: now, kind: exam.kind, parts: scores.map((s) => ({ subject: s.subject, right: s.right, total: s.total, source: s.source })) };
  if (exam.kind === 'mock') {
    const m = scoreMock(scores, exam.set);
    rec.average = m.average;
    rec.pass = m.pass;
  }
  return rec;
}

// Load the questions of a saved exam part (the TOS line of each is kept with it).
export async function loadPart(loader, part) {
  const out = new Map();
  const byLine = {};
  for (const id of part.ids || []) (byLine[part.lines[id]] = byLine[part.lines[id]] || []).push(id);
  for (const [line, ids] of Object.entries(byLine)) {
    let pool = [];
    try {
      pool = await loader.loadLine(line);
    } catch {
      pool = [];
    }
    for (const id of ids) {
      const q = pool.find((x) => x.id === id);
      if (q) out.set(id, q);
    }
  }
  return out;
}

// Shown options of a saved question, in the saved order.
export function shownOptions(q, orderStr) {
  const order = typeof orderStr === 'string' && orderStr.length === 4 ? orderStr.split('') : ['A', 'B', 'C', 'D'];
  const opts = order.map((k) => q.options.find((o) => o.key === k)).filter(Boolean);
  const list = opts.length === 4 ? opts : q.options;
  const options = list.map((o, i) => ({ key: 'ABCD'[i], origKey: o.key, text: o.text }));
  return { options, answer: options.find((o) => o.origKey === q.answer).key, shuffled: order.join('') !== 'ABCD' };
}
