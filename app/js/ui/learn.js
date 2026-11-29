// The Learn tab: the Table of Specifications (TOS) by subject, with each
// line's exam items, questions, the learner's accuracy and a "Drill 10"
// button; search by line name or question topic (lesson_title).
// Flashcards: a section per subject and per TOS line (study mode in
// ui/cards.js). Lessons do not exist yet (see app/js/lessons.js).

import { h, plural } from './dom.js';
import { app } from '../app.js';
import { SUBJECTS, SUBJECT_SHORT } from '../engine/tos.js';
import { lineStats } from '../engine/stats.js';
import { run } from './actions.js';
import { tabHeader } from './tabs.js';
import { lessonsAvailable } from '../lessons.js';
import { startCardStudy } from './cards.js';
import { cardCounts, dueCardIds } from '../engine/cards.js';

function items(id) {
  const w = app.tos.weight[id] || 0;
  return w >= 10 ? Math.round(w) : Math.round(w * 10) / 10;
}

function lineRow(id, stats) {
  const l = app.tos.byId.get(id) || {};
  const st = stats[id];
  const b = h('button', { type: 'button', class: 'small' }, 'Drill 10');
  b.addEventListener('click', () => run.drill(b, id, 10));
  return h('li', { class: 'line-row' },
    h('span', { class: 'name' }, app.tos.name(id),
      h('span', { class: 'small muted', text: ` · about ${items(id)} exam items · ${plural(l.questions || 0, 'question')}${st ? ` · ${Math.round(st.accuracy * 100)}% right of ${st.tries}` : ''}` })),
    b);
}

export function learnScreen(main, subject) {
  const s = SUBJECTS.includes(subject) ? subject : 'NP1';
  tabHeader(main, 'Learn', 'learn');
  if (!lessonsAvailable(app.index)) {
    main.append(h('div', { class: 'card' }, h('h2', { text: 'Lessons are coming later' }),
      h('p', { class: 'small', text: 'For now, every answer shows why each option is right or wrong, its sources and where the topic is covered in the videos.' })));
  }
  const search = h('input', { type: 'search', id: 'learn-q', placeholder: 'Search TOS lines and question topics', 'aria-label': 'Search TOS lines and question topics' });
  const results = h('div', { 'aria-live': 'polite' });
  main.append(search, results);
  main.append(h('div', { class: 'seg', role: 'group', 'aria-label': 'Subject', style: null },
    SUBJECTS.map((x) => h('a', { href: `#/learn/${x}`, 'aria-current': x === s ? 'page' : null }, x))));

  const stats = lineStats(app.progress, s);
  const card = h('section', { class: 'card', 'aria-labelledby': 'tos-h' },
    h('h2', { id: 'tos-h', text: `${s}: ${SUBJECT_SHORT[s]}` }),
    h('p', { class: 'small muted', text: `${app.tos.subjectName(s)}. About 100 exam items in all; ${plural(app.index.subjects[s] ? app.index.subjects[s].questions : 0, 'practice question')} here.` }));
  const level = (x) => (app.tos.byId.get(x) || {}).level;
  let lastHead = null;
  let ul = h('ul', { class: 'list' });
  for (const id of app.tos.linesOf(s)) {
    const path = app.tos.path(id);
    const head = [...path].reverse().find((x) => x !== id && ['topic', 'subtopic'].includes(level(x)))
      || [...path].reverse().find((x) => x !== id && level(x) === 'part') || null;
    if (head !== lastHead) {
      if (ul.childNodes.length) card.append(ul);
      ul = h('ul', { class: 'list' });
      if (head) card.append(h('h3', { class: 'group-head', text: app.tos.name(head) }));
      lastHead = head;
    }
    ul.append(lineRow(id, stats));
  }
  if (ul.childNodes.length) card.append(ul);
  main.append(flashcardSection(s));
  main.append(card);
  main.append(h('p', { class: 'small' }, h('a', { href: '#/about' }, 'About, sources and licences'), ' · ', h('a', { href: '#/profiles' }, 'Profiles'), ' · ', h('a', { href: '#/settings' }, 'Export or import progress')));

  let timer = null;
  search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => doSearch(search.value, results), 150);
  });
}

// Flashcards of one subject: a count, a study button and one row per TOS line.
function flashcardSection(s) {
  const fc = (app.index.flashcards && app.index.flashcards.subjects && app.index.flashcards.subjects[s]) || { cards: 0, tos_lines: {} };
  const box = h('section', { class: 'card', 'aria-labelledby': 'fc-h' }, h('h2', { id: 'fc-h', text: `Flashcards: ${s} (${fc.cards || 0})` }));
  if (!fc.cards) {
    box.append(h('p', { class: 'small muted', text: `No flashcards for ${s} yet. They are written from the video lessons and added as the videos come out.` }));
    return box;
  }
  const now = Date.now();
  const due = dueCardIds(app.progress, now).filter((id) => id.startsWith(`FC-${s}-`)).length;
  const cc = cardCounts({ cards: Object.fromEntries(Object.entries(app.progress.cards || {}).filter(([id]) => id.startsWith(`FC-${s}-`))) }, fc.cards, now);
  box.append(h('p', { class: 'small muted', text: `${cc.seen} seen · ${due} due · ${cc.fresh} new. Flip a card, then rate it: Knew it, Not sure or Missed.` }));
  const all = h('button', { type: 'button', class: 'primary' }, `Study 10 ${s} flashcards`);
  all.addEventListener('click', () => startCardStudy({ subject: s, title: `${s} flashcards`, btn: all }));
  box.append(h('div', { class: 'row' }, all));
  const det = h('details', {}, h('summary', { text: 'By Table of Specifications (TOS) line' }));
  const ul = h('ul', { class: 'list' });
  for (const [line, n] of Object.entries(fc.tos_lines || {}).sort((a, b) => app.tos.order(a[0]) - app.tos.order(b[0]))) {
    const b = h('button', { type: 'button', class: 'small' }, 'Study');
    b.addEventListener('click', () => startCardStudy({ subject: s, line, n: 20, title: `Flashcards: ${app.tos.name(line)}`.slice(0, 90), btn: b }));
    ul.append(h('li', { class: 'line-row' }, h('span', { class: 'name' }, app.tos.name(line), h('span', { class: 'small muted', text: ` · ${plural(n, 'card')}` })), b));
  }
  det.append(ul);
  box.append(det);
  return box;
}

// Line names are searched at once. Question topics are searched in the
// subjects already opened on this device; a button opens the rest.
function doSearch(text, box) {
  const t = String(text || '').trim().toLowerCase();
  if (t.length < 2) {
    box.replaceChildren();
    return;
  }
  const allStats = lineStats(app.progress, null);
  const lines = app.tos.drillLines.filter((id) => app.tos.name(id).toLowerCase().includes(t)).slice(0, 40);
  const topics = new Map(); // lesson_title -> { line, n }
  for (const id of app.tos.drillLines) {
    if (!app.loader.loaded(id)) continue;
    for (const q of app.loader.cached(id) || []) {
      if (q.lesson_title && q.lesson_title.toLowerCase().includes(t)) {
        const k = `${q.tos_line}|${q.lesson_title}`;
        if (!topics.has(k)) topics.set(k, { line: q.tos_line, title: q.lesson_title, n: 0 });
        topics.get(k).n += 1;
      }
    }
  }
  const missing = SUBJECTS.filter((s) => app.tos.linesOf(s).some((id) => !app.loader.loaded(id)));
  const out = h('div', { class: 'card' }, h('h2', { text: `${plural(lines.length, 'TOS line')} and ${plural(topics.size, 'question topic')}` }));
  if (lines.length) out.append(h('ul', { class: 'list' }, lines.map((id) => lineRow(id, allStats))));
  if (topics.size) {
    out.append(h('h3', { text: 'Question topics' }), h('ul', { class: 'list' }, [...topics.values()].slice(0, 40).map((x) => {
      const b = h('button', { type: 'button', class: 'small' }, 'Drill 10');
      b.addEventListener('click', () => run.drill(b, x.line, 10));
      return h('li', { class: 'line-row' }, h('span', { class: 'name' }, x.title, h('span', { class: 'small muted', text: ` · ${app.tos.name(x.line)} · ${plural(x.n, 'question')}` })), b);
    })));
  }
  if (missing.length) {
    const more = h('button', { type: 'button', class: 'small ghost' }, `Also search the topics of ${missing.join(', ')} (opens their questions)`);
    more.addEventListener('click', async () => {
      more.disabled = true;
      more.textContent = 'Opening…';
      for (const s of missing) await app.loader.loadSubject(s);
      doSearch(text, box);
    });
    out.append(h('p', {}, more));
  }
  box.replaceChildren(out);
}
