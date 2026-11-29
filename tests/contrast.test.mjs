// Colour contrast of the text and background pairs used, light and dark.
import test from 'node:test';
import assert from 'node:assert/strict';
import { read } from './helpers.mjs';

function lum(hex) {
  const v = hex.replace('#', '').match(/../g).map((x) => parseInt(x, 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
export function ratio(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
function vars(block) {
  const out = {};
  for (const m of block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})/gi)) out[m[1]] = m[2];
  return out;
}

test('contrast is at least 4.5 to 1 in light and dark', () => {
  const css = read('app/css/app.css');
  const light = vars(css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {'))));
  const darkStart = css.indexOf(':root[data-theme="dark"]');
  const dark = vars(css.slice(darkStart, css.indexOf('}', darkStart)));
  const pairs = [['text', 'bg'], ['text', 'surface'], ['muted', 'bg'], ['muted', 'surface'], ['accent', 'bg'], ['accent', 'surface'], ['accent-text', 'accent'],
    ['text', 'accent-soft'], ['accent', 'accent-soft'], ['right', 'right-bg'], ['wrong', 'wrong-bg'], ['warn', 'warn-bg'], ['text', 'right-bg'], ['text', 'wrong-bg'], ['text', 'warn-bg']];
  const problems = [];
  for (const [name, set] of [['light', light], ['dark', dark]]) {
    for (const [f, b] of pairs) {
      const r = ratio(set[f], set[b]);
      if (!(r >= 4.5)) problems.push(`${name}: ${f} on ${b} is ${r.toFixed(2)}`);
    }
  }
  assert.deepEqual(problems, []);
});
