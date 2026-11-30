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
const AudioMixer = require(path.join(assetsDir, 'audio-mixer.js'));
const SceneRenderer = require(path.join(assetsDir, 'scene-renderer.js'));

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

  await test('ITEMS 精确 36 件（4 初始 + 1 Day7 + 31 盲盒 [8N/11R/9SR/3SSR]）', () => {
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
    assert.equal(gacha.filter((i) => i.rarity === 'SR').length, 9);
    assert.equal(gacha.filter((i) => i.rarity === 'SSR').length, 3);
  });

  await test('经济总账与 SECRET_CODE_HASHES 纯哈希结构校验（无明文泄露）', () => {
    assert.equal(Catalog.WORKBENCH_THEMES.reduce((s, t) => s + t.price, 0), 3600);
    assert.equal(Catalog.PHOTO_STAMPS.filter((st) => st.source === 'shop').reduce((s, st) => s + st.priceCoins, 0), 1600);
    assert.ok(Catalog.getStampById('ST_GOLD'), 'ST_GOLD must be defined in PHOTO_STAMPS');
    assert.ok(Catalog.getStampById('ST_MOON'), 'ST_MOON must be defined in PHOTO_STAMPS');
    assert.equal(Meta.buyPhotoStamp(Catalog.migrateProfile({ coins: 9999 }), 'ST_GOLD', false).ok, false, 'Achievement stamp cannot be bought');
    assert.equal(Catalog.COMPENDIUM_MILESTONES.length, 8);
    assert.equal(Catalog.COMPENDIUM_MILESTONES.reduce((s, m) => s + m.coins, 0), 1120);
    assert.equal(Catalog.ACHIEVEMENTS.length, 18);
    assert.equal(Catalog.ACHIEVEMENTS.reduce((s, a) => s + a.coins, 0), 2060);
    assert.equal(Catalog.SECRET_CODE_HASHES.length, 3);
    assert.equal(Catalog.SECRET_CODE_HASHES.reduce((s, c) => s + c.coins, 0), 260);
    for (const entry of Catalog.SECRET_CODE_HASHES) {
      assert.equal(typeof entry.hash, 'number');
      assert.ok(entry.hash > 0);
      assert.equal(entry.code, undefined, 'No plaintext code property allowed');
    }
  });
}

// =========================================================
// 分组 2：32 房心跳与跨日/溢流熔断
// =========================================================
async function runGroup2() {
  console.log('\n[Group 2] 32 房心跳位图、TTL 过期与溢流熔断');

  await test('encodeRoomHeartbeat / decodeRoomHeartbeat 严格在 [4096, 986111] 且禁 statusId=3', () => {
    const startOfDay = Date.UTC(2026, 0, 1, -8, 0);
    const endOfDay = Date.UTC(2026, 0, 1, 15, 59);
    assert.equal(RoomSync.encodeRoomHeartbeat({ statusId: 0, subRoom: 0, avatarId: 0, accId: 0, petFlag: 0 }, startOfDay), 4096);
    assert.equal(RoomSync.encodeRoomHeartbeat({ statusId: 2, subRoom: 7, avatarId: 7, accId: 7, petFlag: 1 }, endOfDay), 986111);
    assert.equal(RoomSync.decodeRoomHeartbeat(4096 + (3 << 10)), null);
    assert.equal(RoomSync.decodeRoomHeartbeat(4095), null);
    assert.equal(RoomSync.decodeRoomHeartbeat(986112), null);
  });

  await test('18 分钟 TTL 过期、selfScore 精准排重与 routeRoomAllocation 跳过 selfScore', () => {
    const nowMs = Date.UTC(2026, 5, 1, 6, 0);
    const selfScore = RoomSync.encodeRoomHeartbeat({ statusId: 0, subRoom: 2, avatarId: 1, accId: 0, petFlag: 1 }, nowMs);
    const otherMomoScore = RoomSync.encodeRoomHeartbeat({ statusId: 1, subRoom: 2, avatarId: 3, accId: 2, petFlag: 0 }, nowMs - 6 * 60000);
    const expiredScore = RoomSync.encodeRoomHeartbeat({ statusId: 0, subRoom: 2, avatarId: 2, accId: 1, petFlag: 0 }, nowMs - 24 * 60000);

    const list = [
      { nickname: 'momo', score: selfScore },
      { nickname: 'momo', score: otherMomoScore },
      { nickname: '已离座同学', score: expiredScore }
    ];
    const active = RoomSync.extractActiveRealUsers(list, 1, 2, nowMs, selfScore);
    assert.equal(active.length, 1);
    assert.equal(active[0].nickname, 'momo');
    assert.equal(active[0].avatarId, 3);

    // 36 人（含自己 1 条）经 selfScore 跳过后剩余 35 人，不触发 36 溢流
    const list36 = [{ nickname: '我', score: selfScore }];
    for (let i = 0; i < 35; i += 1) {
      list36.push({ nickname: 'u' + i, score: RoomSync.encodeRoomHeartbeat({ statusId: 0, subRoom: i % 8, avatarId: 0, accId: 0, petFlag: 0 }, nowMs) });
    }
    const allocNotFull = RoomSync.routeRoomAllocation({ ok: true, list: list36 }, 1, nowMs, null, selfScore);
    assert.equal(allocNotFull.mode, 'public_board');

    // 再多 1 人达到 36 -> 确定性溢流 501~599
    list36.push({ nickname: 'u35', score: RoomSync.encodeRoomHeartbeat({ statusId: 0, subRoom: 0, avatarId: 0, accId: 0, petFlag: 0 }, nowMs) });
    const allocOverflow = RoomSync.routeRoomAllocation({ ok: true, list: list36 }, 1, nowMs, null, selfScore);
    assert.equal(allocOverflow.mode, 'overflow_ai');
    assert.ok(allocOverflow.roomNo >= 501 && allocOverflow.roomNo <= 599);

    // 2009 / unavailable 溢流
    const alloc2009 = RoomSync.routeRoomAllocation({ ok: false, errCode: 2009 }, 2, nowMs);
    assert.equal(alloc2009.mode, 'overflow_ai');
  });

  await test('composeRoomSeats 跨轮换 usedToday 去重且不误删两位同名真人 momo', () => {
    const nowMs = Date.UTC(2026, 5, 1, 7, 0);
    const reals = [
      { uid: 'r1', nickname: 'momo', avatarId: 1, accId: 0, petFlag: 0, statusId: 0, isReal: true },
      { uid: 'r2', nickname: 'momo', avatarId: 2, accId: 1, petFlag: 0, statusId: 1, isReal: true }
    ];
    const res = RoomSync.composeRoomSeats(101, reals, null, null, nowMs);
    assert.equal(res.seats.filter((s) => s.nickname === 'momo').length, 2);
    assert.ok(res.occupiedCount <= 6);
  });
}

// =========================================================
// 分组 3：专注断点续算与防作弊结算
// =========================================================
async function runGroup3() {
  console.log('\n[Group 3] 专注计时、单调时间防回拨与零倒挂经济');

  await test('evaluateFocusProgress 单调时间防部分回拨 + lastSeenAt 回拨 >1h 冻结 + free 180m auto_sealed', () => {
    const s = FocusEngine.startFocusSession('free', 0, 1000000);
    s.lastTickAt = 1000000 + 15 * 60000;
    // 部分回拨（nowMs 仍晚于 startedAt 但早于 lastTickAt）-> 单调钳位不倒退
    const partial = FocusEngine.evaluateFocusProgress(s, 1000000 + 5 * 60000, 1000000 + 15 * 60000);
    assert.equal(partial.elapsedMin, 15);
    assert.equal(partial.clockFrozen, false);

    // 系统时间回拨 > 1h -> clockFrozen = true
    const frozen = FocusEngine.evaluateFocusProgress(s, 1000000, 1000000 + 7200000);
    assert.equal(frozen.clockFrozen, true);

    const sealed = FocusEngine.evaluateFocusProgress(s, 1000000 + 185 * 60000, 0);
    assert.equal(sealed.status, 'auto_sealed');
    assert.equal(sealed.elapsedMin, 180);
  });

  await test('settleFocusSession 整数钳位、首局 +90 不占 750/日硬顶、gotStamp 与 rankScore<=360', () => {
    let fp = Catalog.migrateProfile({}).focus;
    // clockFrozen 冻结不发币
    assert.equal(FocusEngine.settleFocusSession(fp, 25, '2026-11-30', true).totalCoins, 0);
    // < 5m 不发币
    assert.equal(FocusEngine.settleFocusSession(fp, 4.9, '2026-11-30', false).totalCoins, 0);

    // 首局 5m: sessionCoins=10, breakIceCoins=90, totalCoins=100, todayCoinsEarned=10 (破冰不占日上限)
    const s1 = FocusEngine.settleFocusSession(fp, 5.8, '2026-11-30', false);
    assert.equal(s1.validMin, 5);
    assert.equal(s1.sessionCoins, 10);
    assert.equal(s1.breakIceCoins, 90);
    assert.equal(s1.totalCoins, 100);
    fp = s1.nextFocusProfile;
    assert.equal(fp.todayCoinsEarned, 10);

    // 首颗 25m 番茄: 50 + 30 = 80
    const s2 = FocusEngine.settleFocusSession(fp, 25, '2026-11-30', false);
    assert.equal(s2.sessionCoins, 80);
    assert.equal(s2.gotStamp, true);
    assert.equal(s2.tomatoes, 1);
    fp = s2.nextFocusProfile;

    // 自由计时 400m -> 剩余配额 330m -> +660 币，总日收益 10+80+660=750 硬顶，rankScore 钳位 360
    const s3 = FocusEngine.settleFocusSession(fp, 400, '2026-11-30', false);
    assert.equal(s3.sessionCoins, 660);
    assert.equal(s3.gotStamp, true);
    assert.equal(s3.rankScore, 360);
    assert.equal(s3.nextFocusProfile.todayCoinsEarned, 750);
  });
}

// =========================================================
// 分组 4：盲盒双保底、隔离兑换、混合扣费与阶梯成就门控
// =========================================================
async function runGroup4() {
  console.log('\n[Group 4] 盲盒保底、混合扣费、零食库存与阶梯成就门控');

  await test('calcBlindBoxCost 支持 5 连券+90币混扣，5 连即时入库不吞星尘，隔离 PT01 与初始 4 件', () => {
    const cMix = Meta.calcBlindBoxCost(2, 300, 5);
    assert.equal(cMix.ok, true);
    assert.equal(cMix.usedTickets, 2);
    assert.equal(cMix.needCoins, 270);

    const prof = Catalog.migrateProfile({});
    const pool = Catalog.getGachaPoolItems();
    const first = Meta.pullOneBlindBox(prof.gacha, prof.compendium.unlockedIds, prof.compendium.newIds, pool, () => 0.99);
    assert.ok(['DP12', 'DP13', 'DP14'].includes(first.item.id));
    assert.ok(prof.compendium.unlockedIds.includes(first.item.id));

    // exchangeByShards 严格拦截 PT01 与初始 AV01
    prof.gacha.shards = 500;
    assert.equal(Meta.exchangeByShards(prof.gacha, prof.compendium.unlockedIds, prof.compendium.newIds, 'PT01').ok, false);
    assert.equal(Meta.exchangeByShards(prof.gacha, prof.compendium.unlockedIds, prof.compendium.newIds, 'AV01').ok, false);

    // 免费零食库存优先消耗 + 临时合成测试暗号验证（严禁硬编码线上暗号明文）
    const synthCode = 'TEST_SYNTH_SNACK_99';
    const synthEntry = {
      id: 'CODE_SYNTH_TEST',
      hash: Meta.hashSecretCode(synthCode),
      coins: 80,
      reward: { coins: 80, snacks: 1 },
      msg: 'ok'
    };
    Catalog.SECRET_CODE_HASHES.push(synthEntry);
    try {
      const rB = Meta.redeemSecretCode(prof, '  test_synth_snack_99 ');
      assert.equal(rB.ok, true);
      assert.equal(Meta.redeemSecretCode(prof, synthCode).ok, false, 'idempotent');
      assert.equal(prof.snacks, 1);
      prof.avatar.petId = 'PT01';
      const coinsBefore = prof.coins;
      const feedRes = Meta.feedPetSnack(prof, false);
      assert.equal(feedRes.ok, true);
      assert.equal(feedRes.usedFreeSnack, true);
      assert.equal(prof.snacks, 0);
      assert.equal(prof.coins, coinsBefore);
    } finally {
      Catalog.SECRET_CODE_HASHES.pop();
    }
  });

  await test('阶梯成就 prereqId 门控：未领 ACH_MIN_60 时不可越级领 ACH_MIN_300', () => {
    const prof = Catalog.migrateProfile({});
    prof.focus.totalMinutes = 400;
    const blocked = Meta.claimAchievement(prof, 'ACH_MIN_300');
    assert.equal(blocked.ok, false);
    assert.equal(blocked.reason, 'prereq_not_claimed');
    assert.equal(Meta.claimAchievement(prof, 'ACH_MIN_60').ok, true);
    assert.equal(Meta.claimAchievement(prof, 'ACH_MIN_300').ok, true);
  });
}

// =========================================================
// 分组 5：签到推轮、本地日口径与补签状态机
// =========================================================
async function runGroup5() {
  console.log('\n[Group 5] 签到次日推轮、纯币双倍/券猫+40 与补签双入口');

  await test('Day 7 当天不推轮（保障分享补 +40 币），次日自动推轮至第 2 轮', () => {
    const prof = Catalog.migrateProfile({});
    const day7 = new Date(2026, 5, 7, 10, 0, 0).getTime();
    prof.checkin.claimedCount = 6;
    prof.checkin.lastClaimDate = '2026-06-06';
    const res7 = Meta.claimDailyCheckin(prof.checkin, prof, day7);
    assert.equal(res7.ok, true);
    assert.equal(prof.checkin.claimedCount, 7);
    assert.equal(prof.checkin.round, 1);
    assert.ok(prof.compendium.unlockedIds.includes('PT01'));

    // 同日分享双倍：猫日补 +40 币
    const coinsBefore = prof.coins;
    const dbl = Meta.claimDoubleByShare(prof.checkin, prof, day7);
    assert.equal(dbl.ok, true);
    assert.equal(dbl.bonusCoins, 40);
    assert.equal(prof.coins, coinsBefore + 40);

    // 次日进入第 2 轮
    const day8 = new Date(2026, 5, 8, 10, 0, 0).getTime();
    const st8 = Meta.getCheckinStatus(prof.checkin, day8);
    assert.equal(st8.round, 2);
    assert.equal(st8.claimedCount, 0);
    assert.equal(st8.canClaimToday, true);
  });

  await test('纯币日双倍翻倍、券日分享 +40 币，补签双入口受 brokenDays <= 3 与回拨冻结约束', () => {
    const prof = Catalog.migrateProfile({});
    const d1 = new Date(2026, 5, 1, 10, 0, 0).getTime();
    Meta.claimDailyCheckin(prof.checkin, prof, d1); // Day 1: 50 币 (纯币日)
    const dbl1 = Meta.claimDoubleByShare(prof.checkin, prof, d1);
    assert.equal(dbl1.bonusCoins, 50);

    // 断签 2 天后打卡触发断签快照，走入口态 ② 补签恢复并更新 maxStreakDays
    prof.checkin.streakDays = 5;
    prof.checkin.maxStreakDays = 5;
    prof.checkin.checkedInDate = '2026-06-01';
    const d4 = new Date(2026, 5, 4, 10, 0, 0).getTime(); // 间隔 2 天 (6-2, 6-3)
    Meta.markDailyStudyActivity(prof.checkin, '2026-06-04', '2026-06-03');
    assert.equal(prof.checkin.streakDays, 1);
    assert.equal(prof.checkin.brokenDays, 2);
    const rep = Meta.repairStreakByShare(prof.checkin, d4);
    assert.equal(rep.ok, true);
    assert.equal(prof.checkin.streakDays, 6);
    assert.equal(prof.checkin.maxStreakDays, 6);

    // 断签 4 天超出 3 天窗口 -> 拒绝补签
    const prof2 = Catalog.migrateProfile({});
    prof2.checkin.streakDays = 8;
    prof2.checkin.checkedInDate = '2026-06-01';
    const d6 = new Date(2026, 5, 6, 10, 0, 0).getTime(); // 间隔 4 天
    assert.equal(Meta.repairStreakByShare(prof2.checkin, d6).ok, false);
  });
}

// =========================================================
// 分组 6：CRC-5 同桌码、评论区快照与存档迁移
// =========================================================
async function runGroup6() {
  console.log('\n[Group 6] CRC-5 同桌码（186/186 篡改必拒）、评论快照与类型安全存档迁移');

  await test('CRC-5 同桌码无损还原 + 5xx lastPublicBoard 映射 + 186/186 单字符篡改全拒', () => {
    const code = RoomSync.encodeBuddyInviteCode({
      board: 0, lastPublicBoard: 4, subRoom: 6, avatarId: 5, accId: 7, petId: 'PT04', weather: 'night', seed: 421
    });
    assert.equal(code.length, 6);
    const dec = RoomSync.decodeBuddyInviteCode(code);
    assert.equal(dec.board, 4);
    assert.equal(dec.roomNo, 407);
    assert.equal(dec.petId, 'PT04');
    assert.equal(dec.weather, 'night');

    const alpha = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    for (let pos = 0; pos < 6; pos += 1) {
      for (const ch of alpha) {
        if (ch === code[pos]) continue;
        const bad = code.slice(0, pos) + ch + code.slice(pos + 1);
        assert.equal(RoomSync.decodeBuddyInviteCode(bad), null);
      }
    }
  });

  await test('评论区快照 < 420B 且 deepMergeDefaults 拦截脏值并保留可空槽位与 petAffinity', () => {
    const prof = Catalog.migrateProfile({
      coins: NaN,
      tickets: null,
      avatar: { petId: 'PT02', petAffinity: { PT02: { lv: 4, exp: 2 } } },
      desk: { slots: { leftProp: 'DP15' } }
    });
    assert.equal(prof.coins, 0);
    assert.equal(prof.tickets, 1);
    assert.equal(prof.avatar.petId, 'PT02');
    assert.equal(prof.avatar.petAffinity.PT02.lv, 4);
    assert.equal(prof.desk.slots.leftProp, 'DP15');
    assert.equal(prof.desk.slots.lamp, 'DP01');

    const snap = RoomSync.buildBuddyCommentSnapshot(prof, 45, '一起上岸见', '阿圆要上岸');
    assert.ok(JSON.stringify(snap).length < 420);
    assert.equal(RoomSync.parseLaunchBuddySnapshot(snap).petId, 'PT02');
  });
}

// =========================================================
// 分组 7 & 8：音震解耦、容器合规扫描 + VM 集成（横竖屏/reqSeq/生命周期/降级）
// =========================================================
async function runGroup7And8() {
  console.log('\n[Group 7 & 8] 音频截断、容器合规、横竖屏限制、reqSeq 与防重入生命周期');

  await test('clock 白噪音精确截断为 4.000s 零抢拍、近景书桌 8 热区零重叠且发笔记模板合规', () => {
    const fakeCtx = {
      sampleRate: 44100,
      createBuffer: (ch, len, sr) => {
        const arr = new Float32Array(len);
        return { length: len, sampleRate: sr, getChannelData: () => arr };
      }
    };
    const clockBuf = AudioMixer.createNoiseBuffer(fakeCtx, 'clock', 4);
    assert.equal(clockBuf.length, 4 * 44100, 'clock buffer must be exact 4.000s integer beats');

    // 近景书桌满配 8 个热区（lamp/plant/pet/drink/deskAcc/leftProp/rightProp/flag）两两零重叠
    const mockCtx = {
      save: () => {}, restore: () => {}, fillRect: () => {}, beginPath: () => {}, closePath: () => {},
      moveTo: () => {}, lineTo: () => {}, arc: () => {}, arcTo: () => {}, ellipse: () => {},
      fill: () => {}, stroke: () => {}, fillText: () => {},
      createRadialGradient: () => ({ addColorStop: () => {} })
    };
    const fullProf = Catalog.migrateProfile({
      avatar: { accId: 7, petId: 'PT02' },
      desk: { slots: { lamp: 'DP12', drink: 'DP08', leftProp: 'DP15', rightProp: 'DP16' } }
    });
    const zones = SceneRenderer.renderForegroundDesk(mockCtx, { x: 10, y: 260, w: 370, h: 196 }, { profile: fullProf, plantStage: 3 });
    assert.equal(zones.length, 8);
    for (let i = 0; i < zones.length; i += 1) {
      for (let j = i + 1; j < zones.length; j += 1) {
        const a = zones[i], b = zones[j];
        const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        assert.equal(overlap, false, 'Desk hitZones overlap: ' + a.id + ' vs ' + b.id);
      }
    }

    for (const tpl of Catalog.NOTE_TEMPLATES) {
      const note = Meta.formatNoteFromTemplate(tpl, {
        min: 25, todayMin: 50, roomNo: 102, flag: '高数刷完两章', code: 'K7M3P9', tier: '番茄达人', streak: 7
      });
      assert.ok(note.title.length <= 20);
      assert.ok(note.content.endsWith('\n\n#云端自习室'));
      assert.ok(!/\{[a-zA-Z]+\}/.test(note.title + note.content));
    }
  });

  await test('VM 集成：横屏仅限 FOCUSING、setCloseRetentionEnabled、reqSeq、onRankAvailabilityChange 与后台守卫', async () => {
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
      createElement: () => makeEl(''),
      createElementNS: () => makeEl(''),
      addEventListener: (ev, fn) => { docListeners[ev] = docListeners[ev] || []; docListeners[ev].push(fn); }
    };

    let keepScreenCalls = [];
    let closeRetentionCalls = [];
    let getMyRankCalls = 0;
    let pendingResolvers = [];

    const xhsMock = {
      launchOptions: { miniToolEnv: { buildVersion: 9550001 } },
      miniTool: {
        getWindowInfo: async () => ({ safeArea: { top: 44 }, windowWidth: 390, menuButtons: { capsule: { left: 290, width: 88, height: 32, bottom: 80 } } }),
        getStorage: async () => ({ data: '' }),
        setStorage: async () => ({ errMsg: 'setStorage:ok' }),
        setKeepScreenOn: async (p) => { keepScreenCalls.push(p.keepScreenOn); },
        setCloseRetentionEnabled: async (p) => { closeRetentionCalls.push(p.enabled); },
        vibrateShort: async () => {},
        submitScore: async (p) => ({ score: p.score }),
        getRankList: (p) => new Promise((resolve) => { pendingResolvers.push({ board: p.board, resolve }); }),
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
      setInterval: (fn) => { const id = setInterval(fn, 60000); activeIntervals.add(id); return id; },
      clearInterval: (id) => { activeIntervals.delete(id); clearInterval(id); },
      addEventListener: () => {}
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    const ctx = vm.createContext(sandbox);

    ['xhs-bridge.js', 'ui-icons.js', 'catalog.js', 'room-sync-engine.js', 'focus-engine.js', 'meta-systems.js', 'audio-mixer.js', 'scene-renderer.js', 'ui-panels.js', 'app.js']
      .forEach((f) => vm.runInContext(fs.readFileSync(path.join(assetsDir, f), 'utf8'), ctx, { filename: f }));

    await new Promise((r) => setTimeout(r, 25));
    assert.ok(pendingResolvers.length >= 1);
    pendingResolvers.shift().resolve({ data: [] });
    await new Promise((r) => setTimeout(r, 25));
    assert.equal(getMyRankCalls, 0);

    const app = sandbox.StudyRoomApp;
    const shell = doc.getElementById('stageShell');

    // 非 FOCUSING 态禁止切横屏
    app.toggleLandscapeMode(true);
    assert.equal(shell.classList.contains('is-landscape-rotated'), false);

    // 进入 FOCUSING 态 -> 开启常亮 + 允许切横屏
    await app.startFocusSessionFlow('pomodoro', 25);
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(keepScreenCalls[keepScreenCalls.length - 1], true);

    app.toggleLandscapeMode(true);
    assert.equal(shell.classList.contains('is-landscape-rotated'), true);

    // 横屏旋转态 Canvas 触控逆变换（含比例缩放）：命中台灯热区并切换 lampOn
    const lampZone = app.getRuntime().hitZones.find((z) => z.id === 'lamp');
    assert.ok(lampZone);
    const lx = lampZone.x + lampZone.w * 0.5;
    const ly = lampZone.y + lampZone.h * 0.5;
    const lampBefore = app.getProfile().desk.lampOn;
    // rect 旋转后高=clientWidth(390), 宽=clientHeight(420)
    doc.getElementById('studyCanvas').getBoundingClientRect = () => ({ left: 0, top: 0, right: 420, width: 420, height: 390 });
    app.handleCanvasTap(420 - ly, lx);
    assert.equal(app.getProfile().desk.lampOn, !lampBefore, 'Landscape rotated tap must hit lamp accurately');

    // 首次打卡出片后触发 setCloseRetentionEnabled(true)
    app.openPhotoModal('polaroid');
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(closeRetentionCalls[closeRetentionCalls.length - 1], true, 'First photo must enable close retention');

    // 深夜守夜人跨 04:00（03:45 开学 -> 04:10 结算）必须触发 nightSessions++
    const start0345 = new Date(2026, 5, 1, 3, 45, 0).getTime();
    const end0410 = new Date(2026, 5, 1, 4, 10, 0).getTime();
    const nightBefore = app.getProfile().achievements.counters.nightSessions;
    app.getProfile().focus.activeSession = { active: true, mode: 'pomodoro', targetMinutes: 25, startedAt: start0345, lastTickAt: start0345 };
    await app.reconcileFocusOnReturn(end0410);
    assert.equal(app.getProfile().achievements.counters.nightSessions, nightBefore + 1, '03:45->04:10 must count as midnight watch');

    // 关注引导浮层单次会话最多弹出 1 次
    const fg = doc.getElementById('followGuide');
    fg.classList.add('hidden');
    app.maybeShowFollowGuide();
    assert.equal(fg.classList.contains('hidden'), false);
    fg.classList.add('hidden');
    app.maybeShowFollowGuide();
    assert.equal(fg.classList.contains('hidden'), true, 'Follow guide must show at most once per session');

    // 输入入口自动回竖屏
    app.setUiMode('FOCUSING');
    app.toggleLandscapeMode(true);
    let opened = false;
    app.openInputModalSafe(() => { opened = true; });
    assert.equal(opened, true);
    assert.equal(app.getRuntime().isLandscape, false);

    // 退出 FOCUSING 态强制归位竖屏
    app.toggleLandscapeMode(true);
    app.setUiMode('LOBBY');
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(app.getRuntime().isLandscape, false);

    // reqSeq 防串台
    const nowMs = Date.now();
    const p1 = app.pollCurrentRoom(true);
    await new Promise((r) => setTimeout(r, 15));
    const p2 = app.pollCurrentRoom(true);
    await new Promise((r) => setTimeout(r, 15));
    const r1 = pendingResolvers.shift();
    const r2 = pendingResolvers.shift();
    const freshScore = RoomSync.encodeRoomHeartbeat({ statusId: 0, subRoom: 0, avatarId: 2, accId: 1, petFlag: 0 }, nowMs);
    const staleScore = RoomSync.encodeRoomHeartbeat({ statusId: 0, subRoom: 0, avatarId: 7, accId: 1, petFlag: 0 }, nowMs);
    r2.resolve({ data: [{ nickname: '最新同桌', score: freshScore }] });
    await p2;
    r1.resolve({ data: [{ nickname: '过期同桌', score: staleScore }] });
    await p1;
    assert.ok(app.getRuntime().seats.some((s) => s.nickname === '最新同桌'));
    assert.ok(!app.getRuntime().seats.some((s) => s.nickname === '过期同桌'));

    // visibilitychange 后台全量清理定时器并释放常亮
    doc.hidden = true;
    (docListeners.visibilitychange || []).forEach((fn) => fn());
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(keepScreenCalls[keepScreenCalls.length - 1], false);
    assert.equal(activeIntervals.size, 0);
    app.clearAllTimers();
  });

  await test('容器合规静态扫描：零 inset/gap、零内联脚本/onclick、零违禁 Web API', () => {
    const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
    assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html));
    assert.ok(!/\bonclick\s*=/i.test(html));

    const css = fs.readFileSync(path.join(assetsDir, 'style.css'), 'utf8');
    assert.ok(!/\binset\s*:/i.test(css));
    assert.ok(!/(?:^|[\s;{])(?:row-|column-)?gap\s*:/im.test(css));

    const jsFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
    for (const f of jsFiles) {
      const src = fs.readFileSync(path.join(assetsDir, f), 'utf8');
      assert.ok(!/\bfetch\s*\(/.test(src), 'No fetch() in ' + f);
      assert.ok(!/\bXMLHttpRequest\b/.test(src), 'No XMLHttpRequest in ' + f);
      assert.ok(!/\blocalStorage\b/.test(src), 'No localStorage in ' + f);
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
    await runGroup7And8();
    console.log('\nALL ' + passed + ' TESTS PASSED!');
  } catch (err) {
    console.error('\nTEST FAILED:', err);
    process.exit(1);
  }
})();
