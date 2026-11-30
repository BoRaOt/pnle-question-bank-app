// Stage 6 engine tests: ladder, boost, smart review, interleaved mix, rapid
// fire, exam pacing, full mock, save and resume, plan, migration.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeRng, DAY, dayKey, addDays, startOfDay } from '../app/js/engine/util.js';
import { buildTos, SUBJECTS } from '../app/js/engine/tos.js';
import { createLoader } from '../app/js/engine/data.js';
import { schedule, isDue, dueIds, noteMiss, LADDER, RETIRE_AFTER } from '../app/js/engine/review.js';
import { recordAnswer, newProgress, migrateProgress, createStore, memoryStorage, markDone, isDone, toggleBookmark } from '../app/js/engine/store.js';
import { examSetCounts, EXAM_SETS, smartScore, smartReviewIds, interleave, interleavedMix, mixWeights, MAX_RUN, CONFUSABLE_SETS, quickQuiz, buildOrder, newInOrder, mistakeIds } from '../app/js/engine/select.js';
import { RAPID_SECONDS, rapidTimeLeft, rapidOver, timeLimit, SECONDS_PER_ITEM, isQuick } from '../app/js/engine/session.js';
import * as X from '../app/js/engine/exam.js';
import { buildDayPlan, todayPlan, phaseOf, studyDays, isRest, streak, finalWeekSlot } from '../app/js/engine/plan.js';
import { exportProfile, readImport, sanitizeProgress } from '../app/js/engine/transfer.js';

const root = new URL('../', import.meta.url);
const realGet = async (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const tos = buildTos(await realGet('data/outline/tos.json'));

function q(id, opts = {}) {
  return {
    id,
    subject: opts.subject || 'NP1',
    tos_line: opts.line || 'NP1-A-I-A',
    stem: opts.stem || 'Which is right?',
    options: ['one', 'two', 'three', 'four'].map((t, i) => ({ key: 'ABCD'[i], text: t })),
    answer: 'C',
    exam_set: opts.exam_set || 'none',
  };
}
const T0 = new Date(2027, 0, 4, 9).getTime(); // a Monday, 9 a.m. local time
const day0 = startOfDay(T0);

// ---------- ladder and retirement ----------

test('ladder: misses, unsure and guessed-correct climb 1, 3, 7, 14 days', () => {
  assert.deepEqual(LADDER, [1, 3, 7, 14]);
  let p = recordAnswer(newProgress(), q('A'), { correct: false, conf: 'sure', now: T0 });
  assert.equal(p.answers.A.d, day0 + DAY);
  p = recordAnswer(p, q('A'), { correct: true, conf: 'unsure', now: T0 });
  assert.equal(p.answers.A.iv, 3);
  p = recordAnswer(p, q('A'), { correct: true, conf: 'guess', now: T0 });
  assert.equal(p.answers.A.iv, 7);
  p = recordAnswer(p, q('A'), { correct: true, conf: 'unsure', now: T0 });
  assert.equal(p.answers.A.iv, 14);
  p = recordAnswer(p, q('A'), { correct: true, conf: 'unsure', now: T0 });
  assert.equal(p.answers.A.iv, 14, 'stays at the top step');
  // A new question answered right but unsure comes back tomorrow, like a miss.
  const u = recordAnswer(newProgress(), q('U'), { correct: true, conf: 'unsure', now: T0 });
  assert.equal(u.answers.U.d, day0 + DAY);
  const g = recordAnswer(newProgress(), q('G'), { correct: true, conf: 'guess', now: T0 });
  assert.equal(g.answers.G.d, day0 + DAY);
});

test('ladder: sure and correct doubles the gap (at least 3 days); 3 in a row retires', () => {
  let p = recordAnswer(newProgress(), q('S'), { correct: true, conf: 'sure', now: T0 });
  assert.equal(p.answers.S.iv, 3, 'a new sure-correct answer: 3 days');
  p = recordAnswer(p, q('S'), { correct: true, conf: 'sure', now: T0 });
  assert.equal(p.answers.S.iv, 6);
  assert.ok(!p.answers.S.x);
  p = recordAnswer(p, q('S'), { correct: true, conf: 'sure', now: T0 });
  assert.equal(p.answers.S.k, RETIRE_AFTER);
  assert.equal(p.answers.S.x, 1, 'retired');
  assert.equal(p.answers.S.d, null);
  assert.ok(!isDue(p.answers.S, T0 + 400 * DAY));
  // A short gap doubles to the minimum of 3.
  assert.equal(schedule({ st: 0, iv: 1, k: 0, h: [1, 2] }, true, 'sure', T0).iv, 3);
  // A miss resets the streak and un-retires.
  p = recordAnswer(p, q('S'), { correct: false, conf: 'sure', now: T0 });
  assert.ok(!p.answers.S.x);
  assert.equal(p.answers.S.k, 0);
  assert.equal(p.answers.S.d, day0 + DAY);
});

test('ladder: rating switched off counts a right answer as sure', () => {
  const p = recordAnswer(newProgress(), q('N'), { correct: true, conf: null, now: T0 });
  assert.equal(p.answers.N.iv, 3);
});

test('retired questions come back 30 days and 7 days before the exam date', () => {
  const rec = { x: 1, t: T0, d: null };
  const ex = dayKey(T0 + 60 * DAY);
  assert.ok(!isDue(rec, T0 + 10 * DAY, ex));
  assert.ok(isDue(rec, T0 + 31 * DAY, ex));
  assert.ok(!isDue({ ...rec, t: T0 + 31 * DAY }, T0 + 40 * DAY, ex));
  assert.ok(isDue({ ...rec, t: T0 + 31 * DAY }, T0 + 54 * DAY, ex));
  assert.ok(!isDue(rec, T0 + 31 * DAY, null));
});

// ---------- two misses in a TOS line ----------

test('two misses on one TOS line within 7 days add 3 unseen questions over 3 days', () => {
  const line = 'NP1-A-I-A';
  const pool = Array.from({ length: 10 }, (_, i) => q(`P${i}`, { line }));
  let p = recordAnswer(newProgress(), pool[0], { correct: false, now: T0 });
  let r = noteMiss(p, pool[0], pool, T0, makeRng(1));
  assert.deepEqual(r.boosted, [], 'one miss: nothing yet');
  p = recordAnswer(r.progress, pool[1], { correct: false, now: T0 + 2 * DAY });
  r = noteMiss(p, pool[1], pool, T0 + 2 * DAY, makeRng(1));
  assert.equal(r.boosted.length, 3);
  const dues = r.boosted.map((id) => r.progress.answers[id].d).sort();
  const d2 = startOfDay(T0 + 2 * DAY);
  assert.deepEqual(dues, [d2 + DAY, d2 + 2 * DAY, d2 + 3 * DAY]);
  for (const id of r.boosted) {
    assert.ok(!['P0', 'P1'].includes(id), 'only unseen questions');
    assert.equal(r.progress.answers[id].n, 0, 'a boost is not an answer');
  }
  // A third miss the next day does not boost again within 7 days.
  p = recordAnswer(r.progress, pool[2], { correct: false, now: T0 + 3 * DAY });
  assert.deepEqual(noteMiss(p, pool[2], pool, T0 + 3 * DAY, makeRng(1)).boosted, []);
  // Misses 8 days apart do not count together.
  let p2 = recordAnswer(newProgress(), pool[0], { correct: false, now: T0 });
  p2 = noteMiss(p2, pool[0], pool, T0).progress;
  assert.deepEqual(noteMiss(p2, pool[1], pool, T0 + 8 * DAY).boosted, []);
});

// ---------- smart review ----------

test('smart review ranks twice-missed above missed above guessed above unsure; none when nothing is answered', () => {
  let p = newProgress();
  p = recordAnswer(p, q('twice'), { correct: false, conf: 'sure', now: T0 });
  p = recordAnswer(p, q('twice'), { correct: false, conf: 'sure', now: T0 + 1 });
  p = recordAnswer(p, q('missed'), { correct: false, conf: 'sure', now: T0 });
  p = recordAnswer(p, q('guessed'), { correct: true, conf: 'guess', now: T0 });
  p = recordAnswer(p, q('unsure'), { correct: true, conf: 'unsure', now: T0 });
  p = recordAnswer(p, q('slow'), { correct: true, conf: 'sure', now: T0, ms: SECONDS_PER_ITEM * 2000 });
  p = recordAnswer(p, q('sure'), { correct: true, conf: 'sure', now: T0 });
  const ids = smartReviewIds(p.answers, 15, makeRng(3));
  assert.deepEqual(ids.slice(0, 3), ['twice', 'missed', 'guessed']);
  assert.ok(ids.includes('unsure') && ids.includes('slow'));
  assert.ok(!ids.includes('sure'));
  assert.ok(smartScore(p.answers.twice) > smartScore(p.answers.missed));
  assert.deepEqual(smartReviewIds(newProgress().answers), []);
});

// ---------- interleaved mix ----------

test('interleave never puts the same TOS line more than twice in a row', () => {
  const items = [...Array(8)].map((_, i) => ({ id: `a${i}`, tos_line: 'L1' })).concat([{ id: 'b', tos_line: 'L2' }, { id: 'c', tos_line: 'L3' }]);
  const out = interleave(items);
  for (let i = MAX_RUN; i < out.length; i++) {
    assert.ok(!(out[i].tos_line === out[i - 1].tos_line && out[i].tos_line === out[i - 2].tos_line), `run at ${i}`);
  }
  assert.ok(out.length < items.length, 'questions that cannot be placed are left out');
  assert.deepEqual(CONFUSABLE_SETS, [], 'no confusable list is invented');
});

test('interleaved mix: 20 questions, no line more than twice in a row, weighted to weak and heavy lines', async () => {
  const loader = createLoader(realGet);
  for (let seed = 1; seed <= 3; seed++) {
    const mix = await interleavedMix({ tos, loader, answers: {}, rng: makeRng(seed), size: 20 });
    assert.equal(mix.length, 20);
    assert.equal(new Set(mix.map((x) => x.id)).size, 20);
    for (let i = 2; i < mix.length; i++) assert.ok(!(mix[i].tos_line === mix[i - 1].tos_line && mix[i].tos_line === mix[i - 2].tos_line));
    assert.ok(new Set(mix.map((x) => x.tos_line)).size >= 7, 'spans several lines');
  }
  // Weights: a weak line weighs more than the same line when strong.
  let weak = newProgress();
  let strong = newProgress();
  for (let i = 0; i < 6; i++) {
    weak = recordAnswer(weak, q(`w${i}`, { line: 'NP1-A-I-A' }), { correct: false, now: T0 });
    strong = recordAnswer(strong, q(`s${i}`, { line: 'NP1-A-I-A' }), { correct: true, now: T0 });
  }
  const ww = mixWeights(tos, weak.answers);
  const ws = mixWeights(tos, strong.answers);
  assert.ok(ww['NP1-A-I-A'] > ws['NP1-A-I-A']);
  // Heavier TOS lines weigh more when nothing is known.
  const w0 = mixWeights(tos, {});
  const np1 = tos.linesOf('NP1').sort((a, b) => tos.weight[b] - tos.weight[a]);
  assert.ok(w0[np1[0]] > w0[np1[np1.length - 1]]);
});

// ---------- quick quiz, build order ----------

test('quick quiz takes due reviews first, then new ones', async () => {
  const loader = createLoader(realGet);
  const line = await loader.loadLine('NP2-A-I-1-a');
  let p = newProgress();
  for (const x of line.slice(0, 3)) p = recordAnswer(p, x, { correct: false, now: T0 - 2 * DAY });
  const quiz = await quickQuiz({ tos, loader, answers: p.answers, rng: makeRng(2), now: T0 });
  assert.equal(quiz.length, 10);
  assert.deepEqual(quiz.slice(0, 3).map((x) => x.id).sort(), line.slice(0, 3).map((x) => x.id).sort());
});

test('build phase order: heaviest TOS lines first, subjects in turn', async () => {
  const order = buildOrder(tos);
  assert.deepEqual(order.slice(0, 5).map((l) => l.split('-')[0]), SUBJECTS);
  for (const s of SUBJECTS) {
    const mine = order.filter((l) => l.startsWith(`${s}-`));
    for (let i = 1; i < mine.length; i++) assert.ok(tos.weight[mine[i - 1]] >= tos.weight[mine[i]]);
  }
  const fresh = await newInOrder({ tos, loader: createLoader(realGet), answers: {}, rng: makeRng(1), size: 10 });
  assert.equal(fresh.length, 10);
  assert.ok(new Set(fresh.map((x) => x.subject)).size === 5, 'all five subjects');
});

// ---------- rapid fire ----------

test('rapid fire: 60-second rounds; a miss is due tomorrow', () => {
  assert.equal(RAPID_SECONDS, 60);
  assert.equal(rapidTimeLeft(T0, T0), 60);
  assert.equal(rapidTimeLeft(T0, T0 + 45000), 15);
  assert.ok(!rapidOver(T0, T0 + 59999));
  assert.ok(rapidOver(T0, T0 + 60000));
  assert.equal(rapidTimeLeft(T0, T0 + 90000), 0);
  const p = recordAnswer(newProgress(), q('R'), { correct: false, conf: 'guess', now: T0 });
  assert.equal(p.answers.R.d, day0 + DAY);
  assert.ok(isQuick(q('short')));
  assert.ok(!isQuick(q('long', { stem: 'x'.repeat(400) })));
});

// ---------- exams ----------

test('exam pacing: 72 seconds per question; 100 questions in 2 hours', () => {
  assert.equal(X.SECONDS_PER_ITEM, 72);
  assert.equal(timeLimit(100), 7200);
  assert.equal(timeLimit(25), 1800);
  const part = { ids: Array(100).fill(0).map((_, i) => `q${i}`), answers: {}, elapsed: 0, limit: 7200 };
  assert.equal(X.paceNote({ ...part, elapsed: 3600 }).expected, 50);
  assert.equal(X.paceNote({ ...part, elapsed: 3600 }).level, 'behind');
  const ans = Object.fromEntries(part.ids.slice(0, 50).map((id) => [id, 'A']));
  assert.equal(X.paceNote({ ...part, elapsed: 3600, answers: ans }).level, 'ok');
  assert.equal(X.paceNote({ ...part, elapsed: 7200 }).level, 'over');
});

test('timed part exam: TOS-weighted, or the official-style set only when exactly that many exist', async () => {
  const loader = createLoader(realGet);
  const p25 = await X.buildPart({ tos, loader, answers: {}, rng: makeRng(4), subject: 'NP2', size: 25 });
  assert.equal(p25.ids.length, 25);
  assert.equal(p25.source, 'tos');
  assert.equal(p25.limit, 25 * 72);
  // Every subject and every exam set, counted from the data: exactly 100 gives the set itself, kept in data
  // order with options not shuffled; any other count falls back to TOS weights.
  for (const subject of SUBJECTS) {
    const lines = await loader.loadSubject(subject);
    const counts = examSetCounts(lines);
    assert.deepEqual(X.officialSets(lines, 100), EXAM_SETS.filter((s) => counts[s] === 100), subject);
    for (const set of EXAM_SETS) {
      const part = await X.buildPart({ tos, loader, answers: {}, rng: makeRng(4), subject, size: 100, official: set });
      assert.equal(part.ids.length, 100, `${subject} ${set}`);
      if (counts[set] === 100) {
        assert.equal(part.source, set, `${subject} ${set}`);
        assert.ok(Object.values(part.order).every((o) => o === 'ABCD'), `${subject} ${set}`);
      } else {
        assert.equal(part.source, 'tos', `${subject} ${set} has ${counts[set]}`);
      }
    }
  }
  // A set of 99 is not offered.
  const ninetyNine = { L: Array.from({ length: 99 }, (_, i) => q(`N${i}`, { exam_set: 'mock1' })) };
  assert.deepEqual(X.officialSets(ninetyNine, 100), []);
});

test('exam save and resume: plain data, the same questions, answers, place and time', async () => {
  const loader = createLoader(realGet);
  const part = await X.buildPart({ tos, loader, answers: {}, rng: makeRng(5), subject: 'NP4', size: 25 });
  let ex = X.newPartExam(part, { allowPause: true, now: T0 });
  ex = X.answer(ex, part.ids[0], 'B');
  ex = X.toggleFlag(ex, part.ids[1]);
  ex = X.goTo(ex, 7);
  ex = X.tick(ex, 300);
  let p = { ...newProgress(), exam: ex };
  const st = createStore(memoryStorage());
  const prof = st.createProfile('Ana');
  st.saveProgress(prof.id, p);
  const back = st.progress(prof.id).exam;
  assert.deepEqual(back, JSON.parse(JSON.stringify(ex)));
  assert.equal(X.currentPart(back).i, 7);
  assert.equal(X.currentPart(back).elapsed, 300);
  const qs = await X.loadPart(loader, X.currentPart(back));
  assert.equal(qs.size, 25);
  const q0 = qs.get(part.ids[0]);
  const shown = X.shownOptions(q0, X.currentPart(back).order[q0.id]);
  assert.equal(shown.options.find((o) => o.key === shown.answer).origKey, q0.answer);
  // Pause only in practice mode.
  assert.ok(X.canPause(back));
  assert.ok(!X.canPause(X.newMock({ allowPause: false })));
  // A question gone from the data is ignored in scoring.
  const sc = X.scorePart({ ...X.currentPart(back), ids: [...part.ids, 'Q-GONE'] }, (id) => qs.get(id) || null);
  assert.equal(sc.total, 25);
});

test('full mock: five parts made one at a time, break between them, pass rule and fallback note', async () => {
  const loader = createLoader(realGet);
  let ex = X.newMock({ set: 'mock1', oneAtATime: true, now: T0 });
  assert.equal(ex.parts.length, 5);
  assert.ok(ex.parts.every((p) => p.ids === null));
  ex = await X.fillMockPart(ex, { tos, loader, answers: {}, rng: makeRng(6) });
  assert.equal(ex.parts[0].ids.length, 100);
  assert.equal(ex.parts[0].source, 'mock1');
  ex = X.submitPart(ex);
  assert.equal(ex.onBreak, true);
  assert.equal(ex.pi, 1);
  assert.ok(!X.isFinished(ex));

  const sc = (subject, right, source = 'mock1') => ({ subject, right, total: 100, source });
  const pass = X.scoreMock([sc('NP1', 80), sc('NP2', 76), sc('NP3', 75), sc('NP4', 70), sc('NP5', 74, 'tos')], 'mock1');
  assert.equal(pass.average, 75);
  assert.equal(pass.pass, true);
  assert.deepEqual(pass.fallbacks, [{ subject: 'NP5', source: 'tos' }]);
  const floor = X.scoreMock([sc('NP1', 95), sc('NP2', 95), sc('NP3', 95), sc('NP4', 95), sc('NP5', 59)], 'mock1');
  assert.ok(floor.average >= 75);
  assert.equal(floor.pass, false, 'a subject below 60 fails');
  assert.deepEqual(floor.low, ['NP5']);
  const avg = X.scoreMock([sc('NP1', 74), sc('NP2', 74), sc('NP3', 74), sc('NP4', 74), sc('NP5', 74)], 'mock1');
  assert.equal(avg.pass, false, 'an average below 75 fails');
  assert.equal(X.scoreMock([sc('NP1', 90)], 'mock1').pass, false, 'an unfinished mock does not pass');
  const rec = X.resultRecord({ kind: 'mock', set: 'mock1' }, [sc('NP1', 80), sc('NP2', 76), sc('NP3', 75), sc('NP4', 70), sc('NP5', 74, 'tos')], T0);
  assert.equal(rec.pass, true);
  assert.equal(rec.parts[4].source, 'tos');
});

// ---------- plan ----------

function planProgress(extra = {}) {
  return { ...newProgress(), examDate: dayKey(T0 + 100 * DAY), startDate: dayKey(T0), restDays: [0], dailyMinutes: 60, ...extra };
}

test('plan without an exam date: the plain plan of the first version', () => {
  const plan = buildDayPlan(newProgress(), tos, T0);
  assert.equal(plan.status, 'nodate');
  assert.equal(plan.tasks.length, 1);
  assert.equal(plan.tasks[0].action.type, 'plain');
  assert.equal(plan.tasks[0].action.n, 20);
});

test('plan phases: Build, Mix and space, Timed practice, Final week, last day, exam day', () => {
  const p = planProgress();
  const at = (d) => T0 + d * DAY;
  const types = (d) => buildDayPlan(p, tos, at(d)).tasks.map((t) => t.action.type);
  assert.equal(phaseOf(p, dayKey(at(1))).id, 'build');
  assert.ok(types(1).includes('build'));
  assert.equal(phaseOf(p, dayKey(at(50))).id, 'mix');
  assert.equal(phaseOf(p, dayKey(at(85))).id, 'timed');
  const timedDays = [...Array(12)].map((_, i) => 78 + i).filter((d) => !isRest(p, dayKey(at(d))));
  assert.ok(timedDays.some((d) => types(d).includes('exam')), 'a part exam on some timed days');
  assert.ok(timedDays.some((d) => types(d).includes('mix')));
  assert.equal(phaseOf(p, dayKey(at(95))).id, 'final');
  const slots = [...Array(6)].map((_, i) => 93 + i).filter((d) => finalWeekSlot(p, dayKey(at(d))));
  assert.ok(slots.length >= 5, 'five one-subject mocks in the final week');
  const last = buildDayPlan(p, tos, at(99));
  assert.equal(last.daysLeft, 1);
  assert.ok(!last.tasks.some((t) => ['build', 'mix', 'exam', 'smart'].includes(t.action.type)), 'no new work on the last day');
  assert.ok(last.tasks.some((t) => t.action.type === 'checklist'));
  assert.equal(buildDayPlan(p, tos, at(100)).status, 'examday');
  assert.equal(buildDayPlan(p, tos, at(101)).status, 'after');
  // Every study day fits the daily minutes (2 minutes leeway).
  for (let d = 0; d < 100; d++) {
    const plan = buildDayPlan(p, tos, at(d));
    assert.ok(plan.total <= 62, `day ${d}: ${plan.total} min`);
  }
});

test('plan: rest days have no tasks and do not break the streak', () => {
  const p = planProgress({ restDays: [0, 3] });
  let d = T0;
  while (new Date(d).getDay() !== 3) d += DAY;
  const plan = buildDayPlan(p, tos, d);
  assert.equal(plan.status, 'rest');
  assert.equal(plan.tasks.length, 0);
  assert.equal(studyDays(p, dayKey(T0), dayKey(T0 + 7 * DAY)).length, 5);
  // Answers on Mon and Tue, rest Wed, answer Thu: streak 3.
  let s = recordAnswer(p, q('a'), { correct: true, now: d - 2 * DAY });
  s = recordAnswer(s, q('b'), { correct: true, now: d - DAY });
  s = recordAnswer(s, q('c'), { correct: true, now: d + DAY });
  assert.equal(streak(s, d + DAY), 3);
  // The minutes setting stays within 15 to 120.
  assert.equal(buildDayPlan({ ...p, dailyMinutes: 500 }, tos, T0).minutes, 120);
  assert.equal(buildDayPlan({ ...p, dailyMinutes: 1 }, tos, T0).minutes, 15);
});

test('plan: behind schedule shows two choices; re-plan spreads overdue reviews; nothing is deleted', () => {
  let p = planProgress();
  // 80 questions overdue by a week.
  for (let i = 0; i < 80; i++) p = recordAnswer(p, q(`o${i}`), { correct: false, now: T0 - 8 * DAY });
  const now = T0 + 2 * DAY;
  const inOrder = buildDayPlan(p, tos, now);
  assert.ok(inOrder.behind && inOrder.behind.overdue === 80);
  const replan = buildDayPlan({ ...p, catchUp: 'replan' }, tos, now);
  const rev = (pl) => (pl.tasks.find((t) => t.key === 'reviews') || { action: { n: 0 } }).action.n;
  assert.ok(rev(inOrder) > rev(replan), 'catch up in order does more reviews today');
  assert.ok(rev(replan) > 0);
  assert.equal(Object.keys(p.answers).length, 80, 'nothing deleted');
  // The plan is kept for the day; ticks stay.
  const first = todayPlan(p, tos, now);
  p = { ...p, planCache: first.planCache };
  p = markDone(p, first.plan.tasks[0].key, now);
  assert.ok(isDone(p, first.plan.tasks[0].key, now));
  assert.deepEqual(todayPlan(p, tos, now).plan.tasks, first.plan.tasks);
  assert.notDeepEqual(todayPlan({ ...p, dailyMinutes: 120 }, tos, now).plan.tasks, first.plan.tasks);
});

// ---------- migration and import ----------

const OLD_PROGRESS = {
  v: 1,
  answers: {
    'Q-NP1-0001': { s: 'NP1', l: 'NP1-A-I-A', n: 2, r: 1, w: 1, b: 2, d: T0 + 3 * DAY, t: T0, c: 1, f: 1, note: 'mine' },
    'Q-NP1-0002': { s: 'NP1', l: 'NP1-A-I-A', n: 1, r: 1, w: 0, b: 0, d: null, t: T0, c: 1 },
    'Q-NP1-9999': { s: 'NP1', l: 'NP1-A-I-A', n: 1, r: 0, w: 1, b: 1, d: T0 + DAY, t: T0, c: 0, sw: 1 },
  },
  history: { NP1: [[T0, 'NP1-A-I-A', 1], [T0, 'NP1-A-I-A', 0]] },
  counts: { NP1: 4 },
  sessions: [{ t: T0, mode: 'Quick quiz', right: 7, total: 10 }],
  examDate: '2027-06-01',
};

test('migration: old progress (box 1 to 4) keeps answers, notes, flags, sessions and exam date', () => {
  const st = createStore(memoryStorage());
  const prof = st.createProfile('Ana');
  st.saveProgress(prof.id, OLD_PROGRESS);
  const p = st.progress(prof.id);
  assert.equal(p.v, 3); // Stage 7: progress version 3 (flashcards, rest days)
  const a = p.answers['Q-NP1-0001'];
  assert.equal(a.st, 1);
  assert.equal(a.iv, 3);
  assert.equal(a.d, T0 + 3 * DAY);
  assert.equal(a.b, undefined);
  assert.equal(a.note, 'mine');
  assert.equal(a.f, 1);
  assert.equal(p.answers['Q-NP1-0002'].st, -1);
  assert.equal(p.answers['Q-NP1-9999'].sw, 1);
  assert.deepEqual(p.sessions, OLD_PROGRESS.sessions);
  assert.equal(p.examDate, '2027-06-01');
  assert.deepEqual(p.bookmarks, []);
  assert.deepEqual(dueIds(p.answers, T0 + 3 * DAY), ['Q-NP1-9999', 'Q-NP1-0001']);
  assert.deepEqual(mistakeIds(p.answers).sort(), ['Q-NP1-0001', 'Q-NP1-9999']);
  // A record whose question is gone from the data stays, and is skipped when loading.
  assert.ok(p.answers['Q-NP1-9999']);
  // The rating is switched on for a learner of the old version.
  const s2 = createStore(memoryStorage());
  assert.equal(s2.settings().confidence, true);
  s2.saveSettings({ ...s2.settings(), confidence: false });
  assert.equal(s2.settings().confidence, false, 'turning it off is kept');
});

test('import: an export file of the old version is accepted and migrated', () => {
  const oldFile = JSON.stringify({ format: 'pnle-question-bank-progress', version: 1, exported: '2026-12-01T00:00:00.000Z', nickname: 'Ria', progress: OLD_PROGRESS });
  const r = readImport(oldFile);
  assert.ok(r.ok);
  assert.equal(r.nickname, 'Ria');
  assert.equal(r.progress.answers['Q-NP1-0001'].st, 1);
  assert.equal(r.progress.answers['Q-NP1-0001'].note, 'mine');
  assert.equal(r.progress.examDate, '2027-06-01');
  assert.equal(r.progress.sessions.length, 1);
  // A new export carries the new fields and reads back.
  let p = r.progress;
  p = toggleBookmark(p, 'Q-NP1-0002');
  p = recordAnswer(p, q('Q-NP1-0003'), { correct: true, conf: 'guess', now: T0 });
  p = { ...p, restDays: [0, 6], dailyMinutes: 90, exams: [{ t: T0, kind: 'part', parts: [{ subject: 'NP1', right: 20, total: 25, source: 'tos' }] }] };
  const back = readImport(JSON.stringify(exportProfile({ name: 'Ria' }, p)));
  assert.ok(back.ok);
  assert.deepEqual(back.progress.bookmarks, ['Q-NP1-0002']);
  assert.deepEqual(back.progress.restDays, [0, 6]);
  assert.equal(back.progress.dailyMinutes, 90);
  assert.equal(back.progress.answers['Q-NP1-0003'].h[0][2], 'guess');
  assert.equal(back.progress.exams.length, 1);
  assert.equal(sanitizeProgress({ answers: {}, v: 2, restDays: [9, 'x', 1] }).restDays.join(), '1');
});
