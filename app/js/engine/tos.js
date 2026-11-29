// Table of Specifications (TOS): names, tree and weights.
// The weight of a line is the number of exam items it carries.
// Where the TOS gives no item count for a line, the parent's items are
// split equally among the lines that have no count of their own.
// A line that has its own questions AND sub-lines takes one equal share
// alongside its sub-lines.

export const MIN_ITEMS = 0.5;

export const SUBJECTS = ['NP1', 'NP2', 'NP3', 'NP4', 'NP5'];

export const SUBJECT_SHORT = {
  NP1: 'Community Health Nursing',
  NP2: 'Mother and Child',
  NP3: 'Surgery, Oxygenation, Fluids, Infection, Cancer',
  NP4: 'Nutrition, GI, Endocrine, Perception',
  NP5: 'Behaviour, Critical and Emergency Care',
};

export function buildTos(tosJson) {
  const lines = (tosJson && Array.isArray(tosJson.lines)) ? tosJson.lines : [];
  const byId = new Map();
  const kids = new Map();
  const order = new Map();
  lines.forEach((l, i) => {
    byId.set(l.id, l);
    order.set(l.id, i);
    if (l.parent) {
      if (!kids.has(l.parent)) kids.set(l.parent, []);
      kids.get(l.parent).push(l.id);
    }
  });
  // Questions in each subtree, so empty branches do not take a share.
  const subtreeQ = new Map();
  function countQ(id) {
    if (subtreeQ.has(id)) return subtreeQ.get(id);
    const l = byId.get(id);
    let n = l.questions || 0;
    for (const c of kids.get(id) || []) n += countQ(c);
    subtreeQ.set(id, n);
    return n;
  }
  lines.forEach((l) => countQ(l.id));
  const items = new Map(); // effective items per node
  const own = new Map(); // weight of a node's own questions

  function walk(id, value) {
    const l = byId.get(id);
    const v = typeof l.items === 'number' ? l.items : value;
    items.set(id, v);
    const children = kids.get(id) || [];
    if (!children.length) {
      own.set(id, v);
      return;
    }
    const hasOwn = (l.questions || 0) > 0;
    const explicit = children.filter((c) => typeof byId.get(c).items === 'number');
    const implicit = children.filter((c) => typeof byId.get(c).items !== 'number' && subtreeQ.get(c) > 0);
    const used = explicit.reduce((s, c) => s + byId.get(c).items, 0);
    const shares = implicit.length + (hasOwn ? 1 : 0);
    const rest = Math.max(0, v - used);
    const each = shares ? rest / shares : 0;
    own.set(id, hasOwn ? (shares ? each : 0) : 0);
    for (const c of children) walk(c, implicit.includes(c) ? each : 0);
  }
  for (const l of lines) if (!l.parent) walk(l.id, typeof l.items === 'number' ? l.items : 100);

  // Lines a learner can drill: the ones that have questions.
  const drillLines = lines.filter((l) => (l.questions || 0) > 0).map((l) => l.id);
  const subjectOf = (id) => String(id).split('-')[0];

  // Weight per drill line, scaled so each subject's lines add up to 100.
  // A line the TOS leaves with no items (its siblings use them all) gets a
  // small floor of MIN_ITEMS, so its questions still come up now and then.
  const weight = {};
  for (const s of SUBJECTS) {
    const ids = drillLines.filter((id) => subjectOf(id) === s);
    const raw = ids.map((id) => Math.max(MIN_ITEMS, own.get(id) || 0));
    const sum = raw.reduce((a, b) => a + b, 0);
    ids.forEach((id, i) => {
      weight[id] = sum > 0 ? (raw[i] * 100) / sum : 100 / ids.length;
    });
  }

  function name(id) {
    const l = byId.get(id);
    return l ? tidy(l.name) : id;
  }
  function path(id) {
    const out = [];
    let cur = byId.get(id);
    while (cur) {
      out.unshift(cur.id);
      cur = cur.parent ? byId.get(cur.parent) : null;
    }
    return out;
  }
  return {
    byId,
    lines,
    drillLines,
    weight,
    subjectOf,
    name,
    path,
    order: (id) => (order.has(id) ? order.get(id) : 1e9),
    linesOf: (subject) => drillLines.filter((id) => subjectOf(id) === subject),
    subjectName: (s) => name(s),
    has: (id) => byId.has(id),
  };
}

// Make a TOS name easier to read: trim spaces and unclosed brackets.
export function tidy(text) {
  let t = String(text || '').replace(/\s+/g, ' ').trim();
  t = t.replace(/\s+([,.;:])/g, '$1');
  const open = (t.match(/\(/g) || []).length;
  const close = (t.match(/\)/g) || []).length;
  if (open > close) t += ')'.repeat(open - close);
  return t;
}
