// The question screen and the result screen.

import { h, clear, announce } from './dom.js';
import { app, update, go } from '../app.js';
import { arrangeOptions } from '../engine/select.js';
import { recordAnswer, setFlag, addSession } from '../engine/store.js';
import { timeLimit, pacing, formatClock, summarize } from '../engine/session.js';
import { feedbackBlock, pictureBlock } from './feedback.js';

let timerId = null;
let keyHandler = null;

// mode: quick | subject | drill | full | diagnostic | mock1..3 | calculation | review | plan | flagged
export function startSession({ mode, title, questions, timed = false, instant = true, keepOrder = false }) {
  if (!questions.length) {
    announce('There are no questions for this choice.');
    return false;
  }
  const rng = Math.random;
  app.session = {
    mode,
    title,
    timed,
    instant,
    limit: timed ? timeLimit(questions.length) : 0,
    checkpoints: timed ? pacing(questions.length) : [],
    told: new Set(),
    elapsed: 0,
    paused: false,
    i: 0,
    started: Date.now(),
    items: questions.map((q) => ({
      q,
      shown: arrangeOptions(q, { allowShuffle: !keepOrder, rng }),
      chosen: null,
      selected: null,
      revealed: false,
      correct: false,
      ms: 0,
      flagged: !!(app.progress.answers[q.id] && app.progress.answers[q.id].f),
    })),
  };
  go('#/quiz');
  return true;
}

export function leaveQuiz() {
  if (timerId) clearInterval(timerId);
  timerId = null;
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
    main.append(h('h1', { text: 'No practice open' }), h('p', {}, h('a', { href: '#/' }, 'Go to Home')));
    return;
  }
  if (s.timed && !timerId) {
    timerId = setInterval(() => tick(main), 1000);
  }
  if (!keyHandler) {
    keyHandler = (e) => onKey(e, main);
    document.addEventListener('keydown', keyHandler);
  }
  render(main);
}

function tick(main) {
  const s = app.session;
  if (!s || s.paused) return;
  s.elapsed += 1;
  const el = main.querySelector('#timer');
  if (el) el.textContent = timerText(s);
  for (const cp of s.checkpoints) {
    if (s.elapsed >= cp.at && !s.told.has(cp.frac)) {
      s.told.add(cp.frac);
      showPace(main, `${Math.round(cp.frac * 100)}% of the time is used. You should be at question ${cp.question}. You are at question ${s.i + 1}.`);
    }
  }
  if (s.elapsed === s.limit) {
    showPace(main, 'Time is up. In the licensure examination you would stop here. You can finish now or keep practising.');
  }
}

function timerText(s) {
  if (s.elapsed > s.limit) return `Over time by ${formatClock(s.elapsed - s.limit)}`;
  return `Time left ${formatClock(s.limit - s.elapsed)}`;
}

function showPace(main, text) {
  const el = main.querySelector('#pace');
  if (el) {
    el.hidden = false;
    el.textContent = text;
  }
  app.session.lastPace = text;
  announce(text);
}

function render(main) {
  const s = app.session;
  clear(main);
  if (s.paused) {
    main.append(
      h('h1', { text: 'Paused' }),
      h('p', { text: 'The timer has stopped. The question is hidden while you rest.' }),
      h('p', { class: 'timer', text: timerText(s) }),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', onclick: () => { s.paused = false; render(main); } }, 'Resume')),
    );
    main.querySelector('button').focus();
    return;
  }
  const it = s.items[s.i];
  const q = it.q;
  startClock(it);

  const head = h('div', { class: 'qhead' },
    h('span', { text: `${s.title}` }),
    h('span', { text: `Question ${s.i + 1} of ${s.items.length}` }));
  if (s.timed) {
    head.append(h('span', { class: 'timer', id: 'timer', text: timerText(s) }),
      h('button', { type: 'button', onclick: () => { stopClock(it); s.paused = true; render(main); } }, 'Pause'));
  }
  main.append(head);
  const pace = h('p', { id: 'pace', class: 'notice', hidden: !s.lastPace, text: s.lastPace || '' });
  main.append(pace);

  const heading = h('h1', { class: 'stem', id: 'stem', tabindex: '-1', text: q.stem });
  const pic = pictureBlock(q);
  if (pic) main.append(pic);
  main.append(heading);

  const showResult = s.instant && it.revealed;
  const list = h('ul', { class: 'options', role: 'list', 'aria-label': 'Options' });
  it.shown.options.forEach((o) => {
    const isPicked = (showResult ? it.chosen : it.selected) === o.origKey;
    const btn = h('button', {
      type: 'button',
      class: 'option',
      'aria-pressed': String(isPicked),
      'data-key': o.key,
      disabled: showResult,
    }, h('span', { class: 'key', 'aria-hidden': 'true', text: o.key }), h('span', { class: 'sr-only', text: `Option ${o.key}: ` }), h('span', { class: 'otext', text: o.text }));
    if (showResult) {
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

  const actions = h('div', { class: 'actions' });
  const flagBtn = h('button', { type: 'button', 'aria-pressed': String(it.flagged), onclick: () => toggleFlag(main) },
    it.flagged ? '⚑ Flagged' : '⚐ Flag');

  if (s.instant && !it.revealed) {
    const none = !it.selected;
    if (app.settings.confidence) {
      actions.append(
        h('p', { class: 'small muted', id: 'sure-q', text: 'How sure are you?' }),
        h('div', { class: 'row', role: 'group', 'aria-labelledby': 'sure-q' },
          h('button', { type: 'button', class: 'primary', disabled: none, onclick: () => check(main, true) }, 'Sure: check'),
          h('button', { type: 'button', class: 'primary', disabled: none, onclick: () => check(main, false) }, 'Not sure: check')),
      );
    } else {
      actions.append(h('button', { type: 'button', class: 'primary grow', id: 'check', disabled: none, onclick: () => check(main) }, 'Check answer'));
    }
    actions.append(flagBtn, h('button', { type: 'button', onclick: () => finish() }, 'End'));
    main.append(actions);
  } else if (s.instant) {
    main.append(feedbackBlock(q, it.shown, it.chosen));
    const last = s.i === s.items.length - 1;
    actions.append(
      h('button', { type: 'button', class: 'primary grow', id: 'next', onclick: () => next(main) }, last ? 'See results' : 'Next question'),
      flagBtn,
      last ? '' : h('button', { type: 'button', onclick: () => finish() }, 'End'));
    main.append(actions);
  } else {
    // Exam style: answers are shown at the end.
    const last = s.i === s.items.length - 1;
    actions.append(
      h('button', { type: 'button', disabled: s.i === 0, onclick: () => move(main, -1) }, 'Previous'),
      h('button', { type: 'button', class: 'primary grow', id: 'next', onclick: () => (last ? confirmFinish(main) : move(main, 1)) }, last ? 'Finish' : 'Next'),
      flagBtn,
      h('button', { type: 'button', onclick: () => confirmFinish(main) }, 'End'));
    const answered = s.items.filter((x) => x.selected).length;
    main.append(actions, h('p', { class: 'small muted', text: `${answered} of ${s.items.length} answered. Answers and reasons are shown at the end.` }));
  }
  main.append(h('p', { class: 'small muted', text: 'Keys: A to D to choose, Enter to check or go on, N for next, F to flag.' }));
}

function select(main, orig) {
  const s = app.session;
  const it = s.items[s.i];
  if (s.instant && it.revealed) return;
  it.selected = orig;
  if (!s.instant) it.chosen = orig;
  render(main);
  const btn = main.querySelector(`.option[aria-pressed="true"]`);
  if (btn) btn.focus();
}

function check(main, sure) {
  const s = app.session;
  const it = s.items[s.i];
  if (!it.selected || it.revealed) return;
  stopClock(it);
  it.chosen = it.selected;
  it.correct = it.chosen === it.q.answer;
  it.revealed = true;
  update((p) => recordAnswer(p, it.q, { correct: it.correct, ms: it.ms, sure: app.settings.confidence ? sure : undefined }));
  if (!it.correct && sure === true) it.flagged = true;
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

function move(main, d) {
  const s = app.session;
  stopClock(s.items[s.i]);
  s.i = Math.max(0, Math.min(s.items.length - 1, s.i + d));
  render(main);
  main.querySelector('#stem').focus();
}

function toggleFlag(main) {
  const s = app.session;
  const it = s.items[s.i];
  it.flagged = !it.flagged;
  update((p) => setFlag(p, it.q, it.flagged));
  announce(it.flagged ? 'Flagged for review.' : 'Flag removed.');
  const had = document.activeElement && document.activeElement.textContent;
  render(main);
  if (had) {
    const b = [...main.querySelectorAll('button')].find((x) => /Flag/.test(x.textContent));
    if (b) b.focus();
  }
}

function confirmFinish(main) {
  const s = app.session;
  const open = s.items.filter((x) => !x.chosen).length;
  if (open && !window.confirm(`${open} question${open === 1 ? ' is' : 's are'} not answered. Finish anyway?`)) return;
  finish();
}

export function finish() {
  const s = app.session;
  if (!s) return;
  stopClock(s.items[s.i]);
  if (!s.instant) {
    for (const it of s.items) {
      it.correct = it.chosen === it.q.answer;
      if (it.chosen) update((p) => recordAnswer(p, it.q, { correct: it.correct, ms: it.ms }));
    }
  }
  const done = s.instant ? s.items.filter((x) => x.revealed) : s.items;
  const sum = summarize(done.length ? done : s.items);
  update((p) => addSession(p, { t: Date.now(), mode: s.title, right: sum.right, total: sum.total }));
  app.lastResult = { session: s, items: done, sum };
  leaveQuiz();
  app.session = null;
  go('#/result');
}

function onKey(e, main) {
  const s = app.session;
  if (!s || s.paused || e.altKey || e.ctrlKey || e.metaKey) return;
  const tag = (e.target && e.target.tagName) || '';
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
  const it = s.items[s.i];
  const k = e.key.toLowerCase();
  if (['a', 'b', 'c', 'd'].includes(k)) {
    const o = it.shown.options.find((x) => x.key.toLowerCase() === k);
    if (o && !(s.instant && it.revealed)) {
      e.preventDefault();
      select(main, o.origKey);
    }
  } else if (k === 'enter') {
    if (/^(BUTTON|A|SUMMARY)$/.test(tag) && !e.target.classList.contains('option')) return;
    e.preventDefault();
    if (s.instant && !it.revealed) {
      if (app.settings.confidence) return; // choose Sure or Not sure
      check(main);
    } else if (s.instant) next(main);
    else if (s.i < s.items.length - 1) move(main, 1);
  } else if (k === 'n') {
    if (s.instant && it.revealed) next(main);
    else if (!s.instant && s.i < s.items.length - 1) move(main, 1);
  } else if (k === 'f') {
    toggleFlag(main);
  }
}

export function resultScreen(main) {
  const r = app.lastResult;
  if (!r) {
    main.append(h('h1', { text: 'No results yet' }), h('p', {}, h('a', { href: '#/' }, 'Go to Home')));
    return;
  }
  const { session: s, items, sum } = r;
  main.append(h('h1', { text: `Results: ${s.title}` }));
  main.append(h('p', { class: 'verdict right', text: `${sum.right} of ${sum.total} right (${sum.percent}%)` }));
  main.append(h('p', { class: 'muted', text: 'Practice score, not a prediction of your exam result.' }));
  if (s.timed) {
    main.append(h('p', { text: `Time used: ${formatClock(s.elapsed)} of ${formatClock(s.limit)}. Average time per question: ${formatClock(sum.avgSeconds)} (the exam allows 1:12).` }));
  } else if (sum.avgSeconds) {
    main.append(h('p', { text: `Average time per question: ${formatClock(sum.avgSeconds)}.` }));
  }
  if (!s.instant && sum.answered < sum.total) main.append(h('p', { text: `${sum.total - sum.answered} not answered.` }));

  const table = h('table', {},
    h('caption', { class: 'sr-only', text: 'Score by TOS line' }),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'TOS line' }), h('th', { scope: 'col', class: 'num', text: 'Right' }))),
    h('tbody', {}, sum.byLine.map((l) => h('tr', {}, h('td', { text: app.tos.name(l.line) }), h('td', { class: 'num', text: `${l.right} of ${l.total}` })))));
  main.append(h('h2', { text: 'Score by Table of Specifications (TOS) line' }), table);

  const flagged = items.filter((x) => x.flagged);
  main.append(h('h2', { text: 'Flagged for review' }));
  main.append(flagged.length
    ? h('ul', {}, flagged.map((x) => h('li', { text: x.q.stem })))
    : h('p', { class: 'muted', text: 'None flagged in this practice.' }));

  main.append(h('h2', { text: 'Each question' }));
  const list = h('ol', { class: 'list-plain' });
  items.forEach((it, n) => {
    const mark = !it.chosen ? '– Not answered' : it.correct ? '✓ Right' : '✗ Not right';
    const sec = Math.round(it.ms / 1000);
    const d = h('details', {},
      h('summary', {}, `${n + 1}. ${mark} · ${formatClock(sec)} · ${it.q.stem.slice(0, 90)}${it.q.stem.length > 90 ? '…' : ''}`));
    let filled = false;
    d.addEventListener('toggle', () => {
      if (d.open && !filled) {
        filled = true;
        d.append(h('p', { class: 'stem', text: it.q.stem }),
          h('ul', {}, it.shown.options.map((o) => h('li', { text: `${o.key}. ${o.text}` }))),
          feedbackBlock(it.q, it.shown, it.chosen));
      }
    });
    list.append(h('li', {}, d));
  });
  main.append(list);
  main.append(h('div', { class: 'actions' },
    h('a', { class: 'btn primary', href: '#/' }, 'Home'),
    h('a', { class: 'btn', href: '#/mistakes' }, 'Review mistakes'),
    h('a', { class: 'btn', href: '#/progress' }, 'Progress')));
}
