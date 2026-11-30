// Stage 7 tests: the two-day full mock, "Covered in" pointers, rest days,
// diagrams, flashcards (scheduling, retirement, migration, import, rapid
// fire, offline cache, wording) and the new data files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { DAY, dayKey, startOfDay } from '../app/js/engine/util.js';
import { buildTos, SUBJECTS } from '../app/js/engine/tos.js';
import { createLoader, allDataPaths, picturePaths, coveredText, PICTURE_PATH, PATHS, isSafePath } from '../app/js/engine/data.js';
import { newProgress, migrateProgress, createStore, memoryStorage } from '../app/js/engine/store.js';
import * as X from '../app/js/engine/exam.js';
import * as C from '../app/js/engine/cards.js';
import { buildDayPlan } from '../app/js/engine/plan.js';
import { exportProfile, readImport, sanitizeProgress, mergeProgress } from '../app/js/engine/transfer.js';
import { LADDER, RETIRE_AFTER } from '../app/js/engine/review.js';
import { read, walk, rel, ROOT } from './helpers.mjs';
import { BANNED } from './text.test.mjs';

const root = new URL('../', import.meta.url);
const realGet = async (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const tos = buildTos(await realGet('data/outline/tos.json'));
const index = await realGet('data/questions/index.json');
const T0 = Date.parse('2027-01-04T09:00:00'); // a Monday

function allQuestions() {
  const out = [];
  for (const f of walk(join(ROOT, 'data/questions')).map(rel).filter((p) => /NP\d\/.+\.json$/.test(p))) out.push(...JSON.parse(read(f)).questions);
  return out;
}
function allCardsFromFiles() {
  const out = [];
  for (const s of SUBJECTS) if (existsSync(join(ROOT, PATHS.cards(s)))) out.push(...JSON.parse(read(PATHS.cards(s))).cards);
  return out;
}
const fill = (ex) => {
  // A part with questions, as fillMockPart would make it (no data needed here).
  const parts = ex.parts.slice();
  parts[ex.pi] = { ...parts[ex.pi], ids: ['Q-X'], lines: { 'Q-X': 'NP1-A-I-A' }, order: {}, answers: {}, flags: {}, ms: {}, i: 0, elapsed: 0, limit: 7200, done: false, source: ex.set };
  return { ...ex, parts };
};

// ---------- B1: the two-day full mock ----------

test('two-day mock: Day 1 runs NP1, NP2, NP3 with breaks, then waits; Day 2 runs NP4, NP5 and finishes', () => {
  assert.deepEqual(X.MOCK_DAYS, [['NP1', 'NP2', 'NP3'], ['NP4', 'NP5']]);
  assert.equal(X.BREAK_MINUTES, 90);
  let ex = X.newMock({ set: 'mock1', way: 'day1', now: T0 });
  assert.deepEqual(ex.queue, [0, 1, 2]);
  assert.equal(ex.pi, 0);
  ex = X.submitPart(fill(ex), T0 + 2 * 3600e3);
  assert.equal(ex.onBreak, true, 'a break screen between subjects');
  assert.equal(ex.pi, 1);
  assert.equal(X.breakLeft(ex, T0 + 2 * 3600e3), 90 * 60);
  assert.equal(X.breakLeft(ex, T0 + 2 * 3600e3 + 30 * 60e3), 60 * 60);
  ex = { ...ex, onBreak: false }; // "Start NP2 now" skips the rest of the break
  ex = X.submitPart(fill(ex), T0);
  assert.equal(ex.pi, 2);
  ex = X.submitPart(fill({ ...ex, onBreak: false }), T0);
  assert.equal(ex.waiting, true, 'Day 1 done: the mock waits for Day 2');
  assert.ok(!ex.finished);
  assert.deepEqual(X.mockStatus(ex).map((d) => d.done), [true, false]);
  ex = X.startSitting(ex, 'day2', null, T0 + DAY);
  assert.deepEqual(ex.queue, [3, 4]);
  assert.equal(ex.pi, 3);
  ex = X.submitPart(fill(ex), T0 + DAY);
  assert.equal(ex.onBreak, true);
  ex = X.submitPart(fill({ ...ex, onBreak: false }), T0 + DAY);
  assert.equal(ex.finished, true);
  assert.ok(X.isFinished(ex));
});

test('two-day mock: Day 2 can start first, and one subject at a time counts toward the same mock', () => {
  let ex = X.newMock({ set: 'mock2', way: 'day2', now: T0 });
  assert.equal(ex.pi, 3);
  ex = X.submitPart(fill(ex));
  ex = X.submitPart(fill({ ...ex, onBreak: false }));
  assert.equal(ex.waiting, true);
  ex = X.startSitting(ex, 'one', 'NP2');
  assert.deepEqual(ex.queue, [1]);
  ex = X.submitPart(fill(ex));
  assert.equal(ex.waiting, true, 'one subject, then the mock waits');
  ex = X.startSitting(ex, 'day1');
  assert.deepEqual(ex.queue, [0, 2], 'the rest of Day 1 skips the subject already done');
  ex = X.submitPart(fill(ex));
  ex = X.submitPart(fill({ ...ex, onBreak: false }));
  assert.equal(ex.finished, true);
  // A day that is done offers nothing more.
  assert.equal(X.startSitting(X.newMock({ way: 'one', subject: 'NP5' }), 'one', 'NP5').queue.length, 1);
});

test('two-day mock: leaving and resuming across days keeps everything', () => {
  const st = createStore(memoryStorage());
  const prof = st.createProfile('Ana');
  let ex = X.newMock({ set: 'mock1', way: 'day1', now: T0 });
  ex = fill(ex);
  ex = X.answer(ex, 'Q-X', 'B');
  ex = X.tick(ex, 300);
  st.saveProgress(prof.id, { ...st.progress(prof.id), exam: ex });
  // Next day: the app is opened again.
  let back = st.progress(prof.id).exam;
  assert.deepEqual(back, JSON.parse(JSON.stringify(ex)));
  assert.equal(X.currentPart(back).elapsed, 300);
  assert.equal(X.currentPart(back).answers['Q-X'], 'B');
  back = X.submitPart(back);
  back = X.submitPart(fill({ ...back, onBreak: false }));
  back = X.submitPart(fill({ ...back, onBreak: false }));
  st.saveProgress(prof.id, { ...st.progress(prof.id), exam: back });
  const day2 = X.startSitting(st.progress(prof.id).exam, 'day2', null, T0 + 2 * DAY);
  assert.equal(day2.pi, 3);
  assert.equal(day2.parts.filter((p) => p.done).length, 3, 'Day 1 is still done on the next day');
  // An exam saved by the earlier version (no way, no queue) still runs in order.
  let old = X.newMock({ set: 'mock1', oneAtATime: true });
  old = X.submitPart(fill(old));
  assert.equal(old.onBreak, true);
  assert.equal(old.pi, 1);
});

test('two-day mock: the pass rule is the same across the two days', () => {
  const sc = (subject, right, source = 'mock1') => ({ subject, right, total: 100, source });
  // Day 1 scores and Day 2 scores, taken on different days, are scored together.
  const day1 = [sc('NP1', 80), sc('NP2', 76), sc('NP3', 75)];
  const day2 = [sc('NP4', 70), sc('NP5', 74)];
  const m = X.scoreMock([...day1, ...day2], 'mock1');
  assert.equal(m.average, 75);
  assert.equal(m.pass, true);
  assert.equal(X.scoreMock(day1, 'mock1').pass, false, 'Day 1 alone does not pass');
  const low = X.scoreMock([...day1, sc('NP4', 59), sc('NP5', 99)], 'mock1');
  assert.ok(low.average >= 75);
  assert.equal(low.pass, false);
  assert.deepEqual(low.low, ['NP4']);
});

test('no "about ten hours in one sitting" wording is left', () => {
  for (const f of ['app/js/ui/tabs.js', 'app/js/ui/settings.js', 'app/js/ui/exam.js', 'README.md']) {
    const s = read(f);
    assert.doesNotMatch(s, /10 hours|ten hours|one sitting|All five in one go/i, f);
  }
  assert.match(read('app/js/ui/tabs.js'), /This follows the two-day pattern of the PRC programs we found\. The PRC sets each year\\u2019s schedule; check your notice of admission\./);
  assert.match(read('app/js/ui/tabs.js'), /6 hours of testing with breaks/);
});

// ---------- B2: "Covered in" ----------

test('"Covered in" line for every question and card whose lesson is in data/videos.json', async () => {
  const doc = await realGet(PATHS.videos);
  const videos = doc.by_lesson;
  assert.ok(Object.keys(videos).length > 500);
  let withPointer = 0;
  for (const q of allQuestions()) {
    const t = coveredText(q.lesson_id, videos);
    if (q.lesson_id && videos[q.lesson_id]) {
      withPointer += 1;
      const v = videos[q.lesson_id];
      assert.equal(t, `Covered in: playlist ${v.playlist}, video ${v.video_id}, ${v.title}`, q.id);
      assert.doesNotMatch(t, /https?:|www\.|youtube/i);
    } else assert.equal(t, null, `${q.id}: no pointer, so nothing is shown`);
  }
  assert.ok(withPointer > 4000, `${withPointer} questions with a pointer`);
  for (const c of allCardsFromFiles()) if (videos[c.lesson_id]) assert.ok(coveredText(c.lesson_id, videos), c.id);
  assert.equal(coveredText('NP9-0000', videos), null);
  assert.equal(coveredText(null, videos), null);
  // Loaded once and kept.
  let calls = 0;
  const loader = createLoader(async (p) => { if (p === PATHS.videos) calls += 1; return realGet(p); });
  await loader.getVideos();
  await loader.getVideos();
  assert.equal(calls, 1);
});

// ---------- B3: rest days ----------

test('rest days: none for a new profile; the old automatic Sunday is cleared once, a chosen one is kept', () => {
  assert.deepEqual(newProgress().restDays, []);
  const st = createStore(memoryStorage());
  const prof = st.createProfile('New');
  assert.deepEqual(st.progress(prof.id).restDays, []);
  const plan = buildDayPlan({ ...newProgress(), examDate: dayKey(T0 + 60 * DAY), startDate: dayKey(T0) }, tos, T0 + 6 * DAY); // a Sunday
  assert.notEqual(plan.status, 'rest', 'a new learner gets a plan on a Sunday');
  // Version 2 profiles.
  assert.deepEqual(migrateProgress({ v: 2, answers: {}, restDays: [0] }).restDays, [], 'the old automatic default goes');
  assert.deepEqual(migrateProgress({ v: 2, answers: {}, restDays: [0], restDaysChosen: true }).restDays, [0], 'a chosen Sunday stays');
  assert.deepEqual(migrateProgress({ v: 2, answers: {}, restDays: [0, 6] }).restDays, [0, 6], 'a changed set stays');
  assert.deepEqual(migrateProgress({ v: 1, answers: {} }).restDays, [], 'version 1 had no rest days');
  // Migration happens once: a version 3 profile with Sunday keeps it.
  const once = migrateProgress({ v: 3, answers: {}, restDays: [0], restDaysChosen: false });
  assert.deepEqual(once.restDays, [0]);
  // The settings control marks the choice (and keeps the control).
  assert.match(read('app/js/ui/settings.js'), /restDays: chosen, restDaysChosen: true/);
  // An old export file with the automatic Sunday is cleared on import too.
  const r = readImport(JSON.stringify({ format: 'pnle-question-bank-progress', version: 2, nickname: 'Old', progress: { v: 2, answers: {}, restDays: [0] } }));
  assert.ok(r.ok);
  assert.deepEqual(r.progress.restDays, []);
});

// ---------- B4: diagrams ----------

test('every picture file exists, has alt text and is used by exactly one question', () => {
  const uses = {};
  for (const q of allQuestions()) {
    if (!q.picture) continue;
    assert.equal(typeof q.picture.alt, 'string', q.id);
    assert.ok(q.picture.alt.trim().length > 10, `${q.id}: alt text`);
    assert.match(q.picture.file, PICTURE_PATH, q.id);
    assert.ok(existsSync(join(ROOT, q.picture.file)), `${q.id}: ${q.picture.file}`);
    uses[q.picture.file] = (uses[q.picture.file] || 0) + 1;
  }
  const files = walk(join(ROOT, 'images')).map(rel).filter((p) => /\.(svg|webp|png|jpe?g)$/.test(p));
  assert.equal(files.length, index.diagrams.total);
  assert.equal(files.length, 43);
  for (const f of files) assert.equal(uses[f], 1, `${f} is used by ${uses[f] || 0} questions`);
  assert.deepEqual([...picturePaths(index)].sort(), files.sort());
  // The diagrams are safe to show: no script, no outside reference, no S-number.
  for (const f of files) {
    const s = read(f);
    assert.doesNotMatch(s, /<script|foreignObject|<image|\son[a-z]+=|href=|<!--|\bS\d{3}\b/i, f);
  }
});

test('the picture is shown under the stem with its alt text, can be hidden, and fits a phone', () => {
  const fb = read('app/js/ui/feedback.js');
  assert.match(fb, /'Hide picture'/);
  assert.match(fb, /'Show picture'/);
  assert.match(fb, /aria-expanded/);
  assert.match(fb, /figcaption/);
  // Under the stem in practice and in exams.
  for (const f of ['app/js/ui/quiz.js', 'app/js/ui/exam.js']) {
    const s = read(f);
    assert.ok(s.indexOf("class: 'stem', id: 'stem'") < s.indexOf('pictureBlock(q)'), `${f}: picture after the stem`);
  }
  const css = read('app/css/app.css');
  assert.match(css, /figure\.qpic img \{[^}]*width: 100%[^}]*height: auto/);
  assert.match(css, /max-width: 100%/);
  // Only picture paths of the data are used.
  assert.ok(PICTURE_PATH.test('images/NP1/NP1-A-IV-E/Q-NP1-0452.svg'));
  for (const bad of ['../x.svg', 'images/NP1/x/../../a.svg', 'https://x.org/a.svg', 'images/a.svg', 'images/NP1/a/b.js']) assert.ok(!PICTURE_PATH.test(bad), bad);
  assert.ok(isSafePath('images/NP1/NP1-A-IV-E/Q-NP1-0452.svg'));
});

// ---------- B5: flashcards ----------

test('flashcards: ladder 1, 3, 7, 14; Knew it doubles (at least 3 days); retire after 3 Knew it in a row', () => {
  const card = { id: 'FC-NP1-0001-01', subject: 'NP1', tos_line: 'NP1-A-III-A' };
  let p = newProgress();
  p = C.rateCard(p, card, 'missed', T0);
  let r = p.cards[card.id];
  assert.equal(r.iv, LADDER[0]);
  assert.equal(r.d, startOfDay(T0) + DAY);
  p = C.rateCard(p, card, 'unsure', T0 + DAY);
  assert.equal(p.cards[card.id].iv, 3);
  p = C.rateCard(p, card, 'unsure', T0 + 4 * DAY);
  assert.equal(p.cards[card.id].iv, 7);
  p = C.rateCard(p, card, 'unsure', T0 + 11 * DAY);
  assert.equal(p.cards[card.id].iv, 14);
  p = C.rateCard(p, card, 'unsure', T0 + 25 * DAY);
  assert.equal(p.cards[card.id].iv, 14, 'the ladder tops out at 14');
  p = C.rateCard(p, card, 'knew', T0 + 39 * DAY);
  assert.equal(p.cards[card.id].iv, 28, 'Knew it doubles the gap');
  p = C.rateCard(p, card, 'knew', T0 + 67 * DAY);
  assert.ok(!p.cards[card.id].x);
  p = C.rateCard(p, card, 'knew', T0 + 123 * DAY);
  r = p.cards[card.id];
  assert.equal(r.x, 1, `retired after ${RETIRE_AFTER} Knew it in a row`);
  assert.equal(r.d, null);
  assert.ok(!C.cardDue(r, T0 + 500 * DAY));
  // A new card rated Knew it waits at least 3 days.
  const q = C.rateCard(newProgress(), card, 'knew', T0).cards[card.id];
  assert.equal(q.iv, 3);
  // Missed starts again and un-retires.
  p = C.rateCard(p, card, 'missed', T0 + 130 * DAY);
  assert.equal(p.cards[card.id].x, undefined);
  assert.equal(p.cards[card.id].k, 0);
  // Due list and queue: due first, then new.
  const cards = [card, { ...card, id: 'FC-NP1-0001-02' }, { ...card, id: 'FC-NP1-0001-03' }];
  const due = C.dueCardIds(p, T0 + 131 * DAY);
  assert.deepEqual(due, [card.id]);
  assert.deepEqual(C.studyQueue(cards, p, T0 + 131 * DAY, 2).map((c) => c.id), [card.id, 'FC-NP1-0001-02']);
  assert.deepEqual(C.cardCounts(p, 3, T0 + 131 * DAY), { seen: 1, due: 1, retired: 0, fresh: 2 });
  // Questions and cards are stored apart.
  assert.deepEqual(p.answers, {});
});

test('flashcards: old progress migrates, an old export file imports, and cards survive export, import and merge', () => {
  // Progress of the earlier version has no cards.
  const old = migrateProgress({ v: 2, answers: { 'Q-NP1-0001': { s: 'NP1', l: 'NP1-A-I-A', n: 1, r: 1, w: 0, st: 1, iv: 3, d: T0, h: [] } }, restDays: [] });
  assert.deepEqual(old.cards, {});
  assert.equal(old.answers['Q-NP1-0001'].st, 1);
  assert.equal(migrateProgress({ v: 2, answers: {}, cards: [1, 2] }).cards.constructor, Object);
  // An export file of the earlier version (no cards field) imports.
  const r = readImport(JSON.stringify({ format: 'pnle-question-bank-progress', version: 2, nickname: 'Ria', progress: { v: 2, answers: {}, restDays: [1] } }));
  assert.ok(r.ok);
  assert.deepEqual(r.progress.cards, {});
  assert.deepEqual(r.progress.restDays, [1]);
  // A new export carries the cards and reads back, checked field by field.
  const card = { id: 'FC-NP1-0001-01', subject: 'NP1', tos_line: 'NP1-A-III-A' };
  let p = C.rateCard(newProgress(), card, 'unsure', T0);
  p = { ...p, cards: { ...p.cards, 'bad id!': { n: 1 }, 'FC-NP1-0002-01': { n: 'x', d: 'soon', h: [[1, 9]] } } };
  const back = readImport(JSON.stringify(exportProfile({ name: 'Ria' }, p)));
  assert.ok(back.ok);
  assert.equal(back.progress.cards[card.id].iv, 1, 'a new card rated Not sure comes back the next day');
  assert.equal(back.progress.cards['bad id!'], undefined);
  assert.equal(back.progress.cards['FC-NP1-0002-01'].n, 0);
  assert.equal(back.progress.cards['FC-NP1-0002-01'].d, null);
  assert.deepEqual(back.progress.cards['FC-NP1-0002-01'].h, []);
  // Merge keeps the later card state.
  const later = C.rateCard(p, card, 'knew', T0 + 3 * DAY);
  const m = mergeProgress(p, later);
  assert.equal(m.cards[card.id].t, T0 + 3 * DAY);
  assert.equal(sanitizeProgress({ v: 3, answers: {}, cards: 'x' }).cards.constructor, Object);
});

test('rapid fire: a card after every two questions, due cards first', () => {
  const qs = ['q1', 'q2', 'q3', 'q4', 'q5'].map((id) => ({ id }));
  const mix = C.rapidMix(qs, [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }]);
  assert.deepEqual(mix.map((x) => x.item.id), ['q1', 'q2', 'c1', 'q3', 'q4', 'c2', 'q5']);
  assert.deepEqual(C.rapidMix(qs, []).map((x) => x.kind), ['q', 'q', 'q', 'q', 'q']);
  const card = { id: 'FC-NP1-0001-01', subject: 'NP1', tos_line: 'NP1-A-III-A' };
  const cards = [{ ...card, id: 'FC-NP1-0001-02' }, card];
  const p = C.rateCard(newProgress(), card, 'missed', T0);
  assert.deepEqual(C.studyQueue(cards, p, T0 + DAY, 2).map((c) => c.id), [card.id, 'FC-NP1-0001-02'], 'due first');
  assert.match(read('app/js/ui/rapid.js'), /rapidMix\(qs, cards\)/);
});

test('flashcards are in the offline cache and the download count', () => {
  const paths = allDataPaths(index);
  for (const s of SUBJECTS) {
    const n = index.flashcards.subjects[s].cards;
    assert.equal(paths.includes(PATHS.cards(s)), n > 0, s);
  }
  assert.ok(paths.includes(PATHS.videos));
  for (const f of index.diagrams.files) assert.ok(paths.includes(f), f);
  for (const p of paths) assert.ok(isSafePath(p), p);
  const sw = read('sw.js');
  assert.match(sw, /data\\\/flashcards\\\/NP\[1-5\]\\\.json/);
  assert.match(sw, /data\\\/videos\\\.json/);
  assert.match(sw, /precacheData\(cache\)/);
  assert.match(sw, /'app\/js\/engine\/cards\.js'/);
  assert.match(sw, /'app\/js\/ui\/cards\.js'/);
  const off = read('app/js/offline.js');
  assert.match(off, /flashcards\.total/);
  assert.match(off, /diagrams\.total/);
  assert.match(read('app/js/ui/settings.js'), /flashcards and \$\{oc\.diagrams\} diagrams/);
});

test('flashcard text: no banned words, S-numbers, typed marks, doses or private wording', () => {
  const cards = allCardsFromFiles();
  assert.ok(cards.length > 300);
  const problems = [];
  const dose = /\b\d+(?:[.,]\d+)?\s*(?:mg|mcg|g|kg|ml|iu|units?|tablets?|drops?|%|percent|mmhg)\b/i;
  for (const c of cards) {
    const texts = [c.front, c.back, ...c.sources.map((s) => s.name)];
    for (const t of texts) {
      for (const [name, re] of BANNED) if (re.test(t)) problems.push(`${c.id}: ${name}`);
      if (/teacher|https?:|www\.|\bTOS weight|items? in the exam/i.test(t)) problems.push(`${c.id}: ${t.slice(0, 60)}`);
    }
    if (dose.test(`${c.front} ${c.back}`)) problems.push(`${c.id}: a dose-like number`);
    if (/_{2,}/.test(`${c.front} ${c.back}`)) problems.push(`${c.id}: a blank`);
  }
  assert.deepEqual(problems, []);
});

test('flashcard screen: front then back read aloud, Space and 1, 2, 3 keys, words and not colour alone', () => {
  const s = read('app/js/ui/cards.js');
  assert.match(s, /'aria-live': 'polite'/);
  assert.match(s, /e\.key === ' '/);
  assert.match(s, /\['1', '2', '3'\]\.includes\(e\.key\)/);
  assert.match(s, /'Front'/);
  assert.match(s, /'Back'/);
  assert.deepEqual(C.RATINGS.map((r) => r[1]), ['Knew it', 'Not sure', 'Missed']);
  assert.match(s, /coveredLine\(card\.lesson_id\)/);
  assert.match(s, /sourcesToggle\(card\.sources/);
  assert.match(read('app/js/ui/feedback.js'), /originLabel\(s\.origin\)/);
  assert.match(s, /Table of Specifications \(TOS\) line: /);
  assert.match(read('app/js/ui/learn.js'), /'Lessons are coming later'/);
  assert.doesNotMatch(read('app/js/ui/learn.js'), /Lessons and flashcards are coming later/);
  assert.match(read('app/js/lessons.js'), /LESSONS PLUG-IN POINT/);
});

test('Today plan: a "10 flashcards" task when cards are due or new ones exist', () => {
  const base = { ...newProgress(), examDate: null };
  const plain = buildDayPlan(base, tos, T0, { cards: { total: 50 } });
  assert.ok(plain.tasks.some((t) => t.key === 'cards' && t.title === '10 flashcards'));
  assert.ok(!buildDayPlan(base, tos, T0, { cards: { total: 0 } }).tasks.some((t) => t.key === 'cards'));
  assert.ok(!buildDayPlan(base, tos, T0).tasks.some((t) => t.key === 'cards'), 'no card data, no task');
  // Every card seen and none due: no task.
  const seenAll = { ...base, cards: { 'FC-NP1-0001-01': { n: 1, d: T0 + 9 * DAY } } };
  assert.ok(!buildDayPlan(seenAll, tos, T0, { cards: { total: 1 } }).tasks.some((t) => t.key === 'cards'));
  const dueOne = { ...base, cards: { 'FC-NP1-0001-01': { n: 1, d: T0 - DAY } } };
  assert.ok(buildDayPlan(dueOne, tos, T0, { cards: { total: 1 } }).tasks.some((t) => t.key === 'cards'));
  const dated = buildDayPlan({ ...base, examDate: dayKey(T0 + 80 * DAY), startDate: dayKey(T0) }, tos, T0, { cards: { total: 50 } });
  assert.ok(dated.tasks.some((t) => t.key === 'cards'));
  assert.ok(dated.total <= dated.minutes + 2);
});

// ---------- B7: the new data files ----------

test('data: videos.json, flashcards and pictures carry no private field and valid ids', () => {
  const PRIVATE = /"(source_ids|private|content_hash|taken_from|status|pattern|made_by|playlist_id)"/;
  const doc = JSON.parse(read(PATHS.videos));
  for (const [id, v] of Object.entries(doc.by_lesson)) {
    assert.match(id, /^NP[1-5]-[A-Z0-9]{2,6}$/);
    assert.deepEqual(Object.keys(v).sort(), ['playlist', 'title', 'video_id']);
    assert.equal(v.video_id, id);
    assert.ok(v.playlist.startsWith(id.slice(0, 3)), `${id}: ${v.playlist}`);
  }
  assert.doesNotMatch(read(PATHS.videos), PRIVATE);
  assert.doesNotMatch(read(PATHS.videos), /https?:|youtube/i);
  const cards = allCardsFromFiles();
  const ids = new Set();
  const lines = new Set(tos.drillLines.concat([...tos.byId.keys()]));
  for (const c of cards) {
    assert.deepEqual(Object.keys(c), ['id', 'subject', 'tos_line', 'type', 'front', 'back', 'sources', 'lesson_id', 'version']);
    assert.ok(C.isUsableCard(c), c.id);
    assert.match(c.id, /^FC-NP[1-5]-[A-Z0-9]{2,6}-\d{2}$/);
    assert.ok(c.id.startsWith(`FC-${c.lesson_id}-`), c.id);
    assert.ok(!ids.has(c.id), `${c.id} twice`);
    ids.add(c.id);
    assert.ok(Object.keys(C.CARD_TYPES).includes(c.type), c.id);
    assert.ok(lines.has(c.tos_line), `${c.id}: ${c.tos_line}`);
    assert.ok(c.sources.length > 0, `${c.id}: no sources`);
    for (const s of c.sources) {
      assert.deepEqual(Object.keys(s), ['name', 'origin']);
      assert.ok(['philippine', 'who', 'us_open', 'other'].includes(s.origin), c.id);
    }
  }
  for (const s of SUBJECTS) if (existsSync(join(ROOT, PATHS.cards(s)))) assert.doesNotMatch(read(PATHS.cards(s)), PRIVATE);
  assert.equal(cards.length, index.flashcards.total);
  const pub = JSON.parse(read('PUBLISHED-FROM.json'));
  assert.equal(pub.flashcards, cards.length);
  assert.equal(pub.diagrams, 43);
});
