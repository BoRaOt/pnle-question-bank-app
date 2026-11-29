// Choosing questions and arranging options.

import { shuffle, weightedPick, allocate } from './util.js';
import { SUBJECTS } from './tos.js';

export const DISPLAY_KEYS = ['A', 'B', 'C', 'D'];

// Options that point at other options must keep their order.
const KEEP_PHRASES = /\b(all|none) of the (above|following|options|choices)\b|\bboth\b|\bneither\b|\bnor\b|\b(option|options|choice|choices|letter|letters)\s+[A-D]\b/i;
const KEEP_LETTERS = /\b[A-D]\s*(,|and|or|&)\s*[A-D]\b|\bonly [A-D]\b/;

export function mustKeepOrder(q) {
  return (q.options || []).some((o) => KEEP_PHRASES.test(o.text) || KEEP_LETTERS.test(o.text));
}

// Returns the options to show, relabelled A to D, and the shown answer key.
export function arrangeOptions(q, { allowShuffle = true, rng = Math.random } = {}) {
  const keep = !allowShuffle || mustKeepOrder(q);
  const order = keep ? q.options.slice() : shuffle(q.options, rng);
  const options = order.map((o, i) => ({ key: DISPLAY_KEYS[i], origKey: o.key, text: o.text }));
  const answer = options.find((o) => o.origKey === q.answer).key;
  return { options, answer, shuffled: !keep };
}

// A question is a calculation when the stem gives at least two numbers,
// asks for a value, and at least three options are numbers.
const ASKS_VALUE = /\b(what is|what was|how many|how much|compute|computes|calculate|whole number|decimal place|dose|rate|ratio|per minute|drip|infuse)\b/i;
export function isCalculation(q) {
  if (q.format && /calc/i.test(q.format)) return true;
  const nums = String(q.stem).match(/\d[\d,.]*/g) || [];
  const numericOptions = q.options.filter((o) => /^\s*\d/.test(o.text)).length;
  return nums.length >= 2 && numericOptions >= 3 && ASKS_VALUE.test(q.stem);
}

// Lower number = shown first: new, then last answered wrong, then the rest.
function priority(q, answers) {
  const a = answers && answers[q.id];
  if (!a || !a.n) return 0;
  if (!a.c) return 1;
  return 2;
}

export function pickFrom(pool, n, { answers = {}, rng = Math.random, exclude = new Set() } = {}) {
  const avail = shuffle(pool.filter((q) => !exclude.has(q.id)), rng);
  avail.sort((x, y) => priority(x, answers) - priority(y, answers));
  return avail.slice(0, n);
}

// Draw `n` TOS lines by weight (repeats allowed). Subject chosen first
// with equal chance when `subjects` has more than one.
export function drawLines(tos, n, { subjects = SUBJECTS, rng = Math.random } = {}) {
  const counts = {};
  for (let i = 0; i < n; i++) {
    const s = subjects[Math.floor(rng() * subjects.length)];
    const w = {};
    for (const id of tos.linesOf(s)) w[id] = tos.weight[id];
    const line = weightedPick(w, rng);
    if (line) counts[line] = (counts[line] || 0) + 1;
  }
  return counts;
}

// Full practice set: `size` items across a subject's lines in proportion to
// TOS weights, never more than a line has.
export function fullSetAllocation(tos, subject, lineCounts, size = 100) {
  const w = {};
  for (const id of tos.linesOf(subject)) if ((lineCounts[id] || 0) > 0) w[id] = tos.weight[id];
  return allocate(size, w, lineCounts);
}

async function fromLineCounts(loader, counts, opts) {
  const out = [];
  const exclude = new Set(opts.exclude || []);
  for (const [line, k] of Object.entries(counts)) {
    if (!k) continue;
    const pool = await loader.loadLine(line);
    const got = pickFrom(pool, k, { ...opts, exclude });
    got.forEach((q) => exclude.add(q.id));
    out.push(...got);
  }
  return out;
}

export async function quickQuiz({ tos, loader, answers, rng, size = 10 }) {
  const counts = drawLines(tos, size, { rng });
  const qs = await fromLineCounts(loader, counts, { answers, rng });
  return shuffle(qs, rng).slice(0, size);
}

export async function subjectPractice({ tos, loader, answers, rng, subject, size = 20 }) {
  const counts = drawLines(tos, size, { subjects: [subject], rng });
  const qs = await fromLineCounts(loader, counts, { answers, rng });
  return shuffle(qs, rng).slice(0, size);
}

export async function topicDrill({ loader, answers, rng, line, size = 10 }) {
  const pool = await loader.loadLine(line);
  return pickFrom(pool, size, { answers, rng });
}

export async function fullPracticeSet({ tos, loader, answers, rng, subject, size = 100 }) {
  const idx = await loader.getIndex();
  const lineCounts = (idx.subjects[subject] && idx.subjects[subject].tos_lines) || {};
  const alloc = fullSetAllocation(tos, subject, lineCounts, size);
  const qs = await fromLineCounts(loader, alloc, { answers, rng });
  return shuffle(qs, rng);
}

// Questions of one exam set, in the order of the data (TOS order, then file order).
export function examSetFrom(subjectLines, tos, set) {
  const lines = Object.keys(subjectLines).sort((a, b) => tos.order(a) - tos.order(b));
  const out = [];
  for (const l of lines) for (const q of subjectLines[l]) if (q.exam_set === set) out.push(q);
  return out;
}

export function calculationFrom(subjectLines) {
  const out = [];
  for (const l of Object.keys(subjectLines)) for (const q of subjectLines[l]) if (isCalculation(q)) out.push(q);
  return out;
}

export const EXAM_SETS = ['diagnostic', 'mock1', 'mock2', 'mock3'];
export function examSetCounts(subjectLines) {
  const c = { diagnostic: 0, mock1: 0, mock2: 0, mock3: 0, calculation: 0 };
  for (const l of Object.keys(subjectLines)) {
    for (const q of subjectLines[l]) {
      if (q.exam_set in c) c[q.exam_set] += 1;
      if (isCalculation(q)) c.calculation += 1;
    }
  }
  return c;
}

// Questions answered wrong before (last answer wrong, or still in review).
export function mistakeIds(answers) {
  return Object.entries(answers || {})
    .filter(([, a]) => a && a.n && (!a.c || a.b > 0))
    .sort((x, y) => (y[1].t || 0) - (x[1].t || 0))
    .map(([id]) => id);
}

// Load questions by id using the TOS line kept in the progress record.
// Ids that no longer exist in the data are skipped quietly.
export async function loadByIds(loader, ids, answers) {
  const out = [];
  for (const id of ids) {
    const a = answers[id];
    if (!a || typeof a.l !== 'string') continue;
    let pool;
    try {
      pool = await loader.loadLine(a.l);
    } catch {
      continue;
    }
    const q = pool.find((x) => x.id === id);
    if (q) out.push(q);
  }
  return out;
}
