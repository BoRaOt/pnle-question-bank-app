// The daily plan.
// With no exam date: the plain plan of the first version (due reviews first,
// then the weakest TOS lines weighted by the exam items each line carries,
// then new questions).
// With an exam date: a plan that fits the daily minutes, skips rest days and
// moves through four phases up to the exam date:
//   Build (new questions, heaviest TOS lines first, all five subjects),
//   Mix and space (interleaved mixes and due reviews),
//   Timed practice (part exams, weakest subject first),
//   Final week (one-subject mocks, lighter days, no new work on the last day).
// Nothing is ever deleted when the learner falls behind.

import { dueIds, overdueCount } from './review.js';
import { lineStats, subjectReadiness } from './stats.js';
import { drawLines, pickFrom, loadByIds } from './select.js';
import { SECONDS_PER_ITEM } from './session.js';
import { SUBJECTS } from './tos.js';
import { weightedPick, DAY, startOfDay, endOfDay, dayKey, keyToTs, addDays, daysBetween, isDayKey } from './util.js';

export const PLAN_CARDS = 10;

export const PLAN_SIZE = 20;
export const WEAK_SHARE = 0.5; // at most half of what is left after reviews
export const WEAK_BELOW = 0.8;

export function weakWeights(progress, tos) {
  const out = {};
  for (const p of Object.values(lineStats(progress, null))) {
    if (p.tries < 3 || p.accuracy >= WEAK_BELOW) continue;
    const w = (1 - p.accuracy) * (tos.weight[p.line] || 0);
    if (w > 0) out[p.line] = w;
  }
  return out;
}

export function planSummary(progress, tos, now, size = PLAN_SIZE) {
  const due = dueIds(progress.answers, now).length;
  const reviews = Math.min(due, size);
  const weak = Object.keys(weakWeights(progress, tos)).length;
  const weakSlots = weak ? Math.floor((size - reviews) * WEAK_SHARE) : 0;
  return { size, due, reviews, weakLines: weak, weakSlots, fresh: size - reviews - weakSlots };
}

export async function buildPlan({ progress, tos, loader, now, rng, size = PLAN_SIZE }) {
  const answers = progress.answers || {};
  const picked = [];
  const used = new Set();
  const add = (q, why) => {
    if (q && !used.has(q.id) && picked.length < size) {
      used.add(q.id);
      picked.push({ q, why });
    }
  };

  // 1. Due reviews (ids gone from the data are skipped).
  const due = dueIds(answers, now).slice(0, size * 2);
  for (const q of await loadByIds(loader, due, answers)) add(q, 'review');

  // 2. Weak spots: not answered yet, or answered wrong, and not waiting in review.
  const weights = weakWeights(progress, tos);
  const weakSlots = Object.keys(weights).length ? Math.floor((size - picked.length) * WEAK_SHARE) : 0;
  const counts = {};
  for (let i = 0; i < weakSlots; i++) {
    const l = weightedPick(weights, rng);
    if (l) counts[l] = (counts[l] || 0) + 1;
  }
  for (const [line, k] of Object.entries(counts)) {
    const pool = (await loader.loadLine(line)).filter((q) => {
      const a = answers[q.id];
      return !a || !a.n || (!a.c && !(typeof a.d === 'number' && a.d > now));
    });
    for (const q of pickFrom(pool, k, { answers, rng, exclude: used })) add(q, 'weak');
  }

  // 3. New questions across all five subjects by TOS weight.
  let tries = 0;
  while (picked.length < size && tries < 6) {
    tries += 1;
    const need = size - picked.length;
    const draw = drawLines(tos, need, { rng });
    for (const [line, k] of Object.entries(draw)) {
      const pool = (await loader.loadLine(line)).filter((q) => !(answers[q.id] && answers[q.id].n));
      for (const q of pickFrom(pool, k, { answers, rng, exclude: used })) add(q, 'new');
    }
  }
  // Fallback when nearly everything has been seen: any question.
  if (picked.length < size) {
    const draw = drawLines(tos, size - picked.length, { rng });
    for (const [line, k] of Object.entries(draw)) {
      for (const q of pickFrom(await loader.loadLine(line), k, { answers, rng, exclude: used })) add(q, 'new');
    }
  }
  return picked;
}

export const MIN_MINUTES = 15;
export const MAX_MINUTES = 120;
export const AVG_SEC = SECONDS_PER_ITEM + 28; // exam pace plus time to read the reasons
export const BUILD_END = 0.4;
export const MIX_END = 0.75;
export const FINAL_DAYS = 7;
export const FINAL_LIGHT = 0.75; // final-week days use three quarters of the time
export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const PHASE_NAMES = { build: 'Build', mix: 'Mix and space', timed: 'Timed practice', final: 'Final week' };

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export function minutesOf(progress) {
  return clamp(Math.round(Number(progress.dailyMinutes) || 60), MIN_MINUTES, MAX_MINUTES);
}

export function isRest(progress, key) {
  return (progress.restDays || []).includes(new Date(keyToTs(key)).getDay());
}

// Study days in [from, to), rest days left out.
export function studyDays(progress, from, to) {
  const out = [];
  let d = from;
  for (let guard = 0; d < to && guard < 3000; guard++) {
    if (!isRest(progress, d)) out.push(d);
    d = addDays(d, 1);
  }
  return out;
}

export function startOf(progress, now) {
  return isDayKey(progress.startDate) ? progress.startDate : dayKey(now);
}

export function phaseOf(progress, today) {
  const ex = progress.examDate;
  const left = daysBetween(today, ex);
  if (left <= 0) return { id: 'after', name: 'Exam date reached' };
  if (left <= FINAL_DAYS) return { id: 'final', name: PHASE_NAMES.final };
  const start = progress.startDate && progress.startDate < today ? progress.startDate : today;
  const all = studyDays(progress, start, addDays(ex, -FINAL_DAYS));
  const idx = all.filter((d) => d < today).length;
  const f = all.length ? idx / all.length : 1;
  if (f < BUILD_END) return { id: 'build', name: PHASE_NAMES.build, f };
  if (f < MIX_END) return { id: 'mix', name: PHASE_NAMES.mix, f };
  return { id: 'timed', name: PHASE_NAMES.timed, f };
}

// How far the Build phase has got: TOS lines with at least one answer,
// against where an even pace would be by now.
export function buildBacklog(progress, tos, today) {
  const lines = tos.drillLines;
  const touched = new Set(Object.values(progress.answers || {}).filter((a) => a && a.n).map((a) => a.l));
  const started = lines.filter((l) => touched.has(l)).length;
  const start = startOf(progress, keyToTs(today));
  const all = studyDays(progress, start, addDays(progress.examDate, -FINAL_DAYS));
  const buildDays = Math.max(1, Math.floor(all.length * BUILD_END));
  const elapsed = all.filter((d) => d < today).length;
  const expected = Math.min(lines.length, Math.ceil((lines.length * Math.min(elapsed, buildDays)) / buildDays));
  const perDay = Math.ceil(lines.length / buildDays);
  return { started, expected, behind: Math.max(0, expected - started), perDay, total: lines.length };
}

function weakestSubject(progress, tos, n) {
  const order = SUBJECTS.slice().sort((a, b) => {
    const ra = subjectReadiness(progress, tos, a);
    const rb = subjectReadiness(progress, tos, b);
    return (ra.ready ? ra.score : 0) - (rb.ready ? rb.score : 0) || SUBJECTS.indexOf(a) - SUBJECTS.indexOf(b);
  });
  return order[n % order.length];
}

function partSize(seconds) {
  const fits = [100, 50, 25].find((k) => k * SECONDS_PER_ITEM <= seconds);
  return fits || 25;
}

// Which one-subject mock (if any) falls on this final-week day.
export function finalWeekSlot(progress, today) {
  const ex = progress.examDate;
  const slots = studyDays(progress, addDays(ex, -FINAL_DAYS), addDays(ex, -1));
  const i = slots.indexOf(today);
  if (i < 0 || i >= SUBJECTS.length) return null;
  return { slot: i, of: Math.min(SUBJECTS.length, slots.length), subject: SUBJECTS[i] };
}

// The "10 flashcards" task, when cards are due or new ones exist.
// cards: { total } from the index (flashcards are counted, not loaded).
function cardTask(progress, now, cards) {
  const total = (cards && cards.total) || 0;
  if (!total) return null;
  const recs = Object.values(progress.cards || {});
  const due = recs.filter((r) => r && !r.x && typeof r.d === 'number' && r.d <= endOfDay(now)).length;
  const fresh = Math.max(0, total - recs.filter((r) => r && r.n > 0).length);
  if (!due && !fresh) return null;
  return { key: 'cards', title: `${PLAN_CARDS} flashcards`, detail: due ? `${due} due first, then new ones.` : 'New cards from the video lessons.', min: 5, action: { type: 'cards', n: PLAN_CARDS } };
}

// Today's plan from the progress alone (no question data is loaded here).
export function buildDayPlan(progress, tos, now, { cards = null } = {}) {
  const today = dayKey(now);
  const minutes = minutesOf(progress);
  const budget = minutes * 60;
  const answers = progress.answers || {};
  const out = { date: today, minutes, tasks: [], total: 0, behind: null, status: 'study', phase: null, daysLeft: null };
  const add = (task) => {
    // optional tasks never push the day past the daily limit (2 minutes leeway)
    if (out.tasks.length && out.total * 60 + task.min * 60 > budget + 120) return;
    out.tasks.push(task);
    out.total += task.min;
  };
  const due = dueIds(answers, now, progress.examDate).length;

  if (!isDayKey(progress.examDate)) {
    out.status = 'nodate';
    const n = clamp(Math.round(minutes / 3), 10, 40);
    add({ key: 'plain', title: `Today’s plan: ${n} questions`, detail: 'Due reviews first, then your weakest TOS lines, then new questions.', min: Math.ceil((n * AVG_SEC) / 60), action: { type: 'plain', n } });
    const ct = cardTask(progress, now, cards);
    if (ct) add(ct);
    return out;
  }

  const ex = progress.examDate;
  out.daysLeft = daysBetween(today, ex);
  out.phase = phaseOf(progress, today);
  const start = startOf(progress, now);
  if (today < start) { out.status = 'before'; return out; }
  if (out.daysLeft < 0) { out.status = 'after'; return out; }
  if (out.daysLeft === 0) { out.status = 'examday'; return out; }
  if (isRest(progress, today) && out.daysLeft > 1) { out.status = 'rest'; return out; }

  const ph = out.phase.id;
  const dayBudget = ph === 'final' ? Math.round(budget * FINAL_LIGHT) : budget;
  const overdue = overdueCount(answers, now);
  const dueToday = Math.max(0, due - overdue);
  const cap = Math.floor((dayBudget * 0.5) / AVG_SEC);
  let reviewN;
  if (out.daysLeft === 1) reviewN = Math.min(due, 10);
  else if (progress.catchUp === 'replan') {
    const rem = Math.max(1, Math.min(7, studyDays(progress, today, ex).length));
    reviewN = Math.min(due, dueToday + Math.ceil(overdue / rem), cap);
  } else {
    reviewN = Math.min(due, Math.floor((dayBudget * (overdue > cap ? 0.8 : 0.5)) / AVG_SEC));
  }
  if (reviewN > 0) {
    add({ key: 'reviews', title: `Due reviews: ${reviewN}`, detail: `Oldest first.${due > reviewN ? ` ${due - reviewN} more wait for later days.` : ''}`, min: Math.ceil((reviewN * AVG_SEC) / 60), action: { type: 'reviews', n: reviewN } });
  }
  const left = () => Math.max(0, dayBudget - out.total * 60);
  const ct = out.daysLeft > 1 ? cardTask(progress, now, cards) : null;
  if (ct && left() >= 15 * 60) {
    out.tasks.push(ct);
    out.total += ct.min;
  }

  if (ph === 'build') {
    const n = clamp(Math.floor((left() * 0.9) / AVG_SEC), 5, 40);
    add({ key: 'build', title: `New questions: ${n}`, detail: 'Heaviest TOS lines first, all five subjects in turn.', min: Math.ceil((n * AVG_SEC) / 60), action: { type: 'build', n } });
  } else if (ph === 'mix') {
    const n = clamp(Math.floor((left() * 0.85) / AVG_SEC), 10, 40);
    add({ key: 'mix', title: `Interleaved mix: ${n}`, detail: 'Mixed TOS lines, more from your weak ones.', min: Math.ceil((n * AVG_SEC) / 60), action: { type: 'mix', n } });
  } else if (ph === 'timed') {
    const dayNo = studyDays(progress, start, today).length;
    if (dayNo % 3 === 0) {
      const subject = weakestSubject(progress, tos, Math.floor(dayNo / 3));
      const size = partSize(left() * 0.95);
      add({ key: `exam:${subject}`, title: `Timed part exam: ${subject}, ${size} questions`, detail: 'Exam pace, 72 seconds per question. Weakest subject first.', min: Math.ceil((size * SECONDS_PER_ITEM) / 60), action: { type: 'exam', subject, size } });
    } else {
      const n = clamp(Math.floor((left() * 0.5) / AVG_SEC), 10, 30);
      add({ key: 'mix', title: `Interleaved mix: ${n}`, detail: 'Mixed TOS lines, more from your weak ones.', min: Math.ceil((n * AVG_SEC) / 60), action: { type: 'mix', n } });
      const j = clamp(Math.floor((left() * 0.8) / AVG_SEC), 5, 20);
      add({ key: 'smart', title: `Smart review: ${j}`, detail: 'Your missed, guessed and slow questions.', min: Math.ceil((j * AVG_SEC) / 60), action: { type: 'smart', n: j } });
    }
  } else if (ph === 'final') {
    if (out.daysLeft === 1) {
      add({ key: 'checklist', title: 'Exam-day checklist', detail: 'Get ready tonight. No new questions today.', min: 5, action: { type: 'checklist' } });
    } else {
      const slot = finalWeekSlot(progress, today);
      if (slot) {
        const size = partSize(left() * 0.95);
        add({ key: `mock:${slot.subject}`, title: `One-subject mock ${slot.slot + 1} of ${slot.of}: ${slot.subject}, ${size} questions`, detail: 'Exam pace. Counts toward a mock spread over the final week.', min: Math.ceil((size * SECONDS_PER_ITEM) / 60), action: { type: 'exam', subject: slot.subject, size, mock: true } });
      } else if (left() >= 10 * 60) {
        add({ key: 'weak', title: 'Weak spots', detail: 'Drill your weakest TOS lines.', min: Math.min(30, Math.floor(left() / 60)), action: { type: 'weak', n: clamp(Math.floor((left() * 0.8) / AVG_SEC), 5, 20) } });
      }
    }
  }

  const bb = buildBacklog(progress, tos, today);
  const behindTopics = ph === 'build' && bb.behind >= Math.max(2, bb.perDay * 2) ? bb.behind : 0;
  if (overdue > cap || behindTopics) out.behind = { overdue, lines: behindTopics };
  return out;
}

function planKey(progress, today, cards) {
  return [today, progress.examDate, progress.startDate, minutesOf(progress), (progress.restDays || []).join(','), progress.catchUp, (cards && cards.total) || 0].join('|');
}

// Today's plan, kept fixed for the day so finished tasks stay listed. It is
// made again when the settings change or the day changes.
// Returns { plan, planCache } (store planCache in the progress).
export function todayPlan(progress, tos, now, { fresh = false, cards = null } = {}) {
  const key = planKey(progress, dayKey(now), cards);
  const c = progress.planCache;
  const live = buildDayPlan(progress, tos, now, { cards });
  if (!fresh && c && c.key === key && c.plan) return { plan: { ...c.plan, behind: live.behind }, planCache: c };
  return { plan: live, planCache: { key, plan: live } };
}

// Study streak: days in a row with at least one answer; rest days do not break it.
export function streak(progress, now) {
  const days = progress.days || {};
  let d = dayKey(now);
  if (!(days[d] && days[d].n)) d = addDays(d, -1);
  let n = 0;
  for (let k = 0; k < 800; k++) {
    if (days[d] && days[d].n) n += 1;
    else if (!isRest(progress, d)) break;
    d = addDays(d, -1);
  }
  return n;
}

export function daysLeft(examDate, now) {
  if (!examDate) return null;
  const t = Date.parse(`${examDate}T00:00:00`);
  if (Number.isNaN(t)) return null;
  return Math.round((startOfDay(t) - startOfDay(now)) / DAY);
}
