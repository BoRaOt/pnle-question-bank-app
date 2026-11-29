// The Today, Practice and Review tabs.

import { h, announce, toast, openModal, closeModal, plural, fmtDate, tile } from './dom.js';
import { app, update, go } from '../app.js';
import { SUBJECTS, SUBJECT_SHORT } from '../engine/tos.js';
import { todayPlan, daysLeft, minutesOf, PHASE_NAMES } from '../engine/plan.js';
import { dueIds } from '../engine/review.js';
import { weakLines } from '../engine/stats.js';
import { mistakeIds, smartReviewIds, loadByIds, calculationFrom, examSetCounts } from '../engine/select.js';
import { markDone, isDone } from '../engine/store.js';
import { officialSets, PART_SIZES, MOCK_SETS, MOCK_DAYS, mockStatus } from '../engine/exam.js';
import { formatClock, SECONDS_PER_ITEM } from '../engine/session.js';
import { dayKey } from '../engine/util.js';
import { run, runTask, showChecklist } from './actions.js';
import { startPartExam, startMock, discardExam } from './exam.js';
import { startRapid } from './rapid.js';
import { startCardStudy, startDueCards } from './cards.js';
import { dueCardIds } from '../engine/cards.js';

export const TAB_HELP = {
  today: 'Today: your daily plan. Do the tasks in order and tick them off; set an exam date to get a plan in phases.',
  learn: 'Learn: browse the Table of Specifications (TOS) by subject, see your accuracy per line, drill any line, and study flashcards.',
  practice: 'Practice: choose a mode, from a quick quiz to a timed part exam or a full mock.',
  review: 'Review: clear questions and flashcards that are due, your mistakes, flagged questions, bookmarks and weak spots.',
  progress: 'Progress: practice scores per subject, accuracy by TOS line, streak, study time and exam history.',
};

export function tabHeader(main, title, tab) {
  const hint = TAB_HELP[tab].replace(/^[A-Za-z]+: /, '');
  main.append(h('h1', { text: title }), h('p', { class: 'hint', text: hint[0].toUpperCase() + hint.slice(1) }));
}

function examBanner(main) {
  const ex = app.progress.exam;
  if (!ex) return;
  const days = ex.kind === 'mock' ? mockStatus(ex).filter((d) => d.done).map((d) => `Day ${d.day}`) : [];
  const what = ex.kind === 'mock' ? `full mock (${ex.parts.filter((p) => p.done).length} of 5 subjects done${days.length ? `; ${days.join(' and ')} done` : ''})` : `timed part exam (${ex.parts[0].subject})`;
  main.append(h('div', { class: 'banner' },
    h('p', { text: `You have an unfinished ${what}.` }),
    h('div', { class: 'row' },
      h('a', { class: 'btn small primary', href: '#/exam' }, 'Resume'),
      h('button', { type: 'button', class: 'small ghost', onclick: () => { if (window.confirm('Drop the unfinished exam? Its answers are not scored.')) { discardExam(); go(location.hash); } } }, 'Discard'))));
}

function todaySoFar(main) {
  const d = (app.progress.days || {})[dayKey(Date.now())];
  if (d && d.n) main.append(h('p', { class: 'small muted', text: `Today so far: ${plural(d.n, 'question')}, ${Math.round((100 * d.ok) / d.n)}% right, ${Math.round((d.ms || 0) / 60000)} min.` }));
  else main.append(h('p', { class: 'small muted', text: 'Today so far: no questions yet.' }));
}

function setExamDate(value) {
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  update((p) => ({ ...p, examDate: ok, startDate: ok ? (p.startDate && p.startDate <= dayKey(Date.now()) ? p.startDate : dayKey(Date.now())) : p.startDate, planCache: null }));
}

// ---------------- Today ----------------
export function todayScreen(main) {
  const p = app.progress;
  const now = Date.now();
  tabHeader(main, 'Today', 'today');
  examBanner(main);
  const { plan, planCache } = todayPlan(p, app.tos, now, { cards: app.index && app.index.flashcards });
  if (planCache !== p.planCache) update((x) => ({ ...x, planCache }));

  const head = h('div', { class: 'card' }, h('p', { class: 'small muted', text: fmtDate(plan.date) }));
  if (plan.status === 'nodate') {
    const date = h('input', { type: 'date', id: 'today-exam-date', min: dayKey(now) });
    head.append(h('p', {}, h('strong', { text: 'Set your exam date to get a daily plan.' })),
      h('p', { class: 'small muted', text: 'The PNLE date for your batch is set by the PRC. Until you set a date, the plan below is the same every day: due reviews, weak spots, then new questions.' }),
      h('label', { for: 'today-exam-date', text: 'Exam date' }), date,
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', onclick: () => {
        if (!date.value) {
          announce('Choose a date first.');
          return;
        }
        setExamDate(date.value);
        toast('Exam date saved. Your plan is ready.');
        go('#/today');
      } }, 'Save the date')));
  } else {
    if (plan.daysLeft > 0) head.append(h('p', {}, h('span', { class: 'big-num', text: String(plan.daysLeft) }), ` ${plan.daysLeft === 1 ? 'day' : 'days'} to your exam date`));
    head.append(h('p', { class: 'small', text: `Exam date: ${fmtDate(p.examDate)} · ${plan.phase ? plan.phase.name : ''} · ${minutesOf(p)} min a day` }),
      h('a', { class: 'small', href: '#/settings' }, 'Change the date, minutes or rest days'));
  }
  main.append(head);

  if (plan.behind) {
    const b = plan.behind;
    const parts = [];
    if (b.overdue) parts.push(plural(b.overdue, 'review') + ' overdue');
    if (b.lines) parts.push(`${plural(b.lines, 'TOS line')} not started yet`);
    const choose = (v) => () => { update((x) => ({ ...x, catchUp: v, planCache: null })); go('#/today'); };
    main.append(h('div', { class: 'banner warn', role: 'status' },
      h('p', {}, h('strong', { text: 'Behind schedule. ' }), `${parts.join(' and ')}. Nothing is deleted. Choose how to catch up:`),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: `small${p.catchUp !== 'replan' ? ' primary' : ''}`, 'aria-pressed': String(p.catchUp !== 'replan'), onclick: choose('order') }, 'Catch up in order'),
        h('button', { type: 'button', class: `small${p.catchUp === 'replan' ? ' primary' : ''}`, 'aria-pressed': String(p.catchUp === 'replan'), onclick: choose('replan') }, 'Re-plan the remaining days'))));
  }

  if (plan.status === 'before') main.append(h('div', { class: 'card', text: `Your plan starts on ${fmtDate(p.startDate)}. You can still practise from the Practice tab.` }));
  else if (plan.status === 'after') main.append(h('div', { class: 'card' }, h('p', { text: 'Your exam date has passed.' }), h('a', { class: 'btn', href: '#/settings' }, 'Set a new exam date')));
  else if (plan.status === 'examday') {
    main.append(h('div', { class: 'card' }, h('h2', { text: 'Exam day' }),
      h('p', { text: 'No studying today. Follow your PRC notice of admission. Good luck.' }),
      h('button', { type: 'button', onclick: showChecklist }, 'Exam-day checklist')));
  } else if (plan.status === 'rest') {
    main.append(h('div', { class: 'card' }, h('h2', { text: 'Rest day' }),
      h('p', { text: 'Nothing is planned today. If you want something light, a quick quiz is there.' }),
      h('button', { type: 'button', onclick: (e) => run.quick(e.currentTarget) }, 'Optional: quick quiz')));
  } else {
    const done = plan.tasks.filter((t) => isDone(p, t.key, now)).length;
    const card = h('section', { class: 'card', 'aria-labelledby': 'plan-h' },
      h('div', { class: 'spread' }, h('h2', { id: 'plan-h', text: 'Today’s plan' }), h('span', { class: 'small muted', text: `about ${plan.total} min · ${done} of ${plan.tasks.length} done` })));
    if (plan.tasks.length && done === plan.tasks.length) card.append(h('p', { class: 'banner good', text: 'Done for today. Stop here, or take an extra quick quiz.' }));
    const ol = h('ol', { class: 'checklist' });
    plan.tasks.forEach((t) => {
      const d = isDone(p, t.key, now);
      const start = h('button', { type: 'button', class: `small${d ? ' ghost' : ' primary'}` }, d ? 'Again' : 'Start');
      start.addEventListener('click', () => runTask(t, start));
      ol.append(h('li', { class: d ? 'done' : '' },
        h('button', { type: 'button', class: 'tick', 'aria-pressed': String(d), 'aria-label': `${d ? 'Mark not done' : 'Mark done'}: ${t.title}`, onclick: () => { update((x) => markDone(x, t.key, Date.now(), !d)); go('#/today'); } }, d ? '✓' : ''),
        h('div', { class: 'task' }, h('div', { class: 'task-title', text: t.title }), h('div', { class: 'small muted', text: `${t.detail} About ${t.min} min.` })),
        start));
    });
    card.append(ol);
    main.append(card);
  }
  todaySoFar(main);
  const due = dueIds(p.answers, now, p.examDate).length;
  main.append(h('div', { class: 'grid2' },
    tile('Quick quiz', '10 mixed questions: due reviews first, then new.', (e) => run.quick(e.currentTarget)),
    tile(`Due reviews: ${due}`, 'Questions back on the 1, 3, 7, 14-day ladder.', (e) => run.due(e.currentTarget), { disabled: !due, why: 'No reviews are due today.' })));
}

// ---------------- Practice ----------------
export function practiceScreen(main) {
  tabHeader(main, 'Practice', 'practice');
  examBanner(main);
  const answers = app.progress.answers;
  const smartN = smartReviewIds(answers, 15).length;
  const mistakes = mistakeIds(answers).length;
  const flagged = Object.values(answers).filter((a) => a.f).length;
  const notes = Object.values(answers).filter((a) => a.note).length;
  main.append(h('div', { class: 'grid2' },
    tile('Quick quiz', '10 mixed questions: due reviews first, then new.', (e) => run.quick(e.currentTarget)),
    tile('Topic drill', 'One TOS line of one subject: 5, 10 or 20 questions.', () => drillPicker()),
    tile('Interleaved mix', '20 questions across TOS lines, more from your weak lines and from lines with more exam items.', (e) => run.mix(e.currentTarget)),
    tile('Rapid fire', '60-second rounds of short questions, with a flashcard after every two. Misses come back tomorrow.', (e) => startRapid(e.currentTarget)),
    tile('Flashcards', 'Flip a card, then rate it: Knew it, Not sure or Missed. Due cards first, then new ones.', (e) => startCardStudy({ btn: e.currentTarget }), { disabled: !cardTotal(), why: 'There are no flashcards yet.' }),
    tile('Smart review', 'Your missed, guessed, slow and twice-missed questions.', (e) => run.smart(e.currentTarget), { disabled: !smartN, why: 'Answer some questions first: smart review uses your answers.' }),
    tile('Timed part exam', 'One subject at exam pace: 72 seconds per question. 25, 50 or 100 questions.', () => examPicker()),
    tile('Full mock', 'Two days like the PRC programs: Day 1 NP1 to NP3, Day 2 NP4 and NP5. 100 questions and 2 hours a subject, scored with the pass rule.', () => mockPicker()),
    tile(`Review mistakes${mistakes ? `: ${mistakes}` : ''}`, 'Questions you answered wrong before, newest first.', () => go('#/mistakes'), { disabled: !mistakes, why: 'No mistakes yet. Questions you answer wrong come here.' }),
    tile('Flagged questions and my notes', `${flagged} flagged · ${notes} notes.`, () => go('#/flagged')),
    tile('Calculation practice', 'Rates and counts, up to 20 at a time, in subjects that have at least 10.', () => subjectSetPicker('calculation')),
    tile('Diagnostic', '100 questions in a subject that has a full diagnostic set.', () => subjectSetPicker('diagnostic'))));
}

function subjectSelect(id, value = 'NP1') {
  return h('select', { id }, SUBJECTS.map((s) => h('option', { value: s, selected: s === value }, `${s}: ${SUBJECT_SHORT[s]}`)));
}

function drillPicker(subject = 'NP1', line = null) {
  const sub = subjectSelect('drill-subject', subject);
  const lineSel = h('select', { id: 'drill-line' });
  const fill = () => {
    const level = (x) => (app.tos.byId.get(x) || {}).level;
    const groups = new Map();
    for (const id of app.tos.linesOf(sub.value)) {
      const path = app.tos.path(id);
      const head = [...path].reverse().find((x) => x !== id && ['topic', 'subtopic', 'part'].includes(level(x))) || sub.value;
      if (!groups.has(head)) groups.set(head, []);
      groups.get(head).push(id);
    }
    lineSel.replaceChildren(...[...groups].map(([head, ids]) => h('optgroup', { label: app.tos.name(head).slice(0, 90) },
      ids.map((id) => h('option', { value: id, selected: id === line }, `${app.tos.name(id).slice(0, 100)} (${(app.tos.byId.get(id) || {}).questions || 0})`)))));
  };
  sub.addEventListener('change', fill);
  fill();
  const n = h('select', { id: 'drill-n' }, [5, 10, 20].map((k) => h('option', { value: String(k), selected: k === 10 }, String(k))));
  const go1 = h('button', { type: 'button', class: 'primary' }, 'Start');
  go1.addEventListener('click', () => run.drill(go1, lineSel.value, Number(n.value)));
  openModal('Topic drill',
    h('label', { for: 'drill-subject', text: 'Subject' }), sub,
    h('label', { for: 'drill-line' }, 'Table of Specifications (TOS) line', h('span', { class: 'desc', text: 'Grouped under its heading in the TOS. The number is how many questions the line has.' })), lineSel,
    h('label', { for: 'drill-n', text: 'Number of questions' }), n,
    h('div', { class: 'actions' }, go1, h('button', { type: 'button', class: 'ghost', onclick: closeModal }, 'Cancel')));
}
export { drillPicker };

function examPicker() {
  const sub = subjectSelect('ex-subject');
  const size = h('select', { id: 'ex-size' }, PART_SIZES.map((k) => h('option', { value: String(k), selected: k === 50 }, `${k} questions`)));
  const source = h('select', { id: 'ex-source' }, h('option', { value: '', text: 'Drawn by TOS weights' }));
  const time = h('p', { class: 'small', 'aria-live': 'polite' });
  const pause = h('input', { type: 'checkbox', id: 'ex-pause', checked: true });
  const refresh = async () => {
    time.textContent = `Time limit: ${formatClock(Number(size.value) * SECONDS_PER_ITEM)} (72 seconds per question).`;
    source.replaceChildren(h('option', { value: '', text: 'Drawn by TOS weights' }));
    if (Number(size.value) !== 100) return;
    try {
      const lines = await app.loader.loadSubject(sub.value);
      for (const set of officialSets(lines, 100, MOCK_SETS.concat('diagnostic'))) source.append(h('option', { value: set, text: `Official-style set: ${set === 'diagnostic' ? 'Diagnostic' : `Mock exam ${set.slice(-1)}`}` }));
    } catch {
      // only TOS-weighted questions can be offered
    }
  };
  sub.addEventListener('change', refresh);
  size.addEventListener('change', refresh);
  refresh();
  const start = h('button', { type: 'button', class: 'primary' }, 'Start');
  start.addEventListener('click', () => startPartExam({ subject: sub.value, size: Number(size.value), official: source.value || null, allowPause: pause.checked, btn: start }));
  openModal('Timed part exam',
    h('label', { for: 'ex-subject', text: 'Subject' }), sub,
    h('label', { for: 'ex-size', text: 'Length' }), size, time,
    h('label', { for: 'ex-source' }, 'Questions', h('span', { class: 'desc', text: 'An official-style set (a mock or diagnostic set of the data) is offered only when the subject has exactly 100 of them.' })), source,
    h('label', { class: 'choice' }, pause, 'Practice mode: allow pausing'),
    h('p', { class: 'small muted', text: 'Answers and reasons are shown at the end, with your score by TOS line and your time per question. You can save and leave and resume later.' }),
    h('div', { class: 'actions' }, start, h('button', { type: 'button', class: 'ghost', onclick: closeModal }, 'Cancel')));
}

function mockPicker() {
  const ex = app.progress.exam;
  const saved = ex && ex.kind === 'mock' ? ex : null;
  const set = h('select', { id: 'mock-set' }, MOCK_SETS.map((s, i) => h('option', { value: s, text: `Mock exam ${i + 1}`, selected: saved ? saved.set === s : null })));
  const one = h('select', { id: 'mock-one' }, SUBJECTS.map((s) => h('option', { value: s }, `${s}: ${SUBJECT_SHORT[s]}`)));
  const way = h('fieldset', {}, h('legend', { text: 'How to take it' }),
    h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'mock-way', value: 'day1', checked: true }), `Day 1: ${MOCK_DAYS[0].join(', ')} (6 hours of testing with breaks)`),
    h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'mock-way', value: 'day2' }), `Day 2: ${MOCK_DAYS[1].join(', ')} (4 hours of testing with a break)`),
    h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'mock-way', value: 'one' }), 'One subject at a time'),
    h('label', { for: 'mock-one', class: 'small', text: 'Subject (for one subject at a time)' }), one);
  const pause = h('input', { type: 'checkbox', id: 'mock-pause' });
  const status = saved ? h('p', { class: 'notice', text: `Saved: ${saved.parts.filter((p) => p.done).map((p) => p.subject).join(', ') || 'nothing'} done in ${saved.set === 'mock1' ? 'Mock exam 1' : saved.set === 'mock2' ? 'Mock exam 2' : 'Mock exam 3'}. Choose a day or a subject to go on with it.` }) : null;
  openModal('Full mock',
    h('p', { text: 'This follows the two-day pattern of the PRC programs we found. The PRC sets each year\u2019s schedule; check your notice of admission.' }),
    h('ul', { class: 'small' },
      h('li', { text: `Day 1: ${MOCK_DAYS[0].join(', ')}. Each subject is 100 questions in 2 hours, with a break between subjects (about 90 minutes suggested; you can skip it).` }),
      h('li', { text: `Day 2: ${MOCK_DAYS[1].join(', ')}, the same way.` }),
      h('li', { text: 'Each day can be started on its own, in any order, or you can do one subject at a time. All of it counts toward the same mock.' })),
    h('p', { class: 'small muted', text: 'The mock set of the data is used where a subject has exactly 100 of its questions; otherwise TOS-weighted questions are used, and the result screen says so. Scored with the pass rule as reported in RA 9173, Section 15 (not verified here): a general average of 75 percent and no subject below 60 percent.' }),
    status,
    h('label', { for: 'mock-set', text: 'Mock' }), set, way,
    h('label', { class: 'choice' }, pause, 'Allow pausing (practice mode)'),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'primary', id: 'mock-start', onclick: () => startMock({ set: set.value, way: (document.querySelector('input[name="mock-way"]:checked') || {}).value || 'day1', subject: one.value, allowPause: pause.checked }) }, 'Start'),
      h('button', { type: 'button', class: 'ghost', onclick: closeModal }, 'Cancel')));
}

// Calculation practice and Diagnostic depend on what each subject has.
function subjectSetPicker(kind) {
  const label = kind === 'calculation' ? 'Calculation practice' : 'Diagnostic';
  const msg = h('p', { 'aria-live': 'polite', class: 'small' });
  const buttons = SUBJECTS.map((s) => {
    const b = h('button', { type: 'button', class: 'wide' }, `${s}: ${SUBJECT_SHORT[s]}`);
    b.addEventListener('click', async () => {
      b.disabled = true;
      msg.textContent = `Checking ${s}…`;
      try {
        const lines = await app.loader.loadSubject(s);
        if (kind === 'calculation') {
          const n = calculationFrom(lines).length;
          if (n < 10) {
            msg.textContent = `${s} has ${plural(n, 'calculation question')}: too few for this practice (at least 10 are needed).`;
            b.textContent = `${s}: too few calculation questions (${n})`;
            return;
          }
          run.calculation(b, s);
        } else {
          const n = examSetCounts(lines).diagnostic;
          if (n !== 100) {
            msg.textContent = `${s} has ${n} diagnostic questions, not a full set of 100, so its diagnostic is not offered.`;
            b.textContent = `${s}: no full diagnostic set (${n} of 100)`;
            return;
          }
          run.diagnostic(b, s);
        }
      } catch (err) {
        msg.textContent = `Could not open ${s}: ${err.message}`;
        b.disabled = false;
      }
    });
    return b;
  });
  openModal(label, h('p', { text: kind === 'calculation' ? 'Choose a subject. Only subjects with at least 10 calculation questions can be practised.' : 'Choose a subject. Only a subject with exactly 100 diagnostic questions has a diagnostic.' }),
    h('div', { class: 'stack' }, buttons), msg, h('div', { class: 'actions' }, h('button', { type: 'button', class: 'ghost', onclick: closeModal }, 'Close')));
}

function cardTotal() {
  return (app.index && app.index.flashcards && app.index.flashcards.total) || 0;
}

// ---------------- Review ----------------
export function reviewScreen(main) {
  tabHeader(main, 'Review', 'review');
  const p = app.progress;
  const now = Date.now();
  if (cardTotal()) {
    const dueC = dueCardIds(p, now);
    const listBox = h('div');
    const show = h('button', { type: 'button', class: 'small ghost', disabled: !dueC.length }, 'Show the list');
    show.addEventListener('click', async () => {
      show.disabled = true;
      await app.loader.allCards();
      listBox.replaceChildren(h('ul', { class: 'list' }, dueC.slice(0, 30).map((id) => app.loader.card(id)).filter(Boolean).map((c) => h('li', { class: 'small', text: `${c.subject} · ${c.front}` }))));
    });
    main.append(h('div', { class: 'card' }, h('h2', { text: 'Due flashcards' }), h('p', { class: 'big-num', text: String(dueC.length) }),
      h('p', { class: 'small muted', text: 'Cards you missed or were not sure of come back after 1, 3, 7 and 14 days.' }),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'primary', disabled: !dueC.length, onclick: (e) => startDueCards(e.currentTarget) }, dueC.length ? `Review ${Math.min(30, dueC.length)} cards now` : 'No cards due'), show), listBox));
  }
  const due = dueIds(p.answers, now, p.examDate);
  const dueBox = h('div');
  const showDue = h('button', { type: 'button', class: 'small ghost', disabled: !due.length }, 'Show the list');
  showDue.addEventListener('click', async () => {
    showDue.disabled = true;
    const qs = await loadByIds(app.loader, due.slice(0, 30), p.answers);
    dueBox.replaceChildren(h('ul', { class: 'list' }, qs.map((q) => h('li', { class: 'small', text: `${q.subject} · ${q.stem.slice(0, 110)}${q.stem.length > 110 ? '…' : ''}` }))));
  });
  main.append(h('div', { class: 'card' },
    h('h2', { text: 'Due reviews' }), h('p', { class: 'big-num', text: String(due.length) }),
    h('p', { class: 'small muted', text: 'Misses, unsure and guessed answers come back after 1, 3, 7 and 14 days.' }),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'primary', disabled: !due.length, onclick: (e) => run.due(e.currentTarget) }, due.length ? `Review ${Math.min(30, due.length)} now` : 'Nothing due'), showDue), dueBox));

  const smartN = smartReviewIds(p.answers, 15).length;
  main.append(h('div', { class: 'card' }, h('h2', { text: 'Smart review' }),
    h('p', { class: 'small muted', text: 'Ranked: twice missed, missed, guessed, unsure and slow answers first.' }),
    h('button', { type: 'button', disabled: !smartN, onclick: (e) => run.smart(e.currentTarget) }, smartN ? `Start smart review (${smartN})` : 'Answer some questions first')));

  const mistakes = mistakeIds(p.answers);
  const flagged = Object.keys(p.answers).filter((id) => p.answers[id].f);
  const notes = Object.keys(p.answers).filter((id) => p.answers[id].note);
  main.append(h('div', { class: 'grid2' },
    tile(`Review mistakes: ${mistakes.length}`, 'Wrong before, newest first.', () => go('#/mistakes'), { disabled: !mistakes.length, why: 'No mistakes yet.' }),
    tile('Flagged and my notes', `${flagged.length} flagged · ${notes.length} notes`, () => go('#/flagged'))));

  const bm = p.bookmarks || [];
  const bmBox = h('div');
  const bmCard = h('div', { class: 'card' }, h('h2', { text: `Bookmarks (${bm.length})` }));
  if (!bm.length) bmCard.append(h('p', { class: 'small muted', text: 'Tap ☆ Bookmark after any answer to keep it here.' }));
  else {
    const quiz = h('button', { type: 'button', class: 'small' }, 'Quiz my bookmarks');
    quiz.addEventListener('click', () => run.ids(quiz, bm.slice().reverse(), 'bookmarks', 'Bookmarks'));
    const list = h('button', { type: 'button', class: 'small ghost' }, 'Show the list');
    list.addEventListener('click', async () => {
      list.disabled = true;
      const qs = await loadByIds(app.loader, bm, p.answers);
      bmBox.replaceChildren(h('ul', { class: 'list' }, qs.map((q) => h('li', { class: 'small', text: `${q.subject} · ${q.stem.slice(0, 110)}` }))));
    });
    bmCard.append(h('div', { class: 'row' }, quiz, list), bmBox);
  }
  main.append(bmCard);

  const weak = weakLines(p, { limit: 8 });
  const wCard = h('div', { class: 'card' }, h('h2', { text: 'Weak spots by TOS line' }));
  if (!weak.length) wCard.append(h('p', { class: 'small muted', text: 'None yet. A TOS line shows here after 3 answers, lowest accuracy first.' }));
  else {
    wCard.append(h('ul', { class: 'list' }, weak.map((w) => {
      const b = h('button', { type: 'button', class: 'small' }, 'Drill 10');
      b.addEventListener('click', () => run.drill(b, w.line, 10));
      return h('li', { class: 'line-row' }, h('span', { class: 'name' }, h('strong', { text: `${w.line.split('-')[0]} · ` }), app.tos.name(w.line)),
        h('span', { class: 'small', text: `${Math.round(w.accuracy * 100)}% of ${w.tries}` }), b);
    })));
  }
  main.append(wCard);
}
