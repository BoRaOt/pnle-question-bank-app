// Stage 9 checks: the counts a learner reads come from the data, never typed in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { read } from './helpers.mjs';
import { readmeWithCounts } from '../tools/readme-counts.mjs';
import { allDataPaths } from '../app/js/engine/data.js';

const pub = JSON.parse(read('PUBLISHED-FROM.json'));
const index = JSON.parse(read('data/questions/index.json'));

test('README counts match PUBLISHED-FROM.json and the question index', () => {
  assert.equal(readmeWithCounts(read('README.md'), pub, index), read('README.md'), 'run node tools/readme-counts.mjs');
  assert.ok(read('README.md').includes(Number(pub.questions).toLocaleString('en-US')));
});

test('PUBLISHED-FROM.json and the index agree', () => {
  assert.equal(pub.questions, index.total);
  for (const [s, n] of Object.entries(pub.per_subject)) assert.equal(index.subjects[s].questions, n, s);
  assert.equal(pub.flashcards, index.flashcards.total);
  assert.equal(pub.diagrams, index.diagrams.total);
});

test('About and the offline download read their numbers from the data', () => {
  const about = read('app/js/ui/settings.js');
  for (const n of [pub.questions, ...Object.values(pub.per_subject), pub.flashcards]) {
    assert.ok(!about.includes(String(n)) && !about.includes(Number(n).toLocaleString('en-US')), `typed number ${n}`);
  }
  assert.match(about, /pub\.per_subject/);
  // the offline download asks for every question line file, the flashcards, videos and every diagram
  const paths = allDataPaths(index);
  const lines = Object.values(index.subjects).reduce((a, v) => a + Object.keys(v.tos_lines).length, 0);
  const cards = Object.values(index.flashcards.subjects).filter((v) => v.cards > 0).length;
  assert.equal(paths.length, 2 + lines + 1 + cards + index.diagrams.files.length);
});
