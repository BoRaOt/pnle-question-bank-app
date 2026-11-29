// Data check: every question file loads and every record is complete.
// Violations are reported, never fixed here: the data comes from the publish tool.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { walk, rel, read, ROOT } from './helpers.mjs';

const FIELDS = ['id', 'subject', 'tos_line', 'bloom', 'difficulty', 'format', 'stem', 'options', 'answer', 'rationale', 'wrong_option_rationales', 'sources', 'lesson_id', 'lesson_title', 'exam_set', 'picture', 'version'];
const PRIVATE = ['source_ids', 'private', 'content_hash', 'taken_from', 'videos', 'status', 'pattern'];
const ORIGINS = ['philippine', 'who', 'us_open'];
const SETS = ['none', 'diagnostic', 'mock1', 'mock2', 'mock3'];

function privateKeys(obj, path = '', out = []) {
  if (Array.isArray(obj)) obj.forEach((x, i) => privateKeys(x, `${path}[${i}]`, out));
  else if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (PRIVATE.includes(k)) out.push(`${path}.${k}`);
      privateKeys(v, `${path}.${k}`, out);
    }
  }
  return out;
}

test('every question file loads and every record is complete', () => {
  const files = walk(join(ROOT, 'data/questions')).map(rel).filter((p) => /NP\d\/.+\.json$/.test(p));
  assert.ok(files.length > 0, 'no question files');
  const index = JSON.parse(read('data/questions/index.json'));
  const problems = [];
  const warnings = [];
  const ids = new Set();
  let total = 0;
  for (const f of files) {
    let doc;
    try {
      doc = JSON.parse(read(f));
    } catch (e) {
      problems.push(`${f}: does not load (${e.message})`);
      continue;
    }
    const [, subject, name] = f.match(/data\/questions\/(NP\d)\/(.+)\.json$/);
    const list = Array.isArray(doc.questions) ? doc.questions : [];
    if (!list.length) problems.push(`${f}: no questions`);
    const expected = index.subjects[subject] && index.subjects[subject].tos_lines[name];
    if (expected !== list.length) problems.push(`${f}: ${list.length} questions, index says ${expected}`);
    for (const q of list) {
      total += 1;
      const where = `${f} ${q && q.id}`;
      for (const k of FIELDS) if (!(k in q)) problems.push(`${where}: missing ${k}`);
      for (const k of privateKeys(q)) problems.push(`${where}: private field ${k}`);
      if (ids.has(q.id)) problems.push(`${where}: id used twice`);
      ids.add(q.id);
      if (q.subject !== subject) problems.push(`${where}: subject ${q.subject} in folder ${subject}`);
      if (q.tos_line !== name) problems.push(`${where}: tos_line ${q.tos_line} in file ${name}`);
      if (!Array.isArray(q.options) || q.options.length !== 4) problems.push(`${where}: not four options`);
      else {
        if (q.options.map((o) => o.key).join('') !== 'ABCD') problems.push(`${where}: option keys are not A to D`);
        if (q.options.some((o) => typeof o.text !== 'string' || !o.text.trim())) problems.push(`${where}: empty option`);
        if (!['A', 'B', 'C', 'D'].includes(q.answer)) problems.push(`${where}: answer ${q.answer} is not a key`);
      }
      if (typeof q.stem !== 'string' || !q.stem.trim()) problems.push(`${where}: empty stem`);
      if (typeof q.rationale !== 'string' || !q.rationale.trim()) problems.push(`${where}: empty rationale`);
      const wr = (q.wrong_option_rationales || []).map((w) => w.key).sort().join('');
      const want = ['A', 'B', 'C', 'D'].filter((k) => k !== q.answer).join('');
      if (wr !== want) warnings.push(`${where}: wrong-option reasons for ${wr || 'none'}, expected ${want}`);
      if (!SETS.includes(q.exam_set)) problems.push(`${where}: exam_set ${q.exam_set}`);
      for (const s of q.sources || []) if (!ORIGINS.includes(s.origin)) warnings.push(`${where}: source origin "${s.origin}"`);
      if (!(q.sources || []).length) warnings.push(`${where}: no sources`);
      if (q.picture !== null) {
        if (!q.picture || typeof q.picture.file !== 'string' || typeof q.picture.alt !== 'string') problems.push(`${where}: picture is not {file, alt}`);
        else if (!/^images\/NP\d\//.test(q.picture.file) || !existsSync(join(ROOT, q.picture.file))) problems.push(`${where}: picture file missing`);
        else if (!q.picture.alt.trim()) problems.push(`${where}: picture has no alt text`);
      }
    }
  }
  if (index.total !== total) problems.push(`index total ${index.total}, files hold ${total}`);
  const pub = JSON.parse(read('PUBLISHED-FROM.json'));
  if (pub.questions !== total) problems.push(`PUBLISHED-FROM says ${pub.questions}, files hold ${total}`);
  const origins = {};
  for (const w of warnings) {
    const m = w.match(/origin "(.*)"/);
    if (m) origins[m[1]] = (origins[m[1]] || 0) + 1;
  }
  const other = warnings.filter((w) => !/origin "/.test(w));
  if (Object.keys(origins).length) console.log(`# data note: source origins outside philippine/who/us_open: ${JSON.stringify(origins)}`);
  for (const w of other.slice(0, 20)) console.log(`# data note: ${w}`);
  if (other.length > 20) console.log(`# data note: and ${other.length - 20} more`);
  assert.deepEqual(problems.slice(0, 50), [], `${problems.length} data problems`);
});

test('every TOS line with questions has a file, and the outline is complete', () => {
  const tos = JSON.parse(read('data/outline/tos.json'));
  const ids = new Set(tos.lines.map((l) => l.id));
  for (const l of tos.lines) {
    for (const k of ['id', 'level', 'parent', 'name', 'items', 'questions']) assert.ok(k in l, `${l.id} missing ${k}`);
    if (l.parent) assert.ok(ids.has(l.parent), `${l.id}: parent ${l.parent} not found`);
    if (l.questions > 0) assert.ok(existsSync(join(ROOT, 'data/questions', l.id.split('-')[0], `${l.id}.json`)), `${l.id}: no file`);
  }
});
