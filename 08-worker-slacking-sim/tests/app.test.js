'use strict';

const assert = require('node:assert/strict');
const Catalog = require('../dist/assets/catalog.js');
const Engine = require('../dist/assets/microgame-engine.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('PASS:', name);
}

test('1. 24 scenes and 3 bosses exist with valid skeletons', () => {
  assert.equal(Catalog.SCENES.length, 24);
  assert.equal(Catalog.BOSSES.length, 3);
  assert.equal(Catalog.MODIFIERS.length, 4);
  const skeletons = new Set(Catalog.SCENES.map(s => s.skeleton));
  assert.equal(skeletons.size, 12);
});

test('2. High speed anti-deadlock clamping holds up to 2.0x', () => {
  const speeds = [1.0, 1.2, 1.4, 1.65, 1.85, 2.0];
  speeds.forEach((v) => {
    Catalog.SCENES.forEach((sc) => {
      const t = Engine.computeStageTiming(sc.baseTime, false, v);
      assert.ok(t.realTime >= 2.20, `${sc.id} at ${v}x realTime=${t.realTime}`);
      assert.ok(t.tapTarget / t.realTime <= 6.0, `tap CPS safe at ${v}x`);
      assert.ok(t.timingWindowMs >= 95, `timingWindowMs >= 95 at ${v}x`);
    });
    Catalog.BOSSES.forEach((b) => {
      const bt = Engine.computeStageTiming(b.baseTime, true, v);
      assert.ok(bt.realTime >= 4.80, `${b.id} at ${v}x realTime=${bt.realTime}`);
    });
  });
});

test('3. Daily seed determinism and 40-stage score safety clamp', () => {
  const seedA = Engine.getDailySeed('20261129');
  const seedB = Engine.getDailySeed('20261129');
  const seedNext = Engine.getDailySeed('20261130');
  assert.equal(seedA, seedB);
  assert.notEqual(seedA, seedNext);

  let wage = 0;
  let prevId = '';
  for (let i = 1; i <= 40; i += 1) {
    const desc = Engine.buildStageDescriptor(i, seedA, prevId);
    if (desc.scene) {
      assert.notEqual(desc.scene.id, prevId);
      prevId = desc.scene.id;
    }
    wage += Engine.calcStageWage(desc, true, i);
  }
  assert.ok(wage > 0 && Engine.clampRankScore(wage) <= 999999);
});

test('4. All 12 base diagnoses reachable and titles <= 8 chars', () => {
  Catalog.DIAGNOSES.forEach((d) => {
    assert.ok(d.name.length <= 8, `Diagnosis ${d.id} name too long: ${d.name}`);
  });

  const cases = [
    { expect: 'C01', input: { cleared15: true, sanityLeft: 3, tags: { SL: 80, PA: 80, RB: 75, SP: 80 } } },
    { expect: 'C02', input: { cleared15: true, sanityLeft: 2, tags: { SL: 85, PA: 50, RB: 20, SP: 50 } } },
    { expect: 'C03', input: { cleared15: true, sanityLeft: 2, tags: { SL: 40, PA: 85, RB: 20, SP: 50 } } },
    { expect: 'C04', input: { cleared15: true, sanityLeft: 2, tags: { SL: 40, PA: 50, RB: 20, SP: 85 } } },
    { expect: 'C05', input: { cleared15: true, sanityLeft: 2, tags: { SL: 50, PA: 50, RB: 60, SP: 50 } } },
    { expect: 'C06', input: { cleared15: true, sanityLeft: 1, tags: { SL: 40, PA: 40, RB: 20, SP: 40 } } },
    { expect: 'M01', input: { cleared15: false, sanityLeft: 0, stagesCleared: 6, fatalStageIndex: 7, fatalSkeleton: 'resist', tags: { SL: 40, PA: 20, RB: 65, SP: 40 } } },
    { expect: 'M02', input: { cleared15: false, sanityLeft: 0, stagesCleared: 14, fatalStageIndex: 15, fatalIsBoss: true, tags: { SL: 40, PA: 40, RB: 30, SP: 40 } } },
    { expect: 'M03', input: { cleared15: true, sanityLeft: 0, stagesCleared: 18, fatalStageIndex: 19, tags: { SL: 60, PA: 60, RB: 40, SP: 60 } } },
    { expect: 'M04', input: { cleared15: false, sanityLeft: 0, stagesCleared: 2, fatalStageIndex: 3, tags: { SL: 30, PA: 30, RB: 20, SP: 60 } } },
    { expect: 'M05', input: { cleared15: false, sanityLeft: 0, stagesCleared: 8, fatalStageIndex: 9, fatalSkeleton: 'mash', tags: { SL: 50, PA: 50, RB: 20, SP: 40 } } },
    { expect: 'M06', input: { cleared15: false, sanityLeft: 0, stagesCleared: 8, fatalStageIndex: 9, fatalSkeleton: 'switch', tags: { SL: 50, PA: 50, RB: 20, SP: 65 } } }
  ];

  cases.forEach((c) => {
    const res = Engine.resolveDiagnosis(c.input);
    assert.equal(res.id, c.expect, `Expected ${c.expect} got ${res.id}`);
  });
});

test('5. Progressive achievements chain, secret code idempotency, and challenge code roundtrip', () => {
  const step1 = Engine.evaluateAchievements({ totalWage: 60000 }, []);
  const wageIds1 = step1.filter(x => x.ach.tierGroup === 'wage_chain').map(x => x.ach.id);
  assert.deepEqual(wageIds1, ['ACH_WAGE_1']);

  const step2 = Engine.evaluateAchievements({ totalWage: 60000 }, ['ACH_WAGE_1']);
  const wageIds2 = step2.filter(x => x.ach.tierGroup === 'wage_chain').map(x => x.ach.id);
  assert.deepEqual(wageIds2, ['ACH_WAGE_1', 'ACH_WAGE_2']);

  const r1 = Engine.redeemSecretCode('moyu666', [], []);
  assert.equal(r1.ok, true);
  assert.equal(r1.diagId, 'E01');
  const r2 = Engine.redeemSecretCode('MOYU666', r1.unlockedDiagIds, r1.redeemedCodes);
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'already_used');

  const code = Engine.encodeChallengeCode(12345, 1480);
  const decoded = Engine.decodeChallengeCode(code);
  assert.ok(decoded && decoded.seed === 12345 && decoded.challengerScore === 1480);
  assert.equal(Engine.decodeChallengeCode('INVALID'), null);
});

test('6. Note templates comply with #game-only tag rule and <= 20 char title', () => {
  assert.equal(Catalog.NOTE_TEMPLATES.length, 10);
  Catalog.NOTE_TEMPLATES.forEach((tpl, idx) => {
    const title = tpl.title
      .replace(/\{diagName\}/g, '六边形摸鱼天尊')
      .replace(/\{wage\}/g, '1280')
      .replace(/\{stages\}/g, '15');
    assert.ok(title.length <= 20, `Template ${idx} title too long (${title.length}): ${title}`);
    assert.ok(tpl.content.includes('\n\n#打工人摸鱼模拟器'), `Template ${idx} missing blank line + tag`);
    assert.ok(!tpl.content.includes('#小红书小工具'), `Template ${idx} must not include creator incentive tag`);
  });
});

test('7. Regression: stageSeed determinism, isYesterdayBeijing streak, and cpsList tag calc', () => {
  const d1 = Engine.buildStageDescriptor(6, 7777, 'S01');
  const d2 = Engine.buildStageDescriptor(6, 7777, 'S01');
  assert.equal(d1.stageSeed, d2.stageSeed);
  assert.ok(d1.stageSeed > 0);

  assert.equal(Engine.isYesterdayBeijing('20261128', '20261129'), true);
  assert.equal(Engine.isYesterdayBeijing('20261130', '20261201'), true);
  assert.equal(Engine.isYesterdayBeijing('20261126', '20261129'), false);
  assert.equal(Engine.isYesterdayBeijing('', '20261129'), false);

  const tags = Engine.computeBehaviorTags({
    slackTotal: 2, slackPass: 2, perfectSlack: 2,
    calmTotal: 2, calmPass: 2, sanityLeft: 3,
    speedTotal: 2, speedPass: 2, cpsList: [6.0, 6.5],
    maxPhaseIdx: 2, enteredEndless: true
  });
  assert.equal(tags.SL, 100);
  assert.equal(tags.PA, 100);
  assert.ok(tags.SP >= 95, `SP expected >= 95, got ${tags.SP}`);
  assert.ok(tags.RB >= 30, `RB expected >= 30 with enteredEndless, got ${tags.RB}`);
});

test('8. Regression: Chrome 61 CSS compliance (no inset: 0 or flex/grid gap)', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const css = fs.readFileSync(path.join(__dirname, '../dist/assets/style.css'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '../dist/index.html'), 'utf8');
  assert.ok(!/\binset\s*:/i.test(css), 'style.css must not use inset: (unsupported in Chrome 61)');
  assert.ok(!/\bgap\s*:/i.test(css), 'style.css must not use gap: (unsupported in Chrome 61)');
  assert.ok(!/\bgap\s*:/i.test(html), 'index.html must not use gap: (unsupported in Chrome 61)');
});

console.log(`\nALL ${passed} TESTS PASSED`);
