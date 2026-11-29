// Starting a practice from any tab: Today's tasks, Practice tiles, Review
// and Learn buttons all come through here.

import { h, toast, openModal, closeModal, announce } from './dom.js';
import { app, update, go } from '../app.js';
import { quickQuiz, topicDrill, interleavedMix, smartReview, smartReviewIds, newInOrder, loadByIds, mistakeIds, pickFrom, calculationFrom, examSetFrom, interleave } from '../engine/select.js';
import { buildPlan } from '../engine/plan.js';
import { dueIds } from '../engine/review.js';
import { weakLines } from '../engine/stats.js';
import { markDone } from '../engine/store.js';
import { startSession } from './quiz.js';
import { startPartExam } from './exam.js';
import { startRapid } from './rapid.js';
import { startCardStudy } from './cards.js';

const ctx = () => ({ tos: app.tos, loader: app.loader, answers: app.progress.answers, rng: Math.random });

export function loadError(main, err, what = 'the questions') {
  main.append(h('div', { class: 'error', role: 'alert' },
    h('p', {}, h('strong', { text: `Could not open ${what}.` })),
    h('p', { text: navigator.onLine === false
      ? 'You seem to be offline, and these questions are not saved on this device yet. Connect once and open them, or use "Download for offline use" in Settings.'
      : 'Please check your connection and try again.' }),
    h('p', { class: 'small muted', text: String(err && err.message ? err.message : err) }),
    h('div', { class: 'actions' }, h('a', { class: 'btn', href: '#/today' }, 'Go to Today'), h('button', { type: 'button', onclick: () => location.reload() }, 'Try again'))));
}

// Runs a question picker with a busy message, then starts a practice.
export async function launch(btn, picker, opts) {
  const old = btn ? btn.textContent : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Getting questions…';
  }
  try {
    const qs = await picker();
    closeModal();
    if (!qs.length) {
      toast(opts.empty || 'There are no questions for this right now.');
      if (btn) {
        btn.disabled = false;
        btn.textContent = old;
      }
      return;
    }
    startSession({ ...opts, questions: qs });
  } catch (err) {
    if (btn) {
      btn.disabled = false;
      btn.textContent = old;
    }
    closeModal();
    const view = document.querySelector('#main .view') || document.getElementById('main');
    loadError(view, err);
  }
}

export const run = {
  quick: (btn, n = 10, taskKey = null) => launch(btn, () => quickQuiz({ ...ctx(), size: n, now: Date.now(), examDate: app.progress.examDate }), { mode: 'quick', title: 'Quick quiz', taskKey }),
  drill: (btn, line, n = 10, taskKey = null) => launch(btn, () => topicDrill({ ...ctx(), line, size: n }), { mode: 'drill', title: `Topic drill: ${app.tos.name(line)}`.slice(0, 90), taskKey }),
  mix: (btn, n = 20, taskKey = null, subjects) => launch(btn, () => interleavedMix({ ...ctx(), size: n, ...(subjects ? { subjects } : {}) }), { mode: 'mix', title: 'Interleaved mix', taskKey }),
  smart: (btn, n = 15, taskKey = null) => {
    if (!smartReviewIds(app.progress.answers, 1).length) {
      toast('Nothing for smart review yet. Answer some questions first.');
      return;
    }
    return launch(btn, () => smartReview({ ...ctx(), size: n }), { mode: 'smart', title: 'Smart review', taskKey });
  },
  due: (btn, n = 30, taskKey = null) => launch(btn, () => loadByIds(app.loader, dueIds(app.progress.answers, Date.now(), app.progress.examDate).slice(0, n), app.progress.answers), { mode: 'review', title: 'Due reviews', taskKey, empty: 'No reviews are due.' }),
  build: (btn, n = 20, taskKey = null) => launch(btn, () => newInOrder({ ...ctx(), size: n }), { mode: 'build', title: 'New questions', taskKey }),
  plain: (btn, n = 20, taskKey = null) => launch(btn, async () => (await buildPlan({ progress: app.progress, tos: app.tos, loader: app.loader, now: Date.now(), rng: Math.random, size: n })).map((x) => x.q), { mode: 'plan', title: 'Today’s plan', taskKey }),
  mistakes: (btn, ids = null, title = 'Review mistakes') => launch(btn, () => loadByIds(app.loader, (ids || mistakeIds(app.progress.answers)).slice(0, 20), app.progress.answers), { mode: 'review', title, empty: 'No mistakes to review yet.' }),
  ids: (btn, ids, mode, title) => launch(btn, () => loadByIds(app.loader, ids.slice(0, 20), app.progress.answers), { mode, title }),
  weak: (btn, n = 20, taskKey = null) => launch(btn, async () => {
    const lines = weakLines(app.progress, { limit: 3 }).map((w) => w.line);
    if (!lines.length) return quickQuiz({ ...ctx(), size: n });
    let qs = [];
    for (const l of lines) qs = qs.concat(await topicDrill({ ...ctx(), line: l, size: Math.ceil(n / lines.length) }));
    return interleave(qs, undefined, false).slice(0, n);
  }, { mode: 'weak', title: 'Weak spots', taskKey }),
  calculation: (btn, subject) => launch(btn, async () => pickFrom(calculationFrom(await app.loader.loadSubject(subject)), 20, { answers: app.progress.answers }), { mode: 'calculation', title: `${subject} calculation practice` }),
  diagnostic: (btn, subject) => launch(btn, async () => examSetFrom(await app.loader.loadSubject(subject), app.tos, 'diagnostic'), { mode: 'diagnostic', title: `${subject} diagnostic`, keepOrder: false }),
};

// A Today task.
export function runTask(task, btn) {
  const a = task.action;
  const key = task.key;
  switch (a.type) {
    case 'plain': return run.plain(btn, a.n, key);
    case 'reviews': return run.due(btn, a.n, key);
    case 'build': return run.build(btn, a.n, key);
    case 'mix': return run.mix(btn, a.n, key);
    case 'smart': {
      if (!smartReviewIds(app.progress.answers, 1).length) return run.quick(btn, a.n, key);
      return run.smart(btn, a.n, key);
    }
    case 'weak': return run.weak(btn, a.n, key);
    case 'cards': return startCardStudy({ n: a.n, title: 'Today’s flashcards', taskKey: key, btn });
    case 'exam': return startPartExam({ subject: a.subject, size: a.size, official: null, allowPause: true, taskKey: key, btn });
    case 'checklist':
      showChecklist();
      update((p) => markDone(p, key));
      announce('Checklist opened.');
      return null;
    default:
      return null;
  }
}

// A general exam-day checklist, written for this app. It is general: the
// learner follows the PRC notice of admission for what to bring.
export function showChecklist() {
  openModal('Exam-day checklist',
    h('p', { class: 'small muted', text: 'These are general steps only. For what to bring, what is not allowed and when to arrive, follow your PRC notice of admission and the latest PRC announcements.' }),
    h('ul', {},
      h('li', { text: 'Tonight, read your notice of admission again: the testing venue, room and reporting time.' }),
      h('li', { text: 'Put together tonight the things the notice tells you to bring, in one bag.' }),
      h('li', { text: 'Plan how you will get there. Leave early for traffic and for finding the room.' }),
      h('li', { text: 'No new topics tonight. A short look at your flagged questions is enough.' }),
      h('li', { text: 'Sleep at your usual time, and eat before you leave.' }),
      h('li', { text: 'In the exam, keep an eye on the time: about 72 seconds a question. Answer every item; mark hard ones and come back.' })),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', onclick: closeModal, autofocus: true }, 'Close')));
}

export { go, startRapid };
