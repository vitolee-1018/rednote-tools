'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const distDir = path.resolve(__dirname, '..', 'dist');
const assetsDir = path.join(distDir, 'assets');

const Catalog = require(path.join(assetsDir, 'catalog.js'));
const RoomSync = require(path.join(assetsDir, 'room-sync-engine.js'));
const FocusEngine = require(path.join(assetsDir, 'focus-engine.js'));
const Meta = require(path.join(assetsDir, 'meta-systems.js'));

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log('  ✓ ' + name);
}

// =========================================================
// 分组 1：静态真源校验
// =========================================================
async function runGroup1() {
  console.log('\n[Group 1] 静态真源与经济总账校验');

  await test('BOT_NICKNAMES 精确 200 个且完全去重、无 AI/机器人字样', () => {
    assert.equal(Catalog.BOT_NICKNAMES.length, 200);
    assert.equal(new Set(Catalog.BOT_NICKNAMES).size, 200);
    for (const name of Catalog.BOT_NICKNAMES) {
      assert.ok(!/AI|机器人|bot|_\d+$/i.test(name), 'Forbidden bot-like name: ' + name);
    }
  });

  await test('ITEMS 精确 36 件（4 初始 + 1 Day7 + 31 盲盒 [8N/11R/7SR/5SSR]）', () => {
    assert.equal(Catalog.ITEMS.length, 36);
    assert.equal(new Set(Catalog.ITEMS.map((i) => i.id)).size, 36);
    const initials = Catalog.ITEMS.filter((i) => i.source === 'initial');
    const day7 = Catalog.ITEMS.filter((i) => i.source === 'checkin_day7');
    const gacha = Catalog.getGachaPoolItems();
    assert.equal(initials.length, 4);
    assert.equal(day7.length, 1);
    assert.equal(day7[0].id, 'PT01');
    assert.equal(gacha.length, 31);
    assert.equal(gacha.filter((i) => i.rarity === 'N').length, 8);
    assert.equal(gacha.filter((i) => i.rarity === 'R').length, 11);
    assert.equal(gacha.filter((i) => i.rarity === 'SR').length, 7);
    assert.equal(gacha.filter((i) => i.rarity === 'SSR').length, 5);
  });

  await test('经济总账校验：桌垫 3600 / 印章 1600 / 图鉴宝箱 1120 / 成就 2060 / 暗号 260', () => {
    assert.equal(Catalog.WORKBENCH_THEMES.reduce((s, t) => s + t.price, 0), 3600);
    assert.equal(Catalog.PHOTO_STAMPS.reduce((s, st) => s + st.priceCoins, 0), 1600);
    assert.equal(Catalog.COMPENDIUM_MILESTONES.length, 8);
    assert.equal(Catalog.COMPENDIUM_MILESTONES.reduce((s, m) => s + m.coins, 0), 1120);
    assert.equal(Catalog.ACHIEVEMENTS.length, 18);
    assert.equal(Catalog.ACHIEVEMENTS.reduce((s, a) => s + a.coins, 0), 2060);
    assert.equal(Catalog.SECRET_CODE_HASHES.reduce((s, c) => s + c.coins, 0), 260);
    // 确保 catalog.js 中不存暗号明文
    const rawCatalog = fs.readFileSync(path.join(assetsDir, 'catalog.js'), 'utf8');
    assert.ok(!rawCatalog.includes('SHANGAN'));
    assert.ok(!rawCatalog.includes('JUMAO'));
    assert.ok(!rawCatalog.includes('TONGZHUO'));
  });

  await test('发笔记模板均以 \\n\\n#云端自习室 结尾，占位符完整替换且标题 ≤20 字', () => {
    assert.ok(Catalog.NOTE_TEMPLATES.length >= 8);
    for (const tpl of Catalog.NOTE_TEMPLATES) {
      const note = Meta.formatNoteFromTemplate(tpl, {
        min: 25, todayMin: 50, roomNo: 102, flag: '高数刷完两章', code: 'K7M3P9', tier: '番茄达人', streak: 7
      });
      assert.ok(note.title.length <= 20, 'Title too long: ' + note.title);
      assert.ok(note.content.endsWith('\n\n#云端自习室'), 'Missing hashtag spacing');
      assert.ok(!/\{[a-zA-Z]+\}/.test(note.title + note.content), 'Unreplaced placeholder');
    }
  });
}

// =========================================================
// 分组 2：32 房心跳与溢流熔断
// =========================================================
async function runGroup2() {
  console.log('\n[Group 2] 32 房心跳位图、TTL 过期与溢流熔断');

  await test('encodeRoomHeartbeat / decodeRoomHeartbeat 严格在 [4096, 986111] 且禁 statusId=3', () => {
    const startOfDay = Date.UTC(2026, 0, 1, -8, 0); // 北京时间 00:00
    const endOfDay = Date.UTC(2026, 0, 1, 15, 59);  // 北京时间 23:59
    const minScore = RoomSync.encodeRoomHeartbeat({ statusId: 0, subRoom: 0, avatarId: 0, accId: 0, petFlag: 0 }, startOfDay);
    const maxScore = RoomSync.encodeRoomHeartbeat({ statusId: 2, subRoom: 7, avatarId: 7, accId: 7, petFlag: 1 }, endOfDay);
    assert.equal(minScore, 4096);
    assert.equal(maxScore, 986111);
    assert.ok(maxScore < 999999);
    // 尝试传入 statusId=3 会被钳制到 2
    const clamped = RoomSync.encodeRoomHeartbeat({ statusId: 3, subRoom: 2, avatarId: 1, accId: 1, petFlag: 0 }, startOfDay);
    assert.equal(RoomSync.decodeRoomHeartbeat(clamped).statusId, 2);
    // 手工构造 statusId=3 位图应被 decode 拒绝
    assert.equal(RoomSync.decodeRoomHeartbeat(4096 + (3 << 10)), null);
    assert.equal(RoomSync.decodeRoomHeartbeat(4095), null);
    assert.equal(RoomSync.decodeRoomHeartbeat(986112), null);
  });

  await test('18 分钟 TTL 过期与 selfScore 精准排重（绝不误删同名 momo）', () => {
    const nowMs = Date.UTC(2026, 5, 1, 6, 0); // 北京 14:00 (tick6 = 140)
    const selfScore = RoomSync.encodeRoomHeartbeat({ statusId: 0, subRoom: 2, avatarId: 1, accId: 0, petFlag: 1 }, nowMs);
    const otherMomoScore = RoomSync.encodeRoomHeartbeat({ statusId: 1, subRoom: 2, avatarId: 3, accId: 2, petFlag: 0 }, nowMs - 6 * 60000);
    const expiredScore = RoomSync.encodeRoomHeartbeat({ statusId: 0, subRoom: 2, avatarId: 2, accId: 1, petFlag: 0 }, nowMs - 24 * 60000);

    const list = [
      { nickname: 'momo', score: selfScore },
      { nickname: 'momo', score: otherMomoScore },
      { nickname: '已离座同学', score: expiredScore }
    ];
    const active = RoomSync.extractActiveRealUsers(list, 2, nowMs, selfScore);
    assert.equal(active.length, 1);
    assert.equal(active[0].nickname, 'momo');
    assert.equal(active[0].avatarId, 3);
  });

  await test('单楼活跃真人达 36 或 2009 限频自动溢流至 501~599（0 QPS）', () => {
    const nowMs = Date.UTC(2026, 5, 1, 6, 0);
    const crowdedList = [];
    for (let i = 0; i < 36; i += 1) {
      crowdedList.push({
        nickname: '学友' + i,
        score: RoomSync.encodeRoomHeartbeat({ statusId: 0, subRoom: i % 8, avatarId: i % 8, accId: 0, petFlag: 0 }, nowMs)
      });
    }
    const alloc1 = RoomSync.routeRoomAllocation({ ok: true, list: crowdedList }, 1, nowMs);
    assert.equal(alloc1.mode, 'overflow_ai');
    assert.ok(alloc1.roomNo >= 501 && alloc1.roomNo <= 599);

    const alloc2 = RoomSync.routeRoomAllocation({ ok: false, errCode: 2009 }, 2, nowMs);
    assert.equal(alloc2.mode, 'overflow_ai');
    assert.ok(alloc2.roomNo >= 501 && alloc2.roomNo <= 599);
  });

  await test('composeRoomSeats 优先装配同桌码好友 > 真人 > 去重人机', () => {
    const nowMs = Date.UTC(2026, 5, 1, 7, 0); // 北京 15:00 黄金时段 5~6 人
    const buddy = { uid: 'b0', nickname: '闺蜜同桌', avatarId: 4, accId: 2, petId: 'PT02', statusId: 0 };
    const reals = [{ uid: 'r1', nickname: '一颗西柚', avatarId: 1, accId: 1, petFlag: 0, statusId: 0, isReal: true }];
    const res = RoomSync.composeRoomSeats(101, reals, null, buddy, nowMs);
    assert.ok(res.seats.length >= 4 && res.seats.length <= 5);
    assert.equal(res.seats[0].nickname, '闺蜜同桌');
    assert.equal(res.seats[1].nickname, '一颗西柚');
    const names = res.seats.map((s) => s.nickname);
    assert.equal(new Set(names).size, names.length);
  });
}

// =========================================================
// 分组 3：专注断点续算与零倒挂
// =========================================================
async function runGroup3() {
  console.log('\n[Group 3] 专注计时、宽松防调表与零倒挂经济');

  await test('evaluateFocusProgress 仅防系统时间倒流负数，free 满 180 分钟 auto_sealed', () => {
    const s = FocusEngine.startFocusSession('free', 0, 1000000);
    s.lastTickAt = 1000000 + 10 * 60000;
    // 系统时间倒流到 startedAt 之前 -> 取 lastTickAt - startedAt = 10m
    const neg = FocusEngine.evaluateFocusProgress(s, 500000);
    assert.equal(neg.status, 'running');
    assert.equal(neg.elapsedMin, 10);

    const sealed = FocusEngine.evaluateFocusProgress(s, 1000000 + 185 * 60000);
    assert.equal(sealed.status, 'auto_sealed');
    assert.equal(sealed.elapsedMin, 180);
  });

  await test('统一 2 币/分 + 每日首颗番茄 +30 + 新手首局破冰 +90 + 750 币/日硬顶', () => {
    const fp = Catalog.migrateProfile({}).focus;
    // < 5m 不发币
    assert.equal(FocusEngine.settleFocusSession(fp, 4, false, 25, '20261130').coins, 0);

    // 首局 5m = 10 + 90 破冰 = 100 币
    const s1 = FocusEngine.settleFocusSession(fp, 5, true, 5, '20261130');
    assert.equal(s1.coins, 100);
    assert.equal(s1.firstBreakIce, true);
    FocusEngine.applyFocusSettlement(fp, s1, '20261130');

    // 当日首颗 25m 番茄 = 50 + 30 = 80 币
    const s2 = FocusEngine.settleFocusSession(fp, 25, true, 25, '20261130');
    assert.equal(s2.coins, 80);
    assert.equal(s2.dailyFirstTomatoBonus, true);
    FocusEngine.applyFocusSettlement(fp, s2, '20261130');

    // 当日再做 60m = 120 币（零倒挂：单分钟产出始终为 2 币/分）
    const s3 = FocusEngine.settleFocusSession(fp, 60, true, 60, '20261130');
    assert.equal(s3.coins, 120);
    FocusEngine.applyFocusSettlement(fp, s3, '20261130');

    // 当日再做 400m -> 剩余配额 360 - 90 = 270m -> +540 币，总计 10 + 80 + 120 + 540 = 750 币硬顶
    const s4 = FocusEngine.settleFocusSession(fp, 400, false, 0, '20261130');
    assert.equal(s4.rewardableMin, 270);
    assert.equal(s4.coins, 540);
    FocusEngine.applyFocusSettlement(fp, s4, '20261130');
    assert.equal(fp.todayCoinsEarned, 750);

    // 超过硬顶后再专注不发币
    const s5 = FocusEngine.settleFocusSession(fp, 30, true, 30, '20261130');
    assert.equal(s5.coins, 0);
  });
}

// =========================================================
// 分组 4：盲盒双保底与统一连签
// =========================================================
async function runGroup4() {
  console.log('\n[Group 4] 盲盒保底、隔离校验与统一连签口径');

  await test('新手首抽锁定 DP12/DP13/DP14，隔离初始 4 件与 Day 7 橘猫，30 抽硬保底 SSR', () => {
    const prof = Catalog.migrateProfile({});
    const pool = Catalog.getGachaPoolItems();
    const first = Meta.pullOneBlindBox(prof.gacha, prof.compendium.unlockedIds, pool, () => 0.99);
    assert.ok(['DP12', 'DP13', 'DP14'].includes(first.item.id));
    assert.equal(first.rarity, 'SR');

    // 连续 9 次高随机数（0.99）触发第 10 抽 SR 小保底
    let hitSRAt10 = false;
    for (let i = 1; i <= 10; i += 1) {
      const r = Meta.pullOneBlindBox(prof.gacha, prof.compendium.unlockedIds, pool, () => 0.99);
      assert.notEqual(r.item.id, 'PT01', 'Day7 PT01 must never drop in gacha');
      assert.ok(!['AV01', 'AC01', 'DP01', 'DP02'].includes(r.item.id), 'Initial items must never drop in gacha');
      if (i === 10 && (r.rarity === 'SR' || r.rarity === 'SSR')) hitSRAt10 = true;
    }
    assert.equal(hitSRAt10, true);

    // 强测第 30 抽大保底
    prof.gacha.pitySSR = 29;
    const hard = Meta.pullOneBlindBox(prof.gacha, prof.compendium.unlockedIds, pool, () => 0.99);
    assert.equal(hard.rarity, 'SSR');
    assert.equal(prof.gacha.pitySSR, 0);
  });

  await test('markDailyStudyActivity 同日签到与专注绝不双计连签，Day 7 双倍补 +80 币', () => {
    const prof = Catalog.migrateProfile({});
    const day1 = Date.UTC(2026, 5, 1, 4, 0); // 北京 20260601
    const c1 = Meta.claimDailyCheckin(prof.checkin, prof, day1);
    assert.equal(c1.ok, true);
    assert.equal(prof.checkin.streakDays, 1);

    // 同日再触发专注活动不增加 streakDays
    const bj = RoomSync.getBeijingParts(day1);
    const advanced = Meta.markDailyStudyActivity(prof.checkin, bj.dateKey, bj.yesterdayDateKey);
    assert.equal(advanced, false);
    assert.equal(prof.checkin.streakDays, 1);

    // 模拟首轮 Day 7 领取橘猫团子 + 双倍分享补 +80 币
    prof.checkin.claimedCount = 6;
    prof.checkin.lastClaimDate = '20260606';
    const day7 = Date.UTC(2026, 5, 7, 4, 0);
    const coinsBefore = prof.coins;
    const c7 = Meta.claimDailyCheckin(prof.checkin, prof, day7);
    assert.equal(c7.ok, true);
    assert.ok(prof.compendium.unlockedIds.includes('PT01'));
    assert.equal(prof.checkin.round, 2);
    const dbl = Meta.claimDoubleByShare(prof.checkin, prof, day7);
    assert.equal(dbl.ok, true);
    assert.equal(dbl.bonusCoins, 80);
    assert.equal(prof.coins, coinsBefore + 80);
  });

  await test('3 组离线暗号哈希校验幂等，凌晨 00:00~04:00 必出深夜温牛奶', () => {
    const prof = Catalog.migrateProfile({});
    assert.equal(Meta.redeemSecretCode('SHANGAN', prof).coins, 80);
    assert.equal(Meta.redeemSecretCode('shangan', prof).ok, false);
    assert.equal(Meta.redeemSecretCode('JUMAO', prof).coins, 80);
    assert.equal(Meta.redeemSecretCode('TONGZHUO', prof).coins, 100);
    assert.equal(prof.growth.receiptBadge, '头号学友');
    assert.equal(Meta.redeemSecretCode('WRONG', prof).ok, false);

    // 本地凌晨 02:30 必出 index 15 深夜温牛奶
    const midnightLocal = new Date(2026, 5, 1, 2, 30, 0).getTime();
    const dr = Meta.shakeBreakDrink(prof.compendium.unlockedDrinks, midnightLocal, () => 0.1);
    assert.equal(dr.drinkName, '深夜温牛奶');
    assert.equal(dr.isHiddenMidnight, true);
  });
}

// =========================================================
// 分组 5：CRC-4 同桌码与评论区快照
// =========================================================
async function runGroup5() {
  console.log('\n[Group 5] 6 位 CRC-4 同桌码与评论区招搭子快照');

  await test('6 位 Crockford Base32 同桌码无损还原全部字段，任意单字符篡改必拒', () => {
    const code = RoomSync.encodeBuddyInviteCode({
      board: 4, subRoom: 6, avatarId: 5, accId: 7, petId: 'PT04', weather: 'night', seed: 777
    });
    assert.equal(code.length, 6);
    const dec = RoomSync.decodeBuddyInviteCode(code);
    assert.ok(dec);
    assert.equal(dec.board, 4);
    assert.equal(dec.subRoom, 6);
    assert.equal(dec.roomNo, 407);
    assert.equal(dec.avatarId, 5);
    assert.equal(dec.accId, 7);
    assert.equal(dec.petId, 'PT04');
    assert.equal(dec.weather, 'night');
    assert.equal(dec.seed, 777);

    // 篡改每一位字符均应被 CRC-4 拒绝
    for (let pos = 0; pos < 6; pos += 1) {
      const alt = code[pos] === '2' ? '3' : '2';
      const bad = code.slice(0, pos) + alt + code.slice(pos + 1);
      assert.equal(RoomSync.decodeBuddyInviteCode(bad), null, 'Tampered at pos ' + pos + ' should fail');
    }
  });

  await test('评论区快照 JSON < 420 Bytes 并完整还原 sl / msg / flag / petId', () => {
    const prof = Catalog.migrateProfile({
      room: { roomNo: 205, board: 2, subRoom: 4 },
      avatar: { avatarId: 2, accId: 5, petId: 'PT03' },
      desk: { weather: 'rain', slots: { lamp: 'DP07', drink: 'DP08', leftProp: 'DP15', rightProp: 'DP16' }, flagText: '高数刷完两章上岸' }
    });
    const snap = RoomSync.buildBuddyCommentSnapshot(prof, 45, '一起专心刷题上岸见', '阿圆要上岸');
    const jsonStr = JSON.stringify(snap);
    assert.ok(jsonStr.length < 420, 'Snapshot too large: ' + jsonStr.length);
    const parsed = RoomSync.parseLaunchBuddySnapshot(JSON.parse(jsonStr));
    assert.equal(parsed.roomNo, 205);
    assert.equal(parsed.petId, 'PT03');
    assert.equal(parsed.slots.leftProp, 'DP15');
    assert.equal(parsed.msg, '一起专心刷题上岸见');
  });
}

// =========================================================
// 分组 6：横竖屏切换、reqSeq 并发防串台、生命周期守卫与容器合规静态检查
// =========================================================
async function runGroup6() {
  console.log('\n[Group 6] 横竖屏、reqSeq、生命周期守卫与容器合规扫描');

  await test('VM 集成测试：横竖屏切换、输入自动回竖屏、reqSeq 防串台、visibilitychange 与 fetchRankListOnly', async () => {
    const elements = {};
    const makeEl = (id) => {
      const classes = new Set();
      const attrs = {};
      const listeners = {};
      const el = {
        id,
        style: { setProperty: () => {} },
        textContent: '',
        value: '',
        clientWidth: 390,
        clientHeight: 420,
        width: 390,
        height: 420,
        parentNode: null,
        classList: {
          add: (...c) => c.forEach((x) => classes.add(x)),
          remove: (...c) => c.forEach((x) => classes.delete(x)),
          toggle: (c, force) => { if (force === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); } else if (force) classes.add(c); else classes.delete(c); },
          contains: (c) => classes.has(c)
        },
        setAttribute: (k, v) => { attrs[k] = String(v); },
        getAttribute: (k) => attrs[k] || null,
        addEventListener: (ev, fn) => { listeners[ev] = listeners[ev] || []; listeners[ev].push(fn); },
        appendChild: (ch) => { ch.parentNode = el; return ch; },
        removeChild: () => {},
        querySelectorAll: () => [],
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 420 }),
        getContext: () => ({
          save: () => {}, restore: () => {}, scale: () => {}, fillRect: () => {}, strokeRect: () => {},
          beginPath: () => {}, closePath: () => {}, moveTo: () => {}, lineTo: () => {}, arc: () => {},
          arcTo: () => {}, ellipse: () => {}, quadraticCurveTo: () => {}, fill: () => {}, stroke: () => {},
          clip: () => {}, translate: () => {}, rotate: () => {}, setLineDash: () => {}, fillText: () => {},
          drawImage: () => {}, measureText: (t) => ({ width: String(t).length * 14 }),
          createLinearGradient: () => ({ addColorStop: () => {} }),
          createRadialGradient: () => ({ addColorStop: () => {} })
        }),
        toDataURL: () => 'data:image/jpeg;base64,MOCK'
      };
      if (id) elements[id] = el;
      return el;
    };

    const docListeners = {};
    const doc = {
      readyState: 'complete',
      hidden: false,
      documentElement: makeEl('html'),
      getElementById: (id) => elements[id] || makeEl(id),
      querySelectorAll: () => [],
      createElement: (tag) => makeEl(''),
      createElementNS: () => makeEl(''),
      addEventListener: (ev, fn) => { docListeners[ev] = docListeners[ev] || []; docListeners[ev].push(fn); }
    };

    let keepScreenCalls = [];
    let getMyRankCalls = 0;
    let getRankListCalls = 0;
    let pendingResolvers = [];

    const xhsMock = {
      launchOptions: { miniToolEnv: { buildVersion: 9550001 } },
      miniTool: {
        getWindowInfo: async () => ({ safeArea: { top: 44 }, windowWidth: 390, menuButtons: { capsule: { left: 290, width: 88, height: 32, bottom: 80 } } }),
        getStorage: async () => ({ data: '' }),
        setStorage: async () => ({ errMsg: 'setStorage:ok' }),
        setKeepScreenOn: async (p) => { keepScreenCalls.push(p.keepScreenOn); },
        vibrateShort: async () => {},
        submitScore: async (p) => ({ score: p.score }),
        getRankList: (p) => {
          getRankListCalls += 1;
          return new Promise((resolve) => {
            pendingResolvers.push({ board: p.board, resolve });
          });
        },
        getMyRank: async () => { getMyRankCalls += 1; return { status: 'RANKED', rank: 1, score: 25 }; },
        interactionOpenApi: async () => ({ routed: true }),
        share: async () => {},
        postNote: async () => {},
        writeTempFile: async () => ({ filePath: '/tmp/mock.jpg' }),
        saveImageToPhotosAlbum: async () => {}
      }
    };

    const activeIntervals = new Set();
    const sandbox = {
      window: null,
      document: doc,
      xhs: xhsMock,
      innerWidth: 390,
      innerHeight: 844,
      devicePixelRatio: 2,
      console,
      Math, Date, JSON, Number, String, Array, Object, Promise, RegExp, Error,
      parseInt, parseFloat, isNaN, isFinite,
      setTimeout: (fn) => setTimeout(fn, 10),
      clearTimeout: (id) => clearTimeout(id),
      setInterval: (fn, ms) => { const id = setInterval(fn, 60000); activeIntervals.add(id); return id; },
      clearInterval: (id) => { activeIntervals.delete(id); clearInterval(id); },
      addEventListener: () => {}
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    const ctx = vm.createContext(sandbox);

    const loadScript = (file) => {
      const code = fs.readFileSync(path.join(assetsDir, file), 'utf8');
      vm.runInContext(code, ctx, { filename: file });
    };
    loadScript('xhs-bridge.js');
    loadScript('ui-icons.js');
    loadScript('catalog.js');
    loadScript('room-sync-engine.js');
    loadScript('focus-engine.js');
    loadScript('meta-systems.js');
    loadScript('audio-mixer.js');
    loadScript('scene-renderer.js');
    loadScript('app.js');

    // 等待 boot 的第一次 getRankList 请求发出并放行
    await new Promise((r) => setTimeout(r, 30));
    assert.ok(pendingResolvers.length >= 1);
    pendingResolvers.shift().resolve({ data: [] });
    await new Promise((r) => setTimeout(r, 30));

    // fetchRankListOnly 不应调用 getMyRank
    assert.equal(getMyRankCalls, 0, 'fetchRankListOnly must skip getMyRank');
    assert.ok(getRankListCalls >= 1);

    // 1. 横竖屏切换（竖屏 -> .is-landscape-rotated；原生横屏 -> .is-landscape-native）
    const app = sandbox.StudyRoomApp;
    const shell = doc.getElementById('stageShell');
    app.toggleLandscapeMode(true);
    assert.equal(shell.classList.contains('is-landscape-rotated'), true);
    assert.equal(shell.classList.contains('is-landscape-native'), false);

    // openInputModalSafe 自动切回竖屏
    let opened = false;
    app.openInputModalSafe(() => { opened = true; });
    assert.equal(opened, true);
    assert.equal(app.getRuntime().isLandscape, false);
    assert.equal(shell.classList.contains('is-landscape-rotated'), false);

    // 原生横屏设备不二次旋转
    sandbox.innerWidth = 1024;
    sandbox.innerHeight = 768;
    app.toggleLandscapeMode(true);
    assert.equal(shell.classList.contains('is-landscape-native'), true);
    assert.equal(shell.classList.contains('is-landscape-rotated'), false);

    // 2. reqSeq 并发防串台测试（先发 req1，再发 req2；req2 先返回，req1 后返回必须被丢弃）
    const nowMs = Date.now();
    const p1 = app.pollCurrentRoom(true);
    await new Promise((r) => setTimeout(r, 15));
    const p2 = app.pollCurrentRoom(true);
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(pendingResolvers.length, 2);
    const r1 = pendingResolvers.shift();
    const r2 = pendingResolvers.shift();
    const freshScore = RoomSync.encodeRoomHeartbeat({ statusId: 0, subRoom: 0, avatarId: 2, accId: 1, petFlag: 0 }, nowMs);
    const staleScore = RoomSync.encodeRoomHeartbeat({ statusId: 0, subRoom: 0, avatarId: 7, accId: 1, petFlag: 0 }, nowMs);
    r2.resolve({ data: [{ nickname: '最新同桌', score: freshScore }] });
    await p2;
    r1.resolve({ data: [{ nickname: '过期同桌', score: staleScore }] });
    await p1;
    const seatNames = app.getRuntime().seats.map((s) => s.nickname);
    assert.ok(seatNames.includes('最新同桌'));
    assert.ok(!seatNames.includes('过期同桌'), 'Stale response must be discarded by reqSeq');

    // 3. visibilitychange 后台停表 + 释放常亮
    await app.startFocusSessionFlow('pomodoro', 25);
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(keepScreenCalls[keepScreenCalls.length - 1], true);
    doc.hidden = true;
    (docListeners.visibilitychange || []).forEach((fn) => fn());
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(keepScreenCalls[keepScreenCalls.length - 1], false);
    assert.equal(activeIntervals.size, 0, 'All intervals must be cleared on background');
    app.clearAllTimers();
  });

  await test('容器合规静态扫描：零 inset/gap、零内联脚本/onclick、零违禁 Web API', () => {
    const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
    assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), 'No inline <script> allowed');
    assert.ok(!/\bonclick\s*=/i.test(html), 'No inline onclick allowed');

    const css = fs.readFileSync(path.join(assetsDir, 'style.css'), 'utf8');
    assert.ok(!/\binset\s*:/i.test(css), 'Chrome 61 forbids inset:');
    assert.ok(!/(?:^|[\s;{])(?:row-|column-)?gap\s*:/im.test(css), 'Chrome 61 forbids flex/grid gap:');

    const jsFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
    for (const f of jsFiles) {
      const src = fs.readFileSync(path.join(assetsDir, f), 'utf8');
      assert.ok(!/\bfetch\s*\(/.test(src), 'No fetch() in ' + f);
      assert.ok(!/\bXMLHttpRequest\b/.test(src), 'No XMLHttpRequest in ' + f);
      assert.ok(!/\blocalStorage\b/.test(src), 'No localStorage fallback in ' + f);
      assert.ok(!/navigator\.clipboard/.test(src), 'No clipboard API in ' + f);
      assert.ok(!/\beval\s*\(/.test(src), 'No eval() in ' + f);
    }
  });
}

(async () => {
  try {
    await runGroup1();
    await runGroup2();
    await runGroup3();
    await runGroup4();
    await runGroup5();
    await runGroup6();
    console.log('\nALL ' + passed + ' TESTS PASSED!');
  } catch (err) {
    console.error('\nTEST FAILED:', err);
    process.exit(1);
  }
})();
