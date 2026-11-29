// Flashcards: scheduling, the study queue and the rapid-fire mix.
// A card is rated "Knew it", "Not sure" or "Missed" after it is flipped.
// The ladder is the same as for questions: 1, 3, 7 and 14 days. "Knew it"
// doubles the gap (at least 3 days); after 3 "Knew it" in a row the card
// retires. "Not sure" climbs the ladder; "Missed" starts it again.
// Card progress is kept per profile in progress.cards, apart from questions.

import { LADDER, RETIRE_AFTER, SURE_MIN_DAYS, HIST_CAP } from './review.js';
import { DAY, startOfDay, endOfDay } from './util.js';

export const RATINGS = [['knew', 'Knew it', '1'], ['unsure', 'Not sure', '2'], ['missed', 'Missed', '3']];
export const CARD_TYPES = { term: 'Term', steps: 'Steps', compare: 'Compare', law: 'Law or program', first_action: 'First action' };
export const PLAN_CARDS = 10;
export const RAPID_EVERY = 2; // one card after every two questions

// A record the app can show safely. Anything else is skipped, never shown.
export function isUsableCard(c) {
  return !!c && typeof c === 'object' && typeof c.id === 'string' && /^FC-[A-Za-z0-9-]{3,40}$/.test(c.id)
    && typeof c.front === 'string' && c.front.trim() !== '' && typeof c.back === 'string' && c.back.trim() !== ''
    && typeof c.subject === 'string' && typeof c.tos_line === 'string';
}

// Reschedule one card after a rating. Returns the new record.
export function scheduleCard(prev, rating, now) {
  const r = { ...(prev || {}) };
  const step = typeof r.st === 'number' ? r.st : -1;
  const isNew = !(r.n > 0);
  r.n = (r.n || 0) + 1;
  r.t = now;
  r.h = [...(r.h || []), [now, rating === 'knew' ? 2 : rating === 'unsure' ? 1 : 0]].slice(-HIST_CAP);
  if (rating === 'missed') {
    r.st = 0;
    r.iv = LADDER[0];
    r.k = 0;
    delete r.x;
  } else if (rating === 'unsure') {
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

export function rateCard(progress, card, rating, now = Date.now()) {
  const cards = { ...(progress.cards || {}) };
  const prev = cards[card.id] || { s: card.subject, l: card.tos_line };
  cards[card.id] = { ...scheduleCard(prev, rating, now), s: card.subject, l: card.tos_line };
  return { ...progress, cards };
}

export function cardDue(rec, now) {
  return !!rec && !rec.x && typeof rec.d === 'number' && rec.d <= endOfDay(now);
}

export function dueCardIds(progress, now) {
  return Object.entries((progress && progress.cards) || {})
    .filter(([, r]) => cardDue(r, now))
    .sort((a, b) => (a[1].d || 0) - (b[1].d || 0))
    .map(([id]) => id);
}

export function cardCounts(progress, total, now) {
  const recs = Object.values((progress && progress.cards) || {});
  const seen = recs.filter((r) => r && r.n > 0).length;
  return { seen, due: dueCardIds(progress, now).length, retired: recs.filter((r) => r && r.x).length, fresh: Math.max(0, (total || 0) - seen) };
}

// Cards to study: due first (oldest first), then new ones in data order.
export function studyQueue(cards, progress, now, n = PLAN_CARDS) {
  const recs = (progress && progress.cards) || {};
  const due = cards.filter((c) => cardDue(recs[c.id], now)).sort((a, b) => recs[a.id].d - recs[b.id].d);
  const fresh = cards.filter((c) => !recs[c.id] || !(recs[c.id].n > 0));
  return due.concat(fresh).slice(0, n);
}

// Rapid fire: one card after every two questions; due cards come first.
// Returns items { kind: 'q' | 'card', item }.
export function rapidMix(questions, cards, every = RAPID_EVERY) {
  const out = [];
  let c = 0;
  questions.forEach((q, i) => {
    out.push({ kind: 'q', item: q });
    if ((i + 1) % every === 0 && c < cards.length) out.push({ kind: 'card', item: cards[c++] });
  });
  return out;
}

// Copy of a card record from an import file, checked field by field.
export function sanitizeCardRecord(a, lineRe, subjects) {
  if (!a || typeof a !== 'object') return null;
  const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
  const r = { n: num(a.n, 0, 1e6) ?? 0, st: num(a.st, -1, LADDER.length - 1) ?? -1, d: num(a.d, 0, 1e14) };
  if (subjects.includes(a.s)) r.s = a.s;
  if (typeof a.l === 'string' && lineRe.test(a.l)) r.l = a.l;
  const t = num(a.t, 0, 1e14);
  if (t !== null) r.t = t;
  const iv = num(a.iv, 0, 3650);
  if (iv !== null) r.iv = iv;
  const k = num(a.k, 0, 1e4);
  if (k !== null) r.k = k;
  if (a.x === 1) {
    r.x = 1;
    r.d = null;
  }
  r.h = Array.isArray(a.h) ? a.h.filter((e) => Array.isArray(e) && num(e[0], 0, 1e14) !== null && [0, 1, 2].includes(e[1])).map((e) => [e[0], e[1]]).slice(-HIST_CAP) : [];
  return r;
}
