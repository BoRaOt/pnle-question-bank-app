// Flashcards: the study screen and the card face used in Learn, Review,
// Today and Rapid fire. Show the front, flip (tap or Space), then rate
// "Knew it", "Not sure" or "Missed" (or 1, 2, 3). The back shows the
// sources, the TOS line and where the topic is covered in the videos.
// Screen readers hear the front, then the back after flipping (aria-live).

import { h, clear, announce, toast, plural } from './dom.js';
import { app, update, go } from '../app.js';
import { rateCard, studyQueue, dueCardIds, RATINGS, CARD_TYPES, PLAN_CARDS } from '../engine/cards.js';
import { coveredText } from '../engine/data.js';
import { addSession, markDone } from '../engine/store.js';
import { originLabel } from './feedback.js';

let keyHandler = null;

// The "Covered in" line, or nothing when the pointer is missing.
export function coveredLine(lessonId) {
  const text = coveredText(lessonId, app.videos);
  return text ? h('p', { class: 'covered small', text }) : null;
}

export function cardSources(card) {
  const list = Array.isArray(card.sources) ? card.sources : [];
  if (!list.length) return null;
  return h('div', { class: 'why' }, h('h3', { text: list.length > 1 ? 'Sources' : 'Source' }),
    h('ul', { class: 'sources' }, list.map((s) => h('li', {}, String(s.name || ''), h('span', { class: 'tag', text: originLabel(s.origin) })))));
}

// One card. flipped: show the back. onFlip: called by the flip button.
export function cardFace(card, { flipped = false, onFlip = null } = {}) {
  const type = CARD_TYPES[card.type] || 'Card';
  const box = h('section', { class: `flashcard${flipped ? ' flipped' : ''}`, 'aria-label': `Flashcard, ${type}` });
  box.append(h('p', { class: 'small muted', text: `${type} · ${card.subject}` }),
    h('p', { class: 'card-side small muted', text: 'Front' }),
    h('h2', { class: 'card-front', id: 'card-front', tabindex: '-1', text: card.front }));
  const live = h('div', { class: 'card-back-wrap', 'aria-live': 'polite' });
  if (flipped) {
    live.append(h('p', { class: 'card-side small muted', text: 'Back' }),
      h('p', { class: 'card-back', text: card.back }),
      h('p', { class: 'small' }, h('strong', { text: 'Table of Specifications (TOS) line: ' }), app.tos ? app.tos.name(card.tos_line) : card.tos_line),
      cardSources(card),
      coveredLine(card.lesson_id));
  }
  box.append(live);
  if (!flipped && onFlip) {
    box.append(h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary grow', id: 'flip', onclick: onFlip }, 'Flip the card (Space)')));
  }
  return box;
}

export function ratingButtons(onRate) {
  return h('div', { class: 'conf', role: 'group', 'aria-labelledby': 'rate-q' },
    h('p', { id: 'rate-q' }, h('strong', { text: 'How did you do?' })),
    h('div', { class: 'row' }, RATINGS.map(([r, label, k], i) => h('button', { type: 'button', class: i === 0 ? 'primary' : '', 'data-rate': r, onclick: () => onRate(r) }, `${label} (${k})`))));
}

// Start a study session of cards.
export function startCards({ title, cards, taskKey = null }) {
  if (!cards.length) {
    toast('There are no flashcards for this choice right now.');
    return false;
  }
  app.cardSession = { title, cards, i: 0, flipped: false, rated: [], taskKey, started: Date.now() };
  go('#/cards');
  return true;
}

// Due cards first, then new ones; optionally one subject or one TOS line.
export async function startCardStudy({ subject = null, line = null, n = PLAN_CARDS, title = 'Flashcards', taskKey = null, btn = null } = {}) {
  if (btn) btn.disabled = true;
  try {
    let cards = subject ? await app.loader.loadCards(subject) : await app.loader.allCards();
    if (line) cards = cards.filter((c) => c.tos_line === line);
    return startCards({ title, cards: studyQueue(cards, app.progress, Date.now(), n), taskKey });
  } catch (err) {
    toast(`The flashcards could not be opened: ${err.message}`);
    return false;
  } finally {
    if (btn) btn.disabled = false;
  }
}

export async function startDueCards(btn, n = 30, taskKey = null) {
  if (btn) btn.disabled = true;
  try {
    await app.loader.allCards();
    const ids = dueCardIds(app.progress, Date.now()).slice(0, n);
    return startCards({ title: 'Due flashcards', cards: ids.map((id) => app.loader.card(id)).filter(Boolean), taskKey });
  } finally {
    if (btn) btn.disabled = false;
  }
}

export function leaveCards() {
  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = null;
}

export function cardsScreen(main) {
  const s = app.cardSession;
  if (!s) {
    main.append(h('h1', { text: 'No flashcards open' }), h('p', {}, h('a', { href: '#/learn' }, 'Go to Learn')));
    return;
  }
  if (!keyHandler) {
    keyHandler = (e) => {
      const cs = app.cardSession;
      if (!cs || cs.done || e.altKey || e.ctrlKey || e.metaKey) return;
      const tag = (e.target && e.target.tagName) || '';
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
      if ((e.key === ' ' || e.code === 'Space') && !cs.flipped) {
        e.preventDefault();
        flip(main);
      } else if (cs.flipped && ['1', '2', '3'].includes(e.key)) {
        e.preventDefault();
        rate(main, RATINGS[Number(e.key) - 1][0]);
      }
    };
    document.addEventListener('keydown', keyHandler);
  }
  render(main);
}

function render(main) {
  const s = app.cardSession;
  clear(main);
  if (s.done) return summary(main);
  const card = s.cards[s.i];
  main.append(h('div', { class: 'qhead' }, h('span', { text: s.title }), h('span', { text: `Card ${s.i + 1} of ${s.cards.length}` })));
  const pb = h('span');
  pb.style.width = `${(100 * s.i) / s.cards.length}%`;
  main.append(h('div', { class: 'progressbar', 'aria-hidden': 'true' }, pb));
  main.append(h('h1', { class: 'sr-only', text: 'Flashcards' }));
  main.append(cardFace(card, { flipped: s.flipped, onFlip: () => flip(main) }));
  if (s.flipped) main.append(ratingButtons((r) => rate(main, r)));
  main.append(h('div', { class: 'actions' }, h('button', { type: 'button', class: 'ghost', onclick: () => finish(main) }, 'End')));
  main.append(h('p', { class: 'small muted', text: 'Keys: Space to flip, then 1 Knew it, 2 Not sure, 3 Missed. Cards you missed or were not sure of come back after 1, 3, 7 and 14 days.' }));
}

function flip(main) {
  const s = app.cardSession;
  if (s.flipped) return;
  s.flipped = true;
  render(main);
  const first = main.querySelector('[data-rate]');
  if (first) first.focus();
}

function rate(main, rating) {
  const s = app.cardSession;
  if (!s.flipped || s.done) return;
  const card = s.cards[s.i];
  update((p) => rateCard(p, card, rating, Date.now()));
  s.rated.push({ card, rating });
  announce(RATINGS.find((r) => r[0] === rating)[1]);
  s.flipped = false;
  s.i += 1;
  if (s.i >= s.cards.length) return finish(main);
  render(main);
  const f = main.querySelector('#card-front');
  if (f) f.focus();
}

function finish(main) {
  const s = app.cardSession;
  if (!s.done) {
    s.done = true;
    leaveCards();
    const knew = s.rated.filter((x) => x.rating === 'knew').length;
    if (s.rated.length) {
      update((p) => {
        let out = addSession(p, { t: Date.now(), mode: 'Flashcards', right: knew, total: s.rated.length });
        if (s.taskKey) out = markDone(out, s.taskKey);
        return out;
      });
    }
  }
  summary(main);
}

function summary(main) {
  const s = app.cardSession;
  clear(main);
  const count = (r) => s.rated.filter((x) => x.rating === r).length;
  main.append(h('h1', { text: 'Flashcards: done' }),
    h('div', { class: 'card' },
      h('p', { class: 'big-num', text: `${count('knew')} / ${s.rated.length}` }),
      h('p', { text: `Knew it: ${count('knew')} · Not sure: ${count('unsure')} · Missed: ${count('missed')}` }),
      h('p', { class: 'small muted', text: `${plural(count('unsure') + count('missed'), 'card')} will come back for review.` })));
  main.append(h('div', { class: 'actions' },
    h('button', { type: 'button', class: 'primary', onclick: (e) => startCardStudy({ btn: e.currentTarget }) }, 'More flashcards'),
    h('a', { class: 'btn', href: '#/learn' }, 'Back to Learn')));
}
