// Stage 10b: the sources sit behind a small "Sources (n)" toggle button,
// closed by default, with one short best-origin tag beside it, after an
// answer and on the flashcard back. The browser part runs only when
// Playwright and a browser are installed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { read } from './helpers.mjs';
import { serve } from '../tools/serve.mjs';
import { bestOriginTag, sourcesBlock, sourcesToggle } from '../app/js/ui/feedback.js';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  chromium = null;
}

const S = (origin) => ({ name: `A source (${origin})`, origin });

test('best-origin tag: Philippine, then WHO, then Not Philippine (open or US), else none', () => {
  assert.equal(bestOriginTag([S('us_open'), S('who'), S('philippine')]), 'Philippine');
  assert.equal(bestOriginTag([S('other'), S('philippine')]), 'Philippine');
  assert.equal(bestOriginTag([S('us_open'), S('who')]), 'WHO');
  assert.equal(bestOriginTag([S('who'), S('other')]), 'WHO');
  assert.equal(bestOriginTag([S('us_open'), S('other')]), 'Not Philippine');
  assert.equal(bestOriginTag([S('us_open')]), 'Not Philippine');
  assert.equal(bestOriginTag([S('other')]), null);
  assert.equal(bestOriginTag([]), null);
});

test('no sources, no button', () => {
  assert.equal(sourcesToggle([]), null);
  assert.equal(sourcesToggle(undefined), null);
  assert.equal(sourcesBlock({}), null);
  assert.equal(sourcesBlock({ sources: [] }), null);
});

test('sources toggle code: a real toggle button, closed by default, with a count and words for origins', () => {
  const f = read('app/js/ui/feedback.js');
  assert.match(f, /'aria-expanded': 'false', 'aria-controls': id, 'aria-label': `Sources, \$\{list\.length\}`/);
  assert.match(f, /`Sources \(\$\{list\.length\}\)`/);
  assert.match(f, /h\('ul', \{ class: 'sources', id, hidden: true \}/);
  assert.match(f, /philippine: 'Philippine',\n  who: 'WHO',\n  us_open: 'Open or US source, not Philippine',/);
  assert.doesNotMatch(f, /Annex A/);
  assert.match(read('app/js/ui/cards.js'), /sourcesToggle\(card\.sources, \{ withPage: false \}\)/);
  // The card turns on a tap anywhere but the Sources toggle.
  assert.match(read('app/js/ui/cards.js'), /if \(e\.target\.closest\('\.src'\)\) return;/);
  const css = read('app/css/app.css');
  assert.match(css, /button\.src-toggle \{[^}]*min-height: 44px;/);
  assert.match(css, /\.sources\[hidden\] \{ display: none; \}/);
  // No animation of the list (nothing to reduce).
  assert.doesNotMatch(css, /\.sources[^{]*\{[^}]*transition/);
});

test('sources in a browser: closed by default after an answer and on the card back, opens and closes, count, no flip, resets',
  { skip: chromium ? false : 'Playwright is not installed: the sources toggle was not opened in a browser', timeout: 120000 }, async () => {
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
    const outside = [];
    page.on('pageerror', (e) => errors.push(e.message));
    context.on('request', (r) => {
      if (!r.url().startsWith(base)) outside.push(r.url());
    });
    const state = (scope) => page.evaluate((sc) => {
      const b = document.querySelector(`${sc} .src-toggle`);
      const ul = b && document.getElementById(b.getAttribute('aria-controls'));
      return b && { expanded: b.getAttribute('aria-expanded'), hidden: ul.hidden, visible: ul.offsetHeight > 0, items: ul.children.length, text: b.textContent, name: b.getAttribute('aria-label'), tag: (b.nextElementSibling || {}).textContent || null };
    }, scope);
    try {
      await page.goto(base);
      await page.waitForSelector('#nick');
      await page.fill('#nick', 'Ria');
      await page.click('button[type=submit]');
      await page.waitForSelector('.tabs');

      // After an answer.
      await page.click('.tabs a[data-nav=practice]');
      await page.click('button.mode:has-text("Quick quiz")');
      await page.waitForSelector('.option');
      await page.keyboard.press('a');
      await page.click('[data-conf=sure]');
      await page.waitForSelector('.feedback .src-toggle');
      let st = await state('.feedback');
      assert.deepEqual([st.expanded, st.hidden, st.visible], ['false', true, false], 'closed by default');
      assert.equal(st.text.replace('▾', '').trim(), `Sources (${st.items})`, 'the count matches the sources');
      assert.equal(st.name, `Sources, ${st.items}`);
      assert.match(st.tag, /^Best source: (Philippine|WHO|Not Philippine)$/);
      assert.ok(await page.isVisible('.feedback .covered, .feedback p:has-text("Topic: ")'), 'the "Covered in" or topic line stays visible');
      await page.click('.feedback .src-toggle');
      st = await state('.feedback');
      assert.deepEqual([st.expanded, st.hidden, st.visible], ['true', false, true], 'open after a tap');
      assert.match(await page.textContent('.feedback .sources li'), /Philippine|WHO|Open or US source, not Philippine|Other source/);
      // Enter and Space toggle it too.
      await page.focus('.feedback .src-toggle');
      await page.keyboard.press('Enter');
      assert.equal((await state('.feedback')).expanded, 'false');
      await page.keyboard.press('Space');
      assert.equal((await state('.feedback')).expanded, 'true');
      // The next question starts closed.
      await page.click('#next');
      await page.waitForSelector('.option');
      await page.keyboard.press('a');
      await page.click('[data-conf=sure]');
      await page.waitForSelector('.feedback .src-toggle');
      st = await state('.feedback');
      assert.deepEqual([st.expanded, st.hidden], ['false', true], 'closed again on the next question');

      // A question with no sources shows no button.
      const none = await page.evaluate(async () => {
        const { feedbackBlock } = await import('./app/js/ui/feedback.js');
        const q = { id: 'Q-NP1-9999', stem: 'x', answer: 'A', rationale: 'y', options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }], sources: [] };
        const shown = { options: [{ key: 'A', origKey: 'A', text: 'a' }, { key: 'B', origKey: 'B', text: 'b' }] };
        return feedbackBlock(q, shown, 'A', { elaborate: false }).querySelectorAll('.src-toggle, .sources').length;
      });
      assert.equal(none, 0);

      // On the flashcard back: closed, opening it does not turn the card, keyboard order card, Sources, rating.
      await page.goto(`${base}#/learn/NP1`);
      await page.click('button:has-text("Study 10 NP1 flashcards")');
      await page.waitForSelector('.face-front');
      await page.click('.face-front .card-tap');
      await page.waitForTimeout(600);
      st = await state('.face-back');
      assert.deepEqual([st.expanded, st.hidden], ['false', true], 'closed on the card back');
      const before = await page.$eval('.flashcard', (el) => el.getBoundingClientRect().height);
      await page.click('.face-back .src-toggle');
      st = await state('.face-back');
      assert.deepEqual([st.expanded, st.visible], ['true', true]);
      assert.equal(await page.getAttribute('.face-front', 'aria-hidden'), 'true', 'the card did not turn');
      assert.ok(await page.$eval('.flashcard', (el) => el.classList.contains('flipped')));
      assert.ok((await page.$eval('.flashcard', (el) => el.getBoundingClientRect().height)) > before, 'the card grows with the list');
      assert.ok(await page.isVisible('.face-back .covered'), 'the "Covered in" line stays visible');
      await page.keyboard.press('Space');
      assert.equal((await state('.face-back')).expanded, 'false', 'Space on the button closes it and does not turn the card');
      assert.ok(await page.$eval('.flashcard', (el) => el.classList.contains('flipped')));
      await page.focus('.face-back .card-tap');
      await page.keyboard.press('Tab');
      assert.ok(await page.evaluate(() => document.activeElement.classList.contains('src-toggle')), 'card, then Sources');
      const order = await page.evaluate(() => {
        const els = [...document.querySelectorAll('.face-back .card-tap, .face-back .src-toggle, [data-rate]')];
        return els.map((e) => (e.dataset.rate ? 'rate' : e.classList.contains('card-tap') ? 'card' : 'sources'));
      });
      assert.deepEqual(order.slice(0, 3), ['card', 'sources', 'rate']);
      const fits = await page.evaluate(() => document.documentElement.scrollWidth <= 360);
      assert.ok(fits, 'fits 360 px');
      // The next card starts closed.
      await page.keyboard.press('1');
      await page.waitForSelector('text=Card 2 of');
      await page.click('.face-front .card-tap');
      st = await state('.face-back');
      assert.deepEqual([st.expanded, st.hidden], ['false', true], 'closed again on the next card');

      assert.deepEqual(outside, [], 'requests to other sites');
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      server.close();
    }
  });
