// Text scan: every string a learner can read, for banned words.
// App strings must be clean. Data from the publish tool is only reported.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appFiles, read, walk, rel, ROOT } from './helpers.mjs';
import { join } from 'node:path';

export const BANNED = [
  ['shelf', /\bshel(f|ves)\b/i],
  ['our library', /\bour library\b/i],
  ['the map', /\bthe map\b/i],
  ['Foundations', /\bFoundations\b/],
  ['the repo', /\bthe repo\b/i],
  ['the script', /\bthe script\b/i],
  ['Annex A', /\bannex\s+a\b/i],
  ['S-number', /\bS-?\d{2,5}\b/],
  ['[x]', /\[x\]/i],
  ['real exam', /\breal exam/i],
  ['actual PNLE', /\bactual (PNLE|exam|board)/i],
];

// String literals and template text in JavaScript (comments are not shown to learners).
function jsStrings(src) {
  const out = [];
  const noComments = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\'"`])\/\/.*$/gm, '$1');
  const re = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;
  for (const m of noComments.matchAll(re)) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

function htmlText(src) {
  return [src.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ')];
}

function hits(texts) {
  const found = [];
  for (const t of texts) for (const [name, re] of BANNED) if (re.test(t)) found.push(`${name}: "${t.slice(0, 120)}"`);
  return found;
}

test('app strings have no banned words', () => {
  const problems = [];
  for (const f of appFiles()) {
    const src = read(f);
    let texts = [];
    if (f.endsWith('.js')) texts = jsStrings(src);
    else if (f.endsWith('.html')) texts = htmlText(src);
    else if (f.endsWith('.webmanifest')) texts = [src];
    for (const hit of hits(texts)) problems.push(`${f}: ${hit}`);
  }
  for (const hit of hits(htmlText(read('README.md')))) problems.push(`README.md: ${hit}`);
  assert.deepEqual(problems, []);
});

test('the scan itself catches banned words', () => {
  assert.equal(hits(['Practice real exam questions']).length, 1);
  assert.equal(hits(['See Annex A']).length, 1);
  assert.equal(hits(['From S-104']).length, 1);
  assert.equal(hits(['Done [x]']).length, 1);
  assert.equal(hits(['Table of Specifications (TOS)']).length, 0);
});

test('report banned words found in the published data (not fixed here)', () => {
  const notes = [];
  const files = walk(join(ROOT, 'data/questions')).map(rel).filter((p) => p.endsWith('.json'));
  for (const f of files) {
    const doc = JSON.parse(read(f));
    for (const q of doc.questions || []) {
      const texts = [q.stem, q.rationale, q.lesson_title, ...q.options.map((o) => o.text), ...(q.wrong_option_rationales || []).map((w) => w.rationale), ...(q.sources || []).map((s) => `${s.name} ${s.page}`)];
      for (const h of hits(texts)) notes.push(`${q.id}: ${h}`);
    }
  }
  for (const d of ['docs/NOT-OFFICIAL.md', 'docs/ATTRIBUTION.md']) {
    // Web addresses are shown as the site name only, so they are left out.
    const text = read(d).replace(/https?:\/\/\S+/g, '');
    for (const line of text.split('\n')) {
      // A sentence that says there are none ("No real exam items") is allowed.
      if (/\b(no|none is a|not)\s+real exam/i.test(line)) continue;
      for (const h of hits([line])) notes.push(`${d}: ${h}`);
    }
  }
  for (const n of notes) console.log(`# data wording note: ${n}`);
  assert.ok(true);
});
