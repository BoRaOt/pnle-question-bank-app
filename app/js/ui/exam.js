// Timed part exams and the full mock: the running screen, the break screen
// between mock parts and the result screen. Feedback comes only at the end.
// The exam is saved in the profile after every change, so it can be left
// and resumed.

import { h, clear, announce, toast, plural, closeModal } from './dom.js';
import { app, update, go } from '../app.js';
import * as X from '../engine/exam.js';
import { formatClock, SECONDS_PER_ITEM } from '../engine/session.js';
import { recordAnswer, addTime, markDone, addExamResult } from '../engine/store.js';
import { PASS_AVERAGE, PASS_FLOOR } from '../engine/stats.js';
import { topicDrill, interleave } from '../engine/select.js';
import { feedbackBlock, pictureBlock } from './feedback.js';
import { startSession } from './quiz.js';

let timerId = null;
let keyHandler = null;
let qs = new Map(); // id -> question, for the open part
let shownAt = null;
let paused = false;

const SET_NAME = { mock1: 'Mock exam 1', mock2: 'Mock exam 2', mock3: 'Mock exam 3', diagnostic: 'Diagnostic', tos: 'TOS-weighted questions' };

function save(exam) {
  update((p) => ({ ...p, exam }));
}
function exam() {
  return app.progress && app.progress.exam;
}

export function hasExam() {
  return !!exam();
}

export async function startPartExam({ subject, size, official = null, allowPause = true, taskKey = null, btn = null }) {
  if (exam() && !window.confirm('You have an unfinished exam. Start a new one and drop the unfinished one?')) return;
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Getting questions…';
  }
  try {
    const part = await X.buildPart({ tos: app.tos, loader: app.loader, answers: app.progress.answers, subject, size, official });
    if (!part.ids.length) {
      toast('There are no questions for this exam.');
      return;
    }
    save(X.newPartExam(part, { allowPause, taskKey }));
    closeModal();
    go('#/exam');
  } catch (err) {
    toast(`The questions could not be opened: ${err.message}`);
  } finally {
    if (btn) btn.disabled = false;
  }
}

// way: 'day1', 'day2' or 'one' (with subject). An unfinished mock of the
// same set is continued: every way counts toward the same mock record.
export function startMock({ set, way = 'day1', subject = null, allowPause = false }) {
  const ex = exam();
  if (ex && ex.kind === 'mock' && ex.set === set) {
    const cur = ex.parts[ex.pi];
    if (cur && cur.ids && !cur.done && !ex.waiting) {
      toast('A subject of this mock is open. Resume it first.');
      closeModal();
      go('#/exam');
      return;
    }
    save(X.startSitting(ex, way, subject));
  } else {
    if (ex && !window.confirm('You have an unfinished exam. Start the mock and drop the unfinished one?')) return;
    save(X.newMock({ set, way, subject, allowPause }));
  }
  closeModal();
  go('#/exam');
}

export function continueMock(way, subject = null) {
  const ex = exam();
  if (!ex || ex.kind !== 'mock') return;
  save(X.startSitting(ex, way, subject));
  go('#/exam');
}

export function discardExam() {
  update((p) => ({ ...p, exam: null }));
}

export function leaveExam() {
  if (timerId) clearInterval(timerId);
  timerId = null;
  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = null;
  const ex = exam();
  if (ex && shownAt) {
    const p = X.currentPart(ex);
    if (p && p.ids && !p.done) save(X.addMs(ex, p.ids[p.i], Date.now() - shownAt));
  }
  shownAt = null;
  paused = false;
}

export async function examScreen(main) {
  const ex = exam();
  if (!ex) {
    main.append(h('h1', { text: 'No exam open' }), h('p', {}, h('a', { href: '#/practice' }, 'Go to Practice')));
    return;
  }
  if (ex.kind === 'mock' && ex.waiting) return mockHub(main, ex);
  if (ex.onBreak) return breakScreen(main, ex);
  let p = X.currentPart(ex);
  if (!p.ids) {
    main.append(h('p', { class: 'loading', text: `Getting the ${p.subject} questions…` }));
    try {
      save(await X.fillMockPart(ex, { tos: app.tos, loader: app.loader, answers: app.progress.answers }));
    } catch (err) {
      clear(main);
      main.append(h('div', { class: 'error', role: 'alert' }, h('p', { text: `The questions could not be opened: ${err.message}` }), h('a', { class: 'btn', href: '#/practice' }, 'Back to Practice')));
      return;
    }
    p = X.currentPart(exam());
  }
  try {
    qs = await X.loadPart(app.loader, p);
  } catch (err) {
    main.append(h('div', { class: 'error', role: 'alert' }, h('p', { text: `The questions could not be opened: ${err.message}` })));
    return;
  }
  if (!main.isConnected) return;
  // Questions gone from the data are skipped.
  if (p.ids.some((id) => !qs.has(id))) {
    const ids = p.ids.filter((id) => qs.has(id));
    const fixed = { ...exam() };
    fixed.parts = fixed.parts.slice();
    fixed.parts[fixed.pi] = { ...p, ids, i: Math.min(p.i, Math.max(0, ids.length - 1)) };
    save(fixed);
  }
  if (!timerId) timerId = setInterval(() => tick(main), 1000);
  if (!keyHandler) {
    keyHandler = (e) => onKey(e, main);
    document.addEventListener('keydown', keyHandler);
  }
  render(main);
}

function title(ex) {
  const p = X.currentPart(ex);
  if (ex.kind === 'mock') return `${SET_NAME[ex.set]} · ${p.subject} (part ${ex.pi + 1} of ${ex.parts.length})`;
  return `Timed part exam · ${p.subject}`;
}

function timeText(p) {
  if (p.elapsed > p.limit) return `Over time by ${formatClock(p.elapsed - p.limit)}`;
  return `Time left ${formatClock(p.limit - p.elapsed)}`;
}

function tick(main) {
  const ex = exam();
  if (!ex || paused || ex.onBreak) return;
  const next = X.tick(ex, 1);
  const p = X.currentPart(next);
  // Save about every 10 seconds; the time is also saved with every answer.
  if (p.elapsed % 10 === 0) save(next);
  else app.progress = { ...app.progress, exam: next };
  const el = main.querySelector('#timer');
  if (el) el.textContent = timeText(p);
  for (const f of [0.25, 0.5, 0.75]) {
    if (p.elapsed === Math.round(p.limit * f)) {
      const n = X.paceNote(p);
      pace(main, `${Math.round(f * 100)}% of the time is used. At exam pace you would be at question ${n.expected}; you have answered ${n.answered}.`);
    }
  }
  if (p.elapsed === p.limit) pace(main, 'Time is up. In the licensure examination you would stop here. Submit now, or keep going to finish for practice.');
}

function pace(main, text) {
  const el = main.querySelector('#pace');
  if (el) {
    el.hidden = false;
    el.textContent = text;
  }
  announce(text);
}

function render(main) {
  const ex = exam();
  const p = X.currentPart(ex);
  clear(main);
  if (paused) {
    main.append(h('h1', { text: 'Paused' }),
      h('p', { text: 'The timer has stopped. The question is hidden while you rest.' }),
      h('p', { class: 'timer', text: timeText(p) }),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', onclick: () => { paused = false; shownAt = Date.now(); render(main); } }, 'Resume')));
    main.querySelector('button').focus();
    return;
  }
  const id = p.ids[p.i];
  const q = qs.get(id);
  if (!q) {
    main.append(h('p', { text: 'This question could not be opened.' }));
    return;
  }
  if (!shownAt) shownAt = Date.now();
  const shown = X.shownOptions(q, p.order[id]);
  const answered = Object.keys(p.answers).filter((k) => p.ids.includes(k)).length;

  main.append(h('div', { class: 'qhead' },
    h('span', { text: title(ex) }),
    h('span', { class: 'timer', id: 'timer', role: 'timer', 'aria-live': 'off', text: timeText(p) })));
  const pb = h('span');
  pb.style.width = `${(100 * answered) / p.ids.length}%`;
  main.append(h('div', { class: 'progressbar', 'aria-hidden': 'true' }, pb));
  main.append(h('p', { id: 'pace', class: 'notice', hidden: true }));
  main.append(h('p', { class: 'small muted', text: `Question ${p.i + 1} of ${p.ids.length} · ${answered} answered${p.flags[id] ? ' · ⚑ flagged' : ''}` }));
  main.append(h('h1', { class: 'stem', id: 'stem', tabindex: '-1', text: q.stem }));
  // In an exam the diagram shows with its question, as on paper.
  const pic = pictureBlock(q);
  if (pic) main.append(pic);
  const list = h('ul', { class: 'options', role: 'list', 'aria-label': 'Options' });
  for (const o of shown.options) {
    const picked = p.answers[id] === o.origKey;
    list.append(h('li', {}, h('button', { type: 'button', class: 'option', 'aria-pressed': String(picked), 'data-key': o.key, onclick: () => choose(main, o.origKey) },
      h('span', { class: 'key', 'aria-hidden': 'true', text: o.key }), h('span', { class: 'sr-only', text: `Option ${o.key}: ` }), h('span', { class: 'otext', text: o.text }))));
  }
  main.append(list);
  const last = p.i === p.ids.length - 1;
  main.append(h('div', { class: 'actions' },
    h('button', { type: 'button', class: 'ghost', disabled: p.i === 0, onclick: () => move(main, p.i - 1) }, '← Previous'),
    h('button', { type: 'button', class: 'primary grow', id: 'next', onclick: () => (last ? submit(main) : move(main, p.i + 1)) }, last ? 'Submit' : 'Next →'),
    h('button', { type: 'button', class: 'ghost', 'aria-pressed': String(!!p.flags[id]), onclick: () => flag(main) }, p.flags[id] ? '⚑ Flagged' : '⚐ Flag')));

  const nav = h('div', { class: 'navgrid' }, p.ids.map((qid, k) => h('button', {
    type: 'button',
    class: `${p.answers[qid] ? 'answered ' : ''}${p.flags[qid] ? 'flagged' : ''}`,
    'aria-current': String(k === p.i),
    'aria-label': `Question ${k + 1}${p.answers[qid] ? ', answered' : ''}${p.flags[qid] ? ', flagged' : ''}`,
    onclick: () => move(main, k),
  }, String(k + 1))));
  const det = h('details', { id: 'navd' }, h('summary', { text: 'All questions (shaded: answered; line: flagged)' }), nav);
  if (app._navOpen) det.open = true;
  det.addEventListener('toggle', () => { app._navOpen = det.open; });
  main.append(det);
  main.append(h('div', { class: 'actions' },
    h('button', { type: 'button', onclick: () => submit(main) }, ex.kind === 'mock' ? `Submit ${p.subject}` : 'Submit the exam'),
    X.canPause(ex) ? h('button', { type: 'button', class: 'ghost', onclick: () => pauseNow(main) }, 'Pause') : null,
    h('button', { type: 'button', class: 'ghost', onclick: () => saveAndLeave() }, 'Save and leave')));
  main.append(h('p', { class: 'small muted', text: `${X.canPause(ex) ? 'Practice mode: you can pause.' : 'Exam conditions: no pause.'} You can save and leave at any time and resume from Practice. Answers and reasons are shown at the end. Keys: A to D, arrows to move, F to flag.` }));
}

function stamp() {
  const ex = exam();
  const p = X.currentPart(ex);
  if (shownAt && p && p.ids) {
    const ms = Date.now() - shownAt;
    save(X.addMs(ex, p.ids[p.i], ms));
    update((pr) => addTime(pr, ms));
  }
  shownAt = Date.now();
}

function choose(main, orig) {
  const ex = exam();
  const p = X.currentPart(ex);
  save(X.answer(ex, p.ids[p.i], orig));
  render(main);
  const b = main.querySelector('.option[aria-pressed="true"]');
  if (b) b.focus();
}
function move(main, k) {
  stamp();
  save(X.goTo(exam(), k));
  render(main);
  main.querySelector('#stem').focus();
}
function flag(main) {
  const ex = exam();
  const p = X.currentPart(ex);
  save(X.toggleFlag(ex, p.ids[p.i]));
  render(main);
}
function pauseNow(main) {
  stamp();
  paused = true;
  shownAt = null;
  render(main);
}
function saveAndLeave() {
  stamp();
  toast('Exam saved. Resume it from Practice or Today.');
  go('#/practice');
}

function submit(main) {
  const ex = exam();
  const p = X.currentPart(ex);
  const open = p.ids.filter((id) => !p.answers[id]).length;
  const fl = p.ids.filter((id) => p.flags[id]).length;
  if (!window.confirm(`Submit ${ex.kind === 'mock' ? p.subject : 'the exam'}? ${open ? `${plural(open, 'question')} not answered. ` : ''}${fl ? `${fl} flagged.` : ''}`)) return;
  stamp();
  const next = X.submitPart(exam());
  if (next.finished) {
    finishExam(next);
    return;
  }
  save(next);
  shownAt = null;
  if (timerId) clearInterval(timerId);
  timerId = null;
  if (next.waiting) mockHub(main, next);
  else breakScreen(main, next);
}

let breakTimer = null;
function breakScreen(main, ex) {
  clear(main);
  if (breakTimer) clearInterval(breakTimer);
  const p = X.currentPart(ex);
  const done = ex.parts.filter((x) => x.done).length;
  const left = h('p', { class: 'timer', role: 'timer', 'aria-live': 'off' });
  const draw = () => {
    const cur = exam();
    if (!cur || !cur.onBreak || !left.isConnected) {
      clearInterval(breakTimer);
      breakTimer = null;
      return;
    }
    const sec = X.breakLeft(cur);
    left.textContent = sec > 0 ? `Suggested break: ${formatClock(sec)} left` : 'The suggested break is over.';
  };
  const day = ex.way === 'day1' || ex.way === 'day2' ? ` Day ${ex.way.slice(-1)} of the mock.` : '';
  main.append(h('h1', { text: 'Break' }),
    h('div', { class: 'card' },
      h('p', { text: `${plural(done, 'subject')} of ${ex.parts.length} done.${day} Stand up, drink water, eat something and rest your eyes.` }),
      h('p', { class: 'small muted', text: `The PRC programs we found leave about ${X.BREAK_MINUTES} minutes between the morning subjects. You can skip the break.` }),
      left,
      h('p', {}, 'Next: ', h('strong', { text: `${p.subject}: ${app.tos.subjectName(p.subject)}` }), `, ${X.MOCK_SIZE} questions, ${formatClock(X.MOCK_SIZE * SECONDS_PER_ITEM)}.`),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary', onclick: () => { save({ ...exam(), onBreak: false }); examScreen(clear(main)); } }, `Start ${p.subject} now`),
        h('a', { class: 'btn', href: '#/practice' }, 'Leave and continue later'))));
  draw();
  breakTimer = setInterval(draw, 1000);
  main.querySelector('button').focus();
}

// Between sittings of a mock: what is done, and what to start next.
function mockHub(main, ex) {
  clear(main);
  const st = X.mockStatus(ex);
  main.append(h('h1', { text: `${SET_NAME[ex.set]}: saved` }),
    h('p', { text: 'This sitting is done and saved. Do the rest on another day: it counts toward the same mock and the same pass rule.' }));
  for (const d of st) {
    const card = h('div', { class: 'card' }, h('h2', { text: `Day ${d.day}: ${d.subjects.map((x) => x.subject).join(', ')}${d.done ? ' · done ✓' : ''}` }),
      h('ul', { class: 'list' }, d.subjects.map((x) => h('li', { text: `${x.subject}: ${app.tos.subjectName(x.subject)} · ${x.done ? 'done ✓' : 'not done yet'}` }))));
    if (!d.done) {
      const row = h('div', { class: 'row' }, h('button', { type: 'button', class: 'primary', onclick: () => continueMock(`day${d.day}`) }, `Start the rest of Day ${d.day}`));
      for (const x of d.subjects.filter((y) => !y.done)) row.append(h('button', { type: 'button', class: 'small', onclick: () => continueMock('one', x.subject) }, `${x.subject} only`));
      card.append(row);
    }
    main.append(card);
  }
  main.append(h('div', { class: 'actions' }, h('a', { class: 'btn', href: '#/practice' }, 'Back to Practice')));
  const b = main.querySelector('button');
  if (b) b.focus();
}

async function finishExam(ex) {
  const now = Date.now();
  // Earlier parts of a mock may have been taken on another day: load them.
  const all = new Map(qs);
  for (const part of ex.parts) {
    try {
      for (const [k, v] of await X.loadPart(app.loader, part)) all.set(k, v);
    } catch {
      // a part that cannot be opened scores only what is known
    }
  }
  const scores = ex.parts.map((part) => X.scorePart(part, (id) => all.get(id) || null));
  // Every exam answer goes into review: flagged ones count as "unsure",
  // unanswered ones as a miss.
  update((pr) => {
    let out = pr;
    for (const part of ex.parts) {
      for (const id of part.ids || []) {
        const q = all.get(id);
        if (!q) continue;
        const chosen = part.answers[id];
        out = recordAnswer(out, q, { correct: chosen === q.answer, conf: chosen ? (part.flags[id] ? 'unsure' : 'sure') : 'guess', ms: part.ms[id] || 0, now });
      }
    }
    out = addExamResult(out, X.resultRecord(ex, scores, now));
    if (ex.taskKey) out = markDone(out, ex.taskKey, now);
    return { ...out, exam: null };
  });
  app.lastExam = { exam: ex, scores, at: now, qmap: all };
  leaveExam();
  go('#/exam-result');
}

function onKey(e, main) {
  const ex = exam();
  if (!ex || ex.onBreak || paused || e.altKey || e.ctrlKey || e.metaKey) return;
  const tag = (e.target && e.target.tagName) || '';
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
  const p = X.currentPart(ex);
  const k = e.key.toLowerCase();
  if (['a', 'b', 'c', 'd'].includes(k)) {
    const q = qs.get(p.ids[p.i]);
    if (!q) return;
    const o = X.shownOptions(q, p.order[q.id]).options.find((x) => x.key.toLowerCase() === k);
    if (o) {
      e.preventDefault();
      choose(main, o.origKey);
    }
  } else if (k === 'arrowright') move(main, p.i + 1);
  else if (k === 'arrowleft') move(main, p.i - 1);
  else if (k === 'f') flag(main);
}

export function examResultScreen(main) {
  const r = app.lastExam;
  if (!r) {
    main.append(h('h1', { text: 'No exam results yet' }), h('p', {}, h('a', { href: '#/practice' }, 'Go to Practice')));
    return;
  }
  const { exam: ex, scores } = r;
  main.append(h('h1', { text: ex.kind === 'mock' ? `Results: ${SET_NAME[ex.set]} (full mock)` : `Results: timed part exam, ${scores[0].subject}` }));
  const box = h('div', { class: 'card' });
  for (const s of scores) {
    box.append(h('p', {}, h('strong', { text: `${s.subject}: ` }), `${s.right} of ${s.total} right (${s.percent}%)`,
      h('span', { class: 'small muted', text: ` · time ${formatClock(s.elapsed)} of ${formatClock(s.limit)} · ${formatClock(s.avgSeconds)} per question (exam pace 1:12)` })));
  }
  if (ex.kind === 'mock') {
    const m = X.scoreMock(scores, ex.set);
    box.append(h('p', { class: 'big-num', text: `${m.average}%` }),
      h('p', { text: `General average of the five subjects. ${m.pass ? '✓ Meets the pass rule.' : '✗ Below the pass rule.'}` }),
      m.low.length ? h('p', { class: 'warn', text: `⚠ Below ${PASS_FLOOR} percent: ${m.low.join(', ')}.` }) : null,
      h('p', { class: 'small muted', text: `Pass rule as reported (RA 9173, Section 15), not verified here: a general average of ${PASS_AVERAGE} percent and no subject below ${PASS_FLOOR} percent. The number of options and how items are grouped in the licensure examination are not published; this app uses four options.` }));
    if (m.fallbacks.length) {
      box.append(h('p', { class: 'notice', text: `${m.fallbacks.map((f) => f.subject).join(', ')}: ${plural(m.fallbacks.length, 'subject does', 'subjects do')} not have exactly 100 questions in ${SET_NAME[ex.set]}, so TOS-weighted questions were used for ${m.fallbacks.length === 1 ? 'it' : 'them'}.` }));
    }
  } else if (scores[0].source !== 'tos') {
    box.append(h('p', { class: 'small muted', text: `Questions: ${SET_NAME[scores[0].source]} (official-style set).` }));
  } else {
    box.append(h('p', { class: 'small muted', text: 'Questions drawn in proportion to the Table of Specifications (TOS) weights.' }));
  }
  box.append(h('p', { class: 'muted', text: 'Practice score, not a prediction of your exam result.' }));
  main.append(box);

  const allLines = {};
  for (const s of scores) for (const l of s.byLine) allLines[l.line] = l;
  const lines = Object.values(allLines).sort((a, b) => a.right / a.total - b.right / b.total || b.total - a.total);
  const weakest = lines.filter((l) => l.right < l.total).slice(0, 3).map((l) => l.line);
  if (weakest.length) {
    const b = h('button', { type: 'button', class: 'primary wide' }, `Drill your ${weakest.length} weakest TOS lines (10 questions)`);
    b.addEventListener('click', async () => {
      b.disabled = true;
      let list = [];
      for (const l of weakest) list = list.concat(await topicDrill({ loader: app.loader, answers: app.progress.answers, rng: Math.random, line: l, size: 4 }));
      startSession({ mode: 'weak', title: 'Weakest TOS lines', questions: interleave(list, undefined, false).slice(0, 10) });
    });
    main.append(b);
  }
  main.append(h('h2', { text: 'Score by Table of Specifications (TOS) line' }), h('div', { class: 'tbl-wrap' }, h('table', {},
    h('caption', { class: 'sr-only', text: 'Score by TOS line' }),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'TOS line' }), h('th', { scope: 'col', class: 'num', text: 'Right' }))),
    h('tbody', {}, lines.map((l) => h('tr', {}, h('td', { text: app.tos.name(l.line) }), h('td', { class: 'num', text: `${l.right} of ${l.total}` })))))));

  let filter = 'wrong';
  const listBox = h('div');
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Show' });
  const draw = () => {
    seg.replaceChildren(...[['wrong', 'Wrong'], ['flagged', 'Flagged'], ['all', 'All']].map(([f, label]) =>
      h('button', { type: 'button', 'aria-pressed': String(filter === f), onclick: () => { filter = f; draw(); } }, label)));
    const ol = h('ol', { class: 'list-plain' });
    let shown = 0;
    ex.parts.forEach((part, pi) => {
      const sc = scores[pi];
      sc.perQ.forEach((x, k) => {
        if (filter === 'wrong' && x.correct) return;
        if (filter === 'flagged' && !x.flagged) return;
        if (shown++ >= 200) return;
        const q = r.qmap.get(x.id);
        if (!q) return;
        const d = h('details', {}, h('summary', {}, `${part.subject} #${k + 1} · ${x.correct ? '✓' : x.chosen ? '✗' : '–'}${x.flagged ? ' ⚑' : ''} · ${formatClock(Math.round(x.ms / 1000))} · ${q.stem.slice(0, 70)}${q.stem.length > 70 ? '…' : ''}`));
        let filled = false;
        d.addEventListener('toggle', () => {
          if (d.open && !filled) {
            filled = true;
            d.append(h('p', { class: 'stem', text: q.stem }), pictureBlock(q) || '', feedbackBlock(q, X.shownOptions(q, part.order[q.id]), x.chosen, { elaborate: false }));
          }
        });
        ol.append(h('li', {}, d));
      });
    });
    listBox.replaceChildren(shown ? ol : h('p', { class: 'muted', text: 'Nothing to show for this choice.' }));
  };
  draw();
  main.append(h('h2', { text: 'Each question: answer, time and reasons' }), seg, listBox);
  main.append(h('div', { class: 'actions' }, h('a', { class: 'btn primary', href: '#/today' }, 'Back to Today'), h('a', { class: 'btn', href: '#/progress' }, 'Progress')));
}
