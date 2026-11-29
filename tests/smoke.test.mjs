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

test('smoke: profile, quick quiz, results, mock exam, offline', { skip: chromium ? false : 'Playwright is not installed: the interface was not opened in a browser', timeout: 180000 }, async () => {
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
  context.on('request', (r) => {
    if (!r.url().startsWith(base)) outside.push(r.url());
  });
  const footer = async () => assert.equal((await page.textContent('footer')).trim(), FOOTER);
  try {
    await page.goto(base);
    await page.waitForSelector('#nick');
    await footer();
    await page.fill('#nick', 'Ria');
    await page.click('button[type=submit]');
    await page.waitForSelector('text=Today’s plan');
    await footer();

    // Quick quiz: answer all 10 with the keyboard.
    await page.click('text=Quick quiz: 10 mixed questions');
    await page.waitForSelector('.option');
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('a');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.verdict');
      const v = await page.textContent('.verdict');
      assert.match(v, /^(✓ Right|✗ Not right)/);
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

    // A mock exam keeps the data order and reaches results.
    await page.goto(`${base}#/subject/NP4`);
    await page.waitForSelector('text=Choose a practice');
    await page.click('button:has-text("Mock exam 1")');
    await page.waitForSelector('#timer');
    assert.match(await page.textContent('#timer'), /Time left 1:5\d:\d\d|Time left 2:00:00/);
    const firstKeys = await page.$$eval('.option', (els) => els.map((e) => e.dataset.key).join(''));
    assert.equal(firstKeys, 'ABCD');
    await page.keyboard.press('c');
    page.once('dialog', (d) => d.accept());
    await page.click('button:has-text("End")');
    await page.waitForSelector('h1:has-text("Results")');
    await page.waitForSelector('text=Score by Table of Specifications (TOS) line');

    // Other screens open with the footer.
    for (const h of ['#/progress', '#/settings', '#/about', '#/drill/NP1', '#/mistakes', '#/flagged', '#/profiles']) {
      await page.goto(base + h);
      await page.waitForSelector('main h1');
      await footer();
      if (h === '#/about') await page.waitForSelector('text=Philippine sources');
    }

    // Offline: the app opens again with no network.
    await context.setOffline(true);
    await page.goto(base);
    await page.waitForSelector('text=Today’s plan');
    await page.click('text=Quick quiz: 10 mixed questions');
    await page.waitForSelector('main h1');
    await context.setOffline(false);

    assert.deepEqual(outside, [], 'requests to other sites');
    assert.deepEqual(errors.filter((e) => !/net::ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e)), []);
  } finally {
    await browser.close();
    server.close();
  }
});
