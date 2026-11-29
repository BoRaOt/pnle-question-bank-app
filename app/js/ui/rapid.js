// Rapid fire: 60-second rounds of quick questions, one after another.
// A miss is due again tomorrow. The score is shown at the end of the round.
//
// FLASHCARDS PLUG-IN POINT: the PNLE has no flashcards yet. When a card
// set exists, cards can be mixed in here between questions (for example one
// card after every second question), recorded on their own schedule.

import { h, clear, announce } from './dom.js';
import { app, update, go } from '../app.js';
import { drawLines, pickFrom, arrangeOptions, shuffle, dueFirst } from '../engine/select.js';
import { isQuick, rapidTimeLeft, rapidOver, RAPID_SECONDS } from '../engine/session.js';
import { recordAnswer, addTime, addSession } from '../engine/store.js';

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
    app.rapid = { list: qs.map((q) => ({ q, shown: arrangeOptions(q) })), i: 0, startedAt: null, res: [], chosen: null };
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
        h('p', { text: `${RAPID_SECONDS} seconds. Answer as many short questions as you can, one after another. You see right or wrong at once; the reasons come at the end.` }),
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
  const q = it.q;
  const right = r.res.filter((x) => x.ok).length;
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
