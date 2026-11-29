// File names that every system can save, and a repository of reasonable size.
import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { basename } from 'node:path';
import { walk, rel } from './helpers.mjs';

const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
const ALLOWED_DOTFILES = ['.nojekyll']; // GitHub Pages needs this one

test('file names are safe on Windows', () => {
  const problems = [];
  for (const p of walk()) {
    const r = rel(p);
    for (const part of r.split('/')) {
      if (!part) problems.push(`${r}: empty name`);
      if (/[<>:"\\|?*\u0000-\u001f]/.test(part)) problems.push(`${r}: character Windows cannot save`);
      if (RESERVED.test(part)) problems.push(`${r}: reserved name`);
      if (/[ .]$/.test(part)) problems.push(`${r}: ends with a space or dot`);
      if (/^[ .]/.test(part) && !ALLOWED_DOTFILES.includes(part)) problems.push(`${r}: starts with a space or dot`);
    }
    if (basename(r).length > 120) problems.push(`${r}: name too long`);
  }
  assert.deepEqual(problems, []);
});

test('no large generated files; total size is reasonable', () => {
  let total = 0;
  const big = [];
  for (const p of walk()) {
    const n = statSync(p).size;
    total += n;
    if (n > 2 * 1024 * 1024) big.push(`${rel(p)} ${n}`);
  }
  assert.deepEqual(big, []);
  assert.ok(total < 25 * 1024 * 1024, `total ${total} bytes`);
  console.log(`# size: ${(total / 1024 / 1024).toFixed(1)} MB in the working tree`);
});
