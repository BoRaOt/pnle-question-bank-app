// Writes the "This version" counts in README.md from PUBLISHED-FROM.json and
// data/questions/index.json, so no number in the README is typed in by hand.
//   node tools/readme-counts.mjs          write README.md
//   node tools/readme-counts.mjs --check  exit 1 when README.md is out of date
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const START = '<!-- counts: written by tools/readme-counts.mjs from PUBLISHED-FROM.json and data/questions/index.json -->';
const END = '<!-- end of counts -->';
const SUBJECTS = ['NP1', 'NP2', 'NP3', 'NP4', 'NP5'];
const num = (n) => Number(n || 0).toLocaleString('en-US');

export function countsBlock(pub, index) {
  const rows = SUBJECTS.map((s) => {
    const q = (pub.per_subject && pub.per_subject[s]) ?? index.subjects[s].questions;
    const c = (index.flashcards && index.flashcards.subjects[s] && index.flashcards.subjects[s].cards) || 0;
    const d = (index.diagrams && index.diagrams.subjects[s]) || 0;
    return `| ${s} | ${num(q)} | ${num(c)} | ${num(d)} |`;
  });
  return [
    START,
    `This version: ${num(pub.questions ?? index.total)} questions, ${num(index.flashcards ? index.flashcards.total : 0)} flashcards and ${num(index.diagrams ? index.diagrams.total : 0)} diagrams, published on ${pub.date}.`,
    '',
    '| Subject | Questions | Flashcards | Diagrams |',
    '|---|---|---|---|',
    ...rows,
    END,
  ].join('\n');
}

export function readmeWithCounts(readme, pub, index) {
  const block = countsBlock(pub, index);
  const a = readme.indexOf(START);
  const b = readme.indexOf(END);
  if (a >= 0 && b > a) return readme.slice(0, a) + block + readme.slice(b + END.length);
  const at = readme.indexOf('## What is in it');
  return readme.slice(0, at) + block + '\n\n' + readme.slice(at);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const pub = JSON.parse(readFileSync(ROOT + 'PUBLISHED-FROM.json', 'utf8'));
  const index = JSON.parse(readFileSync(ROOT + 'data/questions/index.json', 'utf8'));
  const readme = readFileSync(ROOT + 'README.md', 'utf8');
  const next = readmeWithCounts(readme, pub, index);
  if (process.argv.includes('--check')) {
    if (next !== readme) {
      console.error('README.md counts are out of date: run node tools/readme-counts.mjs');
      process.exit(1);
    }
  } else {
    writeFileSync(ROOT + 'README.md', next);
  }
}
