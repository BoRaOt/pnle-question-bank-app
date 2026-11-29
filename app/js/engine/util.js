// Small shared helpers. No DOM here, so the engine can be tested in Node.

export const DAY = 24 * 60 * 60 * 1000;

// Seeded random numbers (mulberry32). Same seed, same sequence.
export function makeRng(seed) {
  let a = typeof seed === 'number' ? seed >>> 0 : fnv1a(String(seed));
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// FNV-1a 32-bit hash of a string, as 8 hex characters.
export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
export function hashHex(str) {
  return fnv1a(str).toString(16).padStart(8, '0');
}

export function shuffle(list, rng = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Pick one key from {key: weight} in proportion to weight.
export function weightedPick(weights, rng = Math.random) {
  const entries = Object.entries(weights).filter(([, w]) => w > 0);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  if (!entries.length || total <= 0) return null;
  let r = rng() * total;
  for (const [k, w] of entries) {
    r -= w;
    if (r < 0) return k;
  }
  return entries[entries.length - 1][0];
}

// Split `total` whole units across keys in proportion to weights
// (largest remainder). Optional caps limit each key.
export function allocate(total, weights, caps = null) {
  const keys = Object.keys(weights).filter((k) => weights[k] > 0 && (!caps || caps[k] > 0));
  const out = Object.fromEntries(Object.keys(weights).map((k) => [k, 0]));
  let remaining = total;
  let active = keys.slice();
  while (remaining > 0 && active.length) {
    const sum = active.reduce((s, k) => s + weights[k], 0);
    const shares = active.map((k) => ({ k, exact: (remaining * weights[k]) / sum }));
    let given = 0;
    for (const s of shares) {
      s.floor = Math.floor(s.exact);
      given += s.floor;
    }
    let left = remaining - given;
    shares.sort((x, y) => (y.exact - y.floor) - (x.exact - x.floor) || (x.k < y.k ? -1 : 1));
    for (const s of shares) {
      if (left <= 0) break;
      s.floor += 1;
      left -= 1;
    }
    let overflow = 0;
    for (const s of shares) {
      const room = caps ? caps[s.k] - out[s.k] : Infinity;
      const add = Math.min(s.floor, room);
      out[s.k] += add;
      overflow += s.floor - add;
    }
    remaining = overflow;
    active = active.filter((k) => !caps || out[k] < caps[k]);
  }
  return out;
}

export function startOfDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
export function endOfDay(ts) {
  return startOfDay(ts) + DAY - 1;
}
export function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Calendar days as "YYYY-MM-DD" keys (local time).
export function keyToTs(key) {
  return Date.parse(`${key}T12:00:00`);
}
export function addDays(key, n) {
  const d = new Date(keyToTs(key));
  d.setDate(d.getDate() + n);
  return dayKey(d.getTime());
}
export function daysBetween(a, b) {
  return Math.round((keyToTs(b) - keyToTs(a)) / DAY);
}
export function isDayKey(v) {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(keyToTs(v));
}
