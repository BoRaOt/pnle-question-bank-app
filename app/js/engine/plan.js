// Today's plan: due reviews first, then the weakest TOS lines (weighted by
// the exam items each line carries), then new questions.
// An exam date only shows days left; it never changes the plan.

import { dueIds } from './review.js';
import { lineStats } from './stats.js';
import { drawLines, pickFrom, loadByIds } from './select.js';
import { weightedPick, DAY, startOfDay } from './util.js';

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
      return !a || !a.n || (!a.c && !(a.b > 0));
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

export function daysLeft(examDate, now) {
  if (!examDate) return null;
  const t = Date.parse(`${examDate}T00:00:00`);
  if (Number.isNaN(t)) return null;
  return Math.round((startOfDay(t) - startOfDay(now)) / DAY);
}
