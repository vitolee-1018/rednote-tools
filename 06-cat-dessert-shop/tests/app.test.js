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
  for (const file of ['xhs-bridge.js', 'catalog.js', 'merge-engine.js']) {
    const code = fs.readFileSync(path.join(assetsDir, file), 'utf8');
    vm.runInContext(code, sandbox, { filename: file });
  }
  return sandbox;
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test('1. 6x7 initial board has exact 42 cells (28 free, 10 web, 4 lock) and domino opening works', () => {
  const sb = createSandbox();
  const E = sb.CatBakeryEngine;
  const s = E.createInitialState(1795700000000);
  assert.equal(s.board.length, 42);
  let web = 0;
  let lock = 0;
  let free = 0;
  for (const c of s.board) {
    if (!c || c.lock === 0) free += 1;
    else if (c.lock === 1) web += 1;
    else if (c.lock === 2) lock += 1;
  }
  assert.equal(free, 28);
  assert.equal(web, 10);
  assert.equal(lock, 4);

  // R3C2(A1) -> R3C3(A1) => A2, breaks R2C3(W:A2)
  const r1 = E.moveOrMerge(s, E.idxOf(3, 2), E.idxOf(3, 3), 1795700001000);
  assert.equal(r1.ok, true);
  assert.equal(r1.action, 'merge');
  assert.equal(r1.resultId, 'A2');
  assert.equal(r1.broken.some(b => b.idx === E.idxOf(2, 3) && b.remainingLock === 0), true);

  // R3C3(A2) -> R2C3(A2) => A3, breaks R1C3(W:A3)
  const r2 = E.moveOrMerge(s, E.idxOf(3, 3), E.idxOf(2, 3), 1795700002000);
  assert.equal(r2.ok, true);
  assert.equal(r2.resultId, 'A3');
  assert.equal(r2.combo, 2);
  assert.equal(r2.broken.some(b => b.idx === E.idxOf(1, 3) && b.remainingLock === 0), true);
});

test('2. Generator pity counters guarantee C1 after 5 misses and Lv.2 after 6 Lv.1s', () => {
  const sb = createSandbox();
  const E = sb.CatBakeryEngine;
  const s = E.createInitialState(1795700000000);
  s.gen.G1.pC = 5;
  const rC = E.tapGenerator(s, E.idxOf(3, 1), 1795700001000, () => 0.01);
  assert.equal(rC.ok, true);
  assert.equal(rC.itemId, 'C1');

  s.gen.G1.pC = 0;
  s.gen.G1.pH = 6;
  const rH = E.tapGenerator(s, E.idxOf(3, 1), 1795700002000, () => 0.01);
  assert.equal(rH.ok, true);
  assert.equal(rH.itemId, 'A2');
});

test('3. 15s Fever triggers at 100% and makes generator taps free of energy', () => {
  const sb = createSandbox();
  const E = sb.CatBakeryEngine;
  const now = 1795700000000;
  const s = E.createInitialState(now);
  s.en = 10;
  s.feverMeter = 85;
  const pet = E.petCat(s, 1, now);
  assert.equal(pet.ok, true);
  assert.equal(pet.feverTriggered, true);
  assert.equal(E.isFeverActive(s, now + 1000), true);

  const beforeEn = s.en;
  const tap = E.tapGenerator(s, E.idxOf(3, 1), now + 1000, () => 0.1);
  assert.equal(tap.ok, true);
  assert.equal(tap.feverFree, true);
  assert.equal(s.en, beforeEn);
});

test('4. Offline energy regen clamps clock rollback and preserves remainder ms', () => {
  const sb = createSandbox();
  const E = sb.CatBakeryEngine;
  const t0 = 1795700000000;
  const s = E.createInitialState(t0);
  s.en = 50;
  s.enTs = t0;

  // Clock rollback -1h: no negative energy
  E.tickTime(s, t0 - 3600000);
  assert.equal(s.en, 50);

  // +21 minutes = 10 energy + 1 minute remainder
  E.tickTime(s, t0 + 21 * 60000);
  assert.equal(s.en, 60);
  assert.equal(s.enTs, t0 + 20 * 60000);
});

test('5. Anti-arbitrage recycle (4 sells = +1 energy) and 3s undo work cleanly', () => {
  const sb = createSandbox();
  const E = sb.CatBakeryEngine;
  const t0 = 1795700000000;
  const s = E.createInitialState(t0);
  s.en = 50;
  s.board[10] = { id: 'A1', lock: 0 };
  s.board[11] = { id: 'A1', lock: 0 };
  s.board[12] = { id: 'A1', lock: 0 };
  s.board[13] = { id: 'A1', lock: 0 };

  assert.equal(E.sellItem(s, 10, t0).bonusEnergy, 0);
  assert.equal(E.sellItem(s, 11, t0).bonusEnergy, 0);
  assert.equal(E.sellItem(s, 12, t0).bonusEnergy, 0);
  const r4 = E.sellItem(s, 13, t0);
  assert.equal(r4.bonusEnergy, 1);
  assert.equal(s.en, 51);

  const undo = E.undoSell(s, t0 + 1000);
  assert.equal(undo.ok, true);
  assert.equal(s.en, 50);
  assert.equal(s.board[13].id, 'A1');
});

test('6. Renovation unlocks cats, upgrades generators, expands fridge, and grants S1 at 10/10', () => {
  const sb = createSandbox();
  const E = sb.CatBakeryEngine;
  const s = E.createInitialState(1795700000000);
  s.star = 2000;

  assert.equal(E.getFridgeCapacity(s), 4);
  for (let a = 0; a < 5; a += 1) {
    const r1 = E.renovateArea(s, a, 1795700001000);
    assert.equal(r1.ok, true);
    assert.ok(r1.unlockedCat);
    const r2 = E.renovateArea(s, a, 1795700002000);
    assert.equal(r2.ok, true);
  }
  assert.equal(s.cats.unlocked.length, 6);
  assert.equal(s.gen.G1.lv, 3);
  assert.equal(s.gen.G2.lv, 3);
  assert.equal(E.getFridgeCapacity(s), 8);
  assert.equal(s.dex.includes('S1'), true);
});

test('7. Daily Special deterministic menu & 3-dish completion score', () => {
  const sb = createSandbox();
  const C = sb.CatBakeryCatalog;
  const E = sb.CatBakeryEngine;
  const m1 = C.getDailySpecialMenu('20261128');
  const m2 = C.getDailySpecialMenu('20261128');
  assert.deepEqual(m1.reqs, m2.reqs);

  const now = Date.UTC(2026, 10, 28, 4, 0, 0);
  const s = E.createInitialState(now);
  const menu = C.getDailySpecialMenu(s.daily.dateKey);
  s.board[14] = { id: menu.reqs[0], lock: 0 };
  s.board[15] = { id: menu.reqs[1], lock: 0 };
  s.board[16] = { id: menu.reqs[2], lock: 0 };
  assert.equal(E.deliverDailyDish(s, 0, now).allDone, false);
  assert.equal(E.deliverDailyDish(s, 1, now).allDone, false);
  const last = E.deliverDailyDish(s, 2, now);
  assert.equal(last.ok, true);
  assert.equal(last.allDone, true);
  assert.equal(last.dailyScore >= 100 && last.dailyScore <= 9999, true);
});

test('8. Compact save round-trip (<4KB) and Visit Snapshot (<1600B)', () => {
  const sb = createSandbox();
  const E = sb.CatBakeryEngine;
  const s = E.createInitialState(1795700000000);
  s.star = 88;
  s.starSum = 120;
  const raw = E.serializeState(s);
  const rawStr = JSON.stringify(raw);
  assert.equal(Buffer.byteLength(rawStr, 'utf8') < 4096, true);

  const restored = E.deserializeState(JSON.parse(rawStr), 1795700000000);
  assert.equal(restored.star, 88);
  assert.equal(restored.board.length, 42);

  const snap = E.buildVisitSnapshot(s);
  const snapStr = JSON.stringify(snap);
  assert.equal(Buffer.byteLength(snapStr, 'utf8') < 1600, true);
  const parsed = E.parseVisitSnapshot(JSON.parse(snapStr));
  assert.equal(parsed.shopName, s.shopName);
  assert.equal(parsed.starSum, 120);
});

test('9. RednoteBridge postCommentWithSnapshot and getLaunchSnapshot work on 9.49+', async () => {
  let calledPayload = null;
  const sb = createSandbox({
    launchOptions: {
      miniToolEnv: { buildVersion: 9550001 },
      miniToolSnapshotInfo: JSON.stringify({ v: 1, n: '阿梨的甜品屋', a: [2, 1, 0, 0, 0] })
    },
    miniTool: {
      writeTempFile: async () => ({ filePath: 'xhs://tmp/polaroid.png' }),
      interactionOpenApi: async (arg) => {
        calledPayload = arg.payload;
        return { routed: true, savedToAlbum: true };
      }
    }
  });
  const bridge = sb.RednoteBridge.create({ storageKey: 'cbm_test' });
  const snap = await bridge.getLaunchSnapshot();
  assert.equal(snap.n, '阿梨的甜品屋');

  const res = await bridge.postCommentWithSnapshot({
    content: '来串门',
    imageDataUrl: 'data:image/png;base64,AAAA',
    snapshotObj: { v: 1, n: '测试店', a: [1, 0, 0, 0, 0] }
  });
  assert.equal(res.ok, true);
  assert.equal(calledPayload.action, 'post_comment');
  assert.equal(calledPayload.media_bean[0].cover_image_url, 'xhs://tmp/polaroid.png');
  assert.equal(JSON.parse(calledPayload.miniToolSnapshotInfo).n, '测试店');
});

test('10. Merge bubble spawns on Lv.3+ merge, pops with coins, and expires to T1', () => {
  const sb = createSandbox();
  const E = sb.CatBakeryEngine;
  const t0 = 1795700000000;
  const s = E.createInitialState(t0);
  s.coin = 30;
  s.board[14] = { id: 'A2', lock: 0 };
  s.board[15] = { id: 'A2', lock: 0 };

  const m = E.moveOrMerge(s, 14, 15, t0, () => 0.05);
  assert.equal(m.ok, true);
  assert.equal(m.resultId, 'A3');
  assert.equal(m.bubbleIdx >= 0, true);
  const bIdx = m.bubbleIdx;
  assert.equal(s.board[bIdx].id, 'A3');
  assert.ok(s.board[bIdx].bubbleUntil > t0);
  // Anti-arbitrage: bubble cost > sellCoin, and bubble cannot be sold or fridged directly
  assert.equal(s.board[bIdx].bubbleCoin > sb.CatBakeryCatalog.ITEMS.A3.sellCoin, true);
  assert.equal(E.sellItem(s, bIdx, t0 + 500).ok, false);
  assert.equal(E.storeInFridge(s, bIdx).ok, false);

  // Pop with coin
  const pop = E.popBubbleWithCoin(s, bIdx, t0 + 1000);
  assert.equal(pop.ok, true);
  assert.equal(s.board[bIdx].bubbleUntil, undefined);

  // Spawn another bubble and let it expire after 21s -> turns into T1
  s.board[16] = { id: 'A2', lock: 0 };
  s.board[17] = { id: 'A2', lock: 0 };
  const m2 = E.moveOrMerge(s, 16, 17, t0 + 2000, () => 0.05);
  assert.equal(m2.bubbleIdx >= 0, true);
  E.tickTime(s, t0 + 25000);
  assert.equal(s.board[m2.bubbleIdx].id, 'T1');
});

test('11. 5-order streak chest and 6-order VIP rush order work cleanly', () => {
  const sb = createSandbox();
  const E = sb.CatBakeryEngine;
  const t0 = 1795700000000;
  const s = E.createInitialState(t0);
  let sawChest = false;
  let sawVip = false;
  for (let i = 0; i < 6; i += 1) {
    const ord = s.orders[0];
    for (let k = 0; k < ord.req.length; k += 1) {
      s.board[24 + k] = { id: ord.req[k], lock: 0 };
    }
    const r = E.deliverOrder(s, ord.id, t0 + i * 1000, () => 0.2);
    assert.equal(r.ok, true);
    if (r.streakChest) sawChest = true;
    if (r.spawnedVip) sawVip = true;
  }
  assert.equal(sawChest, true);
  assert.equal(sawVip, true);
  assert.ok(s.vipOrder);

  s.board[26] = { id: s.vipOrder.req, lock: 0 };
  const vr = E.deliverVipOrder(s, t0 + 7000);
  assert.equal(vr.ok, true);
  assert.equal(s.vipOrder, null);
});

test('12. Timed energy supply (Beijing meal slots + 30-min box) works cleanly', () => {
  const sb = createSandbox();
  const E = sb.CatBakeryEngine;
  // Beijing 14:00 = UTC 06:00 -> afternoon meal active
  const tAfternoon = Date.UTC(2026, 10, 28, 6, 0, 0);
  const s = E.createInitialState(tAfternoon);
  s.en = 50;

  const box = E.claimTimedSupply(s, tAfternoon);
  assert.equal(box.ok, true);
  assert.equal(s.en, 65);
  assert.equal(E.claimTimedSupply(s, tAfternoon + 60000).ok, false);

  const meal = E.claimMealSupply(s, 'afternoon', tAfternoon);
  assert.equal(meal.ok, true);
  assert.equal(s.en, 95);
  assert.equal(E.claimMealSupply(s, 'afternoon', tAfternoon + 1000).ok, false);
});

test('13. Achievements, shop title, Dex discovery rewards, and red dot summary work', () => {
  const sb = createSandbox();
  const E = sb.CatBakeryEngine;
  const s = E.createInitialState(1795700000000);
  s.mrgSum = 10;
  s.webBrokenSum = 5;

  const dotsBefore = E.getRedDotSummary(s, 1795700000000);
  assert.equal(dotsBefore.ach >= 2, true);
  assert.equal(dotsBefore.dex >= 1, true);

  assert.equal(E.claimAchievement(s, 'mrg_10').ok, true);
  const a2 = E.claimAchievement(s, 'web_5');
  assert.equal(a2.ok, true);
  assert.equal(a2.shopTitle, '奶油甜品学徒');

  const dexRew = E.claimDexReward(s, 'A1');
  assert.equal(dexRew.ok, true);
  assert.equal(E.claimDexReward(s, 'A1').ok, false);
});

(async () => {
  let passed = 0;
  for (const t of tests) {
    try {
      await t.fn();
      console.log(`PASS: ${t.name}`);
      passed += 1;
    } catch (err) {
      console.error(`FAIL: ${t.name}`);
      console.error(err);
      process.exit(1);
    }
  }
  console.log(`\nAll ${passed}/${tests.length} cat-dessert-shop tests passed.`);
})();
