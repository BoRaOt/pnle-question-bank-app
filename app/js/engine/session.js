// Timing and result summaries for a practice session.
// The licensure examination gives 2 hours for 100 items per subject:
// 72 seconds per item.

export const SECONDS_PER_ITEM = 72;
export const TIMED_MODES = ['full', 'diagnostic', 'mock1', 'mock2', 'mock3'];

export function timeLimit(count) {
  return count * SECONDS_PER_ITEM;
}

// Pacing checkpoints at 25, 50 and 75 percent of the time.
export function pacing(count) {
  const total = timeLimit(count);
  return [0.25, 0.5, 0.75].map((f) => ({
    frac: f,
    at: Math.round(total * f),
    question: Math.max(1, Math.ceil(count * f)),
  }));
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

// items: [{q, chosen (orig key or null), correct, ms, flagged}]
export function summarize(items) {
  const byLine = {};
  let right = 0;
  let ms = 0;
  for (const it of items) {
    const l = it.q.tos_line;
    if (!byLine[l]) byLine[l] = { line: l, right: 0, total: 0 };
    byLine[l].total += 1;
    if (it.correct) {
      byLine[l].right += 1;
      right += 1;
    }
    ms += it.ms || 0;
  }
  const answered = items.filter((i) => i.chosen).length;
  return {
    total: items.length,
    answered,
    right,
    percent: items.length ? Math.round((100 * right) / items.length) : 0,
    byLine: Object.values(byLine).sort((a, b) => a.right / a.total - b.right / b.total),
    flagged: items.filter((i) => i.flagged).map((i) => i.q.id),
    avgSeconds: answered ? Math.round(ms / answered / 1000) : 0,
  };
}

// Rapid fire: 60-second rounds of quick questions.
export const RAPID_SECONDS = 60;
export function rapidTimeLeft(startedAt, now) {
  return Math.max(0, RAPID_SECONDS - (now - startedAt) / 1000);
}
export function rapidOver(startedAt, now) {
  return rapidTimeLeft(startedAt, now) <= 0;
}
// A quick question: short to read, no long situation.
export const QUICK_STEM = 220;
export function isQuick(q) {
  return typeof q.stem === 'string' && q.stem.length <= QUICK_STEM && !/\n/.test(q.stem.trim());
}
