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
// The two-day pattern of the PRC examination programs found: day 1 is
// NP1, NP2 and NP3; day 2 is NP4 and NP5. Each subject is 100 items in
// 2 hours. The PRC sets each year's schedule (see the notice of admission).
export const MOCK_DAYS = [['NP1', 'NP2', 'NP3'], ['NP4', 'NP5']];
export const BREAK_MINUTES = 90; // suggested break between subjects; can be skipped
export const MOCK_WAYS = ['day1', 'day2', 'one'];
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

export function dayOf(subject) {
  return MOCK_DAYS.findIndex((d) => d.includes(subject)) + 1;
}

// The subjects (indexes into parts) a sitting runs: a day's subjects not done
// yet, or one subject.
export function sittingQueue(exam, way, subject = null) {
  const undone = exam.parts.map((p, i) => (p.done ? -1 : i)).filter((i) => i >= 0);
  if (way === 'day1' || way === 'day2') {
    const day = MOCK_DAYS[way === 'day1' ? 0 : 1];
    return undone.filter((i) => day.includes(exam.parts[i].subject));
  }
  const i = exam.parts.findIndex((p) => p.subject === subject);
  return undone.includes(i) ? [i] : undone.slice(0, 1);
}

// The full mock: five subjects, 100 questions and 2 hours each. Parts are
// made when each subject starts, so nothing is loaded before it is needed.
// way: 'day1' (NP1 to NP3), 'day2' (NP4 and NP5) or 'one' (one subject, in
// `subject`). Every way counts toward the same mock record; the other day
// or the other subjects are started later from the saved mock. Without a
// way (an exam saved by the earlier version), the parts run in order with a
// break screen between them.
export function newMock({ set = 'mock1', allowPause = false, oneAtATime = false, way = null, subject = null, taskKey = null, now = Date.now() } = {}) {
  const ex = {
    kind: 'mock',
    set: MOCK_SETS.includes(set) ? set : 'mock1',
    allowPause,
    oneAtATime: oneAtATime || way === 'one',
    parts: SUBJECTS.map((s) => ({ subject: s, ids: null, done: false })),
    pi: 0,
    started: now,
    onBreak: false,
    taskKey,
  };
  if (MOCK_WAYS.includes(way)) return startSitting(ex, way, subject, now);
  return ex;
}

// Start a sitting of a saved mock (another day, or one more subject).
export function startSitting(exam, way, subject = null, now = Date.now()) {
  const queue = sittingQueue(exam, way, subject);
  if (!queue.length) return { ...exam, queue: [], waiting: true, onBreak: false };
  return { ...exam, way, queue, pi: queue[0], waiting: false, onBreak: false, breakStarted: null, sittingStarted: now };
}

// Subjects of a mock, with whether each is done, grouped by exam day.
export function mockStatus(exam) {
  return MOCK_DAYS.map((subjects, d) => ({
    day: d + 1,
    subjects: subjects.map((s) => ({ subject: s, done: !!(exam.parts.find((p) => p.subject === s) || {}).done })),
    done: subjects.every((s) => (exam.parts.find((p) => p.subject === s) || {}).done),
  }));
}

// Minutes left of the suggested break (0 when it is over).
export function breakLeft(exam, now = Date.now()) {
  if (!exam || !exam.onBreak || !exam.breakStarted) return BREAK_MINUTES * 60;
  return Math.max(0, BREAK_MINUTES * 60 - Math.floor((now - exam.breakStarted) / 1000));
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

// Submit the open part. Returns the exam with the next part of the sitting
// waiting behind a break screen; { waiting: true } when the sitting is over
// and other subjects are left for another day; { finished: true } when
// every part is done.
export function submitPart(exam, now = Date.now()) {
  const parts = exam.parts.slice();
  parts[exam.pi] = { ...parts[exam.pi], done: true };
  const next = parts.findIndex((p) => !p.done);
  if (next < 0) return { ...exam, parts, finished: true, onBreak: false, waiting: false, queue: [] };
  if (Array.isArray(exam.queue)) {
    const queue = exam.queue.filter((i) => i !== exam.pi && !parts[i].done);
    if (!queue.length) return { ...exam, parts, queue, waiting: true, onBreak: false };
    return { ...exam, parts, queue, pi: queue[0], onBreak: true, breakStarted: now, waiting: false };
  }
  return { ...exam, parts, pi: next, onBreak: true, breakStarted: now };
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
