// The Progress tab: practice scores (TOS-weighted readiness meter) per
// subject and for all five, warning lines, accuracy by TOS line, streak,
// study time and exam history. Practice scores, not a prediction.

import { h, bar, pct, plural } from './dom.js';
import { app } from '../app.js';
import { SUBJECTS, SUBJECT_SHORT } from '../engine/tos.js';
import { readiness, lineStats, weakLines, subjectTotals, PASS_AVERAGE, PASS_FLOOR, SUBJECT_WARN, AVERAGE_WARN, MIN_ANSWERS } from '../engine/stats.js';
import { streak } from '../engine/plan.js';
import { dayKey, addDays } from '../engine/util.js';
import { tabHeader } from './tabs.js';
import { cardCounts } from '../engine/cards.js';

export function readinessBlock(subjects = SUBJECTS, { showAverage = true } = {}) {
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

function minutes(ms) {
  return Math.round((ms || 0) / 60000);
}

export function progressScreen(main) {
  const p = app.progress;
  const now = Date.now();
  tabHeader(main, 'Progress', 'progress');
  main.append(readinessBlock());

  const days = p.days || {};
  const all = Object.values(days);
  const answered = all.reduce((a, d) => a + (d.n || 0), 0);
  const right = all.reduce((a, d) => a + (d.ok || 0), 0);
  const totalMs = all.reduce((a, d) => a + (d.ms || 0), 0);
  const seen = Object.values(p.answers).filter((a) => a && a.n).length;
  main.append(h('div', { class: 'grid2' },
    h('div', { class: 'card' }, h('h2', { text: 'Streak' }), h('p', { class: 'big-num', text: String(streak(p, now)) }), h('p', { class: 'small muted', text: 'study days in a row (rest days do not break it)' })),
    h('div', { class: 'card' }, h('h2', { text: 'Study time' }), h('p', { class: 'big-num', text: `${Math.floor(minutes(totalMs) / 60)} h ${minutes(totalMs) % 60} min` }),
      h('p', { class: 'small muted', text: `${plural(answered, 'answer')} logged${answered ? `, ${pct(right / answered)} right` : ''} · ${seen} of ${app.index.total} questions seen` }))));
  const totalCards = (app.index.flashcards && app.index.flashcards.total) || 0;
  if (totalCards) {
    const cc = cardCounts(p, totalCards, now);
    main.append(h('div', { class: 'card' }, h('h2', { text: 'Flashcards' }),
      h('p', { text: `${cc.seen} of ${totalCards} cards seen · ${cc.due} due · ${cc.retired} retired` })));
  }

  const bars = h('div', { class: 'daybars', role: 'img' });
  const labels = h('div', { class: 'daylabels', 'aria-hidden': 'true' });
  const list = [];
  let max = 1;
  for (let j = 13; j >= 0; j--) {
    const k = addDays(dayKey(now), -j);
    const m = minutes((days[k] || {}).ms);
    list.push([k, m]);
    max = Math.max(max, m);
  }
  for (const [k, m] of list) {
    const b = h('span', { title: `${k}: ${m} min` });
    b.style.height = `${(100 * m) / max}%`;
    bars.append(b);
    labels.append(h('span', { text: k.slice(8) }));
  }
  bars.setAttribute('aria-label', `Minutes studied per day, last 14 days: ${list.map(([k, m]) => `${k.slice(5)} ${m}`).join(', ')}`);
  main.append(h('div', { class: 'card' }, h('h2', { text: 'Minutes per day (last 14 days)' }), bars, labels));

  for (const s of SUBJECTS) {
    const t = subjectTotals(p, s);
    const total = app.index.subjects[s] ? app.index.subjects[s].questions : 0;
    const sec = h('section', { class: 'card' }, h('h2', { text: `${s}: ${SUBJECT_SHORT[s]}` }),
      h('p', { text: `${t.seen} of ${total} questions seen · ${t.tries ? `${pct(t.accuracy)} of answers right` : 'no answers yet'}` }));
    const stats = Object.values(lineStats(p, s)).sort((a, b) => a.accuracy - b.accuracy);
    if (stats.length) {
      const weak = weakLines(p, { subject: s, limit: 3 });
      if (weak.length) sec.append(h('p', { class: 'small' }, h('strong', { text: 'Lowest: ' }), weak.map((w) => `${app.tos.name(w.line)} (${pct(w.accuracy)})`).join('; ')));
      sec.append(h('details', {}, h('summary', { text: 'Accuracy by TOS line' }),
        h('div', { class: 'tbl-wrap' }, h('table', {},
          h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'TOS line' }), h('th', { scope: 'col', class: 'num', text: 'Seen' }), h('th', { scope: 'col', class: 'num', text: 'Right' }))),
          h('tbody', {}, stats.map((l) => h('tr', {},
            h('td', {}, h('a', { href: `#/drill/${s}/${encodeURIComponent(l.line)}` }, app.tos.name(l.line))),
            h('td', { class: 'num', text: String(l.seen) }),
            h('td', { class: 'num', text: pct(l.accuracy) }))))))));
    }
    main.append(sec);
  }

  const exams = (p.exams || []).slice().reverse();
  main.append(h('h2', { text: 'Exam history' }));
  main.append(exams.length ? h('ul', { class: 'list' }, exams.slice(0, 20).map((x) => h('li', {},
    h('strong', { text: `${new Date(x.t).toLocaleDateString()} · ${x.kind === 'mock' ? 'Full mock' : 'Timed part exam'}: ` }),
    x.parts.map((q) => `${q.subject} ${q.right}/${q.total}`).join(', '),
    x.kind === 'mock' && typeof x.average === 'number' ? ` · average ${x.average}% ${x.pass ? '(meets the pass rule)' : '(below the pass rule)'}` : ''))) : h('p', { class: 'muted', text: 'No timed exams yet.' }));

  const sessions = p.sessions || [];
  main.append(h('h2', { text: 'Recent practices' }));
  main.append(sessions.length ? h('ul', {}, sessions.map((x) => h('li', { text: `${new Date(x.t).toLocaleDateString()} · ${x.mode}: ${x.right} of ${x.total}` }))) : h('p', { class: 'muted', text: 'None yet.' }));
  main.append(h('div', { class: 'card' }, h('h2', { text: 'Your data' }),
    h('p', { class: 'small muted', text: 'Progress stays on this device, per profile. Save it as a file to move it or keep a copy.' }),
    h('div', { class: 'row' }, h('a', { class: 'btn small', href: '#/settings' }, 'Export or import'), h('a', { class: 'btn small ghost', href: '#/profiles' }, 'Profiles'), h('a', { class: 'btn small ghost', href: '#/about' }, 'About'))));
}
