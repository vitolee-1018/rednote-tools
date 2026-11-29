const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const distDir = path.resolve(__dirname, '..', 'dist');
const assetsDir = path.join(distDir, 'assets');

function createSandbox(xhsMock) {
  const sandbox = {
    window: null,
    console,
    Math,
    Date,
    Number,
    String,
    Object,
    Array,
    JSON,
    Promise,
    setTimeout,
    clearTimeout,
    document: {
      documentElement: { style: { setProperty() {} } }
    }
  };
  sandbox.window = sandbox;
  if (xhsMock) sandbox.xhs = xhsMock;
  vm.createContext(sandbox);
  for (const file of ['xhs-bridge.js', 'catalog.js', 'muyu-engine.js']) {
    const code = fs.readFileSync(path.join(assetsDir, file), 'utf8');
    vm.runInContext(code, sandbox, { filename: file });
  }
  return sandbox;
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test('1. 2048 single-merge-per-move rule ([2,2,4,0] -> [4,4,0,0]) and invalid move no-op', () => {
  const sb = createSandbox();
  const E = sb.CyberMuyuEngine;
  const grid = new Array(16).fill(null);
  grid[0] = { type: 'tile', lv: 1, lucky: false };
  grid[1] = { type: 'tile', lv: 1, lucky: false };
  grid[2] = { type: 'tile', lv: 2, lucky: false };

  const sim = E.simulateSlide(grid, 'left');
  assert.equal(sim.moved, true);
  assert.equal(sim.grid[0].lv, 2);
  assert.equal(sim.grid[1].lv, 2);
  assert.equal(sim.grid[2], null);

  // Invalid move (already packed left with no equal neighbors)
  const grid2 = new Array(16).fill(null);
  grid2[0] = { type: 'tile', lv: 1, lucky: false };
  grid2[1] = { type: 'tile', lv: 2, lucky: false };
  const sim2 = E.simulateSlide(grid2, 'left');
  assert.equal(sim2.moved, false);
});

test('2. Exact Undo restores grid + score + merit + rngState 100% identically across 100 random moves', () => {
  const sb = createSandbox();
  const E = sb.CyberMuyuEngine;
  const dirs = ['left', 'right', 'up', 'down'];
  let verified = 0;

  for (let i = 0; i < 100; i += 1) {
    const s = E.createInitialState(1795800000000 + i * 1000, 't' + i);
    s.classic.undoLeft = 10;
    const before = JSON.stringify(E.serializeState(s));
    const res = E.slideClassic(s, dirs[i % 4], 1795800001000 + i * 1000);
    if (!res.ok) continue;
    const u = E.undoClassic(s);
    assert.equal(u.ok, true);
    // undoLeft decremented by 1 and todayMaxLv/unlockedLvs may record first-time discovery; core board+merit+rngState must match 100%
    const afterObj = E.serializeState(s);
    const beforeObj = JSON.parse(before);
    assert.deepEqual(afterObj.cb.g, beforeObj.cb.g);
    assert.equal(afterObj.cb.sc, beforeObj.cb.sc);
    assert.equal(afterObj.cb.rs, beforeObj.cb.rs);
    assert.equal(afterObj.tm, beforeObj.tm);
    verified += 1;
  }
  assert.ok(verified >= 80);
});

test('3. Cleanse anti-arbitrage (refund <= 60 < 80 cost), unique max tile protection & cloud block', () => {
  const sb = createSandbox();
  const E = sb.CyberMuyuEngine;
  const t0 = 1795800000000;
  const s = E.createInitialState(t0);
  s.totalMerit = 500;
  s.props.cleanseFreeLeft = 0;
  s.classic.grid[0] = { type: 'tile', lv: 8, lucky: false }; // unique max
  s.classic.grid[1] = { type: 'tile', lv: 7, lucky: false };
  s.classic.grid[2] = { type: 'cloud' };

  // Refuse unique max tile
  assert.equal(E.useCleanseClassic(s, 0, t0).reason, 'protect_max');
  // Refuse cloud obstacle (clouds must be cleared by adjacent merge)
  assert.equal(E.useCleanseClassic(s, 2, t0).reason, 'obstacle_blocked');

  // Cleanse lv7 tile with 80 merit -> refund strictly capped at 60 (net loss 20)
  const beforeMerit = s.totalMerit;
  const res = E.useCleanseClassic(s, 1, t0);
  assert.equal(res.ok, true);
  assert.equal(res.cost, 80);
  assert.equal(res.refund, 60);
  assert.equal(s.totalMerit, beforeMerit - 20);
});

test('4. Upgrade prop strictly rejects Lv6+ tiles and Swap requires orthogonal adjacency', () => {
  const sb = createSandbox();
  const E = sb.CyberMuyuEngine;
  const t0 = 1795800000000;
  const s = E.createInitialState(t0);
  s.totalMerit = 1000;
  s.classic.grid[0] = { type: 'tile', lv: 6, lucky: false };
  s.classic.grid[1] = { type: 'tile', lv: 5, lucky: false };
  s.classic.grid[5] = { type: 'tile', lv: 2, lucky: false };

  assert.equal(E.useUpgradeClassic(s, 0, t0).reason, 'lv_too_high');
  const upOk = E.useUpgradeClassic(s, 1, t0);
  assert.equal(upOk.ok, true);
  assert.equal(upOk.newLv, 6);

  // Diagonal (0 and 5) is not adjacent
  assert.equal(E.useSwapClassic(s, 0, 5, t0).reason, 'not_adjacent');
  // Orthogonal (0 and 1) succeeds
  assert.equal(E.useSwapClassic(s, 0, 1, t0).ok, true);
});

test('5. Daily Seed Challenge is deterministic across devices and isolated from skin/shrine bonuses', () => {
  const sb = createSandbox();
  const E = sb.CyberMuyuEngine;
  const t0 = Date.UTC(2026, 10, 29, 4, 0, 0); // 2026-11-29 12:00 CST

  const s1 = E.createInitialState(t0, 'userA');
  const s2 = E.createInitialState(t0, 'userB');
  s2.activeSkin = 'lucky_cat';
  s2.shrine = [3, 3, 3, 3, 3];

  // Same starting board and rocks
  assert.deepEqual(E.serializeState(s1).db.g, E.serializeState(s2).db.g);
  const rocks = s1.daily.grid.filter(c => c && c.type === 'rock').length;
  assert.equal(rocks, 2);

  // Same sequence of moves produces 100% identical board & score regardless of s2 skins/shrine
  for (const dir of ['left', 'up', 'right', 'down']) {
    E.slideDaily(s1, dir, t0);
    E.slideDaily(s2, dir, t0);
  }
  assert.deepEqual(E.serializeState(s1).db.g, E.serializeState(s2).db.g);
  assert.equal(s1.daily.score, s2.daily.score);
});

test('6. 60s Speed Zen Rush isolates classic board, caps bonus time at +20s, enforces daily limit 5', () => {
  const sb = createSandbox();
  const E = sb.CyberMuyuEngine;
  const t0 = 1795800000000;
  const s = E.createInitialState(t0);
  s.totalMerit = 500;
  const classicBefore = JSON.stringify(E.serializeState(s).cb.g);

  // First rush is free
  const r1 = E.startRush(s, t0);
  assert.equal(r1.ok, true);
  assert.equal(r1.cost, 0);

  // Simulate 15 Lv4 merges to test +20s cap
  for (let i = 0; i < 15; i += 1) {
    s.rush.grid = new Array(16).fill(null);
    s.rush.grid[0] = { type: 'tile', lv: 3, lucky: false };
    s.rush.grid[1] = { type: 'tile', lv: 3, lucky: false };
    E.slideRush(s, 'left');
  }
  assert.equal(s.rush.bonusAddedMs, 20000);
  // Classic board untouched
  assert.equal(JSON.stringify(E.serializeState(s).cb.g), classicBefore);

  E.finishRush(s);
  for (let p = 0; p < 4; p += 1) {
    assert.equal(E.startRush(s, t0).ok, true);
    E.finishRush(s);
  }
  // 6th play today blocked
  assert.equal(E.startRush(s, t0).reason, 'daily_limit');
});

test('7. Unified Check-in & Fortune Draw never double-count streakDays; 7-day +2 rarity guarantee works', () => {
  const sb = createSandbox();
  const E = sb.CyberMuyuEngine;
  const t0 = Date.UTC(2026, 10, 29, 4, 0, 0);
  const s = E.createInitialState(t0);

  // Claim 7-day checkin -> streak becomes 1
  const c1 = E.claimDailyCheckin(s, t0);
  assert.equal(c1.ok, true);
  assert.equal(s.checkin.streakDays, 1);

  // Draw fortune same day -> streak MUST remain 1 (no double counting!)
  const f1 = E.drawDailyFortune(s, t0);
  assert.equal(f1.ok, true);
  assert.equal(s.checkin.streakDays, 1);

  // Verify 7th day +2 guarantee: todayMaxLv = 8 (SUPER) -> effectiveLv = 10 (KOI_SSR)
  const s7 = E.createInitialState(t0);
  s7.checkin.streakDays = 6;
  s7.checkin.lastCheckinDate = sb.CyberMuyuCatalog.getPrevDateKey(s7.todayDate);
  s7.todayMaxLv = 8;
  const f7 = E.drawDailyFortune(s7, t0);
  assert.equal(s7.checkin.streakDays, 7);
  assert.equal(f7.meta.code, 'KOI_SSR');
});

test('8. Single homepage bio Gift Code dual-hash verification, full bundle reward, single-use, 5-fail 30s lockout & comment snapshot daily dedup', () => {
  const sb = createSandbox();
  const E = sb.CyberMuyuEngine;
  const t0 = 1795800000000;
  const s = E.createInitialState(t0);

  // Ensure plaintext code does NOT appear anywhere in catalog.js source
  const catalogSrc = fs.readFileSync(path.join(assetsDir, 'catalog.js'), 'utf8');
  assert.equal(catalogSrc.includes('CYBER666'), false);
  assert.equal(sb.CyberMuyuCatalog.GIFT_CATALOG.length, 1);

  // 5 consecutive invalid attempts trigger 30s lockout
  for (let i = 0; i < 4; i += 1) {
    assert.equal(E.redeemGiftCode(s, 'WRONG' + i, t0).reason, 'invalid');
  }
  const lock = E.redeemGiftCode(s, 'WRONG4', t0);
  assert.equal(lock.reason, 'locked');
  assert.equal(lock.waitSec, 30);

  // Still locked at +10s, unlocked at +31s -> redeems full bundle in one go
  assert.equal(E.redeemGiftCode(s, '  cyber666 ', t0 + 10000).reason, 'locked');
  const ok1 = E.redeemGiftCode(s, '  cyber666 ', t0 + 31000);
  assert.equal(ok1.ok, true);
  assert.equal(ok1.meritGain, 688);
  assert.equal(s.hasFanBadge, true);
  assert.equal(s.unlockedSkins.includes('lucky_cat'), true);
  assert.equal(s.props.cleanseTickets, 2);
  assert.equal(s.props.swapTickets, 1);
  assert.equal(s.props.upgradeTickets, 1);
  assert.equal(s.props.blessTickets, 3);
  assert.equal(s.checkin.makeupCard, 1);

  // Duplicate redemption blocked
  assert.equal(E.redeemGiftCode(s, 'CYBER666', t0 + 32000).reason, 'already_redeemed');

  // Comment snapshot blessing strictly once per day
  const snap = E.buildCommentSnapshot(s);
  const b1 = E.claimCommentSnapshotBlessing(s, snap, t0 + 33000);
  assert.equal(b1.ok, true);
  assert.equal(b1.merit, 15);
  const b2 = E.claimCommentSnapshotBlessing(s, snap, t0 + 34000);
  assert.equal(b2.reason, 'already_claimed');
});

test('9. Balance-check arithmetic: exact 20 achievements (2,000 merit), exact shrine (8,200), note templates & zero forbidden APIs', () => {
  const sb = createSandbox();
  const C = sb.CyberMuyuCatalog;

  assert.equal(C.ACHIEVEMENTS.length, 20);
  const achSum = C.ACHIEVEMENTS.reduce((acc, a) => acc + a.merit, 0);
  assert.equal(achSum, 2000);

  const shrineSum = C.SHRINE_ITEMS.reduce((acc, it) => acc + it.costs[0] + it.costs[1] + it.costs[2], 0);
  assert.equal(shrineSum, 8200);

  // 10 note templates end with \n\n#赛博木鱼好运合成签 and never contain #小红书小工具
  assert.equal(C.NOTE_TEMPLATES.length, 10);
  for (const tpl of C.NOTE_TEMPLATES) {
    assert.ok(tpl.content.endsWith('\n\n#赛博木鱼好运合成签'));
    assert.equal(tpl.content.includes('#小红书小工具'), false);
  }

  // Static compliance scan across dist/
  const files = ['index.html', 'assets/catalog.js', 'assets/muyu-engine.js', 'assets/audio.js', 'assets/muyu-painter.js', 'assets/app.js'];
  const forbidden = [/localStorage/, /sessionStorage/, /indexedDB/i, /navigator\.clipboard/, /window\.prompt/, /eval\(/, /new Function/, /\bfetch\(/, /XMLHttpRequest/, /type="module"/];
  for (const f of files) {
    const src = fs.readFileSync(path.join(distDir, f), 'utf8');
    for (const re of forbidden) {
      assert.equal(re.test(src), false, `Forbidden pattern ${re} found in ${f}`);
    }
  }
});

test('10. SOP 01 Check-in: round 1 vs round 2 Day 7 isolation, share-double idempotency, share-repair 1/round & clock rollback guard', () => {
  const sb = createSandbox();
  const E = sb.CyberMuyuEngine;
  const C = sb.CyberMuyuCatalog;
  const dayMs = 24 * 3600 * 1000;
  let t = Date.UTC(2026, 10, 29, 4, 0, 0);
  const s = E.createInitialState(t);

  // Clock rollback > 1h blocks checkin & meal claim
  const rolledBack = t - 3700000;
  assert.equal(E.claimDailyCheckin(s, rolledBack).reason, 'clock_rollback');
  assert.equal(E.claimMealSlot(s, 'morning', rolledBack).reason, 'clock_rollback');

  // Day 1 claim + share-to-double idempotency
  const c1 = E.claimDailyCheckin(s, t);
  assert.equal(c1.ok, true);
  assert.equal(c1.round, 1);
  assert.equal(c1.cycleDay, 1);
  const mBeforeDbl = s.totalMerit;
  const d1 = E.claimCheckinDouble(s, t);
  assert.equal(d1.ok, true);
  assert.equal(d1.merit, 50);
  assert.equal(s.totalMerit, mBeforeDbl + 50);
  assert.equal(E.claimCheckinDouble(s, t).reason, 'already_doubled');

  // Simulate Day 2..Day 7 of round 1 -> Day 7 unlocks jade skin
  for (let d = 2; d <= 7; d += 1) {
    t += dayMs;
    const r = E.claimDailyCheckin(s, t);
    assert.equal(r.ok, true);
    assert.equal(r.round, 1);
    assert.equal(r.cycleDay, d);
  }
  assert.equal(s.unlockedSkins.includes('jade'), true);

  // Day 8 enters round 2, cycleDay resets to 1, repairedInRound resets to false
  s.checkin.repairedInRound = true;
  t += dayMs;
  const r2d1 = E.claimDailyCheckin(s, t);
  assert.equal(r2d1.ok, true);
  assert.equal(r2d1.round, 2);
  assert.equal(r2d1.cycleDay, 1);
  assert.equal(s.checkin.repairedInRound, false);

  // Round 2 Day 7 definition uses loop reward (260 merit, no unlockJade)
  const loopDay7 = C.getCheckinDayDef(2, 7);
  assert.equal(loopDay7.merit, 260);
  assert.equal(!!loopDay7.extra.unlockJade, false);

  // Skip 1 day (missed yesterday) -> share-to-repair works once per round, blocked on 2nd attempt
  t += dayMs * 2;
  assert.equal(E.canRepairStreakByShare(s, t), true);
  const rep1 = E.repairStreakByShare(s, t);
  assert.equal(rep1.ok, true);
  assert.equal(s.checkin.repairedInRound, true);
  assert.equal(E.canRepairStreakByShare(s, t), false);
});

test('11. SOP 02 Achievement chains & Compendium 50%/100% milestones + NEW clearing', () => {
  const sb = createSandbox();
  const E = sb.CyberMuyuEngine;
  const t0 = Date.UTC(2026, 10, 29, 4, 0, 0);
  const s = E.createInitialState(t0);

  // Satisfy both tap_108 and tap_1k metrics, but tap_1k MUST be blocked until tap_108 is claimed
  s.totalTaps = 1500;
  assert.equal(E.claimAchievement(s, 'tap_1k').reason, 'prev_not_claimed');
  const visBefore = E.getVisibleAchievements(s).map((a) => a.id);
  assert.equal(visBefore.includes('tap_108'), true);
  assert.equal(visBefore.includes('tap_1k'), false);

  assert.equal(E.claimAchievement(s, 'tap_108').ok, true);
  const visAfter = E.getVisibleAchievements(s).map((a) => a.id);
  assert.equal(visAfter.includes('tap_1k'), true);
  assert.equal(E.claimAchievement(s, 'tap_1k').ok, true);

  // Compendium 50% (6/12) & 100% (12/12) milestones + idempotency
  assert.equal(E.claimCompendiumMilestone(s, 'tiles_50').reason, 'not_ready');
  s.unlockedLvs = [1, 2, 3, 4, 5, 6];
  s.newLvs = [2, 3, 4, 5, 6];
  const m50 = E.claimCompendiumMilestone(s, 'tiles_50');
  assert.equal(m50.ok, true);
  assert.equal(m50.merit, 80);
  assert.equal(E.claimCompendiumMilestone(s, 'tiles_50').reason, 'claimed');
  E.clearCompendiumNew(s);
  assert.equal(s.newLvs.length, 0);
});

test('12. SOP 03 & 06: rank score clamp, rush next-tier diff, followGuideMuted & daily seal serialization', () => {
  const sb = createSandbox();
  const E = sb.CyberMuyuEngine;
  const C = sb.CyberMuyuCatalog;
  const t0 = Date.UTC(2026, 10, 29, 4, 0, 0);
  const s = E.createInitialState(t0);

  assert.equal(E.clampRankScore(1, 999999), 50000);
  assert.equal(E.clampRankScore(2, 999999), 80000);
  assert.equal(E.clampRankScore(3, -10), 0);

  const tInfo = C.getRushTierInfo(450);
  assert.equal(tInfo.nextName, '中吉福运盒');
  assert.equal(tInfo.nextDiff, 50);
  assert.equal(C.getRushTierInfo(7000).nextDiff, 0);

  s.followGuideMuted = true;
  s.stats.dailyStreak = 4;
  s.stats.dailySealedDate = s.todayDate;
  const restored = E.deserializeState(E.serializeState(s), t0 + 1000);
  assert.equal(restored.followGuideMuted, true);
  assert.equal(restored.stats.dailyStreak, 4);
  assert.equal(restored.stats.dailySealedDate, s.todayDate);
});

let failed = 0;
for (const t of tests) {
  try {
    t.fn();
    console.log('PASS:', t.name);
  } catch (err) {
    failed += 1;
    console.error('FAIL:', t.name);
    console.error(err);
  }
}

if (failed > 0) {
  console.error(`\n${failed} / ${tests.length} tests failed.`);
  process.exit(1);
}
console.log(`\nALL ${tests.length} TESTS PASSED!`);
