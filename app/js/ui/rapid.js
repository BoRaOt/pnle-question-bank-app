// Rapid fire: 60-second rounds of quick questions, one after another, with
// a flashcard after every two questions (due cards first, then new ones),
// as in the model app. A missed question is due again tomorrow; a card is
// rated Knew it, Not sure or Missed on its own schedule. The score is shown
// at the end of the round.

import { h, clear, announce } from './dom.js';
import { app, update, go } from '../app.js';
import { drawLines, pickFrom, arrangeOptions, shuffle, dueFirst } from '../engine/select.js';
import { isQuick, rapidTimeLeft, rapidOver, RAPID_SECONDS } from '../engine/session.js';
import { recordAnswer, addTime, addSession } from '../engine/store.js';
import { rapidMix, studyQueue, rateCard, RATINGS } from '../engine/cards.js';
import { cardFace, ratingButtons, flipInPlace } from './cards.js';

const ROUND_POOL = 40;
let timerId = null;
let keyHandler = null;

async function pickRound() {
  const answers = app.progress.answers;
  const counts = drawLines(app.tos, ROUND_POOL * 2, {});
  let pool = [];
  for (const [line, k] of Object.entries(counts)) {
    const qs = (await app.loader.loadLine(line)).filter(isQuick);
    pool = pool.concat(pickFrom(qs, k, { answers }));
  }
  return dueFirst(shuffle(pool), answers, Date.now()).slice(0, ROUND_POOL);
}

export async function startRapid(btn) {
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Getting questions…';
  }
  try {
    const qs = await pickRound();
    let cards = [];
    try {
      cards = studyQueue(await app.loader.allCards(), app.progress, Date.now(), Math.ceil(ROUND_POOL / 2));
    } catch {
      cards = []; // questions only when the cards cannot be opened
    }
    const list = rapidMix(qs, cards).map((x) => (x.kind === 'q' ? { q: x.item, shown: arrangeOptions(x.item) } : { card: x.item }));
    app.rapid = { list, i: 0, startedAt: null, res: [], cards: [], chosen: null, flipped: false, seen: false };
    go('#/rapid');
  } finally {
    if (btn) btn.disabled = false;
  }
}

export function leaveRapid() {
  if (timerId) clearInterval(timerId);
  timerId = null;
  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = null;
}

export function rapidScreen(main) {
  const r = app.rapid;
  if (!r) {
    main.append(h('h1', { text: 'Rapid fire' }), h('p', {}, h('a', { href: '#/practice' }, 'Go to Practice')));
    return;
  }
  if (r.done) return summary(main);
  if (!r.startedAt) {
    main.append(h('h1', { text: 'Rapid fire' }),
      h('div', { class: 'card' },
        h('p', { text: `${RAPID_SECONDS} seconds. Answer as many short questions as you can, one after another, with a flashcard after every two. You see right or wrong at once; the reasons come at the end.` }),
        h('p', { class: 'small muted', text: 'A question you miss comes back tomorrow.' }),
        h('button', { type: 'button', class: 'primary wide', id: 'rf-start', onclick: () => { r.startedAt = Date.now(); begin(main); } }, 'Start the round')));
    main.querySelector('#rf-start').focus();
    return;
  }
  begin(main);
}

function begin(main) {
  const r = app.rapid;
  if (!timerId) {
    timerId = setInterval(() => {
      if (app.rapid !== r) return leaveRapid();
      const el = main.querySelector('#rf-timer');
      if (el) el.textContent = `${Math.ceil(rapidTimeLeft(r.startedAt, Date.now()))} s left`;
      if (rapidOver(r.startedAt, Date.now())) end(main);
    }, 250);
  }
  if (!keyHandler) {
    keyHandler = (e) => {
      const k = e.key.toLowerCase();
      const cur = app.rapid && !app.rapid.done ? app.rapid.list[app.rapid.i] : null;
      if (cur && cur.card) {
        const tag = (e.target && e.target.tagName) || '';
        if (e.defaultPrevented) return;
        if ((e.key === ' ' || e.code === 'Space') && !/^(BUTTON|A)$/.test(tag)) {
          e.preventDefault();
          flipCard(main, 'key');
        } else if (app.rapid.seen && ['1', '2', '3'].includes(e.key)) {
          e.preventDefault();
          rateRapidCard(main, RATINGS[Number(e.key) - 1][0]);
        }
        return;
      }
      if (['a', 'b', 'c', 'd'].includes(k) && app.rapid && !app.rapid.done) {
        const it = app.rapid.list[app.rapid.i];
        const o = it && it.shown.options.find((x) => x.key.toLowerCase() === k);
        if (o && app.rapid.chosen === null) pick(main, o.origKey);
      } else if ((k === 'enter' || k === 'n') && app.rapid && app.rapid.chosen !== null) {
        e.preventDefault();
        next(main);
      }
    };
    document.addEventListener('keydown', keyHandler);
  }
  render(main);
}

function render(main) {
  const r = app.rapid;
  clear(main);
  const it = r.list[r.i];
  if (!it) return end(main);
  const right = r.res.filter((x) => x.ok).length;
  if (it.card) {
    main.append(h('div', { class: 'qhead' },
      h('span', { text: `Rapid fire · ${right} right so far · flashcard` }),
      h('span', { class: 'timer', id: 'rf-timer', role: 'timer', text: `${Math.ceil(rapidTimeLeft(r.startedAt, Date.now()))} s left` })));
    main.append(h('h1', { class: 'sr-only', text: 'Flashcard' }), cardFace(it.card, { flipped: r.flipped, onFlip: (src) => flipCard(main, src) }));
    if (r.seen) main.append(ratingButtons((x) => rateRapidCard(main, x)));
    main.append(h('p', { class: 'small muted', text: 'Space or Enter turns the card over, then 1 Knew it, 2 Not sure, 3 Missed.' }));
    const f = main.querySelector(r.flipped ? '[data-rate]' : '#flip');
    if (f) f.focus();
    return;
  }
  const q = it.q;
  main.append(h('div', { class: 'qhead' },
    h('span', { text: `Rapid fire · ${right} right so far` }),
    h('span', { class: 'timer', id: 'rf-timer', role: 'timer', text: `${Math.ceil(rapidTimeLeft(r.startedAt, Date.now()))} s left` })));
  main.append(h('h1', { class: 'stem', id: 'stem', tabindex: '-1', text: q.stem }));
  const list = h('ul', { class: 'options', role: 'list', 'aria-label': 'Options' });
  for (const o of it.shown.options) {
    const btn = h('button', { type: 'button', class: 'option', 'data-key': o.key, disabled: r.chosen !== null, 'aria-pressed': String(r.chosen === o.origKey) },
      h('span', { class: 'key', 'aria-hidden': 'true', text: o.key }), h('span', { class: 'sr-only', text: `Option ${o.key}: ` }), h('span', { class: 'otext', text: o.text }));
    if (r.chosen !== null) {
      if (o.origKey === q.answer) {
        btn.classList.add('is-right');
        btn.append(h('span', { class: 'mark', text: '✓ Right answer' }));
      } else if (o.origKey === r.chosen) {
        btn.classList.add('is-wrong');
        btn.append(h('span', { class: 'mark', text: '✗ Your answer' }));
      }
    } else btn.addEventListener('click', () => pick(main, o.origKey));
    list.append(h('li', {}, btn));
  }
  main.append(list);
  if (r.chosen !== null) {
    main.append(h('p', { class: `verdict ${r.chosen === q.answer ? 'right' : 'wrong'}`, text: r.chosen === q.answer ? '✓ Right' : '✗ Not right' }),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary grow', id: 'next', onclick: () => next(main) }, 'Next')));
    main.querySelector('#next').focus();
  }
}

function pick(main, orig) {
  const r = app.rapid;
  if (r.chosen !== null || r.done) return;
  r.chosen = orig;
  const q = r.list[r.i].q;
  const ok = orig === q.answer;
  const now = Date.now();
  // No rating in rapid fire: a right answer counts as sure, a miss as a guess (due tomorrow).
  update((p) => recordAnswer(p, q, { correct: ok, conf: ok ? null : 'guess', now }));
  r.res.push({ q, ok, chosen: orig, shown: r.list[r.i].shown });
  announce(ok ? 'Right.' : 'Not right.');
  render(main);
}

function flipCard(main, source) {
  const r = app.rapid;
  if (r.done) return;
  flipInPlace(main, r, source, (x) => rateRapidCard(main, x));
}

function rateRapidCard(main, rating) {
  const r = app.rapid;
  const it = r.list[r.i];
  if (!r.seen || r.done || !it || !it.card) return;
  update((p) => rateCard(p, it.card, rating, Date.now()));
  r.cards.push({ card: it.card, rating });
  announce(RATINGS.find((x) => x[0] === rating)[1]);
  r.flipped = false;
  r.seen = false;
  next(main);
}

function next(main) {
  const r = app.rapid;
  r.chosen = null;
  r.i += 1;
  if (rapidOver(r.startedAt, Date.now()) || r.i >= r.list.length) return end(main);
  render(main);
}

function end(main) {
  const r = app.rapid;
  if (!r || r.done) return;
  r.done = true;
  leaveRapid();
  const right = r.res.filter((x) => x.ok).length;
  update((p) => addSession(addTime(p, RAPID_SECONDS * 1000), { t: Date.now(), mode: 'Rapid fire', right, total: r.res.length }));
  summary(main);
}

function summary(main) {
  const r = app.rapid;
  clear(main);
  const right = r.res.filter((x) => x.ok).length;
  main.append(h('h1', { text: 'Rapid fire: time!' }),
    h('div', { class: 'card' }, h('p', { class: 'big-num', text: `${right} / ${r.res.length}` }),
      h('p', { text: `Questions answered right in ${RAPID_SECONDS} seconds.` }),
      r.cards && r.cards.length ? h('p', { text: `Flashcards: ${r.cards.length} (${r.cards.filter((x) => x.rating === 'knew').length} Knew it).` }) : null,
      h('p', { class: 'small muted', text: 'Missed questions are due again tomorrow.' })));
  const missed = r.res.filter((x) => !x.ok);
  if (missed.length) {
    main.append(h('h2', { text: 'Missed' }), h('ul', { class: 'list' }, missed.map((x) => {
      const ans = x.shown.options.find((o) => o.origKey === x.q.answer);
      return h('li', {}, h('p', { text: x.q.stem }), h('p', { class: 'small' }, h('strong', { text: `Answer: ${ans.text}. ` }), x.q.rationale || ''));
    })));
  }
  const again = h('button', { type: 'button', class: 'primary', onclick: () => startRapid(again) }, 'Another round');
  main.append(h('div', { class: 'actions' }, again, h('a', { class: 'btn', href: '#/practice' }, 'Back to Practice')));
}
