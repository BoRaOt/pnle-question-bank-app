// Choosing questions and arranging options.

import { shuffle, weightedPick, allocate } from './util.js';
import { SUBJECTS } from './tos.js';
import { dueIds } from './review.js';
import { lineStats } from './stats.js';
import { SECONDS_PER_ITEM } from './session.js';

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

// Quick quiz: due reviews first (up to half), then new questions by TOS weight.
export async function quickQuiz({ tos, loader, answers, rng, size = 10, now = Date.now(), examDate = null }) {
  const due = await loadByIds(loader, dueIds(answers, now, examDate).slice(0, Math.ceil(size / 2)), answers);
  const counts = drawLines(tos, size - due.length, { rng });
  const fresh = await fromLineCounts(loader, counts, { answers, rng, exclude: due.map((q) => q.id) });
  return [...due, ...shuffle(fresh, rng)].slice(0, size);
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

// Questions answered wrong before: the last answer was wrong, or it was
// missed and has not had a "sure and correct" answer since.
export function mistakeIds(answers) {
  return Object.entries(answers || {})
    .filter(([, a]) => a && a.n && (!a.c || (a.w > 0 && !a.k && !a.x)))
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

// ---------- interleaved mix ----------

// CONFUSABLE TOPICS PLUG-IN POINT
// Sets of TOS lines that learners often mix up, e.g. [['NP3-A-B-1', 'NP3-A-B-2'], ...].
// No such list exists for the PNLE yet, and none may be invented: it must
// come from a sourced list. When one is added here, interleavedMix() puts
// about half of the mix into one or two of these sets, alternating their lines.
export const CONFUSABLE_SETS = [];

export const MAX_RUN = 2; // never the same TOS line more than twice in a row

// Weight of a line in the mix: its exam items, raised where the learner is weak.
export function mixWeights(tos, answers, subjects = SUBJECTS) {
  const stats = lineStats({ answers }, null);
  const w = {};
  for (const s of subjects) {
    for (const id of tos.linesOf(s)) {
      const st = stats[id];
      const weak = st && st.tries >= 3 ? 0.5 + 2 * (1 - st.accuracy) : 1;
      w[id] = (tos.weight[id] || 0) * weak;
    }
  }
  return w;
}

// Order questions so no TOS line comes more than MAX_RUN times in a row.
// Questions that cannot be placed without breaking that are left out
// (with strict = false they are put at the end instead).
export function interleave(items, lineOf = (q) => q.tos_line, strict = true) {
  const rest = items.slice();
  const out = [];
  while (rest.length) {
    const n = out.length;
    const blocked = n >= MAX_RUN && out.slice(n - MAX_RUN).every((q) => lineOf(q) === lineOf(out[n - 1])) ? lineOf(out[n - 1]) : null;
    const prev = n ? lineOf(out[n - 1]) : null;
    // Prefer a different line from the last one; never the blocked line.
    let i = rest.findIndex((q) => lineOf(q) !== prev);
    if (i < 0) i = blocked === null ? 0 : -1;
    if (i < 0) break;
    out.push(rest.splice(i, 1)[0]);
  }
  return strict ? out : out.concat(rest);
}

export async function interleavedMix({ tos, loader, answers, rng, size = 20, subjects = SUBJECTS }) {
  const weights = mixWeights(tos, answers, subjects);
  // Draw lines by weight, at most 3 questions per line, so the mix spans many lines.
  const counts = {};
  let guard = 0;
  while (Object.values(counts).reduce((a, b) => a + b, 0) < size && guard++ < size * 20) {
    const l = weightedPick(weights, rng);
    if (!l) break;
    if ((counts[l] || 0) < 3) counts[l] = (counts[l] || 0) + 1;
  }
  const qs = await fromLineCounts(loader, counts, { answers, rng });
  return interleave(shuffle(qs, rng)).slice(0, size);
}

// ---------- smart review ----------

export const SLOW_FACTOR = 1.5; // slower than 1.5 times the exam pace counts as slow

// Rank answered questions: misses count most, then guesses, unsure and slow
// answers; twice missed and "last answer wrong" add more.
export function smartScore(a) {
  if (!a || !a.n) return 0;
  const hist = a.h || [];
  let guess = 0;
  let unsure = 0;
  let slow = 0;
  for (const e of hist) {
    if (e[2] === 'guess') guess += 1;
    if (e[2] === 'unsure') unsure += 1;
    if (e[3] > SECONDS_PER_ITEM * SLOW_FACTOR * 1000) slow += 1;
  }
  const miss = a.w || 0;
  return miss * 3 + guess * 2 + unsure + slow + (miss >= 2 ? 3 : 0) + (a.c ? 0 : 2);
}

export function smartReviewIds(answers, size = 15, rng = Math.random) {
  return Object.entries(answers || {})
    .map(([id, a]) => [smartScore(a), id])
    .filter(([sc]) => sc > 0)
    .map(([sc, id]) => [sc + rng() * 0.5, id])
    .sort((x, y) => y[0] - x[0])
    .slice(0, size)
    .map(([, id]) => id);
}

export async function smartReview({ loader, answers, rng, size = 15 }) {
  const qs = await loadByIds(loader, smartReviewIds(answers, size, rng), answers);
  return interleave(qs, undefined, false).slice(0, size);
}

// ---------- build phase: new questions in order of TOS weight ----------

// Heaviest TOS lines first, taking turns between the five subjects, at most
// `perLine` new questions from each line.
export function buildOrder(tos, subjects = SUBJECTS) {
  const lists = subjects.map((s) => tos.linesOf(s).slice().sort((a, b) => tos.weight[b] - tos.weight[a] || tos.order(a) - tos.order(b)));
  const out = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

export async function newInOrder({ tos, loader, answers, rng, size = 20, perLine = 2, subjects = SUBJECTS }) {
  const out = [];
  for (const line of buildOrder(tos, subjects)) {
    if (out.length >= size) break;
    const pool = (await loader.loadLine(line)).filter((q) => !(answers[q.id] && answers[q.id].n));
    out.push(...pickFrom(pool, Math.min(perLine, size - out.length), { answers, rng }));
  }
  return interleave(out, undefined, false);
}

export { shuffle };

// Put questions that are due for review first, keeping the order otherwise.
export function dueFirst(qs, answers, now) {
  const due = new Set(dueIds(answers, now));
  return [...qs.filter((q) => due.has(q.id)), ...qs.filter((q) => !due.has(q.id))];
}
