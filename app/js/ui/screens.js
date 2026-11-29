// Home, subject, topic drill, mistakes, flagged and notes, progress, profiles.

import { h, bar, pct, announce } from './dom.js';
import { app, update, go, loadProfile } from '../app.js';
import { SUBJECTS, SUBJECT_SHORT } from '../engine/tos.js';
import { planSummary, buildPlan, daysLeft } from '../engine/plan.js';
import { dueIds } from '../engine/review.js';
import { readiness, subjectReadiness, lineStats, weakLines, subjectTotals, PASS_AVERAGE, PASS_FLOOR, SUBJECT_WARN, AVERAGE_WARN, MIN_ANSWERS } from '../engine/stats.js';
import { quickQuiz, subjectPractice, topicDrill, fullPracticeSet, examSetFrom, calculationFrom, examSetCounts, mistakeIds, loadByIds, pickFrom } from '../engine/select.js';
import { setFlag } from '../engine/store.js';
import { startSession } from './quiz.js';

export const SET_NAMES = { diagnostic: 'Diagnostic', mock1: 'Mock exam 1', mock2: 'Mock exam 2', mock3: 'Mock exam 3' };

function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

export function loadError(main, err, what = 'the questions') {
  main.append(h('div', { class: 'error', role: 'alert' },
    h('p', {}, h('strong', { text: `Could not open ${what}.` })),
    h('p', { text: navigator.onLine === false
      ? 'You seem to be offline, and these questions are not saved on this device yet. Connect once and open them, or use "Download for offline use" in Settings.'
      : 'Please check your connection and try again.' }),
    h('p', { class: 'small muted', text: String(err && err.message ? err.message : err) }),
    h('div', { class: 'actions' }, h('a', { class: 'btn', href: '#/' }, 'Go to Home'), h('button', { type: 'button', onclick: () => location.reload() }, 'Try again'))));
}

// Runs a question picker with a busy message; starts a practice.
async function launch(btn, picker, opts) {
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Getting questions…';
  try {
    const qs = await picker();
    if (!qs.length) {
      announce('There are no questions for this choice yet.');
      btn.textContent = 'No questions for this yet';
      return;
    }
    startSession({ ...opts, questions: qs });
  } catch (err) {
    btn.disabled = false;
    btn.textContent = old;
    const view = document.querySelector('#main .view') || document.getElementById('main');
    loadError(view, err);
  }
}

function readinessBlock(subjects = SUBJECTS, { showAverage = true } = {}) {
  const r = readiness(app.progress, app.tos);
  const box = h('section', { class: 'card', 'aria-labelledby': 'meter-h' },
    h('h2', { id: 'meter-h', text: 'Readiness meter' }),
    h('p', { class: 'muted', text: 'Practice score, not a prediction of your exam result.' }),
    h('p', { class: 'small', text: `To pass the PNLE, you need a general average of ${PASS_AVERAGE} percent, and no subject below ${PASS_FLOOR} percent. The warning lines below are only reminders.` }));
  for (const s of r.subjects.filter((x) => subjects.includes(x.subject))) {
    if (!s.ready) {
      box.append(h('p', { class: 'small', text: `${s.subject}: answer at least ${MIN_ANSWERS} questions to see a practice score (${s.answers} so far).` }));
      continue;
    }
    box.append(bar(s.score, `${s.subject} ${SUBJECT_SHORT[s.subject]}`));
    if (s.warn) box.append(h('p', { class: 'warn', text: `⚠ ${s.subject} practice score is below ${SUBJECT_WARN} percent: close to the ${PASS_FLOOR} percent floor.` }));
  }
  if (showAverage) {
    if (r.average === null) {
      box.append(h('p', { class: 'small', text: `General average: answer at least ${MIN_ANSWERS} questions in each of the five subjects to see it.` }));
    } else {
      box.append(bar(r.average, 'General average (all five)'));
      if (r.averageWarn) box.append(h('p', { class: 'warn', text: `⚠ General average practice score is below ${AVERAGE_WARN} percent.` }));
    }
  }
  return box;
}

export function homeScreen(main) {
  const p = app.progress;
  const now = Date.now();
  main.append(h('h1', { text: `Hi, ${app.profile.name}` }));
  main.append(h('p', { class: 'small' }, 'Not you? ', h('a', { href: '#/profiles' }, 'Switch profile')));
  const left = daysLeft(p.examDate, now);
  if (left !== null) main.append(h('p', { class: 'notice', text: left > 0 ? `${plural(left, 'day')} left to your exam date.` : left === 0 ? 'Your exam date is today. Good luck.' : 'Your exam date has passed. You can change it in Settings.' }));

  const plan = planSummary(p, app.tos, now);
  const planBtn = h('button', { type: 'button', class: 'primary wide' }, 'Start today’s plan');
  planBtn.addEventListener('click', () => launch(planBtn, async () => (await buildPlan({ progress: app.progress, tos: app.tos, loader: app.loader, now: Date.now(), rng: Math.random })).map((x) => x.q), { mode: 'plan', title: 'Today’s plan' }));
  main.append(h('section', { class: 'card', 'aria-labelledby': 'plan-h' },
    h('h2', { id: 'plan-h', text: 'Today’s plan' }),
    h('p', { text: `${plan.size} questions: ${plural(plan.reviews, 'review')} due, ${plan.weakSlots} from your weak spots, and about ${plan.fresh} new.` }),
    h('p', { class: 'small muted', text: 'Weak spots are the Table of Specifications (TOS) lines where you score lowest, picked more often when they carry more exam items.' }),
    planBtn));

  const due = dueIds(p.answers, now);
  const dueBtn = h('button', { type: 'button', class: 'wide', disabled: !due.length }, due.length ? `Review ${plural(due.length, 'question')} due today` : 'No reviews due today');
  dueBtn.addEventListener('click', () => launch(dueBtn, async () => loadByIds(app.loader, dueIds(app.progress.answers, Date.now()).slice(0, 50), app.progress.answers), { mode: 'review', title: 'Due reviews' }));
  const quickBtn = h('button', { type: 'button', class: 'wide' }, 'Quick quiz: 10 mixed questions');
  quickBtn.addEventListener('click', () => launch(quickBtn, () => quickQuiz({ tos: app.tos, loader: app.loader, answers: app.progress.answers, rng: Math.random }), { mode: 'quick', title: 'Quick quiz' }));
  main.append(h('section', { class: 'card', 'aria-labelledby': 'due-h' },
    h('h2', { id: 'due-h', text: `Due today: ${due.length}` }),
    h('div', { class: 'stack' }, dueBtn, quickBtn)));

  main.append(h('h2', { text: 'Subjects' }));
  main.append(h('ul', { class: 'subject-list' }, SUBJECTS.map((s) => {
    const total = app.index.subjects[s] ? app.index.subjects[s].questions : 0;
    const t = subjectTotals(p, s);
    return h('li', {}, h('a', { href: `#/subject/${s}` },
      h('strong', { text: `${s}: ${SUBJECT_SHORT[s]}` }),
      h('span', { class: 'small muted', text: ` · ${plural(total, 'question')} · ${t.seen} seen${t.tries ? ` · ${pct(t.accuracy)} right` : ''}` })));
  })));

  main.append(readinessBlock());

  const mistakes = mistakeIds(p.answers).length;
  const flagged = Object.values(p.answers).filter((a) => a.f).length;
  main.append(h('section', { class: 'card' },
    h('h2', { text: 'More practice' }),
    h('ul', { class: 'modes' },
      h('li', {}, h('a', { class: 'btn', href: '#/drill' }, 'Topic drill', h('span', { class: 'count', text: 'pick a TOS line' }))),
      h('li', {}, h('a', { class: 'btn', href: '#/mistakes' }, 'Review mistakes', h('span', { class: 'count', text: `${mistakes}` }))),
      h('li', {}, h('a', { class: 'btn', href: '#/flagged' }, 'Flagged questions and my notes', h('span', { class: 'count', text: `${flagged} flagged` }))))));
}

export async function subjectScreen(main, s) {
  if (!SUBJECTS.includes(s)) {
    main.append(h('h1', { text: 'Subject not found' }), h('p', {}, h('a', { href: '#/' }, 'Go to Home')));
    return;
  }
  main.append(h('h1', { text: `${s}: ${SUBJECT_SHORT[s]}` }), h('p', { class: 'small muted', text: app.tos.subjectName(s) }));
  const status = h('div', { class: 'card', role: 'status' }, h('p', { text: 'Loading the questions of this subject…' }));
  const prog = h('progress', { max: '1', value: '0', 'aria-label': 'Loading questions' });
  status.append(prog);
  main.append(status);
  let lines;
  try {
    lines = await app.loader.loadSubject(s, (d, t) => {
      prog.max = t;
      prog.value = d;
    });
  } catch (err) {
    status.remove();
    loadError(main, err);
    return;
  }
  if (!main.isConnected) return;
  status.remove();
  const counts = examSetCounts(lines);
  const total = Object.values(lines).reduce((a, l) => a + l.length, 0);
  const answers = () => app.progress.answers;
  const modes = h('ul', { class: 'modes' });
  const add = (label, count, run, note) => {
    const btn = h('button', { type: 'button', disabled: !count }, label, h('span', { class: 'count', text: count ? note : 'none in this subject' }));
    if (count) btn.addEventListener('click', () => launch(btn, run.picker, run.opts));
    modes.append(h('li', {}, btn));
  };
  add('Subject practice', total, { picker: () => subjectPractice({ tos: app.tos, loader: app.loader, answers: answers(), rng: Math.random, subject: s }), opts: { mode: 'subject', title: `${s} practice` } }, '20 mixed questions');
  add('Full practice set', total, { picker: () => fullPracticeSet({ tos: app.tos, loader: app.loader, answers: answers(), rng: Math.random, subject: s }), opts: { mode: 'full', title: `${s} full practice set`, timed: true, instant: false } }, `${plural(Math.min(100, total), 'question')}, timed`);
  for (const set of ['diagnostic', 'mock1', 'mock2', 'mock3']) {
    add(SET_NAMES[set], counts[set], { picker: async () => examSetFrom(lines, app.tos, set), opts: { mode: set, title: `${s} ${SET_NAMES[set].toLowerCase()}`, timed: true, instant: false, keepOrder: set !== 'diagnostic' } }, `${plural(counts[set], 'question')}, timed`);
  }
  add('Calculation practice', counts.calculation, { picker: async () => pickFrom(calculationFrom(lines), 20, { answers: answers(), rng: Math.random }), opts: { mode: 'calculation', title: `${s} calculation practice` } }, `${plural(counts.calculation, 'question')}, up to 20 at a time`);
  const mine = mistakeIds(answers()).filter((id) => answers()[id].s === s);
  add('Review mistakes in this subject', mine.length, { picker: () => loadByIds(app.loader, mine.slice(0, 20), answers()), opts: { mode: 'review', title: `${s} mistakes` } }, `${mine.length} to review`);
  modes.append(h('li', {}, h('a', { class: 'btn', href: `#/drill/${s}` }, 'Topic drill', h('span', { class: 'count', text: 'pick a TOS line' }))));
  main.append(h('section', { class: 'card', 'aria-labelledby': 'modes-h' }, h('h2', { id: 'modes-h', text: 'Choose a practice' }), modes,
    h('p', { class: 'small muted', text: 'Timed practices give 72 seconds per question, like the licensure examination: 100 items in 2 hours per subject. Answers are shown at the end.' })));
  main.append(readinessBlock([s], { showAverage: false }));
  const weak = weakLines(app.progress, { subject: s });
  if (weak.length) {
    main.append(h('section', { class: 'card' }, h('h2', { text: 'Your weakest TOS lines here' }),
      h('ul', {}, weak.map((w) => h('li', {}, h('a', { href: `#/drill/${s}/${encodeURIComponent(w.line)}` }, app.tos.name(w.line)), ` · ${pct(w.accuracy)} right`)))));
  }
}

export function drillScreen(main, s, line) {
  if (line) {
    if (!app.tos.has(line) || !app.tos.drillLines.includes(line)) {
      main.append(h('h1', { text: 'Topic not found' }), h('p', {}, h('a', { href: '#/drill' }, 'Back to Topic drill')));
      return;
    }
    main.append(h('h1', { text: 'Topic drill' }), h('p', { text: app.tos.name(line) }));
    const btn = h('button', { type: 'button', class: 'primary wide' }, 'Start 10 questions');
    btn.addEventListener('click', () => launch(btn, () => topicDrill({ loader: app.loader, answers: app.progress.answers, rng: Math.random, line }), { mode: 'drill', title: 'Topic drill' }));
    main.append(btn);
    return;
  }
  main.append(h('h1', { text: 'Topic drill' }), h('p', { text: 'Pick a Table of Specifications (TOS) line. You get 10 questions from it, new ones first.' }));
  const pick = h('div', { class: 'row', role: 'group', 'aria-label': 'Subject' },
    SUBJECTS.map((x) => h('a', { class: `btn${x === s ? ' primary' : ''}`, href: `#/drill/${x}`, 'aria-current': x === s ? 'page' : null }, x)));
  main.append(pick);
  if (!SUBJECTS.includes(s)) {
    main.append(h('p', { class: 'muted', text: 'Choose a subject first.' }));
    return;
  }
  const stats = lineStats(app.progress, s);
  const list = h('ul', { class: 'list-plain' });
  let lastHead = null;
  const level = (x) => (app.tos.byId.get(x) || {}).level;
  for (const id of app.tos.linesOf(s)) {
    const l = app.tos.byId.get(id);
    const pathIds = app.tos.path(id);
    const head = [...pathIds].reverse().find((x) => x !== id && level(x) === 'topic')
      || [...pathIds].reverse().find((x) => x !== id && level(x) === 'part') || null;
    if (head && head !== lastHead) list.append(h('li', {}, h('h2', { class: 'small', text: app.tos.name(head) })));
    lastHead = head;
    const parent = l.parent && l.parent !== head && !['subject', 'part', 'topic'].includes(level(l.parent)) ? `${app.tos.name(l.parent)} › ` : '';
    const st = stats[id];
    list.append(h('li', {}, h('a', { href: `#/drill/${s}/${encodeURIComponent(id)}` }, `${parent}${app.tos.name(id)}`),
      h('span', { class: 'small muted', text: ` · ${plural(l.questions, 'question')}${st ? ` · ${st.seen} seen · ${pct(st.accuracy)} right` : ''}` })));
  }
  main.append(list);
}

export function mistakesScreen(main) {
  main.append(h('h1', { text: 'Review mistakes' }));
  const ids = mistakeIds(app.progress.answers);
  main.append(h('p', { text: ids.length ? `${plural(ids.length, 'question')} you answered wrong before, newest first.` : 'No mistakes to review yet. Questions you answer wrong come here.' }));
  if (!ids.length) return;
  const btn = h('button', { type: 'button', class: 'primary wide' }, `Practice ${Math.min(20, ids.length)} of them`);
  btn.addEventListener('click', () => launch(btn, () => loadByIds(app.loader, ids.slice(0, 20), app.progress.answers), { mode: 'review', title: 'Review mistakes' }));
  const sure = ids.filter((id) => app.progress.answers[id].sw);
  main.append(btn);
  if (sure.length) {
    const b2 = h('button', { type: 'button', class: 'wide' }, `Practice the ${plural(sure.length, 'one')} you were sure of but got wrong`);
    b2.addEventListener('click', () => launch(b2, () => loadByIds(app.loader, sure.slice(0, 20), app.progress.answers), { mode: 'review', title: 'Sure but wrong' }));
    main.append(h('div', { class: 'stack' }, b2));
  }
}

export async function flaggedScreen(main) {
  main.append(h('h1', { text: 'Flagged questions and my notes' }));
  const answers = app.progress.answers;
  const flagged = Object.keys(answers).filter((id) => answers[id].f);
  const noted = Object.keys(answers).filter((id) => answers[id].note);
  const btn = h('button', { type: 'button', class: 'primary wide', disabled: !flagged.length }, flagged.length ? `Practice ${Math.min(20, flagged.length)} flagged` : 'No flagged questions yet');
  btn.addEventListener('click', () => launch(btn, () => loadByIds(app.loader, flagged.slice(0, 20), app.progress.answers), { mode: 'flagged', title: 'Flagged questions' }));
  main.append(h('p', { text: 'Use the Flag button on any question to keep it here.' }), btn);
  const box = h('div', {}, h('p', { class: 'loading', text: 'Loading…' }));
  main.append(box);
  let fq;
  let nq;
  try {
    fq = await loadByIds(app.loader, flagged, answers);
    nq = await loadByIds(app.loader, noted, answers);
  } catch (err) {
    box.replaceChildren();
    loadError(box, err);
    return;
  }
  box.replaceChildren();
  box.append(h('h2', { text: `Flagged (${fq.length})` }));
  box.append(fq.length ? h('ul', { class: 'list-plain' }, fq.map((q) => {
    const un = h('button', { type: 'button', class: 'link' }, 'Remove flag');
    const li = h('li', {}, h('p', { text: q.stem }), h('p', { class: 'small muted', text: `${q.subject} · Topic: ${q.lesson_title || ''}` }), un);
    un.addEventListener('click', () => {
      update((p) => setFlag(p, q, false));
      li.remove();
      announce('Flag removed.');
    });
    return li;
  })) : h('p', { class: 'muted', text: 'None.' }));
  box.append(h('h2', { text: `My notes (${nq.length})` }));
  box.append(nq.length ? h('ul', { class: 'list-plain' }, nq.map((q) => {
    const right = q.options.find((o) => o.key === q.answer);
    return h('li', {}, h('p', {}, h('strong', { text: q.stem })), h('p', { class: 'small', text: `Answer: ${right ? right.text : ''}` }), h('p', { text: `My words: ${answers[q.id].note}` }));
  })) : h('p', { class: 'muted', text: 'No notes yet. After a wrong answer, you can write why the answer is right.' }));
}

export function progressScreen(main) {
  main.append(h('h1', { text: 'Progress and weak spots' }));
  main.append(readinessBlock());
  for (const s of SUBJECTS) {
    const t = subjectTotals(app.progress, s);
    const total = app.index.subjects[s] ? app.index.subjects[s].questions : 0;
    const sec = h('section', { class: 'card' }, h('h2', { text: `${s}: ${SUBJECT_SHORT[s]}` }),
      h('p', { text: `${t.seen} of ${total} questions seen · ${t.tries ? `${pct(t.accuracy)} of answers right` : 'no answers yet'}` }));
    const stats = Object.values(lineStats(app.progress, s)).sort((a, b) => a.accuracy - b.accuracy);
    if (stats.length) {
      const weak = weakLines(app.progress, { subject: s, limit: 3 });
      if (weak.length) sec.append(h('p', { class: 'small' }, h('strong', { text: 'Lowest: ' }), weak.map((w) => `${app.tos.name(w.line)} (${pct(w.accuracy)})`).join('; ')));
      sec.append(h('details', {}, h('summary', { text: 'Every TOS line answered' }),
        h('table', {},
          h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'TOS line' }), h('th', { scope: 'col', class: 'num', text: 'Seen' }), h('th', { scope: 'col', class: 'num', text: 'Right' }))),
          h('tbody', {}, stats.map((l) => h('tr', {},
            h('td', {}, h('a', { href: `#/drill/${s}/${encodeURIComponent(l.line)}` }, app.tos.name(l.line))),
            h('td', { class: 'num', text: String(l.seen) }),
            h('td', { class: 'num', text: pct(l.accuracy) })))))));
    }
    main.append(sec);
  }
  const sessions = app.progress.sessions || [];
  main.append(h('h2', { text: 'Recent practices' }));
  main.append(sessions.length ? h('ul', {}, sessions.map((x) => h('li', { text: `${new Date(x.t).toLocaleDateString()} · ${x.mode}: ${x.right} of ${x.total}` }))) : h('p', { class: 'muted', text: 'None yet.' }));
  main.append(h('p', {}, h('a', { href: '#/flagged' }, 'Flagged questions and my notes')));
}

export function profilesScreen(main, { first = false } = {}) {
  main.append(h('h1', { text: first ? 'Welcome' : 'Profiles' }));
  if (first) {
    main.append(h('p', { text: 'This is a free study app with original practice questions for the Philippine Nurse Licensure Examination (PNLE), Nursing Practice I to V.' }),
      h('p', { class: 'notice', text: 'Not official. Not affiliated with the Professional Regulation Commission (PRC). Your progress stays on this device. There are no accounts and no tracking.' }));
  }
  if (!app.storageOk) main.append(h('p', { class: 'warn', text: '⚠ This browser is not letting the app save. Progress will be lost when you close the page. Private or incognito windows often do this.' }));
  main.append(h('p', { text: 'A profile is a nickname only, so several people can share this device. Do not use your full name.' }));
  const list = app.store.profiles();
  if (list.length) {
    const ul = h('ul', { class: 'list-plain' });
    for (const p of list) {
      const isCur = app.profile && app.profile.id === p.id;
      const li = h('li', {});
      const nameInput = h('input', { type: 'text', value: p.name, maxlength: '30', 'aria-label': `New nickname for ${p.name}` });
      const renameRow = h('div', { class: 'row', hidden: true }, nameInput,
        h('button', { type: 'button', onclick: () => { if (app.store.renameProfile(p.id, nameInput.value)) { loadProfile(); go('#/profiles'); } } }, 'Save name'));
      const delRow = h('div', { class: 'warn', hidden: true },
        h('p', { text: `Delete ${p.name} and all of this profile's progress? This cannot be undone.` }),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'danger', onclick: () => { app.store.deleteProfile(p.id); loadProfile(); go(app.profile ? '#/profiles' : '#/welcome'); } }, 'Yes, delete'),
          h('button', { type: 'button', onclick: () => { delRow.hidden = true; } }, 'Cancel')));
      li.append(h('p', {}, h('strong', { text: p.name }), isCur ? h('span', { class: 'tag', text: 'in use' }) : null),
        h('div', { class: 'row' },
          isCur ? null : h('button', { type: 'button', class: 'primary', onclick: () => { app.store.setCurrent(p.id); loadProfile(); go('#/'); } }, 'Use this profile'),
          h('button', { type: 'button', onclick: () => { renameRow.hidden = !renameRow.hidden; } }, 'Rename'),
          h('button', { type: 'button', class: 'danger', onclick: () => { delRow.hidden = false; } }, 'Delete')),
        renameRow, delRow);
      ul.append(li);
    }
    main.append(ul);
  }
  const input = h('input', { type: 'text', id: 'nick', maxlength: '30', autocomplete: 'off', placeholder: 'For example: Ria' });
  const form = h('form', { class: 'card' },
    h('h2', { text: list.length ? 'Add a profile' : 'Make your profile' }),
    h('label', { for: 'nick', text: 'Nickname' }), input,
    h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'primary' }, list.length ? 'Add and use' : 'Start')));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    app.store.createProfile(input.value);
    loadProfile();
    go('#/');
  });
  main.append(form);
}
