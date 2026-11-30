// Stage 10: a flashcard turns over like a real card. One card, two faces,
// only one exposed at a time; a 3D turn, or a short fade when motion is
// reduced; the longest cards fit a 360 px phone. The browser part runs only
// when Playwright and a browser are installed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, read } from './helpers.mjs';
import { serve } from '../tools/serve.mjs';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  chromium = null;
}

const css = read('app/css/app.css');
const cardsJs = read('app/js/ui/cards.js');

function allCards() {
  const dir = join(ROOT, 'data/flashcards');
  return readdirSync(dir).filter((f) => f.endsWith('.json')).flatMap((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')).cards);
}
const longest = (k) => allCards().reduce((a, c) => (c[k].length > a[k].length ? c : a));

test('flashcard CSS: two faces in one grid cell, 3D turn of about 0.45 s, fade of 0.15 s when motion is reduced', () => {
  assert.match(css, /\.flashcard-stage \{ perspective: \d+px;[^}]*isolation: isolate; \}/);
  assert.match(css, /\.flashcard \{ display: grid;[^}]*transform-style: preserve-3d;/);
  assert.match(css, /\.flashcard > \.card-face \{[^}]*grid-area: 1 \/ 1;[^}]*backface-visibility: hidden;/);
  assert.match(css, /\.flashcard\.flipped \{ transform: rotateY\(180deg\); \}/);
  // The turn is animated only when nobody asked for less motion.
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s*:root:not\(\[data-motion="reduce"\]\) \.flashcard \{ transition: transform 0\.45s ease; \}/);
  // Reduced motion (device or app setting): no rotate, the hidden face fades out.
  const reduced = css.match(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/)[1];
  assert.match(reduced, /\.flashcard, \.flashcard\.flipped, \.flashcard > \.face-back \{ transform: none; \}/);
  assert.match(reduced, /transition: opacity 0\.15s/);
  assert.match(reduced, /\[aria-hidden="true"\] \{ opacity: 0; visibility: hidden; \}/);
  assert.match(css, /:root\[data-motion="reduce"\] \.flashcard,[^{]*\{ transform: none; transition: none; \}/);
  assert.match(css, /:root\[data-motion="reduce"\] \.flashcard > \.card-face\[aria-hidden="true"\] \{ opacity: 0; visibility: hidden; \}/);
  // Long text wraps instead of being clipped.
  assert.match(css, /\.flashcard > \.card-face \{[^}]*min-width: 0;[^}]*overflow-wrap: anywhere;/);
  assert.doesNotMatch(css.match(/\.flashcard > \.card-face \{[^}]*\}/)[0], /overflow: hidden|max-height|height:/);
});

test('flashcard code: the hidden face is aria-hidden, inert and not focusable; the card is a button with a name', () => {
  assert.match(cardsJs, /hidden\.setAttribute\('aria-hidden', 'true'\)/);
  assert.match(cardsJs, /hidden\.setAttribute\('inert', ''\)/);
  assert.match(cardsJs, /hidden\.querySelector\('\.card-tap'\)\.setAttribute\('tabindex', '-1'\)/);
  assert.match(cardsJs, /role: 'button'/);
  assert.match(cardsJs, /`Flashcard, front: \$\{sentence\(card\.front\)\} Turn over\.`/);
  assert.match(cardsJs, /'Tap the card to turn it over'/);
  assert.match(cardsJs, /'Flip the card \(Space\)'/);
  assert.match(read('app/js/ui/rapid.js'), /flipInPlace\(main, r, source/);
});

test('service worker cache version is bumped for Stage 10', () => {
  const v = read('sw.js').match(/APP_VERSION = '([^']+)'/)[1];
  assert.equal(v, '2.4.0');
});

test('flashcards in a browser: one face at a time, turn and turn back, keys, next card on the front, reduce motion fades, longest cards fit 360 px',
  { skip: chromium ? false : 'Playwright is not installed: the flashcards were not opened in a browser', timeout: 120000 }, async () => {
    const server = await serve(0);
    const base = `http://127.0.0.1:${server.address().port}/`;
    let browser;
    try {
      browser = await chromium.launch();
    } catch (e) {
      server.close();
      test.skip(`No browser could start: ${e.message}`);
      return;
    }
    const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const exposed = () => page.$$eval('.flashcard .card-face', (els) => els.filter((e) => e.getAttribute('aria-hidden') !== 'true' && !e.inert).map((e) => e.dataset.face));
    const turned = () => page.$eval('.flashcard', (el) => getComputedStyle(el).transform);
    const settle = () => page.waitForTimeout(600);
    try {
      await page.goto(base);
      await page.waitForSelector('#nick');
      await page.fill('#nick', 'Ria');
      await page.click('button[type=submit]');
      await page.waitForSelector('.tabs');

      await page.goto(`${base}#/learn/NP1`);
      await page.click('button:has-text("Study 10 NP1 flashcards")');
      await page.waitForSelector('.face-front');
      const front = (await page.textContent('#card-front')).trim();
      const back = (await page.textContent('.card-back')).trim();
      assert.deepEqual(await exposed(), ['front'], 'only the front is exposed at the start');
      assert.equal(await page.getAttribute('.face-back .card-tap', 'tabindex'), '-1');
      assert.equal(await page.getAttribute('.face-front .card-tap', 'aria-label'), `Flashcard, front: ${/[.?!]$/.test(front) ? front : `${front}.`} Turn over.`);
      let snap = await page.locator('.flashcard').ariaSnapshot();
      assert.ok(snap.includes('Flashcard, front:') && !snap.includes('Flashcard, back:') && !snap.includes(back), 'the accessibility tree has the front only');
      assert.equal(await page.$('[data-rate]'), null, 'no rating before the back is seen');

      // Tap the card: the back replaces the front.
      await page.click('.face-front');
      await settle();
      assert.deepEqual(await exposed(), ['back']);
      assert.match(await turned(), /^matrix3d\(-1,/, 'the card is turned about the vertical axis');
      snap = await page.locator('.flashcard').ariaSnapshot();
      assert.ok(snap.includes('Flashcard, back:') && !snap.includes('Flashcard, front:') && !snap.includes('Tap the card'), 'the accessibility tree has the back only');
      assert.equal(await page.textContent('.card-live'), `Back: ${back}`, 'the back is read out');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.face), 'back', 'focus stays on the card');
      assert.ok(await page.$('[data-rate]'), 'rating buttons after the back');
      assert.match(await page.textContent('.face-back'), /Table of Specifications \(TOS\) line: /);
      assert.match(await page.textContent('.face-back'), /Philippine|WHO|Open or US source, not Philippine|Other source/);

      // Tap again: back to the front; rating still possible.
      await page.click('.face-back .card-tap');
      await settle();
      assert.deepEqual(await exposed(), ['front']);
      assert.equal(await turned(), 'none');
      assert.ok(await page.$('[data-rate]'), 'the rating buttons stay once the back was seen');

      // Enter on the focused card turns it; Space turns it back.
      await page.focus('.face-front .card-tap');
      await page.keyboard.press('Enter');
      assert.deepEqual(await exposed(), ['back']);
      await page.keyboard.press('Space');
      assert.deepEqual(await exposed(), ['front']);
      await page.keyboard.press('1');
      await page.waitForSelector('text=Card 2 of');
      assert.deepEqual(await exposed(), ['front'], 'the next card starts on the front');
      assert.equal(await page.$('[data-rate]'), null);

      // Space from the page turns it; the visible Flip button turns it too; 3 rates.
      await page.evaluate(() => document.activeElement.blur());
      await page.keyboard.press('Space');
      assert.deepEqual(await exposed(), ['back']);
      assert.equal(await page.evaluate(() => document.activeElement.dataset.rate), 'knew', 'focus on the rating after turning by key');
      await page.click('#flip');
      assert.deepEqual(await exposed(), ['front']);
      await page.keyboard.press('3');
      await page.waitForSelector('text=Card 3 of');

      // The longest front and the longest back fit a 360 px phone, unclipped.
      for (const [k, card] of [['front', longest('front')], ['back', longest('back')]]) {
        await page.evaluate(async (c) => {
          const { startCards } = await import('./app/js/ui/cards.js');
          startCards({ title: 'Long', cards: [c] });
        }, card);
        await page.waitForSelector(`#card-front:text-is(${JSON.stringify(card.front)})`);
        if (k === 'back') {
          await page.click('.face-front');
          await settle();
        }
        const m = await page.evaluate(() => {
          const faces = [...document.querySelectorAll('.flashcard .card-face')];
          const inner = document.querySelector('.flashcard');
          return {
            page: document.documentElement.scrollWidth,
            faces: faces.map((f) => ({ sw: f.scrollWidth, cw: f.clientWidth, sh: f.scrollHeight, ch: f.clientHeight, h: f.getBoundingClientRect().height })),
            inner: inner.getBoundingClientRect().height,
          };
        });
        assert.ok(m.page <= 360, `${k}: the page is ${m.page} px wide`);
        for (const f of m.faces) {
          assert.ok(f.sw <= f.cw && f.sh <= f.ch, `${k}: text is clipped (${JSON.stringify(f)})`);
          assert.ok(Math.abs(f.h - m.inner) < 1, `${k}: both faces are as tall as the card`);
        }
      }

      // Reduce motion (app setting): no rotate, the hidden face fades out.
      await page.evaluate(() => { document.documentElement.dataset.motion = 'reduce'; });
      await page.evaluate(async () => {
        const { startCards } = await import('./app/js/ui/cards.js');
        const { app } = await import('./app/js/app.js');
        startCards({ title: 'Calm', cards: await app.loader.loadCards('NP1') });
      });
      await page.waitForSelector('text=Calm');
      await page.click('.face-front');
      assert.equal(await turned(), 'none', 'no rotate when motion is reduced');
      const fade = await page.$eval('.face-back', (el) => getComputedStyle(el).transitionDuration);
      assert.match(fade, /^0\.15s/);
      await page.waitForTimeout(300);
      assert.equal(await page.$eval('.face-front', (el) => getComputedStyle(el).visibility), 'hidden');
      assert.equal(await page.$eval('.face-back', (el) => getComputedStyle(el).transform), 'none');
      await page.evaluate(() => { delete document.documentElement.dataset.motion; });

      // Reduce motion (device): the same.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.click('.face-back .card-tap');
      await page.click('.face-front');
      assert.equal(await turned(), 'none');
      assert.equal(await page.$eval('.flashcard', (el) => getComputedStyle(el).transitionDuration), '0s');

      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      server.close();
    }
  });
