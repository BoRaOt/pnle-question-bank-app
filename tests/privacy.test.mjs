// Privacy scan: no requests to other sites, no third-party code, no cookies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { appFiles, read, ROOT } from './helpers.mjs';
import { findUrls } from '../app/js/ui/md.js';

const FETCH_ALLOWED = ['app/js/engine/data.js', 'sw.js'];
const SVG_NS = 'http://www.w3.org/2000/svg';
// The one web address in the app files: the video channel, shown once in
// About as a link the learner can open. The app never requests it.
const CHANNEL = 'https://www.youtube.com/@PNLE-Reviewer';
const CHANNEL_FILE = 'app/js/ui/settings.js';

test('no web address, request or tracking in the app files', () => {
  const problems = [];
  for (const f of appFiles()) {
    if (/\.(png|jpe?g|gif|webp)$/.test(f)) continue;
    let src = read(f);
    if (f.endsWith('.svg')) src = src.split(`xmlns="${SVG_NS}"`).join(''); // a name, not a request
    if (f === CHANNEL_FILE) src = src.split(`'${CHANNEL}'`).join("''"); // the channel link (tested below)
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

test('the channel link is the only outside address, shown once in About, opened only by the learner', () => {
  let count = 0;
  for (const f of appFiles()) {
    if (/\.(png|jpe?g|gif|webp)$/.test(f)) continue;
    const src = read(f);
    count += src.split(CHANNEL).length - 1;
    if (f !== CHANNEL_FILE) assert.ok(!src.includes('youtube'), `${f} names the channel`);
  }
  assert.equal(count, 1, 'the channel address is written exactly once');
  const s = read(CHANNEL_FILE);
  assert.match(s, /h\('a', \{ href: CHANNEL_URL, target: '_blank', rel: 'noopener noreferrer' \}, 'PNLE Reviewer on YouTube'\)/);
  assert.equal(s.split('CHANNEL_URL').length - 1, 2, 'defined once, used once');
  // No automatic request: never fetched, never an image, frame or script source.
  for (const bad of [/fetch\(\s*CHANNEL_URL/, /src:\s*CHANNEL_URL/, /new Image/, /prefetch|preconnect|dns-prefetch/]) assert.doesNotMatch(s, bad);
  assert.match(read('index.html'), /connect-src 'self'/);
  assert.match(read('index.html'), /img-src 'self'/);
});
