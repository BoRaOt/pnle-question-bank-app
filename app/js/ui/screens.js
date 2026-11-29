// Topic drill page, mistakes, flagged and notes, profiles.

import { h, pct, announce, plural } from './dom.js';
import { app, update, go, loadProfile } from '../app.js';
import { SUBJECTS } from '../engine/tos.js';
import { lineStats } from '../engine/stats.js';
import { mistakeIds, loadByIds } from '../engine/select.js';
import { setFlag } from '../engine/store.js';
import { run, loadError } from './actions.js';

export function drillScreen(main, s, line) {
  if (line) {
    if (!app.tos.has(line) || !app.tos.drillLines.includes(line)) {
      main.append(h('h1', { text: 'Topic not found' }), h('p', {}, h('a', { href: '#/drill' }, 'Back to Topic drill')));
      return;
    }
    main.append(h('h1', { text: 'Topic drill' }), h('p', { text: app.tos.name(line) }));
    main.append(h('div', { class: 'stack' }, [5, 10, 20].map((n) => {
      const btn = h('button', { type: 'button', class: `wide${n === 10 ? ' primary' : ''}` }, `Start ${n} questions`);
      btn.addEventListener('click', () => run.drill(btn, line, n));
      return btn;
    })));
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
  btn.addEventListener('click', () => run.mistakes(btn, ids));
  const sure = ids.filter((id) => app.progress.answers[id].sw);
  main.append(btn);
  if (sure.length) {
    const b2 = h('button', { type: 'button', class: 'wide' }, `Practice the ${plural(sure.length, 'one')} you were sure of but got wrong`);
    b2.addEventListener('click', () => run.mistakes(b2, sure, 'Sure but wrong'));
    main.append(h('div', { class: 'stack' }, b2));
  }
}

export async function flaggedScreen(main) {
  main.append(h('h1', { text: 'Flagged questions and my notes' }));
  const answers = app.progress.answers;
  const flagged = Object.keys(answers).filter((id) => answers[id].f);
  const noted = Object.keys(answers).filter((id) => answers[id].note);
  const btn = h('button', { type: 'button', class: 'primary wide', disabled: !flagged.length }, flagged.length ? `Practice ${Math.min(20, flagged.length)} flagged` : 'No flagged questions yet');
  btn.addEventListener('click', () => run.ids(btn, flagged, 'flagged', 'Flagged questions'));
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
          isCur ? null : h('button', { type: 'button', class: 'primary', onclick: () => { app.store.setCurrent(p.id); loadProfile(); go('#/today'); } }, 'Use this profile'),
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
    go('#/today');
  });
  main.append(form);
}
