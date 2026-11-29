// Engine tests. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeRng, allocate, DAY, hashHex } from '../app/js/engine/util.js';
import { buildTos, SUBJECTS } from '../app/js/engine/tos.js';
import { createLoader, dataVersion } from '../app/js/engine/data.js';
import { arrangeOptions, mustKeepOrder, fullSetAllocation, drawLines, isCalculation, examSetFrom, quickQuiz, fullPracticeSet, mistakeIds, loadByIds } from '../app/js/engine/select.js';
import { schedule, isDue, dueIds, LADDER } from '../app/js/engine/review.js';
import { subjectReadiness, readiness, weakLines } from '../app/js/engine/stats.js';
import { buildPlan, planSummary, daysLeft } from '../app/js/engine/plan.js';
import { createStore, memoryStorage, recordAnswer, newProgress, setFlag, setNote } from '../app/js/engine/store.js';
import { exportProfile, readImport, mergeProgress } from '../app/js/engine/transfer.js';
import { pacing, timeLimit, summarize } from '../app/js/engine/session.js';

const root = new URL('../', import.meta.url);
const realGet = async (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const tosJson = await realGet('data/outline/tos.json');
const tos = buildTos(tosJson);

function q(id, opts = {}) {
  return {
    id,
    subject: opts.subject || 'NP1',
    tos_line: opts.line || 'NP1-A-I-A',
    stem: opts.stem || 'Which is right?',
    options: (opts.texts || ['one', 'two', 'three', 'four']).map((t, i) => ({ key: 'ABCD'[i], text: t })),
    answer: opts.answer || 'C',
    exam_set: opts.exam_set || 'none',
  };
}

test('option shuffle keeps the right answer right', () => {
  const rng = makeRng(1);
  for (let i = 0; i < 200; i++) {
    const item = q('Q-1', { answer: 'ABCD'[i % 4] });
    const shown = arrangeOptions(item, { rng });
    const right = shown.options.find((o) => o.key === shown.answer);
    assert.equal(right.origKey, item.answer);
    assert.deepEqual(shown.options.map((o) => o.key), ['A', 'B', 'C', 'D']);
  }
});

test('option shuffle actually shuffles sometimes', () => {
  const rng = makeRng(2);
  let moved = 0;
  for (let i = 0; i < 50; i++) if (arrangeOptions(q('Q'), { rng }).options[0].origKey !== 'A') moved++;
  assert.ok(moved > 10);
});

test('options that refer to other options keep their order', () => {
  const cases = [
    ['one', 'two', 'three', 'All of the above'],
    ['one', 'two', 'None of the above', 'four'],
    ['one', 'two', 'Both A and B', 'four'],
    ['one', 'two', 'A and B', 'four'],
    ['one', 'two', 'A, B and C', 'four'],
    ['one', 'two', 'Neither A nor B', 'four'],
  ];
  for (const texts of cases) {
    const item = q('Q', { texts });
    assert.ok(mustKeepOrder(item), texts.join('|'));
    for (let s = 0; s < 20; s++) {
      const shown = arrangeOptions(item, { rng: makeRng(s) });
      assert.deepEqual(shown.options.map((o) => o.origKey), ['A', 'B', 'C', 'D']);
    }
  }
  assert.equal(mustKeepOrder(q('Q', { texts: ['Give fluids', 'Turn the client', 'Call the doctor', 'Check the airway'] })), false);
});

test('mock exam never shuffles', () => {
  const shown = arrangeOptions(q('Q'), { allowShuffle: false, rng: makeRng(9) });
  assert.deepEqual(shown.options.map((o) => o.origKey), ['A', 'B', 'C', 'D']);
  assert.equal(shown.answer, 'C');
});

test('TOS weights add up to 100 per subject and are positive', () => {
  for (const s of SUBJECTS) {
    const ids = tos.linesOf(s);
    assert.ok(ids.length > 0);
    const sum = ids.reduce((a, id) => a + tos.weight[id], 0);
    assert.ok(Math.abs(sum - 100) < 1e-6, `${s} ${sum}`);
    for (const id of ids) assert.ok(tos.weight[id] > 0, id);
  }
});

test('selection by TOS weight follows the weights', () => {
  const rng = makeRng(3);
  const counts = drawLines(tos, 20000, { subjects: ['NP1'], rng });
  for (const id of tos.linesOf('NP1')) {
    const expected = (20000 * tos.weight[id]) / 100;
    assert.ok(Math.abs((counts[id] || 0) - expected) < expected * 0.15 + 30, `${id} ${counts[id]} vs ${expected}`);
  }
});

test('full practice set has 100 items in TOS proportion, capped by what exists', async () => {
  const idx = await realGet('data/questions/index.json');
  for (const s of SUBJECTS) {
    const lineCounts = idx.subjects[s].tos_lines;
    const alloc = fullSetAllocation(tos, s, lineCounts, 100);
    const total = Object.values(alloc).reduce((a, b) => a + b, 0);
    assert.equal(total, 100, s);
    for (const [l, k] of Object.entries(alloc)) assert.ok(k <= lineCounts[l], `${l} ${k} > ${lineCounts[l]}`);
  }
  // NP1 lines of weight 10 get about 10 each.
  const a = fullSetAllocation(tos, 'NP1', idx.subjects.NP1.tos_lines, 100);
  assert.equal(a['NP1-A-I-A'], 10);
  assert.equal(a['NP1-A-III-A'], 20);
  // Caps move the rest to other lines.
  const capped = allocate(10, { x: 5, y: 5 }, { x: 2, y: 100 });
  assert.deepEqual(capped, { x: 2, y: 8 });
});

test('full practice set loads real questions without repeats', async () => {
  const loader = createLoader(realGet);
  const qs = await fullPracticeSet({ tos, loader, answers: {}, rng: makeRng(4), subject: 'NP3' });
  assert.equal(qs.length, 100);
  assert.equal(new Set(qs.map((x) => x.id)).size, 100);
  assert.ok(qs.every((x) => x.subject === 'NP3'));
});

test('quick quiz gives 10 different questions', async () => {
  const loader = createLoader(realGet);
  const qs = await quickQuiz({ tos, loader, answers: {}, rng: makeRng(5) });
  assert.equal(qs.length, 10);
  assert.equal(new Set(qs.map((x) => x.id)).size, 10);
});

test('mock exam keeps the data order', async () => {
  const loader = createLoader(realGet);
  const lines = await loader.loadSubject('NP4');
  const set = examSetFrom(lines, tos, 'mock1');
  const expected = [];
  for (const l of Object.keys(lines).sort((a, b) => tos.order(a) - tos.order(b))) for (const x of lines[l]) if (x.exam_set === 'mock1') expected.push(x.id);
  assert.deepEqual(set.map((x) => x.id), expected);
  assert.ok(set.length > 90);
});

test('calculation detection', () => {
  assert.ok(isCalculation(q('Q', { stem: 'A town of 12,000 people recorded 240 live births. What is the crude birth rate?', texts: ['2 per 1,000', '20 per 1,000', '80 per 1,000', '200 per 1,000'] })));
  assert.ok(!isCalculation(q('Q', { stem: 'How is body mass index calculated?', texts: ['Height over weight', 'Weight times height', 'Weight over height squared', 'Waist over hip'] })));
});

// Stage 6: the 1, 3, 7, 30-day box became the 1, 3, 7, 14-day ladder (full rules in stage6.test.mjs).
test('review timing: a miss comes back after 1 day, then the ladder climbs 3, 7, 14', () => {
  const now = Date.UTC(2026, 0, 1, 12);
  const day0 = new Date(now); day0.setHours(0, 0, 0, 0);
  let r = schedule({ st: -1, h: [[now, 0, 'sure', 0]] }, false, 'sure', now);
  assert.equal(r.st, 0);
  assert.equal(r.d, day0.getTime() + 1 * DAY);
  assert.ok(!isDue(r, now));
  assert.ok(isDue(r, now + DAY));
  for (const [i, days] of LADDER.slice(1).entries()) {
    r = schedule({ ...r, h: [1, 2] }, true, 'unsure', now);
    assert.equal(r.st, i + 1);
    assert.equal(r.iv, days);
  }
  // A wrong answer at any step goes back to the first step.
  assert.equal(schedule({ st: 3, iv: 14, h: [1, 2] }, false, 'guess', now).st, 0);
});

test('recordAnswer queues wrong answers and flags sure-but-wrong', () => {
  const now = Date.UTC(2026, 0, 1, 12);
  let p = recordAnswer(newProgress(), q('Q-A'), { correct: false, now, sure: true });
  assert.equal(p.answers['Q-A'].st, 0);
  assert.equal(p.answers['Q-A'].sw, 1);
  assert.equal(p.answers['Q-A'].f, 1);
  p = recordAnswer(p, q('Q-B'), { correct: false, now, sure: false });
  assert.ok(!p.answers['Q-B'].sw);
  assert.deepEqual(dueIds(p.answers, now + DAY), ['Q-A', 'Q-B']);
  assert.deepEqual(mistakeIds(p.answers).sort(), ['Q-A', 'Q-B']);
  p = setFlag(p, q('Q-C'), true);
  assert.equal(p.answers['Q-C'].f, 1);
  p = setNote(p, q('Q-B'), 'because');
  assert.equal(p.answers['Q-B'].note, 'because');
});

function fakeHistory(subject, line, n, rightEvery) {
  let p = newProgress();
  for (let i = 0; i < n; i++) p = recordAnswer(p, q(`Q-${subject}-${i}`, { subject, line }), { correct: i % rightEvery !== 0, now: 1000 + i });
  return p;
}

test('readiness is hidden below 30 answers and warns under 65', () => {
  let p = fakeHistory('NP1', 'NP1-A-I-A', 29, 2);
  assert.equal(subjectReadiness(p, tos, 'NP1').ready, false);
  p = fakeHistory('NP1', 'NP1-A-I-A', 40, 2); // half right
  const r = subjectReadiness(p, tos, 'NP1');
  assert.equal(r.ready, true);
  assert.equal(r.score, 50);
  assert.equal(r.warn, true);
  const good = subjectReadiness(fakeHistory('NP1', 'NP1-A-I-A', 40, 1000), tos, 'NP1');
  assert.ok(good.score >= 97 && !good.warn);
});

test('readiness is weighted by TOS weights', () => {
  let p = newProgress();
  // 20 right in a weight-20 line, 20 wrong in a weight-10 line.
  for (let i = 0; i < 20; i++) p = recordAnswer(p, q(`a${i}`, { line: 'NP1-A-III-A' }), { correct: true, now: i });
  for (let i = 0; i < 20; i++) p = recordAnswer(p, q(`b${i}`, { line: 'NP1-A-I-A' }), { correct: false, now: 100 + i });
  assert.equal(subjectReadiness(p, tos, 'NP1').score, 67);
});

test('general average needs all five and warns under 80', () => {
  let p = newProgress();
  for (const s of SUBJECTS) {
    const line = tos.linesOf(s)[0];
    for (let i = 0; i < 30; i++) p = recordAnswer(p, q(`${s}-${i}`, { subject: s, line }), { correct: i % 4 !== 0, now: i });
  }
  const r = readiness(p, tos);
  assert.equal(r.average, 73);
  assert.equal(r.averageWarn, true);
  assert.ok(r.subjects.every((s) => s.ready && !s.warn));
  assert.equal(readiness(newProgress(), tos).average, null);
});

test('weak lines are the lowest accuracy', () => {
  let p = newProgress();
  for (let i = 0; i < 5; i++) p = recordAnswer(p, q(`a${i}`, { line: 'NP1-A-I-A' }), { correct: false, now: i });
  for (let i = 0; i < 5; i++) p = recordAnswer(p, q(`b${i}`, { line: 'NP1-A-I-B' }), { correct: true, now: i });
  assert.equal(weakLines(p, { subject: 'NP1' })[0].line, 'NP1-A-I-A');
});

test('plan: due reviews first, then weak lines, then new; 20 in all', async () => {
  const loader = createLoader(realGet);
  const lineQs = await loader.loadLine('NP1-A-I-A');
  const now = Date.UTC(2026, 3, 1, 8);
  let p = newProgress();
  for (const x of lineQs.slice(0, 6)) p = recordAnswer(p, x, { correct: false, now: now - 2 * DAY });
  const plan = await buildPlan({ progress: p, tos, loader, now, rng: makeRng(7) });
  assert.equal(plan.length, 20);
  assert.equal(new Set(plan.map((x) => x.q.id)).size, 20);
  assert.deepEqual(plan.slice(0, 6).map((x) => x.why), Array(6).fill('review'));
  const whys = plan.map((x) => x.why);
  assert.ok(whys.includes('weak'));
  assert.ok(whys.lastIndexOf('review') < whys.indexOf('weak'));
  assert.ok(whys.lastIndexOf('weak') < whys.indexOf('new'));
  assert.ok(plan.filter((x) => x.why === 'weak').every((x) => x.q.tos_line === 'NP1-A-I-A'));
  const sum = planSummary(p, tos, now);
  assert.equal(sum.reviews, 6);
  assert.equal(sum.reviews + sum.weakSlots + sum.fresh, 20);
});

test('exam date only gives days left', () => {
  const now = new Date(2026, 10, 29, 15).getTime();
  assert.equal(daysLeft('2026-12-09', now), 10);
  assert.equal(daysLeft(null, now), null);
  assert.equal(daysLeft('nonsense', now), null);
});

test('profiles: create, rename, delete, progress per profile', () => {
  const st = createStore(memoryStorage());
  const a = st.createProfile('  Ana  ');
  const b = st.createProfile('<b>Ben</b>');
  assert.equal(a.name, 'Ana');
  assert.equal(b.name, 'bBen/b');
  assert.equal(st.current().id, b.id);
  st.saveProgress(a.id, recordAnswer(newProgress(), q('Q-1'), { correct: true }));
  assert.equal(Object.keys(st.progress(b.id).answers).length, 0);
  assert.equal(Object.keys(st.progress(a.id).answers).length, 1);
  assert.ok(st.renameProfile(a.id, 'Anna'));
  assert.equal(st.profiles().find((x) => x.id === a.id).name, 'Anna');
  st.deleteProfile(b.id);
  assert.equal(st.current().id, a.id);
  st.resetAll();
  assert.equal(st.profiles().length, 0);
});

test('export and import round trip', () => {
  let p = newProgress();
  p = recordAnswer(p, q('Q-NP1-0001'), { correct: false, now: 5000, sure: true });
  p = setNote(p, q('Q-NP1-0001'), 'My own words');
  p.examDate = '2027-01-10';
  const file = JSON.stringify(exportProfile({ name: 'Ana' }, p));
  const back = readImport(file);
  assert.ok(back.ok);
  assert.equal(back.nickname, 'Ana');
  assert.deepEqual(back.progress.answers, p.answers);
  assert.deepEqual(back.progress.history, p.history);
  assert.equal(back.progress.examDate, '2027-01-10');
});

test('bad import files are rejected or cleaned, never run', () => {
  assert.equal(readImport('').ok, false);
  assert.equal(readImport('not json').ok, false);
  assert.equal(readImport('{"format":"other"}').ok, false);
  assert.equal(readImport(JSON.stringify({ format: 'pnle-question-bank-progress', version: 3, progress: { answers: {} } })).ok, false);
  assert.equal(readImport(JSON.stringify({ format: 'pnle-question-bank-progress', version: 1 })).ok, false);
  const evil = {
    format: 'pnle-question-bank-progress',
    version: 1,
    nickname: '<script>alert(1)</script>',
    progress: {
      answers: {
        '../x': { s: 'NP1', l: 'NP1-A-I-A', n: 1 },
        'Q-1': { s: 'NP9', l: 'NP1-A-I-A', n: 1 },
        'Q-2': { s: 'NP1', l: 'NP1-A-I-A', n: 'lots', b: 9, note: { toString: 'x' }, extra: 'drop me' },
        'Q-3': { s: 'NP1', l: 'javascript:alert(1)', n: 1 },
      },
      history: { NP1: [[1, 'NP1-A-I-A', 1], ['x', 1, 2]] },
      __proto__: { polluted: true },
    },
  };
  const r = readImport(JSON.stringify(evil));
  assert.ok(r.ok);
  assert.ok(!r.nickname.includes('<'));
  assert.deepEqual(Object.keys(r.progress.answers), ['Q-2']);
  assert.equal(r.progress.answers['Q-2'].n, 0);
  assert.equal(r.progress.answers['Q-2'].b, undefined);
  assert.equal(r.progress.answers['Q-2'].st, -1);
  assert.equal(r.progress.answers['Q-2'].extra, undefined);
  assert.equal(r.progress.answers['Q-2'].note, undefined);
  assert.equal(r.progress.history.NP1.length, 1);
  assert.equal({}.polluted, undefined);
});

test('merge keeps the latest state and all flags', () => {
  let a = recordAnswer(newProgress(), q('Q-1'), { correct: false, now: 100 });
  a = setFlag(a, q('Q-1'), true);
  let b = recordAnswer(newProgress(), q('Q-1'), { correct: true, now: 200 });
  b = recordAnswer(b, q('Q-2'), { correct: true, now: 300 });
  const m = mergeProgress(a, b);
  assert.equal(m.answers['Q-1'].c, 1);
  assert.equal(m.answers['Q-1'].f, 1);
  assert.ok(m.answers['Q-2']);
  assert.equal(m.history.NP1.length, 3);
});

test('a data version change keeps progress and ignores ids that are gone', async () => {
  const v1 = dataVersion('{"date":"2026-11-29"}', '1.0.0');
  const v2 = dataVersion('{"date":"2027-01-15"}', '1.0.0');
  assert.notEqual(v1, v2);
  assert.notEqual(dataVersion('x', '1.0.0'), dataVersion('x', '1.0.1'));
  assert.equal(hashHex('abc'), hashHex('abc'));

  const st = createStore(memoryStorage());
  const prof = st.createProfile('Ana');
  const now = Date.UTC(2026, 3, 1);
  let p = newProgress();
  p = recordAnswer(p, q('Q-OLD-1', { line: 'NP1-A-I-A' }), { correct: false, now: now - 3 * DAY });
  p = recordAnswer(p, q('Q-OLD-2', { line: 'NP1-GONE-LINE' }), { correct: false, now: now - 3 * DAY });
  const real = (await realGet('data/questions/NP1/NP1-A-I-A.json')).questions[0];
  p = recordAnswer(p, real, { correct: false, now: now - 3 * DAY });
  st.saveProgress(prof.id, p);
  st.setMeta('dataVersion', v2); // new data arrives
  const kept = st.progress(prof.id);
  assert.equal(Object.keys(kept.answers).length, 3);
  const loader = createLoader(realGet);
  const got = await loadByIds(loader, dueIds(kept.answers, now), kept.answers);
  assert.deepEqual(got.map((x) => x.id), [real.id]);
  const plan = await buildPlan({ progress: kept, tos, loader, now, rng: makeRng(1) });
  assert.equal(plan.length, 20);
  assert.equal(plan[0].q.id, real.id);
});

test('missing file gives an error the screen can show, not a crash', async () => {
  const loader = createLoader(async (p) => {
    if (p.endsWith('index.json')) return { subjects: { NP1: { tos_lines: { 'NP1-A-I-A': 1 } } } };
    throw new Error('Could not open file');
  });
  await assert.rejects(loader.loadLine('NP1-A-I-A'), /Could not open/);
  assert.deepEqual(await loader.loadLine('NP1-NOT-THERE'), []);
});

test('timer: 72 seconds per item and pacing notes', () => {
  assert.equal(timeLimit(100), 7200);
  assert.deepEqual(pacing(100).map((x) => [x.at, x.question]), [[1800, 25], [3600, 50], [5400, 75]]);
  assert.deepEqual(pacing(40).map((x) => x.question), [10, 20, 30]);
  const s = summarize([
    { q: q('a', { line: 'L1' }), chosen: 'A', correct: true, ms: 2000, flagged: true },
    { q: q('b', { line: 'L1' }), chosen: 'B', correct: false, ms: 4000 },
    { q: q('c', { line: 'L2' }), chosen: null, correct: false, ms: 0 },
  ]);
  assert.equal(s.right, 1);
  assert.equal(s.answered, 2);
  assert.equal(s.avgSeconds, 3);
  assert.deepEqual(s.flagged, ['a']);
  assert.equal(s.byLine[0].line, 'L2');
});
