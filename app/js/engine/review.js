// Spaced review: a simple box system.
// A wrong answer puts the question in box 1 (back in 1 day). Each right
// answer moves it on: box 2 (3 days), box 3 (1 week), box 4 (1 month).
// A right answer in box 4 takes it out of review.
// These gaps are a convention, not a proven schedule.

import { DAY, endOfDay } from './util.js';

export const INTERVAL_DAYS = [1, 3, 7, 30];
export const LAST_BOX = INTERVAL_DAYS.length;

export function applyReview(rec, correct, now) {
  const r = { ...rec };
  const box = r.b || 0;
  if (!correct) {
    r.b = 1;
    r.d = now + INTERVAL_DAYS[0] * DAY;
  } else if (box >= 1) {
    const next = box + 1;
    if (next > LAST_BOX) {
      r.b = 0;
      r.d = null;
    } else {
      r.b = next;
      r.d = now + INTERVAL_DAYS[next - 1] * DAY;
    }
  }
  return r;
}

export function isDue(rec, now) {
  return !!rec && rec.b > 0 && typeof rec.d === 'number' && rec.d <= endOfDay(now);
}

export function dueIds(answers, now) {
  return Object.entries(answers || {})
    .filter(([, a]) => isDue(a, now))
    .sort((x, y) => x[1].d - y[1].d)
    .map(([id]) => id);
}
