// Privacy scan: no requests to other sites, no third-party code, no cookies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { appFiles, read, ROOT } from './helpers.mjs';
import { findUrls } from '../app/js/ui/md.js';

const FETCH_ALLOWED = ['app/js/engine/data.js', 'sw.js'];
const SVG_NS = 'http://www.w3.org/2000/svg';

test('no web address, request or tracking in the app files', () => {
  const problems = [];
  for (const f of appFiles()) {
    if (/\.(png|jpe?g|gif|webp)$/.test(f)) continue;
    let src = read(f);
    if (f.endsWith('.svg')) src = src.split(`xmlns="${SVG_NS}"`).join(''); // a name, not a request
    if (/https?:\/\//i.test(src)) problems.push(`${f}: web address`);
    if (/\bfetch\s*\(/.test(src) && !FETCH_ALLOWED.includes(f)) problems.push(`${f}: fetch( outside the data loader`);
    for (const bad of ['XMLHttpRequest', 'WebSocket', 'EventSource', 'sendBeacon', 'document.cookie', 'importScripts', 'eval(', 'new Function', 'innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write']) {
      if (src.includes(bad)) problems.push(`${f}: ${bad}`);
    }
    if (/\bimport\s*\(\s*['"`](?!\.)/.test(src) || /\bfrom\s+['"](?!\.)/.test(src)) problems.push(`${f}: import from outside the app`);
    if (/\/\/[a-z0-9-]+\.[a-z]{2,}\//i.test(src.replace(/https?:\/\//g, ''))) problems.push(`${f}: protocol-relative address`);
  }
  assert.deepEqual(problems, []);
});

test('fetch is only used with this site\'s own relative paths', () => {
  const data = read('app/js/engine/data.js');
  assert.match(data, /isSafePath\(path\)/);
  const calls = data.match(/fetch\(([^,)]+)/g) || [];
  assert.ok(calls.length > 0);
  for (const c of calls) assert.match(c, /fetch\(url$/);
  const sw = read('sw.js');
  assert.match(sw, /url\.origin !== self\.location\.origin\) return/);
});

test('the only web addresses shown are the links in docs/ATTRIBUTION.md, opened in a new tab', () => {
  const urls = findUrls(read('docs/ATTRIBUTION.md'));
  assert.ok(urls.length > 0);
  for (const u of urls) assert.match(u, /^https:\/\//, `not https: ${u}`);
  const md = read('app/js/ui/md.js');
  assert.match(md, /target: '_blank', rel: 'noopener noreferrer'/);
  // NOT-OFFICIAL.md has no links.
  assert.deepEqual(findUrls(read('docs/NOT-OFFICIAL.md')), []);
});

test('the page blocks requests to other sites (Content Security Policy)', () => {
  const html = read('index.html');
  assert.match(html, /default-src 'self'/);
  assert.match(html, /connect-src 'self'/);
  assert.match(html, /script-src 'self'/);
  assert.match(html, /name="robots" content="noindex/);
  assert.doesNotMatch(html, /<script(?![^>]*src="app\/)/);
});

test('every file the app refers to exists inside the repository', () => {
  const problems = [];
  for (const f of appFiles().filter((x) => /\.(js|html|webmanifest|css)$/.test(x))) {
    const src = read(f);
    const refs = [];
    for (const m of src.matchAll(/(?:from|import)\s+['"](\.[^'"]+)['"]/g)) refs.push(join(dirname(f), m[1]));
    for (const m of src.matchAll(/(?:href|src)="([^"#:]+)"/g)) refs.push(m[1]);
    if (f.endsWith('.webmanifest')) for (const m of src.matchAll(/"src":\s*"([^"]+)"/g)) refs.push(m[1]);
    for (const r of refs) {
      const p = join(ROOT, r);
      if (!p.startsWith(ROOT) || !existsSync(p)) problems.push(`${f}: ${r}`);
    }
  }
  // The service worker's file list.
  const sw = read('sw.js');
  const list = sw.slice(sw.indexOf('const SHELL = ['), sw.indexOf('];', sw.indexOf('const SHELL = [')));
  for (const m of list.matchAll(/'([^']+)'/g)) if (m[1] !== './' && !existsSync(join(ROOT, m[1]))) problems.push(`sw.js: ${m[1]}`);
  // Every app module is in the service worker's list, so it works offline.
  for (const f of appFiles().filter((x) => /\.(js|css)$/.test(x) && x !== 'sw.js')) if (!list.includes(`'${f}'`)) problems.push(`sw.js list lacks ${f}`);
  assert.deepEqual(problems, []);
});

test('app version is the same in sw.js and app.js', () => {
  const a = read('sw.js').match(/APP_VERSION = '([^']+)'/)[1];
  const b = read('app/js/app.js').match(/APP_VERSION = '([^']+)'/)[1];
  assert.equal(a, b);
});
