// The practice question screen and its result screen.
// Flow: choose an answer, then rate it (Sure / Unsure / Guess), then see the
// result and the reasons. With the rating switched off in Settings, a
// "Check answer" button shows the result.
// Timed exams have their own screen (exam.js).

import { h, clear, announce, plural } from './dom.js';
import { app, update, go } from '../app.js';
import { arrangeOptions } from '../engine/select.js';
import { recordAnswer, setFlag, addSession, addTime, markDone, toggleBookmark } from '../engine/store.js';
import { noteMiss } from '../engine/review.js';
import { summarize, formatClock } from '../engine/session.js';
import { feedbackBlock, pictureBlock } from './feedback.js';

let keyHandler = null;

const CONF = [['sure', 'Sure', 's'], ['unsure', 'Unsure', 'u'], ['guess', 'Guess', 'g']];

// mode: quick | drill | mix | smart | review | plan | build | flagged | bookmarks | calculation | diagnostic | weak
export function startSession({ mode, title, questions, keepOrder = false, taskKey = null }) {
  if (!questions.length) {
    announce('There are no questions for this choice.');
    return false;
  }
  app.session = {
    mode,
    title,
    taskKey,
    i: 0,
    started: Date.now(),
    items: questions.map((q) => ({
      q,
      shown: arrangeOptions(q, { allowShuffle: !keepOrder }),
      chosen: null,
      selected: null,
      conf: null,
      revealed: false,
      correct: false,
      ms: 0,
      boostLine: null,
      flagged: !!(app.progress.answers[q.id] && app.progress.answers[q.id].f),
    })),
  };
  go('#/quiz');
  return true;
}

export function leaveQuiz() {
  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = null;
  const s = app.session;
  if (s) stopClock(s.items[s.i]);
}

function startClock(it) {
  if (!it.revealed && it.openedAt == null) it.openedAt = performance.now();
}
function stopClock(it) {
  if (it && it.openedAt != null) {
    it.ms += performance.now() - it.openedAt;
    it.openedAt = null;
  }
}

export function quizScreen(main) {
  const s = app.session;
  if (!s) {
    main.append(h('h1', { text: 'No practice open' }), h('p', {}, h('a', { href: '#/practice' }, 'Go to Practice')));
    return;
  }
  if (!keyHandler) {
    keyHandler = (e) => onKey(e, main);
    document.addEventListener('keydown', keyHandler);
  }
  render(main);
}

function render(main) {
  const s = app.session;
  clear(main);
  const it = s.items[s.i];
  const q = it.q;
  startClock(it);
  const rating = app.settings.confidence;

  main.append(h('div', { class: 'qhead' },
    h('span', { text: s.title }),
    h('span', { text: `Question ${s.i + 1} of ${s.items.length}` })));
  const pb = h('span');
  pb.style.width = `${(100 * s.i) / s.items.length}%`;
  main.append(h('div', { class: 'progressbar', 'aria-hidden': 'true' }, pb));
  main.append(h('p', { class: 'small muted', text: `${q.subject} · ${app.tos.name(q.tos_line)}` }));

  main.append(h('h1', { class: 'stem', id: 'stem', tabindex: '-1', text: q.stem }));
  const pic = pictureBlock(q);
  if (pic) main.append(pic);

  const list = h('ul', { class: 'options', role: 'list', 'aria-label': 'Options' });
  it.shown.options.forEach((o) => {
    const isPicked = (it.revealed ? it.chosen : it.selected) === o.origKey;
    const btn = h('button', { type: 'button', class: 'option', 'aria-pressed': String(isPicked), 'data-key': o.key, disabled: it.revealed },
      h('span', { class: 'key', 'aria-hidden': 'true', text: o.key }), h('span', { class: 'sr-only', text: `Option ${o.key}: ` }), h('span', { class: 'otext', text: o.text }));
    if (it.revealed) {
      if (o.origKey === q.answer) {
        btn.classList.add('is-right');
        btn.append(h('span', { class: 'mark', text: '✓ Right answer' }));
      } else if (o.origKey === it.chosen) {
        btn.classList.add('is-wrong');
        btn.append(h('span', { class: 'mark', text: '✗ Your answer' }));
      }
    } else {
      btn.addEventListener('click', () => select(main, o.origKey));
    }
    list.append(h('li', {}, btn));
  });
  main.append(list);

  const flagBtn = h('button', { type: 'button', class: 'ghost', 'aria-pressed': String(it.flagged), onclick: () => toggleFlag(main) }, it.flagged ? '⚑ Flagged' : '⚐ Flag');
  const actions = h('div', { class: 'actions' });
  if (!it.revealed) {
    if (rating && it.selected) {
      main.append(h('div', { class: 'conf', role: 'group', 'aria-labelledby': 'conf-q' },
        h('p', { id: 'conf-q' }, h('strong', { text: 'How sure are you?' }), h('span', { class: 'small muted', text: ' Rate before you see the answer.' })),
        h('div', { class: 'row' }, CONF.map(([c, label, k], i) => h('button', { type: 'button', class: i === 0 ? 'primary' : '', 'data-conf': c, onclick: () => check(main, c) }, `${label} (${k.toUpperCase()})`)))));
    } else if (!rating) {
      actions.append(h('button', { type: 'button', class: 'primary grow', id: 'check', disabled: !it.selected, onclick: () => check(main, null) }, 'Check answer'));
    } else {
      main.append(h('p', { class: 'small muted', text: 'Choose an answer, then rate how sure you are.' }));
    }
    actions.append(flagBtn, h('button', { type: 'button', class: 'ghost', onclick: () => finish() }, 'End'));
    main.append(actions);
  } else {
    main.append(feedbackBlock(q, it.shown, it.chosen, { conf: it.conf, boostLine: it.boostLine }));
    const last = s.i === s.items.length - 1;
    const marked = (app.progress.bookmarks || []).includes(q.id);
    const bm = h('button', { type: 'button', class: 'ghost', 'aria-pressed': String(marked), onclick: () => { update((p) => toggleBookmark(p, q.id)); announce(marked ? 'Bookmark removed.' : 'Bookmarked.'); render(main); } }, marked ? '★ Bookmarked' : '☆ Bookmark');
    actions.append(
      h('button', { type: 'button', class: 'primary grow', id: 'next', onclick: () => next(main) }, last ? 'See results' : 'Next question'),
      bm, flagBtn,
      last ? '' : h('button', { type: 'button', class: 'ghost', onclick: () => finish() }, 'End'));
    main.append(actions);
  }
  main.append(h('p', { class: 'small muted', text: rating
    ? 'Keys: A to D to choose, then S, U or G to rate. Enter or N for next, F to flag.'
    : 'Keys: A to D to choose, Enter to check or go on, N for next, F to flag.' }));
}

function select(main, orig) {
  const s = app.session;
  const it = s.items[s.i];
  if (it.revealed) return;
  it.selected = orig;
  render(main);
  const first = main.querySelector('[data-conf]') || main.querySelector('.option[aria-pressed="true"]');
  if (first) first.focus();
}

async function check(main, conf) {
  const s = app.session;
  const it = s.items[s.i];
  if (!it.selected || it.revealed) return;
  stopClock(it);
  it.chosen = it.selected;
  it.conf = conf;
  it.correct = it.chosen === it.q.answer;
  it.revealed = true;
  const now = Date.now();
  update((p) => addTime(recordAnswer(p, it.q, { correct: it.correct, ms: it.ms, conf, now }), it.ms, now));
  if (!it.correct && conf === 'sure') it.flagged = true;
  if (!it.correct) {
    try {
      const pool = await app.loader.loadLine(it.q.tos_line);
      let boosted = [];
      update((p) => {
        const r = noteMiss(p, it.q, pool, now);
        boosted = r.boosted;
        return r.progress;
      });
      if (boosted.length) it.boostLine = app.tos.name(it.q.tos_line);
    } catch {
      // the boost is skipped when the line cannot be opened
    }
  }
  if (app.session !== s) return;
  render(main);
  announce(it.correct ? 'Right.' : 'Not right.');
  const v = main.querySelector('.verdict');
  if (v) {
    v.tabIndex = -1;
    v.focus();
  }
}

function next(main) {
  const s = app.session;
  if (s.i >= s.items.length - 1) return finish();
  s.i += 1;
  render(main);
  main.querySelector('#stem').focus();
}

function toggleFlag(main) {
  const s = app.session;
  const it = s.items[s.i];
  it.flagged = !it.flagged;
  update((p) => setFlag(p, it.q, it.flagged));
  announce(it.flagged ? 'Flagged for review.' : 'Flag removed.');
  render(main);
  const b = [...main.querySelectorAll('button')].find((x) => /Flag/.test(x.textContent));
  if (b) b.focus();
}

export function finish() {
  const s = app.session;
  if (!s) return;
  stopClock(s.items[s.i]);
  const done = s.items.filter((x) => x.revealed);
  const sum = summarize(done.length ? done : []);
  if (done.length) {
    update((p) => {
      let out = addSession(p, { t: Date.now(), mode: s.title, right: sum.right, total: sum.total });
      if (s.taskKey) out = markDone(out, s.taskKey);
      return out;
    });
  }
  app.lastResult = { session: s, items: done, sum };
  leaveQuiz();
  app.session = null;
  go('#/result');
}

function onKey(e, main) {
  const s = app.session;
  if (!s || e.altKey || e.ctrlKey || e.metaKey) return;
  if (document.getElementById('modal') && document.getElementById('modal').open) return;
  const tag = (e.target && e.target.tagName) || '';
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
  const it = s.items[s.i];
  const k = e.key.toLowerCase();
  const rating = app.settings.confidence;
  if (['a', 'b', 'c', 'd'].includes(k) && !it.revealed) {
    const o = it.shown.options.find((x) => x.key.toLowerCase() === k);
    if (o) {
      e.preventDefault();
      select(main, o.origKey);
    }
  } else if (rating && !it.revealed && it.selected && ['s', 'u', 'g'].includes(k)) {
    e.preventDefault();
    check(main, CONF.find((c) => c[2] === k)[0]);
  } else if (k === 'enter') {
    if (/^(BUTTON|A|SUMMARY)$/.test(tag) && !e.target.classList.contains('option')) return;
    e.preventDefault();
    if (!it.revealed) {
      if (!rating) check(main, null);
    } else next(main);
  } else if (k === 'n') {
    if (it.revealed) next(main);
  } else if (k === 'f') {
    toggleFlag(main);
  }
}

export function resultScreen(main) {
  const r = app.lastResult;
  if (!r) {
    main.append(h('h1', { text: 'No results yet' }), h('p', {}, h('a', { href: '#/today' }, 'Go to Today')));
    return;
  }
  const { session: s, items, sum } = r;
  main.append(h('h1', { text: `Results: ${s.title}` }));
  if (!items.length) {
    main.append(h('p', { text: 'No question was answered.' }), h('div', { class: 'actions' }, h('a', { class: 'btn primary', href: '#/today' }, 'Back to Today')));
    return;
  }
  main.append(h('div', { class: 'card' },
    h('p', { class: 'big-num', text: `${sum.right} / ${sum.total}` }),
    h('p', { class: 'verdict right', text: `${sum.right} of ${sum.total} right (${sum.percent}%)` }),
    h('p', { class: 'muted', text: 'Practice score, not a prediction of your exam result.' }),
    sum.avgSeconds ? h('p', { class: 'small', text: `Average time per question: ${formatClock(sum.avgSeconds)} (the exam pace is 1:12).` }) : null,
    (() => {
      const unsure = items.filter((x) => x.correct && (x.conf === 'unsure' || x.conf === 'guess')).length;
      return unsure ? h('p', { class: 'small', text: `${plural(unsure, 'right answer')} marked Unsure or Guess: they come back soon.` }) : null;
    })()));

  const missed = items.filter((x) => !x.correct);
  if (missed.length) {
    main.append(h('h2', { text: 'Missed: back in 1 day, then 3, 7 and 14' }));
    main.append(h('ul', { class: 'list' }, missed.map((x) => h('li', { text: `${x.q.stem.slice(0, 120)}${x.q.stem.length > 120 ? '…' : ''}` }))));
  }

  main.append(h('h2', { text: 'Score by Table of Specifications (TOS) line' }), h('div', { class: 'tbl-wrap' }, h('table', {},
    h('caption', { class: 'sr-only', text: 'Score by TOS line' }),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'TOS line' }), h('th', { scope: 'col', class: 'num', text: 'Right' }))),
    h('tbody', {}, sum.byLine.map((l) => h('tr', {}, h('td', { text: app.tos.name(l.line) }), h('td', { class: 'num', text: `${l.right} of ${l.total}` })))))));

  const flagged = items.filter((x) => x.flagged);
  main.append(h('h2', { text: 'Flagged for review' }));
  main.append(flagged.length ? h('ul', {}, flagged.map((x) => h('li', { text: x.q.stem.slice(0, 140) }))) : h('p', { class: 'muted', text: 'None flagged in this practice.' }));

  main.append(h('h2', { text: 'Each question' }));
  const list = h('ol', { class: 'list-plain' });
  items.forEach((it, n) => {
    const mark = it.correct ? '✓ Right' : '✗ Not right';
    const d = h('details', {}, h('summary', {}, `${n + 1}. ${mark} · ${formatClock(Math.round(it.ms / 1000))} · ${it.q.stem.slice(0, 80)}${it.q.stem.length > 80 ? '…' : ''}`));
    let filled = false;
    d.addEventListener('toggle', () => {
      if (d.open && !filled) {
        filled = true;
        d.append(h('p', { class: 'stem', text: it.q.stem }), feedbackBlock(it.q, it.shown, it.chosen, { conf: it.conf, elaborate: false }));
      }
    });
    list.append(h('li', {}, d));
  });
  main.append(list);
  main.append(h('div', { class: 'actions' },
    h('a', { class: 'btn primary', href: '#/today' }, 'Back to Today'),
    h('a', { class: 'btn', href: '#/practice' }, 'Practice'),
    h('a', { class: 'btn', href: '#/review' }, 'Review')));
}
