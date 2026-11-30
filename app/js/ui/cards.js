// Flashcards: the study screen and the card face used in Learn, Review,
// Today and Rapid fire. Show the front, flip (tap or Space), then rate
// "Knew it", "Not sure" or "Missed" (or 1, 2, 3). The back replaces the
// front; tapping again turns it back. The back shows the sources, the TOS
// line and where the topic is covered in the videos. Screen readers hear
// the front, then the back after turning (aria-live).

import { h, clear, announce, toast, plural } from './dom.js';
import { app, update, go } from '../app.js';
import { rateCard, studyQueue, dueCardIds, RATINGS, CARD_TYPES, PLAN_CARDS } from '../engine/cards.js';
import { coveredText } from '../engine/data.js';
import { addSession, markDone } from '../engine/store.js';
import { sourcesToggle } from './feedback.js';

let keyHandler = null;

// The "Covered in" line, or nothing when the pointer is missing.
export function coveredLine(lessonId) {
  const text = coveredText(lessonId, app.videos);
  return text ? h('p', { class: 'covered small', text }) : null;
}

export function cardSources(card) {
  return sourcesToggle(card.sources, { withPage: false });
}

// Text with an end mark, for the card's accessible name.
const sentence = (t) => (/[.?!]$/.test(String(t).trim()) ? String(t).trim() : `${String(t).trim()}.`);

// One card, two faces: only one face is visible (and in the accessibility
// tree) at a time. Tapping a face (anywhere but its Sources button) or the
// "Flip" button turns the card over (a 3D turn, or a short fade when motion
// is reduced). Each face holds a focusable "card" button (.card-tap) with a
// name; on the back, the Sources toggle and the "Covered in" line sit after
// it, so the keyboard order is card, Sources, rating buttons. flipped: start
// on the back. onFlip(source): called on a turn, source is 'card' or
// 'button'. Both faces sit in one grid cell, so the card is as tall as the
// taller face and nothing jumps when it turns.
export function cardFace(card, { flipped = false, onFlip = null } = {}) {
  const type = CARD_TYPES[card.type] || 'Card';
  const frontTap = h('div', { class: 'card-tap', role: 'button', 'data-face': 'front', 'aria-label': `Flashcard, front: ${sentence(card.front)} Turn over.` },
    h('p', { class: 'card-side small muted', text: 'Front' }),
    h('p', { class: 'card-front', id: 'card-front', text: card.front }),
    h('p', { class: 'card-hint small muted', text: 'Tap the card to turn it over' }));
  const covered = coveredLine(card.lesson_id);
  if (covered) covered.id = 'card-covered';
  const backTap = h('div', { class: 'card-tap', role: 'button', 'data-face': 'back', 'aria-label': `Flashcard, back: ${sentence(card.back)} Turn over.`, 'aria-describedby': covered ? 'card-details card-covered' : 'card-details' },
    h('p', { class: 'card-side small muted', text: 'Back' }),
    h('p', { class: 'card-back', text: card.back }),
    h('div', { class: 'card-details', id: 'card-details' },
      h('p', { class: 'small' }, h('strong', { text: 'Table of Specifications (TOS) line: ' }), app.tos ? app.tos.name(card.tos_line) : card.tos_line)));
  const front = h('div', { class: 'card-face face-front', 'data-face': 'front' }, frontTap);
  const back = h('div', { class: 'card-face face-back', 'data-face': 'back' }, backTap, cardSources(card), covered);
  const inner = h('div', { class: 'flashcard' }, front, back);
  const box = h('section', { class: 'flashcard-wrap', 'aria-label': `Flashcard, ${type}` },
    h('p', { class: 'small muted', text: `${type} · ${card.subject}` }),
    h('div', { class: 'flashcard-stage' }, inner),
    h('div', { class: 'sr-only card-live', 'aria-live': 'polite' }));
  for (const face of [front, back]) {
    // The Sources toggle opens and closes its list; it never turns the card.
    face.addEventListener('click', (e) => {
      if (e.target.closest('.src')) return;
      if (onFlip) onFlip('card');
    });
  }
  for (const tap of [frontTap, backTap]) {
    tap.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (onFlip) onFlip('card');
      }
    });
  }
  if (onFlip) {
    box.append(h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary grow', id: 'flip', onclick: () => onFlip('button') }, 'Flip the card (Space)')));
  }
  turnCard(box, flipped, { quiet: true });
  return box;
}

// Show one face and hide the other (aria-hidden, inert, not focusable).
// Unless quiet, the back text is read out through the card's live region.
// Returns the visible face's card button.
export function turnCard(box, toBack, { quiet = false } = {}) {
  const inner = box.querySelector('.flashcard');
  const shown = box.querySelector(toBack ? '.face-back' : '.face-front');
  const hidden = box.querySelector(toBack ? '.face-front' : '.face-back');
  inner.classList.toggle('flipped', toBack);
  shown.removeAttribute('aria-hidden');
  shown.removeAttribute('inert');
  shown.querySelector('.card-tap').setAttribute('tabindex', '0');
  hidden.setAttribute('aria-hidden', 'true');
  hidden.setAttribute('inert', '');
  hidden.querySelector('.card-tap').setAttribute('tabindex', '-1');
  if (!quiet) {
    const live = box.querySelector('.card-live');
    live.textContent = toBack ? `Back: ${shown.querySelector('.card-back').textContent}` : '';
  }
  return shown.querySelector('.card-tap');
}

// Turn the card on screen and put the rating buttons under it once the
// back has been seen. state: { flipped, seen }. Focus stays where the turn
// came from: the card face, the Flip button, or (by key, to the back) the
// first rating button.
export function flipInPlace(main, state, source, onRate) {
  const box = main.querySelector('.flashcard-wrap');
  if (!box) return;
  state.flipped = !state.flipped;
  if (state.flipped) state.seen = true;
  const shown = turnCard(box, state.flipped);
  if (state.seen && !main.querySelector('[data-rate]')) box.after(ratingButtons(onRate));
  if (source === 'button') main.querySelector('#flip').focus();
  else if (source === 'key' && state.flipped) main.querySelector('[data-rate]').focus();
  else shown.focus({ preventScroll: source === 'card' });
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
  app.cardSession = { title, cards, i: 0, flipped: false, seen: false, rated: [], taskKey, started: Date.now() };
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
      if (e.defaultPrevented) return;
      if ((e.key === ' ' || e.code === 'Space') && !/^(BUTTON|A)$/.test(tag)) {
        e.preventDefault();
        flip(main, 'key');
      } else if (cs.seen && ['1', '2', '3'].includes(e.key)) {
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
  main.append(cardFace(card, { flipped: s.flipped, onFlip: (src) => flip(main, src) }));
  if (s.seen) main.append(ratingButtons((r) => rate(main, r)));
  main.append(h('div', { class: 'actions' }, h('button', { type: 'button', class: 'ghost', onclick: () => finish(main) }, 'End')));
  main.append(h('p', { class: 'small muted', text: 'Keys: Space or Enter turns the card over, then 1 Knew it, 2 Not sure, 3 Missed. Cards you missed or were not sure of come back after 1, 3, 7 and 14 days.' }));
}

function flip(main, source) {
  const s = app.cardSession;
  if (!s || s.done) return;
  flipInPlace(main, s, source, (r) => rate(main, r));
}

function rate(main, rating) {
  const s = app.cardSession;
  if (!s.seen || s.done) return;
  const card = s.cards[s.i];
  update((p) => rateCard(p, card, rating, Date.now()));
  s.rated.push({ card, rating });
  announce(RATINGS.find((r) => r[0] === rating)[1]);
  s.flipped = false;
  s.seen = false;
  s.i += 1;
  if (s.i >= s.cards.length) return finish(main);
  render(main);
  const f = main.querySelector('.face-front .card-tap');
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
