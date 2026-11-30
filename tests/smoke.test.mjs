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

test('smoke: profile, tab bar, quick quiz with rating, results, part exam leave and resume, diagram, flashcards, Day 1 mock leave and resume, rapid fire, offline', { skip: chromium ? false : 'Playwright is not installed: the interface was not opened in a browser', timeout: 240000 }, async () => {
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
      if (i === 0) {
        // Sources sit behind a small toggle: hidden, opened, a source name, closed.
        assert.equal(await page.isVisible('.feedback .sources'), false, 'the sources list is hidden at first');
        await page.click('.feedback .src-toggle');
        assert.equal(await page.getAttribute('.feedback .src-toggle', 'aria-expanded'), 'true');
        assert.ok((await page.textContent('.feedback .sources li')).trim().length > 3, 'a source name shows');
        assert.ok(await page.isVisible('.feedback .sources li'));
        await page.click('.feedback .src-toggle');
        assert.equal(await page.isVisible('.feedback .sources'), false, 'closed again');
      }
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
    // A flashcard comes after two questions and turns over the same way.
    for (let i = 0; i < 4 && !(await page.$('.flashcard')); i++) {
      await page.waitForSelector('.option, .flashcard');
      if (await page.$('.flashcard')) break;
      await page.keyboard.press('a');
      await page.waitForSelector('#next');
      await page.keyboard.press('Enter');
    }
    await page.waitForSelector('.flashcard');
    await page.click('.face-front .card-tap');
    await page.waitForTimeout(600);
    assert.ok(await page.isVisible('.card-back'));
    assert.equal(await page.getAttribute('.face-front', 'aria-hidden'), 'true');
    await page.keyboard.press('2');
    await page.waitForSelector('.option');

    // Stage 7. A question with a diagram, on a phone-sized screen: the
    // picture is under the stem, fits the width, has its alt text, and hides.
    const idx = await page.evaluate(async () => (await fetch('data/questions/index.json')).json());
    const picFile = idx.diagrams.files[0];
    const picId = picFile.split('/').pop().replace('.svg', '');
    await page.evaluate(([id, file]) => {
      const cur = JSON.parse(localStorage.getItem('pnleqb:current'));
      const key = `pnleqb:progress:${cur}`;
      const p = JSON.parse(localStorage.getItem(key));
      const [, s, l] = file.split('/');
      p.bookmarks = [id];
      p.answers[id] = { s, l, n: 0, r: 0, w: 0, st: -1, d: null, h: [] };
      localStorage.setItem(key, JSON.stringify(p));
    }, [picId, picFile]);
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`${base}#/review`);
    await page.click('button:has-text("Quiz my bookmarks")');
    await page.waitForSelector('figure.qpic img');
    await page.waitForFunction(() => document.querySelector('figure.qpic img').naturalWidth > 0);
    const pic = await page.evaluate(() => {
      const img = document.querySelector('figure.qpic img');
      const stem = document.querySelector('#stem');
      const r = img.getBoundingClientRect();
      return { w: r.width, right: r.right, vw: document.documentElement.clientWidth, below: !!(stem.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING), alt: img.alt, cap: document.querySelector('figure.qpic figcaption').textContent, scroll: document.documentElement.scrollWidth };
    });
    assert.ok(pic.below, 'the picture is under the stem');
    assert.ok(pic.right <= pic.vw + 1 && pic.w > 200, `the picture fits the phone width (${pic.w} of ${pic.vw})`);
    assert.ok(pic.scroll <= pic.vw + 1, 'no sideways scrolling');
    assert.ok(pic.alt.length > 10);
    assert.equal(pic.cap, pic.alt, 'the alt text is written out');
    await page.click('button:has-text("Hide picture")');
    assert.equal(await page.$eval('figure.qpic', (f) => f.hidden), true);
    await page.click('button:has-text("Show picture")');
    assert.equal(await page.$eval('figure.qpic', (f) => f.hidden), false);
    // The "Covered in" line under the explanation.
    await page.keyboard.press('a');
    await page.click('[data-conf=sure]');
    await page.waitForSelector('.verdict');
    await page.waitForSelector('.feedback .covered');
    assert.match(await page.textContent('.feedback .covered'), /^Covered in: playlist NP\d .+, video NP\d-\w+, .+/);
    await page.setViewportSize({ width: 1280, height: 720 });

    // Flashcards turn over: tap the card, the back replaces the front; rate; the next card shows its front.
    await page.goto(`${base}#/learn/NP1`);
    await page.click('button:has-text("Study 10 NP1 flashcards")');
    await page.waitForSelector('#card-front');
    const shownFace = () => page.$$eval('.flashcard .card-face', (els) => els.filter((e) => e.getAttribute('aria-hidden') !== 'true').map((e) => e.dataset.face));
    assert.deepEqual(await shownFace(), ['front'], 'the back is hidden before the turn');
    assert.equal(await page.$('[data-rate]'), null);
    await page.click('.face-front .card-tap');
    await page.waitForSelector('.face-front[aria-hidden=true]', { state: 'attached' });
    await page.waitForTimeout(600);
    assert.deepEqual(await shownFace(), ['back']);
    assert.ok(await page.isVisible('.card-back'), 'the back text is visible');
    assert.equal(await page.getAttribute('.face-front', 'aria-hidden'), 'true', 'the front is hidden');
    assert.ok(await page.$eval('.face-front', (el) => el.inert), 'the front cannot be reached');
    assert.match(await page.textContent('.face-back'), /Table of Specifications \(TOS\) line: /);
    assert.match(await page.textContent('.face-back'), /Philippine|WHO|Open or US source, not Philippine|Other source/);
    assert.equal(await page.isVisible('.face-back .sources'), false, 'card sources closed');
    assert.equal(await page.getAttribute('.card-live', 'aria-live'), 'polite');
    await page.keyboard.press('1');
    await page.waitForSelector('text=Card 2 of');
    assert.deepEqual(await shownFace(), ['front'], 'the next card shows its front');
    await page.click('#flip');
    await page.click('[data-rate=missed]');
    await page.waitForSelector('text=Card 3 of');
    await footer();
    const cards = await page.evaluate(() => {
      const cur = JSON.parse(localStorage.getItem('pnleqb:current'));
      return Object.keys(JSON.parse(localStorage.getItem(`pnleqb:progress:${cur}`)).cards || {}).length;
    });
    assert.equal(cards, 3, 'three cards rated and saved (one in Rapid fire, two in Learn)');

    // Stage 9. Diagnostic for NP3: a full set of 100 in the data, so it starts with 100 questions.
    await page.goto(`${base}#/practice`);
    await page.click('button.mode:has-text("Diagnostic")');
    await page.click('#modal button.wide:has-text("NP3:")');
    await page.waitForSelector('text=Question 1 of 100', { timeout: 60000 });

    // Full mock, Day 1: start, answer, leave, reload, resume.
    await page.goto(`${base}#/practice`);
    await page.click('button.mode:has-text("Full mock")');
    await page.waitForSelector('#modal[open] >> text=This follows the two-day pattern of the PRC programs we found.');
    assert.match(await page.textContent('#modal'), /Day 1: NP1, NP2, NP3 \(6 hours of testing with breaks\)/);
    await page.click('#mock-start');
    await page.waitForSelector('#timer', { timeout: 60000 });
    assert.match(await page.textContent('.qhead'), /NP1 \(part 1 of 5\)/);
    assert.match(await page.textContent('#timer'), /Time left (1:59:5\d|2:00:00)/);
    await page.keyboard.press('b');
    await page.click('button:has-text("Save and leave")');
    await page.waitForSelector('text=You have an unfinished full mock');
    await page.reload();
    await page.waitForSelector('a:has-text("Resume")');
    await page.click('a:has-text("Resume")');
    await page.waitForSelector('#timer');
    assert.match(await page.textContent('main'), /Question 1 of 100 · 1 answered/);
    await page.click('button:has-text("Save and leave")');
    await page.waitForSelector('text=You have an unfinished full mock');
    await page.click('button:has-text("Discard")');

    // Other screens open with the footer.
    for (const h of ['#/settings', '#/about', '#/drill/NP1', '#/mistakes', '#/flagged', '#/profiles', '#/learn/NP3']) {
      await page.goto(base + h);
      await page.waitForSelector('main h1');
      await footer();
      if (h === '#/about') {
        await page.waitForSelector('text=Philippine sources');
        const link = await page.$('a:has-text("PNLE Reviewer on YouTube")');
        assert.ok(link, 'the channel link is on About');
        assert.equal(await link.getAttribute('target'), '_blank');
        assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
        assert.match(await page.textContent('main'), /Videos are released over time\. If you cannot find a video yet, it is not out yet\./);
        const pub = await page.evaluate(async () => (await fetch('PUBLISHED-FROM.json')).json());
        assert.ok((await page.textContent('main')).includes(`This version has ${pub.questions.toLocaleString('en-US')} questions, published on ${pub.date}.`));
        assert.ok((await page.textContent('main')).includes(`NP3 ${pub.per_subject.NP3.toLocaleString('en-US')}`));
      }
    }

    // Offline: the app opens again with no network.
    await context.setOffline(true);
    await page.goto(base);
    await page.waitForSelector('text=Today’s plan');
    await page.click('.tabs a[data-nav=practice]');
    await page.click('button.mode:has-text("Quick quiz")');
    await page.waitForSelector('main h1');
    // Offline, the flashcards and a diagram still open (kept by the service worker).
    await page.goto(`${base}#/learn/NP1`);
    await page.click('button:has-text("Study 10 NP1 flashcards")');
    await page.waitForSelector('#card-front');
    const offlinePic = await page.evaluate(async (f) => (await fetch(f)).ok, picFile);
    assert.ok(offlinePic, 'the diagram is in the offline cache');
    await context.setOffline(false);

    assert.deepEqual(outside, [], 'requests to other sites');
    assert.deepEqual(errors.filter((e) => !/net::ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e)), []);
  } finally {
    await browser.close();
    server.close();
  }
});
