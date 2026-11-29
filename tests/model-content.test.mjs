// The design of this app follows another study app (for a different exam).
// None of that app's content or exam wording may be in this repository.
// Scanned: every file outside tests/ and .git. The question data in data/
// comes from the publish tool and is reported, not failed: nursing
// questions can name a school teacher.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { walk, rel } from './helpers.mjs';

export const MODEL_TERMS = [
  ['LET Study', /LET Study/i],
  ['GenEd', /\bGen\s?Ed\b/i],
  ['ProfEd', /\bProf\s?Ed\b/i],
  ['TLE', /\bTLE\b/],
  ['Home Economics', /Home Economics/i],
  ['Licensure Examination for Teachers', /Licensure Examination for Teachers/i],
  ['teacher', /teacher/i],
];

function hits(text) {
  return MODEL_TERMS.filter(([, re]) => re.test(text)).map(([n]) => n);
}

test('no wording of the model app in this repository', () => {
  const problems = [];
  const notes = [];
  for (const p of walk()) {
    const r = rel(p);
    if (r.startsWith('tests/') || /\.(png|jpe?g|gif|webp)$/i.test(r)) continue;
    const text = readFileSync(p, 'utf8');
    const found = hits(text);
    if (!found.length) continue;
    if (r.startsWith('data/')) notes.push(`${r}: ${found.join(', ')}`);
    else problems.push(`${r}: ${found.join(', ')}`);
  }
  for (const n of notes) console.log(`# data note (from the publish tool, not app wording): ${n}`);
  assert.deepEqual(problems, []);
});

test('the scan catches each term', () => {
  for (const t of ['LET Study App', 'GenEd', 'ProfEd', 'TLE major', 'Home Economics', 'Licensure Examination for Teachers', 'a teacher']) {
    assert.ok(hits(t).length, t);
  }
  assert.deepEqual(hits('TITLES of the Table of Specifications'), []);
});
