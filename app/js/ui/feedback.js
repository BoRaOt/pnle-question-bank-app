// What the learner sees after answering: right or wrong in words and a
// symbol, why, the sources and the topic.

import { h } from './dom.js';
import { app, update } from '../app.js';
import { setNote } from '../engine/store.js';
import { lessonFor } from '../lessons.js';
import { coveredText, PICTURE_PATH } from '../engine/data.js';

export const ORIGIN_LABEL = {
  philippine: 'Philippine',
  who: 'WHO',
  us_open: 'Open or US source, not Philippine',
};
export function originLabel(o) {
  return ORIGIN_LABEL[o] || 'Other source';
}

function cap(text) {
  const t = String(text || '').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

// The one short tag shown beside the closed "Sources" button: the best
// origin among the sources (Philippine, then WHO, then open or US).
export function bestOriginTag(list) {
  const has = (o) => (list || []).some((s) => s && s.origin === o);
  if (has('philippine')) return 'Philippine';
  if (has('who')) return 'WHO';
  if (has('us_open')) return 'Not Philippine';
  return null;
}

// A "Sources (n)" toggle button, closed by default, with the best-origin
// tag beside it; the list under it shows each source's name, page and
// origin. withPage: show the page after the name (questions; cards have none).
let sourcesSeq = 0;
export function sourcesToggle(sources, { withPage = true } = {}) {
  const list = Array.isArray(sources) ? sources : [];
  if (!list.length) return null;
  const id = `src-${(sourcesSeq += 1)}`;
  const ul = h('ul', { class: 'sources', id, hidden: true }, list.map((s) =>
    h('li', {},
      String(s.name || ''),
      withPage && s.page ? `, ${s.page}` : '',
      h('span', { class: 'tag', text: originLabel(s.origin) }))));
  const btn = h('button', { type: 'button', class: 'src-toggle', 'aria-expanded': 'false', 'aria-controls': id, 'aria-label': `Sources, ${list.length}` },
    h('span', { class: 'src-label', text: `Sources (${list.length})` }), h('span', { class: 'chev', 'aria-hidden': 'true', text: '▾' }));
  btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', String(open));
    ul.hidden = !open;
  });
  const best = bestOriginTag(list);
  return h('div', { class: 'why src' },
    h('div', { class: 'src-row' }, btn,
      best ? h('span', { class: 'tag src-best' }, h('span', { class: 'sr-only', text: 'Best source: ' }), best) : null),
    ul);
}

export function sourcesBlock(q) {
  return sourcesToggle(q.sources);
}

// The question's diagram, under the stem, with its alt text written out
// (the alt text holds the same data, so the question never depends on
// seeing it) and a "Hide picture" toggle. It fits the screen width.
let pictureSeq = 0;
export function pictureSrc(file, version = app.version) {
  if (typeof file !== 'string' || !PICTURE_PATH.test(file)) return null;
  return version ? `${file}?v=${encodeURIComponent(version)}` : file;
}

export function pictureBlock(q) {
  const pic = q.picture;
  const src = pic && pictureSrc(pic.file);
  if (!src) return null;
  const alt = String(pic.alt || '');
  const id = `pic-${(pictureSeq += 1)}`;
  const img = h('img', { src, alt, loading: 'lazy', decoding: 'async' });
  const fig = h('figure', { class: 'qpic', id }, img, alt ? h('figcaption', { class: 'small', text: alt }) : null);
  img.addEventListener('error', () => {
    fig.replaceChildren(h('p', { class: 'muted small', text: 'The picture for this question could not be opened.' }), alt ? h('p', { class: 'small', text: alt }) : null);
  });
  const btn = h('button', { type: 'button', class: 'link small', 'aria-expanded': 'true', 'aria-controls': id }, 'Hide picture');
  btn.addEventListener('click', () => {
    const show = fig.hidden;
    fig.hidden = !show;
    btn.textContent = show ? 'Hide picture' : 'Show picture';
    btn.setAttribute('aria-expanded', String(show));
  });
  return h('div', { class: 'qpic-wrap' }, fig, btn);
}

// shown: result of arrangeOptions; chosen: original key the learner chose.
// conf: the learner's rating ('sure' | 'unsure' | 'guess' | null).
export function feedbackBlock(q, shown, chosen, { elaborate = true, conf = null, boostLine = null } = {}) {
  const toShown = (orig) => shown.options.find((o) => o.origKey === orig);
  const right = toShown(q.answer);
  const correct = chosen === q.answer;
  const wrongs = Array.isArray(q.wrong_option_rationales) ? q.wrong_option_rationales : [];
  const why = (orig) => (wrongs.find((w) => w.key === orig) || {}).rationale;
  const box = h('div', { class: 'feedback' });

  if (!chosen) {
    box.append(h('p', { class: 'verdict wrong', text: `– Not answered. The answer is ${right.key}.` }));
  } else if (correct) {
    box.append(h('p', { class: 'verdict right', text: `✓ Right. The answer is ${right.key}.` }));
  } else {
    box.append(h('p', { class: 'verdict wrong', text: `✗ Not right. You chose ${toShown(chosen).key}. The answer is ${right.key}.` }));
  }

  if (chosen && !correct && conf === 'sure') {
    const mine = toShown(chosen);
    box.append(h('p', { class: 'refute' }, h('strong', { text: 'You were sure, and it was not right. ' }),
      `“${mine.text}” is not the best answer: ${cap(why(chosen) || 'see the reasons below')}. The answer is “${right.text}”. This question comes back tomorrow.`));
  }
  if (correct && (conf === 'unsure' || conf === 'guess')) {
    box.append(h('p', { class: 'small', text: `Right, but you marked it “${conf === 'guess' ? 'Guess' : 'Unsure'}”, so it comes back soon, like a miss.` }));
  }

  box.append(h('div', { class: 'why' },
    h('h3', { text: `Why ${right.key} is right` }),
    h('p', {}, h('strong', { text: `${right.key}. ${right.text}` })),
    h('p', { text: q.rationale || '' })));

  // Why each wrong option is wrong: the learner's choice first.
  const others = shown.options.filter((o) => o.origKey !== q.answer)
    .sort((x, y) => (y.origKey === chosen) - (x.origKey === chosen));
  if (others.length) {
    box.append(h('div', { class: 'why' },
      h('h3', { text: 'Why the other options are not right' }),
      h('ul', { class: 'why-list' }, others.map((o) => h('li', {},
        h('strong', { text: `${o.key}. ${o.text}${o.origKey === chosen ? ' (your answer)' : ''}: ` }),
        cap(why(o.origKey) || 'No reason is given for this option.'))))));
  }

  const src = sourcesBlock(q);
  if (src) box.append(src);
  // "Covered in": where the topic is taught in the video series (no link).
  const covered = coveredText(q.lesson_id, app.videos);
  if (covered) box.append(h('p', { class: 'covered small', text: covered }));
  else if (q.lesson_title) box.append(h('p', {}, h('strong', { text: 'Topic: ' }), String(q.lesson_title)));
  // MINI-LESSON PLUG-IN POINT: lessonFor() returns null until data/lessons has lessons.
  const lesson = !correct ? lessonFor(q) : null;
  if (lesson) box.append(h('div', { class: 'mini-slot' }, lesson));
  if (boostLine) {
    box.append(h('p', { class: 'banner warn' }, h('strong', { text: 'Second miss on this TOS line this week. ' }),
      `Three more questions from “${boostLine}” are added to your reviews over the next three days.`));
  }

  if (elaborate && chosen && !correct) box.append(elaborationBox(q));
  return box;
}

// Optional: explain in your own words. Saved in My notes. Never scored.
export function elaborationBox(q) {
  const existing = (app.progress.answers[q.id] || {}).note || '';
  const id = `note-${q.id}`;
  const area = h('textarea', { id, rows: '3', maxlength: '2000' });
  area.value = existing;
  const status = h('p', { class: 'small muted', 'aria-live': 'polite' });
  const save = h('button', { type: 'button' }, 'Save to my notes');
  save.addEventListener('click', () => {
    update((p) => setNote(p, q, area.value));
    status.textContent = area.value.trim() ? 'Saved in My notes.' : 'Note cleared.';
  });
  const wrap = h('details', { class: 'card', open: existing ? true : null },
    h('summary', { text: 'In your own words, why is the answer right? (optional)' }),
    h('label', { for: id, class: 'small' }, 'Write a line or two. You can skip this.'),
    area,
    h('div', { class: 'actions' }, save),
    status);
  return wrap;
}
