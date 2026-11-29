// Browser smoke test. Runs only when Playwright and a browser are installed;
// otherwise it is skipped (and says so).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from '../tools/serve.mjs';

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  chromium = null;
}

const FOOTER = 'Not official. Not affiliated with the PRC. Original practice questions.';

test('smoke: profile, tab bar, quick quiz with rating, results, part exam leave and resume, rapid fire, offline', { skip: chromium ? false : 'Playwright is not installed: the interface was not opened in a browser', timeout: 240000 }, async () => {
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
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  const outside = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => d.accept());
  context.on('request', (r) => {
    if (!r.url().startsWith(base)) outside.push(r.url());
  });
  const footer = async () => assert.equal((await page.textContent('footer')).trim(), FOOTER);
  try {
    // An old (version 1) profile is carried over.
    await page.goto(`${base}#/about`);
    await page.evaluate(() => {
      localStorage.setItem('pnleqb:profiles', JSON.stringify([{ id: 'pold', name: 'Old', created: 1 }]));
      localStorage.setItem('pnleqb:current', JSON.stringify('pold'));
      localStorage.setItem('pnleqb:progress:pold', JSON.stringify({ v: 1, answers: { 'Q-NP1-0001': { s: 'NP1', l: 'NP1-A-I-A', n: 1, r: 0, w: 1, b: 1, d: 1, t: 1, c: 0, note: 'kept' } }, history: {}, counts: {}, sessions: [], examDate: null }));
    });
    await page.goto(`${base}#/review`);
    await page.waitForSelector('text=Due reviews');
    assert.match(await page.textContent('main'), /Review 1 now/);
    await page.evaluate(() => localStorage.clear());

    await page.goto(base);
    await page.waitForSelector('#nick');
    await footer();
    await page.fill('#nick', 'Ria');
    await page.click('button[type=submit]');
    await page.waitForSelector('text=Set your exam date to get a daily plan');
    await footer();

    // The tab bar: five tabs, each opens with the footer.
    const tabs = await page.$$eval('.tabs a', (els) => els.map((e) => e.textContent.trim()));
    assert.deepEqual(tabs.map((t) => t.replace(/^\W+/, '')), ['Today', 'Learn', 'Practice', 'Review', 'Progress']);
    for (const t of ['learn', 'practice', 'review', 'progress', 'today']) {
      await page.click(`.tabs a[data-nav=${t}]`);
      await page.waitForSelector(`.tabs a[data-nav=${t}][aria-current=page]`);
      await footer();
    }
    await page.click('#btn-help');
    await page.waitForSelector('#modal[open] >> text=Help');
    await page.keyboard.press('Escape');

    // Quick quiz: choose, rate, see the result, for all 10.
    await page.click('.tabs a[data-nav=practice]');
    await page.click('button.mode:has-text("Quick quiz")');
    await page.waitForSelector('.option');
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('a');
      await page.waitForSelector('[data-conf]');
      assert.equal(await page.$('.verdict'), null, 'no result before the rating');
      await page.click(['[data-conf=sure]', '[data-conf=unsure]', '[data-conf=guess]'][i % 3]);
      await page.waitForSelector('.verdict');
      assert.match(await page.textContent('.verdict'), /^(✓ Right|✗ Not right)/);
      await footer();
      await page.click('#next');
    }
    await page.waitForSelector('h1:has-text("Results")');
    assert.match(await page.textContent('.verdict'), /of 10 right/);
    await footer();

    // Service worker registers and takes control.
    const sw = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return !!reg.active;
    });
    assert.ok(sw, 'service worker did not register');
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);

    // Timed part exam: 72 seconds a question, leave and resume.
    await page.goto(`${base}#/practice`);
    await page.click('button.mode:has-text("Timed part exam")');
    await page.selectOption('#ex-subject', 'NP4');
    await page.selectOption('#ex-size', '25');
    await page.click('#modal button.primary:has-text("Start")');
    await page.waitForSelector('#timer');
    assert.match(await page.textContent('#timer'), /Time left (29:5\d|30:00)/);
    await page.keyboard.press('c');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('b');
    await page.click('button:has-text("Save and leave")');
    await page.waitForSelector('text=You have an unfinished');
    await page.reload();
    await page.waitForSelector('a:has-text("Resume")');
    await page.click('a:has-text("Resume")');
    await page.waitForSelector('#timer');
    assert.match(await page.textContent('main'), /Question 2 of 25 · 2 answered/);
    await page.click('button:has-text("Submit the exam")');
    await page.waitForSelector('h1:has-text("Results")');
    await page.waitForSelector('text=Score by Table of Specifications (TOS) line');

    // Rapid fire: a round starts with a countdown.
    await page.goto(`${base}#/practice`);
    await page.click('button.mode:has-text("Rapid fire")');
    await page.click('#rf-start');
    await page.waitForSelector('#rf-timer');
    assert.match(await page.textContent('#rf-timer'), /^\d+ s left$/);

    // Other screens open with the footer.
    for (const h of ['#/settings', '#/about', '#/drill/NP1', '#/mistakes', '#/flagged', '#/profiles', '#/learn/NP3']) {
      await page.goto(base + h);
      await page.waitForSelector('main h1');
      await footer();
      if (h === '#/about') await page.waitForSelector('text=Philippine sources');
    }

    // Offline: the app opens again with no network.
    await context.setOffline(true);
    await page.goto(base);
    await page.waitForSelector('text=Today’s plan');
    await page.click('.tabs a[data-nav=practice]');
    await page.click('button.mode:has-text("Quick quiz")');
    await page.waitForSelector('main h1');
    await context.setOffline(false);

    assert.deepEqual(outside, [], 'requests to other sites');
    assert.deepEqual(errors.filter((e) => !/net::ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e)), []);
  } finally {
    await browser.close();
    server.close();
  }
});
