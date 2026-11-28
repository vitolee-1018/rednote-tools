(function (global) {
  'use strict';

  var SAVE_VERSION = 1;
  var MAX_ENERGY = 100;
  var OVERFLOW_ENERGY = 150;
  var ENERGY_REGEN_MS = 120000; // 2 分钟回 1 体力
  var TEA_COOLDOWN_MS = 600000; // 10 分钟免费猫猫茶
  var CAT_PET_COOLDOWN_MS = 900000; // 15 分钟摸猫回体
  var FEVER_DURATION_MS = 15000; // 15 秒猫猫踩奶 Fever
  var TIMED_SUPPLY_MS = 1800000; // 30 分钟循环补给盒（+15 ⚡）
  var BUBBLE_DURATION_MS = 20000; // 20 秒幸运泡泡，过期变铜星糖
  var VIP_DURATION_MS = 120000; // 2 分钟神秘探店 VIP 限时加急单

  function getCatalog() {
    return global.CatBakeryCatalog;
  }

  function idxOf(r, c) {
    return r * getCatalog().BOARD_COLS + c;
  }

  function rcOf(idx) {
    var cols = getCatalog().BOARD_COLS;
    return { r: Math.floor(idx / cols), c: idx % cols };
  }

  // 创建精确 6×7（42 格）初始棋盘：28 自由 + 10 蛛网 + 4 锁链
  // R3C2(A1) + R3C3(A1) -> A2 立刻破开正上方 R2C3(W:A2)，再合 A3 破开 R1C3(W:A3)！
  function createInitialBoard() {
    var cat = getCatalog();
    var board = new Array(cat.BOARD_SIZE);
    for (var i = 0; i < board.length; i += 1) board[i] = null;

    function put(r, c, id, lock) {
      board[idxOf(r, c)] = { id: id, lock: lock || 0 };
    }

    // 4 角锁链宝箱（lock = 2）
    put(0, 0, 'E2', 2);
    put(0, 5, 'T2', 2);
    put(6, 0, 'T1', 2);
    put(6, 5, 'C4', 2);

    // 10 格薄尘蛛网（lock = 1）
    put(0, 2, 'C3', 1);
    put(0, 3, 'C2', 1);
    put(1, 0, 'A2', 1);
    put(1, 3, 'A3', 1); // 第二步破网白嫖蛋挞
    put(1, 5, 'C1', 1);
    put(2, 3, 'A2', 1); // 第一步破网白嫖可颂
    put(5, 0, 'C1', 1);
    put(5, 5, 'B1', 1);
    put(6, 1, 'E1', 1);
    put(6, 4, 'E1', 1);

    // 2 台母体生成器 + 2 枚开局引导面团
    put(3, 1, 'G1', 0);
    put(3, 2, 'A1', 0);
    put(3, 3, 'A1', 0);
    put(3, 4, 'G2', 0);

    return board;
  }

  function createInitialState(nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    var cat = getCatalog();
    var today = cat.getBeijingDateKey(now);
    return {
      v: SAVE_VERSION,
      ts: now,
      en: MAX_ENERGY,
      enTs: now,
      teaCd: 0,
      star: 0,
      starSum: 0,
      coin: 20,
      milkBuysToday: 0,
      milkBuyDay: today,
      recCnt: 0,
      mrgSum: 0,
      ordSum: 0,
      shopName: '我的猫猫甜品屋',
      firstDay: today,
      dayCount: 1,
      feverMeter: 20,
      feverUntil: 0,
      comboCount: 0,
      lastMergeAt: 0,
      gen: {
        G1: { lv: 1, chg: 18, ts: now, pC: 0, pH: 0 },
        G2: { lv: 1, chg: 16, ts: now, pC: 0, pH: 0 }
      },
      board: createInitialBoard(),
      fridge: [],
      orders: [
        { id: 1, slot: 0, customer: '蛋挞想吃', req: ['A3'], star: 20, en: 3 },
        { id: 2, slot: 1, customer: '熟客小满', req: ['B3'], star: 22, en: 3 },
        { id: 3, slot: 2, customer: '甜点预约', req: ['C3'], star: 37, en: 4 }
      ],
      nextOrderId: 4,
      slot3RefreshAt: 0,
      daily: {
        dateKey: today,
        steps: 0,
        done: false,
        delivered: [false, false, false],
        score: 0
      },
      areas: [0, 0, 0, 0, 0],
      cats: {
        unlocked: [1],
        petCd: { '1': 0 }
      },
      dex: ['A1'],
      dexClaimed: [],
      achClaimed: [],
      webBrokenSum: 0,
      feverSum: 0,
      petSum: 0,
      orderStreak: 0,
      vipOrder: null,
      mealsDay: today,
      mealsClaimed: [],
      supplyNextAt: 0,
      photo: {
        filter: 0,
        cats: [{ id: 1, x: 0.22, y: 0.78, pose: 0, scale: 1, flip: 0 }],
        desserts: [],
        stickers: [{ id: 0, x: 0.22, y: 0.16, rot: -5 }]
      },
      lastUndo: null,
      tutorialDone: false,
      guideSeen: false,
      muted: false
    };
  }

  function getFridgeCapacity(state) {
    var cap = 4;
    if (state.areas[1] >= 1) cap = 6;
    if (state.areas[3] >= 1) cap = 8;
    return cap;
  }

  function getTotalAreaProgress(state) {
    var sum = 0;
    for (var i = 0; i < state.areas.length; i += 1) sum += state.areas[i];
    return sum;
  }

  function isFeverActive(state, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    return state.feverUntil > now;
  }

  function tickTime(state, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    var cat = getCatalog();

    // 1. 离线体力回复（防时钟回拨 & 保留余数）
    var elapsed = now - (state.enTs || now);
    if (elapsed < 0) elapsed = 0;
    if (elapsed > 86400000) elapsed = 86400000;
    if (state.en < MAX_ENERGY) {
      var gained = Math.floor(elapsed / ENERGY_REGEN_MS);
      if (gained > 0) {
        state.en = Math.min(MAX_ENERGY, state.en + gained);
        state.enTs = state.en >= MAX_ENERGY ? now : (state.enTs + gained * ENERGY_REGEN_MS);
      }
    } else {
      state.enTs = now;
    }

    // 2. 双母体充能回复
    var genIds = ['G1', 'G2'];
    for (var i = 0; i < genIds.length; i += 1) {
      var gid = genIds[i];
      var gState = state.gen[gid];
      var gCfg = cat.GENERATORS[gid].levels[Math.max(0, Math.min(2, gState.lv - 1))];
      var gElapsed = now - (gState.ts || now);
      if (gElapsed < 0) gElapsed = 0;
      if (gElapsed > 86400000) gElapsed = 86400000;
      if (gState.chg < gCfg.cap) {
        var gGain = Math.floor(gElapsed / gCfg.regenMs);
        if (gGain > 0) {
          gState.chg = Math.min(gCfg.cap, gState.chg + gGain);
          gState.ts = gState.chg >= gCfg.cap ? now : (gState.ts + gGain * gCfg.regenMs);
        }
      } else {
        gState.ts = now;
      }
    }

    // 3. 跨日刷新（今日品鉴单 & 金币奶瓶购买次数）
    var today = cat.getBeijingDateKey(now);
    if (state.milkBuyDay !== today) {
      state.milkBuyDay = today;
      state.milkBuysToday = 0;
    }
    if (!state.daily || state.daily.dateKey !== today) {
      state.daily = {
        dateKey: today,
        steps: 0,
        done: false,
        delivered: [false, false, false],
        score: 0
      };
      if (state.firstDay && state.firstDay !== today) {
        state.dayCount = Math.max(state.dayCount || 1, 1) + 1;
        state.firstDay = today;
      }
    }

    // 4. 清除过期的 3 秒撤销记录、过期幸运泡泡（变铜星糖）与超时 VIP 订单
    if (state.lastUndo && now > state.lastUndo.expiresAt) {
      state.lastUndo = null;
    }
    if (state.mealsDay !== today) {
      state.mealsDay = today;
      state.mealsClaimed = [];
    }
    if (state.vipOrder && now >= state.vipOrder.expiresAt) {
      state.vipOrder = null;
    }
    for (var bi = 0; bi < state.board.length; bi += 1) {
      var bc = state.board[bi];
      if (bc && bc.bubbleUntil && now >= bc.bubbleUntil) {
        state.board[bi] = { id: 'T1', lock: 0 };
      }
    }

    state.ts = now;
    return state;
  }

  function findNearestEmptyCell(board, originIdx) {
    var cat = getCatalog();
    var origin = rcOf(originIdx);
    var bestIdx = -1;
    var bestDist = 999999;
    for (var i = 0; i < cat.BOARD_SIZE; i += 1) {
      if (board[i] !== null) continue;
      var pos = rcOf(i);
      var dr = pos.r - origin.r;
      var dc = pos.c - origin.c;
      var d = dr * dr + dc * dc;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function anyOrderNeedsChain(state, chainCode) {
    var items = getCatalog().ITEMS;
    for (var i = 0; i < state.orders.length; i += 1) {
      var req = state.orders[i].req;
      for (var j = 0; j < req.length; j += 1) {
        if (items[req[j]] && items[req[j]].chain === chainCode) return true;
      }
    }
    return false;
  }

  function pickGeneratorDrop(state, genId, rngFn, feverOn) {
    var cat = getCatalog();
    var gState = state.gen[genId];
    var gDef = cat.GENERATORS[genId];
    var lvCfg = gDef.levels[Math.max(0, Math.min(2, gState.lv - 1))];
    var rand = typeof rngFn === 'function' ? rngFn : Math.random;

    // 保底 1：订单需要链 C 且连续 5 次未出链 C -> 第 6 次必出 C1
    if (anyOrderNeedsChain(state, 'C') && gState.pC >= 5) {
      gState.pC = 0;
      gState.pH += 1;
      return 'C1';
    }

    // 保底 2：连续 6 次未出 Lv.2+ -> 第 7 次必出主链 Lv.2
    if (gState.pH >= 6) {
      gState.pH = 0;
      gState.pC += 1;
      return gDef.mainChain + '2';
    }

    // Fever 期间 Lv.2 概率翻倍
    var drops = [];
    var total = 0;
    for (var i = 0; i < lvCfg.drops.length; i += 1) {
      var itemId = lvCfg.drops[i][0];
      var weight = lvCfg.drops[i][1];
      if (feverOn && cat.ITEMS[itemId] && cat.ITEMS[itemId].level >= 2) {
        weight = weight * 2;
      }
      drops.push([itemId, weight]);
      total += weight;
    }

    var roll = rand() * total;
    var acc = 0;
    var picked = drops[0][0];
    for (var k = 0; k < drops.length; k += 1) {
      acc += drops[k][1];
      if (roll <= acc) {
        picked = drops[k][0];
        break;
      }
    }

    var def = cat.ITEMS[picked];
    gState.pC = (def && def.chain === 'C') ? 0 : (gState.pC + 1);
    gState.pH = (def && def.level >= 2) ? 0 : (gState.pH + 1);
    return picked;
  }

  function recordDex(state, itemId) {
    var cat = getCatalog();
    if (cat.DEX_IDS.indexOf(itemId) === -1) return false;
    if (state.dex.indexOf(itemId) === -1) {
      state.dex.push(itemId);
      return true;
    }
    return false;
  }

  function addFeverMeter(state, amount, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    if (isFeverActive(state, now)) return false;
    state.feverMeter = Math.min(100, (state.feverMeter || 0) + amount);
    if (state.feverMeter >= 100) {
      state.feverMeter = 0;
      state.feverUntil = now + FEVER_DURATION_MS;
      state.feverSum = (state.feverSum || 0) + 1;
      return true;
    }
    return false;
  }

  function tapGenerator(state, cellIdx, nowMs, rngFn) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    tickTime(state, now);
    var cell = state.board[cellIdx];
    if (!cell || cell.lock > 0 || (cell.id !== 'G1' && cell.id !== 'G2')) {
      return { ok: false, reason: 'not_generator' };
    }
    var gState = state.gen[cell.id];
    var feverOn = isFeverActive(state, now);

    var targetIdx = findNearestEmptyCell(state.board, cellIdx);
    if (targetIdx === -1) {
      return { ok: false, reason: 'board_full', message: '棋盘满啦，先合成或放进冰箱吧' };
    }
    if (!feverOn && state.en < 1) {
      return { ok: false, reason: 'no_energy', message: '体力不足，摸摸猫猫或蹭杯猫猫茶吧' };
    }
    if (!feverOn && gState.chg < 1) {
      var gCfg0 = getCatalog().GENERATORS[cell.id].levels[Math.max(0, Math.min(2, gState.lv - 1))];
      var remainSec = Math.max(1, Math.ceil((gCfg0.regenMs - Math.max(0, now - (gState.ts || now))) / 1000));
      return { ok: false, reason: 'recharging', remainSec: remainSec, message: '机器散热中（' + remainSec + '秒后恢复），可先点另一台哦' };
    }

    if (!feverOn) {
      if (state.en >= MAX_ENERGY) state.enTs = now;
      state.en -= 1;
      var gCfg = getCatalog().GENERATORS[cell.id].levels[Math.max(0, Math.min(2, gState.lv - 1))];
      if (gState.chg >= gCfg.cap) gState.ts = now;
      gState.chg -= 1;
    }

    var dropId = pickGeneratorDrop(state, cell.id, rngFn, feverOn);
    state.board[targetIdx] = { id: dropId, lock: 0 };
    var newDex = recordDex(state, dropId);
    if (state.daily && !state.daily.done) state.daily.steps += 1;

    return {
      ok: true,
      fromIdx: cellIdx,
      toIdx: targetIdx,
      itemId: dropId,
      feverFree: feverOn,
      newDex: newDex
    };
  }

  function unlockAdjacentLocks(state, centerIdx) {
    var cat = getCatalog();
    var pos = rcOf(centerIdx);
    var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    var broken = [];
    for (var i = 0; i < dirs.length; i += 1) {
      var nr = pos.r + dirs[i][0];
      var nc = pos.c + dirs[i][1];
      if (nr < 0 || nr >= cat.BOARD_ROWS || nc < 0 || nc >= cat.BOARD_COLS) continue;
      var nIdx = idxOf(nr, nc);
      var target = state.board[nIdx];
      if (target && target.lock > 0) {
        target.lock -= 1;
        broken.push({ idx: nIdx, id: target.id, remainingLock: target.lock });
        if (target.lock === 0) {
          state.webBrokenSum = (state.webBrokenSum || 0) + 1;
          recordDex(state, target.id);
        }
      }
    }
    return broken;
  }

  // 拖拽移动、交换或二合
  function moveOrMerge(state, fromIdx, toIdx, nowMs, rngFn) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    var rand = typeof rngFn === 'function' ? rngFn : Math.random;
    tickTime(state, now);
    if (fromIdx === toIdx) return { ok: false, reason: 'same_cell' };
    var src = state.board[fromIdx];
    if (!src || src.lock > 0 || src.bubbleUntil) return { ok: false, reason: 'locked_src' };

    var dst = state.board[toIdx];
    // 1. 移到空格
    if (!dst) {
      state.board[toIdx] = src;
      state.board[fromIdx] = null;
      return { ok: true, action: 'move', fromIdx: fromIdx, toIdx: toIdx };
    }

    // 2. 目标被锁或为泡泡：不能直接合并或交换
    if (dst.lock > 0 || dst.bubbleUntil) {
      return { ok: false, reason: 'locked_dst' };
    }

    // 3. 相同物品且存在下一阶 -> 二合！
    var itemDef = getCatalog().ITEMS[src.id];
    if (src.id === dst.id && itemDef && itemDef.next) {
      var nextId = itemDef.next;
      var nextDef = getCatalog().ITEMS[nextId];
      state.board[toIdx] = { id: nextId, lock: 0 };
      state.board[fromIdx] = null;
      state.mrgSum += 1;
      state.tutorialDone = true;
      if (state.daily && !state.daily.done) state.daily.steps += 1;

      if (now - (state.lastMergeAt || 0) <= 3200) {
        state.comboCount = Math.min(10, (state.comboCount || 1) + 1);
      } else {
        state.comboCount = 1;
      }
      state.lastMergeAt = now;

      var newDex = recordDex(state, nextId);
      var broken = unlockAdjacentLocks(state, toIdx);
      var feverTriggered = addFeverMeter(state, state.comboCount >= 2 ? 14 : 8, now);

      // 奶油幸运泡泡：合出 Lv.3+ 主线甜品时 22% 概率在相邻空位弹出同款副本
      var bubbleIdx = -1;
      if (nextDef && !nextDef.isConsumable && nextDef.level >= 3 && rand() < 0.22) {
        var bSlot = findNearestEmptyCell(state.board, toIdx);
        if (bSlot !== -1) {
          state.board[bSlot] = {
            id: nextId,
            lock: 0,
            bubbleUntil: now + BUBBLE_DURATION_MS,
            bubbleCoin: Math.max(12, Math.round((nextDef.sellCoin || 10) * 1.4))
          };
          bubbleIdx = bSlot;
        }
      }

      return {
        ok: true,
        action: 'merge',
        fromIdx: fromIdx,
        toIdx: toIdx,
        resultId: nextId,
        resultLevel: nextDef.level,
        combo: state.comboCount,
        newDex: newDex,
        broken: broken,
        feverTriggered: feverTriggered,
        bubbleIdx: bubbleIdx
      };
    }

    // 4. 不同自由物品 -> 丝滑交换位置
    state.board[toIdx] = src;
    state.board[fromIdx] = dst;
    return { ok: true, action: 'swap', fromIdx: fromIdx, toIdx: toIdx };
  }

  function popBubbleWithCoin(state, cellIdx, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    tickTime(state, now);
    var cell = state.board[cellIdx];
    if (!cell || !cell.bubbleUntil) return { ok: false, reason: 'not_bubble' };
    var cost = cell.bubbleCoin || 10;
    if ((state.coin || 0) < cost) {
      return { ok: false, reason: 'no_coin', cost: cost };
    }
    state.coin -= cost;
    state.board[cellIdx] = { id: cell.id, lock: 0 };
    var newDex = recordDex(state, cell.id);
    return { ok: true, itemId: cell.id, cost: cost, newDex: newDex };
  }

  // 使用棋盘上的奶瓶或星罐
  function consumeItem(state, cellIdx, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    tickTime(state, now);
    var cell = state.board[cellIdx];
    if (!cell || cell.lock > 0 || cell.bubbleUntil) return { ok: false, reason: 'invalid' };
    var def = getCatalog().ITEMS[cell.id];
    if (!def || !def.isConsumable) return { ok: false, reason: 'not_consumable' };

    state.board[cellIdx] = null;
    if (def.consumeType === 'energy') {
      state.en = Math.min(OVERFLOW_ENERGY, state.en + def.value);
      return { ok: true, type: 'energy', gained: def.value, itemId: def.id };
    }
    state.star += def.value;
    state.starSum += def.value;
    return { ok: true, type: 'star', gained: def.value, itemId: def.id };
  }

  // 出售棋盘物品（每卖 4 件返 +1 体力，防套利；支持 3 秒撤销）
  function sellItem(state, cellIdx, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    tickTime(state, now);
    var cell = state.board[cellIdx];
    if (!cell || cell.lock > 0 || cell.bubbleUntil) return { ok: false, reason: 'invalid' };
    var def = getCatalog().ITEMS[cell.id];
    if (!def || def.isGenerator || def.isConsumable || def.commemorative) {
      return { ok: false, reason: 'unsellable' };
    }

    state.board[cellIdx] = null;
    state.coin += def.sellCoin;
    state.recCnt = (state.recCnt || 0) + 1;
    var bonusEnergy = 0;
    if (state.recCnt >= 4) {
      state.recCnt = 0;
      state.en = Math.min(OVERFLOW_ENERGY, state.en + 1);
      bonusEnergy = 1;
    }

    state.lastUndo = {
      idx: cellIdx,
      id: cell.id,
      coin: def.sellCoin,
      bonusEnergy: bonusEnergy,
      expiresAt: now + 3000
    };

    return { ok: true, coin: def.sellCoin, bonusEnergy: bonusEnergy, itemId: cell.id };
  }

  function undoSell(state, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    var u = state.lastUndo;
    if (!u || now > u.expiresAt) {
      state.lastUndo = null;
      return { ok: false, reason: 'expired' };
    }
    var targetIdx = state.board[u.idx] === null ? u.idx : findNearestEmptyCell(state.board, u.idx);
    if (targetIdx === -1) return { ok: false, reason: 'board_full' };

    state.board[targetIdx] = { id: u.id, lock: 0 };
    state.coin = Math.max(0, state.coin - u.coin);
    if (u.bonusEnergy > 0) {
      state.en = Math.max(0, state.en - u.bonusEnergy);
      state.recCnt = 3;
    } else if (state.recCnt > 0) {
      state.recCnt -= 1;
    }
    state.lastUndo = null;
    return { ok: true, idx: targetIdx, itemId: u.id };
  }

  // 备餐冰箱存入/取出
  function storeInFridge(state, cellIdx) {
    var cell = state.board[cellIdx];
    if (!cell || cell.lock > 0 || cell.bubbleUntil) return { ok: false, reason: 'invalid' };
    var def = getCatalog().ITEMS[cell.id];
    if (!def || def.isGenerator) return { ok: false, reason: 'generator_forbidden' };
    if (state.fridge.length >= getFridgeCapacity(state)) {
      return { ok: false, reason: 'fridge_full', message: '冰箱满啦，翻新店铺可扩容至 8 格' };
    }
    state.fridge.push(cell.id);
    state.board[cellIdx] = null;
    return { ok: true, itemId: cell.id };
  }

  function takeFromFridge(state, fridgeIdx) {
    if (fridgeIdx < 0 || fridgeIdx >= state.fridge.length) return { ok: false, reason: 'invalid' };
    var targetIdx = findNearestEmptyCell(state.board, idxOf(3, 2));
    if (targetIdx === -1) return { ok: false, reason: 'board_full', message: '棋盘没有空位啦' };
    var itemId = state.fridge.splice(fridgeIdx, 1)[0];
    state.board[targetIdx] = { id: itemId, lock: 0 };
    return { ok: true, itemId: itemId, toIdx: targetIdx };
  }

  // 检查棋盘是否满足订单需求
  function findBoardIndicesForReq(board, reqList) {
    var used = {};
    var matched = [];
    for (var i = 0; i < reqList.length; i += 1) {
      var need = reqList[i];
      var found = -1;
      for (var c = 0; c < board.length; c += 1) {
        if (!used[c] && board[c] && board[c].lock === 0 && board[c].id === need) {
          found = c;
          break;
        }
      }
      if (found === -1) return null;
      used[found] = true;
      matched.push(found);
    }
    return matched;
  }

  function generateOrderForSlot(state, slot, rngFn) {
    var cat = getCatalog();
    var rand = typeof rngFn === 'function' ? rngFn : Math.random;
    var prog = getTotalAreaProgress(state);
    var allNames = ['熟客小满', '探店阿梨', '甜食控柚子', '猫奴桃桃', '咖啡迷阿哲', '烘焙粉栗子', '奶油控圆圆', '窗边阿橘'];

    // 收集其他槽位已占用的顾客名与需求签名，防止同屏撞名或撞单
    var usedNames = {};
    var usedReqKeys = {};
    var otherCCount = 0;
    for (var i = 0; i < state.orders.length; i += 1) {
      if (state.orders[i].slot === slot) continue;
      usedNames[state.orders[i].customer] = true;
      usedReqKeys[state.orders[i].req.slice().sort().join('+')] = true;
      for (var j = 0; j < state.orders[i].req.length; j += 1) {
        if (cat.ITEMS[state.orders[i].req[j]].chain === 'C') {
          otherCCount += 1;
          break;
        }
      }
    }

    var availNames = allNames.filter(function (n) { return !usedNames[n]; });
    var namePool = availNames.length ? availNames : allNames;
    var customer = namePool[Math.floor(rand() * namePool.length)];
    var req = [];

    for (var attempt = 0; attempt < 8; attempt += 1) {
      if (slot === 0) {
        var pool0 = otherCCount >= 2 ? ['A2', 'A3', 'B2', 'B3'] : ['A2', 'A3', 'B2', 'B3', 'C2', 'C3'];
        req = [pool0[Math.floor(rand() * pool0.length)]];
      } else if (slot === 1) {
        var firstPool = ['A3', 'A3', 'A4'];
        var secondPool = otherCCount >= 2 ? ['B3', 'B4'] : ['B3', 'C3', 'B4', 'C3'];
        req = [
          firstPool[Math.floor(rand() * firstPool.length)],
          secondPool[Math.floor(rand() * secondPool.length)]
        ];
      } else {
        var pool2 = prog <= 2 ? ['A4', 'B4', 'C4'] : (prog <= 6 ? ['A5', 'B5', 'C5', 'A4'] : ['A6', 'B6', 'C6', 'A5']);
        req = [pool2[Math.floor(rand() * pool2.length)]];
      }
      var sig = req.slice().sort().join('+');
      if (!usedReqKeys[sig]) break;
    }

    var star = 0;
    var en = 0;
    var enByLv = [0, 1, 2, 3, 6, 10, 18, 28];
    for (var k = 0; k < req.length; k += 1) {
      var def = cat.ITEMS[req[k]];
      var mult = def.chain === 'C' ? 1.85 : 1.25;
      star += Math.round(def.starVal * mult);
      en += (enByLv[def.level] || 3) + (def.chain === 'C' ? 1 : 0);
    }

    var order = {
      id: state.nextOrderId,
      slot: slot,
      customer: customer,
      req: req,
      star: star,
      en: en
    };
    state.nextOrderId += 1;
    return order;
  }

  function deliverOrder(state, orderId, nowMs, rngFn) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    tickTime(state, now);
    var idx = -1;
    for (var i = 0; i < state.orders.length; i += 1) {
      if (state.orders[i].id === orderId) {
        idx = i;
        break;
      }
    }
    if (idx === -1) return { ok: false, reason: 'not_found' };
    var order = state.orders[idx];
    var matched = findBoardIndicesForReq(state.board, order.req);
    if (!matched) return { ok: false, reason: 'missing_items' };

    for (var m = 0; m < matched.length; m += 1) {
      state.board[matched[m]] = null;
    }

    state.star += order.star;
    state.starSum += order.star;
    state.en = Math.min(OVERFLOW_ENERGY, state.en + order.en);
    state.ordSum += 1;
    state.orderStreak = (state.orderStreak || 0) + 1;

    // 每完成 3 单空投 1 枚 E1 小猫奶瓶
    var droppedMilkIdx = -1;
    if (state.ordSum % 3 === 0) {
      var empty = findNearestEmptyCell(state.board, idxOf(3, 2));
      if (empty !== -1) {
        state.board[empty] = { id: 'E1', lock: 0 };
        droppedMilkIdx = empty;
      }
    }

    // 营业连单礼盒（每 5 单触发猫猫感恩礼盒：E2 鲜奶壶 + T2 银星罐 + 25 币）
    var streakChest = false;
    if (state.orderStreak >= 5) {
      state.orderStreak = 0;
      streakChest = true;
      state.coin = (state.coin || 0) + 25;
      var s1 = findNearestEmptyCell(state.board, idxOf(2, 2));
      if (s1 !== -1) state.board[s1] = { id: 'E2', lock: 0 };
      else state.en = Math.min(OVERFLOW_ENERGY, state.en + 25);
      var s2 = findNearestEmptyCell(state.board, idxOf(2, 3));
      if (s2 !== -1) state.board[s2] = { id: 'T2', lock: 0 };
      else { state.star += 12; state.starSum += 12; }
    }

    // 每 6 单触发神秘探店 VIP 限时 2 分钟双倍星加急单
    var spawnedVip = false;
    if (!state.vipOrder && state.ordSum % 6 === 0) {
      var rand = typeof rngFn === 'function' ? rngFn : Math.random;
      var vips = getCatalog().VIP_CUSTOMERS;
      var vip = vips[Math.floor(rand() * vips.length)];
      var reqId = vip.reqPool[Math.floor(rand() * vip.reqPool.length)];
      var def = getCatalog().ITEMS[reqId];
      state.vipOrder = {
        customer: vip.name,
        req: reqId,
        star: Math.round((def ? def.starVal : 16) * 2.2),
        coin: 20,
        expiresAt: now + VIP_DURATION_MS
      };
      spawnedVip = true;
    }

    var newOrder = generateOrderForSlot(state, order.slot, rngFn);
    state.orders[idx] = newOrder;

    return {
      ok: true,
      star: order.star,
      energy: order.en,
      droppedMilkIdx: droppedMilkIdx,
      streakChest: streakChest,
      spawnedVip: spawnedVip,
      newOrder: newOrder
    };
  }

  function deliverVipOrder(state, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    tickTime(state, now);
    if (!state.vipOrder) return { ok: false, reason: 'no_vip' };
    var matched = findBoardIndicesForReq(state.board, [state.vipOrder.req]);
    if (!matched) return { ok: false, reason: 'missing_item' };
    state.board[matched[0]] = null;
    var star = state.vipOrder.star;
    var coin = state.vipOrder.coin || 20;
    state.star += star;
    state.starSum += star;
    state.coin = (state.coin || 0) + coin;
    state.ordSum += 1;
    state.vipOrder = null;
    return { ok: true, star: star, coin: coin };
  }

  function refreshSlot3Order(state, nowMs, rngFn) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    if (now < (state.slot3RefreshAt || 0)) {
      return { ok: false, reason: 'cooldown', waitSec: Math.ceil((state.slot3RefreshAt - now) / 1000) };
    }
    for (var i = 0; i < state.orders.length; i += 1) {
      if (state.orders[i].slot === 2) {
        state.orders[i] = generateOrderForSlot(state, 2, rngFn);
        state.slot3RefreshAt = now + 60000;
        return { ok: true, order: state.orders[i] };
      }
    }
    return { ok: false, reason: 'not_found' };
  }

  // 今日同题品鉴单交付（可逐道交付）
  function deliverDailyDish(state, dishIndex, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    tickTime(state, now);
    var menu = getCatalog().getDailySpecialMenu(state.daily.dateKey);
    if (state.daily.done || dishIndex < 0 || dishIndex >= menu.reqs.length) {
      return { ok: false, reason: 'invalid' };
    }
    if (state.daily.delivered[dishIndex]) return { ok: false, reason: 'already_done' };
    var needId = menu.reqs[dishIndex];
    var matched = findBoardIndicesForReq(state.board, [needId]);
    if (!matched) return { ok: false, reason: 'missing_item' };

    state.board[matched[0]] = null;
    state.daily.delivered[dishIndex] = true;

    var allDone = state.daily.delivered[0] && state.daily.delivered[1] && state.daily.delivered[2];
    if (allDone) {
      state.daily.done = true;
      state.star += menu.rewardStar;
      state.starSum += menu.rewardStar;
      state.en = Math.min(OVERFLOW_ENERGY, state.en + menu.rewardEnergy);
      state.daily.score = Math.max(100, Math.min(9999, 5000 - state.daily.steps * 20 + state.dex.length * 40));
    }

    return {
      ok: true,
      dishIndex: dishIndex,
      allDone: allDone,
      dailyScore: state.daily.score,
      rewardStar: allDone ? menu.rewardStar : 0,
      rewardEnergy: allDone ? menu.rewardEnergy : 0
    };
  }

  // 摸猫回体（+5 ⚡，并 +20% 呼噜治愈槽）
  function petCat(state, catId, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    tickTime(state, now);
    if (state.cats.unlocked.indexOf(catId) === -1) return { ok: false, reason: 'locked' };
    var cdUntil = state.cats.petCd[String(catId)] || 0;
    var energyGain = 0;
    var feverTriggered = false;
    if (now >= cdUntil) {
      energyGain = 5;
      state.en = Math.min(OVERFLOW_ENERGY, state.en + energyGain);
      state.cats.petCd[String(catId)] = now + CAT_PET_COOLDOWN_MS;
      feverTriggered = addFeverMeter(state, 20, now);
    }
    var catDef = getCatalog().CATS[catId - 1];
    var bark = catDef.barks[Math.floor(Math.random() * catDef.barks.length)];
    return {
      ok: true,
      catId: catId,
      energyGain: energyGain,
      cooldownRemainMs: Math.max(0, (state.cats.petCd[String(catId)] || 0) - now),
      feverTriggered: feverTriggered,
      bark: bark
    };
  }

  // 免费猫猫下午茶保底（energy < 10 且无奶瓶时可领 +20 ⚡）
  function canClaimCatTea(state, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    if (state.en >= 10) return false;
    if (now < (state.teaCd || 0)) return false;
    for (var i = 0; i < state.board.length; i += 1) {
      var c = state.board[i];
      if (c && c.lock === 0 && (c.id === 'E1' || c.id === 'E2' || c.id === 'E3')) return false;
    }
    for (var j = 0; j < state.fridge.length; j += 1) {
      if (state.fridge[j] === 'E1' || state.fridge[j] === 'E2' || state.fridge[j] === 'E3') return false;
    }
    return true;
  }

  function claimCatTea(state, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    tickTime(state, now);
    if (!canClaimCatTea(state, now)) return { ok: false, reason: 'unavailable' };
    state.en = Math.min(OVERFLOW_ENERGY, state.en + 20);
    state.teaCd = now + TEA_COOLDOWN_MS;
    return { ok: true, gained: 20 };
  }

  // 金币杂货篮买奶瓶（每日限 5 次：30/45/60/75/90 币）
  function getMilkPrice(state) {
    return 30 + (state.milkBuysToday || 0) * 15;
  }

  function buyMilkWithCoin(state, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    tickTime(state, now);
    if ((state.milkBuysToday || 0) >= 5) return { ok: false, reason: 'daily_limit' };
    var price = getMilkPrice(state);
    if (state.coin < price) return { ok: false, reason: 'no_coin', price: price };
    var empty = findNearestEmptyCell(state.board, idxOf(3, 2));
    if (empty === -1) return { ok: false, reason: 'board_full' };
    state.coin -= price;
    state.milkBuysToday = (state.milkBuysToday || 0) + 1;
    state.board[empty] = { id: 'E1', lock: 0 };
    return { ok: true, idx: empty, price: price };
  }

  // 店铺 5 区域 × 3 阶翻新
  function renovateArea(state, areaIdx, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    tickTime(state, now);
    var cat = getCatalog();
    var area = cat.AREAS[areaIdx];
    if (!area) return { ok: false, reason: 'invalid_area' };
    var curLv = state.areas[areaIdx] || 0;
    if (curLv >= 2) return { ok: false, reason: 'maxed' };

    var tier = curLv === 0 ? area.lv1 : area.lv2;
    if (state.star < tier.cost) return { ok: false, reason: 'no_star', need: tier.cost };

    state.star -= tier.cost;
    state.areas[areaIdx] = curLv + 1;

    var unlockedCat = null;
    if (tier.unlockCat && state.cats.unlocked.indexOf(tier.unlockCat) === -1) {
      state.cats.unlocked.push(tier.unlockCat);
      state.cats.petCd[String(tier.unlockCat)] = 0;
      unlockedCat = cat.CATS[tier.unlockCat - 1];
      // 自动加入拍照默认摆位
      state.photo.cats.push({
        id: unlockedCat.id,
        x: unlockedCat.homePos.x,
        y: unlockedCat.homePos.y,
        pose: unlockedCat.id % 4,
        scale: 1,
        flip: unlockedCat.id % 2
      });
    }

    // 联动增益：升级母体并立即回满充能 & 自动解封 1 个锁链宝箱
    if (areaIdx === 1 && state.areas[1] === 1) {
      state.gen.G1.lv = Math.max(state.gen.G1.lv, 2);
      state.gen.G1.chg = cat.GENERATORS.G1.levels[state.gen.G1.lv - 1].cap;
    }
    if (areaIdx === 2 && state.areas[2] === 1) {
      state.gen.G2.lv = Math.max(state.gen.G2.lv, 2);
      state.gen.G2.chg = cat.GENERATORS.G2.levels[state.gen.G2.lv - 1].cap;
    }
    if (areaIdx === 3 && state.areas[3] === 1) {
      state.gen.G1.lv = Math.max(state.gen.G1.lv, 3);
      state.gen.G1.chg = cat.GENERATORS.G1.levels[state.gen.G1.lv - 1].cap;
    }
    if (areaIdx === 4 && state.areas[4] === 1) {
      state.gen.G2.lv = Math.max(state.gen.G2.lv, 3);
      state.gen.G2.chg = cat.GENERATORS.G2.levels[state.gen.G2.lv - 1].cap;
    }

    var unlockedChestIdx = -1;
    if (curLv === 0) {
      for (var i = 0; i < state.board.length; i += 1) {
        if (state.board[i] && state.board[i].lock === 2) {
          state.board[i].lock = 0;
          state.webBrokenSum = (state.webBrokenSum || 0) + 1;
          recordDex(state, state.board[i].id);
          unlockedChestIdx = i;
          break;
        }
      }
    }

    // 全部 5 区域满级 Lv.2 -> 赠送纪念甜品 S1
    var grantedCommemorative = false;
    if (getTotalAreaProgress(state) >= 10) {
      grantedCommemorative = recordDex(state, 'S1');
    }

    return {
      ok: true,
      areaIdx: areaIdx,
      newLevel: state.areas[areaIdx],
      tier: tier,
      unlockedCat: unlockedCat,
      unlockedChestIdx: unlockedChestIdx,
      grantedCommemorative: grantedCommemorative
    };
  }

  // 定时体力补给：每日三餐（北京时间）+ 30 分钟循环补给盒
  function getMealStatus(state, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    tickTime(state, now);
    var cat = getCatalog();
    var hour = cat.getBeijingHour(now);
    return cat.MEAL_SLOTS.map(function (slot) {
      var claimed = (state.mealsClaimed || []).indexOf(slot.id) !== -1;
      var active = hour >= slot.startHour && hour < slot.endHour;
      return {
        id: slot.id,
        name: slot.name,
        desc: slot.desc,
        energy: slot.energy,
        claimed: claimed,
        active: active,
        canClaim: active && !claimed
      };
    });
  }

  function claimMealSupply(state, slotId, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    tickTime(state, now);
    var list = getMealStatus(state, now);
    var target = null;
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === slotId) { target = list[i]; break; }
    }
    if (!target || !target.canClaim) return { ok: false, reason: 'unavailable' };
    if (!state.mealsClaimed) state.mealsClaimed = [];
    state.mealsClaimed.push(slotId);
    state.en = Math.min(OVERFLOW_ENERGY, state.en + target.energy);
    var dropIdx = findNearestEmptyCell(state.board, idxOf(3, 2));
    if (dropIdx !== -1) state.board[dropIdx] = { id: 'E1', lock: 0 };
    return { ok: true, energy: target.energy, dropIdx: dropIdx };
  }

  function claimTimedSupply(state, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    tickTime(state, now);
    if (now < (state.supplyNextAt || 0)) {
      return { ok: false, reason: 'cooldown', remainMs: (state.supplyNextAt || 0) - now };
    }
    state.en = Math.min(OVERFLOW_ENERGY, state.en + 15);
    state.supplyNextAt = now + TIMED_SUPPLY_MS;
    return { ok: true, energy: 15 };
  }

  // 成就系统与店长头衔
  function getMetricValue(state, metric) {
    if (metric === 'mrgSum') return state.mrgSum || 0;
    if (metric === 'webBrokenSum') return state.webBrokenSum || 0;
    if (metric === 'ordSum') return state.ordSum || 0;
    if (metric === 'areaProg') return getTotalAreaProgress(state);
    if (metric === 'catCount') return (state.cats && state.cats.unlocked) ? state.cats.unlocked.length : 1;
    if (metric === 'feverSum') return state.feverSum || 0;
    if (metric === 'dexCount') return state.dex ? state.dex.length : 0;
    return 0;
  }

  function getAchievementsProgress(state) {
    var list = getCatalog().ACHIEVEMENTS;
    var claimedList = state.achClaimed || [];
    return list.map(function (a) {
      var cur = getMetricValue(state, a.metric);
      var claimed = claimedList.indexOf(a.id) !== -1;
      var ready = !claimed && cur >= a.target;
      return {
        id: a.id,
        title: a.title,
        desc: a.desc,
        current: Math.min(cur, a.target),
        target: a.target,
        star: a.star,
        energy: a.energy,
        coin: a.coin,
        claimed: claimed,
        ready: ready
      };
    });
  }

  function claimAchievement(state, achId) {
    var list = getAchievementsProgress(state);
    var target = null;
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === achId) { target = list[i]; break; }
    }
    if (!target || !target.ready) return { ok: false, reason: 'not_ready' };
    if (!state.achClaimed) state.achClaimed = [];
    state.achClaimed.push(achId);
    state.star += target.star;
    state.starSum += target.star;
    state.en = Math.min(OVERFLOW_ENERGY, state.en + target.energy);
    state.coin = (state.coin || 0) + target.coin;
    return { ok: true, star: target.star, energy: target.energy, coin: target.coin, shopTitle: getCurrentShopTitle(state) };
  }

  function getCurrentShopTitle(state) {
    var cnt = (state.achClaimed || []).length;
    var titles = getCatalog().SHOP_TITLES;
    var cur = titles[0].title;
    for (var i = 0; i < titles.length; i += 1) {
      if (cnt >= titles[i].minAch) cur = titles[i].title;
    }
    return cur;
  }

  // 图鉴首次发现领奖
  function claimDexReward(state, itemId) {
    if (!state.dex || state.dex.indexOf(itemId) === -1) return { ok: false, reason: 'locked' };
    if (!state.dexClaimed) state.dexClaimed = [];
    if (state.dexClaimed.indexOf(itemId) !== -1) return { ok: false, reason: 'claimed' };
    var rew = getCatalog().getDexDiscoveryReward(itemId);
    state.dexClaimed.push(itemId);
    state.star += rew.star;
    state.starSum += rew.star;
    state.en = Math.min(OVERFLOW_ENERGY, state.en + rew.energy);
    state.coin = (state.coin || 0) + rew.coin;
    return { ok: true, reward: rew };
  }

  function getRedDotSummary(state, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    var meals = getMealStatus(state, now);
    var supplyCount = (now >= (state.supplyNextAt || 0)) ? 1 : 0;
    for (var i = 0; i < meals.length; i += 1) {
      if (meals[i].canClaim) supplyCount += 1;
    }
    var achs = getAchievementsProgress(state);
    var achCount = 0;
    for (var j = 0; j < achs.length; j += 1) {
      if (achs[j].ready) achCount += 1;
    }
    var dexCount = 0;
    var claimedDex = state.dexClaimed || [];
    for (var k = 0; k < (state.dex || []).length; k += 1) {
      if (claimedDex.indexOf(state.dex[k]) === -1) dexCount += 1;
    }
    return { supply: supplyCount, ach: achCount, dex: dexCount };
  }

  // 查找当前棋盘上的一对可合并项（用于 5 秒无操作微提示）
  function findMergeHint(board) {
    var items = getCatalog().ITEMS;
    var firstById = {};
    for (var i = 0; i < board.length; i += 1) {
      var c = board[i];
      if (!c || c.lock > 0 || c.bubbleUntil) continue;
      var def = items[c.id];
      if (!def || !def.next) continue;
      if (typeof firstById[c.id] === 'number') {
        return [firstById[c.id], i];
      }
      firstById[c.id] = i;
    }
    return null;
  }

  // 紧凑序列化存档（约 1.5~2.5 KB）
  function serializeState(state) {
    var compactBoard = new Array(state.board.length);
    for (var i = 0; i < state.board.length; i += 1) {
      var c = state.board[i];
      if (!c) compactBoard[i] = 0;
      else if (c.lock > 0) compactBoard[i] = [c.id, c.lock];
      else compactBoard[i] = c.id;
    }
    return {
      v: SAVE_VERSION,
      ts: state.ts,
      en: state.en,
      enTs: state.enTs,
      teaCd: state.teaCd,
      star: state.star,
      starSum: state.starSum,
      coin: state.coin,
      mbt: state.milkBuysToday,
      mbd: state.milkBuyDay,
      recCnt: state.recCnt,
      mrgSum: state.mrgSum,
      ordSum: state.ordSum,
      shopName: state.shopName,
      firstDay: state.firstDay,
      dayCount: state.dayCount,
      fm: state.feverMeter,
      fu: state.feverUntil,
      gen: state.gen,
      board: compactBoard,
      fridge: state.fridge,
      orders: state.orders,
      nextOrderId: state.nextOrderId,
      daily: state.daily,
      areas: state.areas,
      cats: state.cats,
      dex: state.dex,
      dexCl: state.dexClaimed || [],
      achCl: state.achClaimed || [],
      wb: state.webBrokenSum || 0,
      fv: state.feverSum || 0,
      os: state.orderStreak || 0,
      md: state.mealsDay || '',
      mc: state.mealsClaimed || [],
      sn: state.supplyNextAt || 0,
      photo: state.photo,
      tut: state.tutorialDone ? 1 : 0,
      gs: state.guideSeen ? 1 : 0,
      muted: state.muted ? 1 : 0
    };
  }

  function deserializeState(raw, nowMs) {
    var base = createInitialState(nowMs);
    if (!raw || typeof raw !== 'object') return base;
    if (typeof raw.v === 'number' && raw.v > SAVE_VERSION) return base;

    var cat = getCatalog();
    base.ts = typeof raw.ts === 'number' ? raw.ts : base.ts;
    base.en = typeof raw.en === 'number' ? Math.max(0, Math.min(OVERFLOW_ENERGY, raw.en)) : base.en;
    base.enTs = typeof raw.enTs === 'number' ? raw.enTs : base.enTs;
    base.teaCd = typeof raw.teaCd === 'number' ? raw.teaCd : 0;
    base.star = typeof raw.star === 'number' ? Math.max(0, raw.star) : 0;
    base.starSum = typeof raw.starSum === 'number' ? Math.max(base.star, raw.starSum) : base.star;
    base.coin = typeof raw.coin === 'number' ? Math.max(0, raw.coin) : 20;
    base.milkBuysToday = typeof raw.mbt === 'number' ? raw.mbt : 0;
    base.milkBuyDay = typeof raw.mbd === 'string' ? raw.mbd : base.milkBuyDay;
    base.recCnt = typeof raw.recCnt === 'number' ? raw.recCnt : 0;
    base.mrgSum = typeof raw.mrgSum === 'number' ? raw.mrgSum : 0;
    base.ordSum = typeof raw.ordSum === 'number' ? raw.ordSum : 0;
    base.shopName = (typeof raw.shopName === 'string' && raw.shopName.trim()) ? raw.shopName.trim().slice(0, 12) : base.shopName;
    base.firstDay = typeof raw.firstDay === 'string' ? raw.firstDay : base.firstDay;
    base.dayCount = typeof raw.dayCount === 'number' ? Math.max(1, raw.dayCount) : 1;
    base.feverMeter = typeof raw.fm === 'number' ? Math.max(0, Math.min(99, raw.fm)) : 20;
    base.feverUntil = typeof raw.fu === 'number' ? raw.fu : 0;
    base.tutorialDone = !!raw.tut;
    base.guideSeen = !!raw.gs;
    base.muted = !!raw.muted;

    if (raw.gen && raw.gen.G1 && raw.gen.G2) {
      base.gen = raw.gen;
    }
    if (Array.isArray(raw.board) && raw.board.length === cat.BOARD_SIZE) {
      var restored = new Array(cat.BOARD_SIZE);
      for (var i = 0; i < cat.BOARD_SIZE; i += 1) {
        var entry = raw.board[i];
        if (!entry) restored[i] = null;
        else if (Array.isArray(entry) && cat.ITEMS[entry[0]]) restored[i] = { id: entry[0], lock: Number(entry[1]) || 0 };
        else if (typeof entry === 'string' && cat.ITEMS[entry]) restored[i] = { id: entry, lock: 0 };
        else restored[i] = null;
      }
      base.board = restored;
    }
    if (Array.isArray(raw.fridge)) {
      base.fridge = raw.fridge.filter(function (id) { return !!cat.ITEMS[id]; }).slice(0, 8);
    }
    if (Array.isArray(raw.orders) && raw.orders.length === 3) {
      base.orders = raw.orders;
    }
    if (typeof raw.nextOrderId === 'number') base.nextOrderId = raw.nextOrderId;
    if (raw.daily && typeof raw.daily === 'object') base.daily = raw.daily;
    if (Array.isArray(raw.areas) && raw.areas.length === 5) base.areas = raw.areas.slice();
    if (raw.cats && Array.isArray(raw.cats.unlocked)) base.cats = raw.cats;
    if (Array.isArray(raw.dex)) base.dex = raw.dex.filter(function (id) { return cat.DEX_IDS.indexOf(id) !== -1; });
    if (Array.isArray(raw.dexCl)) base.dexClaimed = raw.dexCl.slice();
    if (Array.isArray(raw.achCl)) base.achClaimed = raw.achCl.slice();
    if (typeof raw.wb === 'number') base.webBrokenSum = raw.wb;
    if (typeof raw.fv === 'number') base.feverSum = raw.fv;
    if (typeof raw.os === 'number') base.orderStreak = Math.max(0, Math.min(4, raw.os));
    if (typeof raw.md === 'string') base.mealsDay = raw.md;
    if (Array.isArray(raw.mc)) base.mealsClaimed = raw.mc.slice();
    if (typeof raw.sn === 'number') base.supplyNextAt = raw.sn;
    if (raw.photo && typeof raw.photo === 'object') base.photo = raw.photo;

    tickTime(base, nowMs);
    return base;
  }

  // 构建严格 < 1,600 Bytes 的评论区串门快照
  function buildVisitSnapshot(state) {
    var catsArr = (state.photo && state.photo.cats ? state.photo.cats : []).slice(0, 6).map(function (c) {
      return [c.id, Math.round(c.x * 1000), Math.round(c.y * 1000), c.pose || 0, Math.round((c.scale || 1) * 100), c.flip ? 1 : 0];
    });
    var dessArr = (state.photo && state.photo.desserts ? state.photo.desserts : []).slice(0, 8).map(function (d) {
      return [d.id, Math.round(d.x * 1000), Math.round(d.y * 1000)];
    });
    var stkArr = (state.photo && state.photo.stickers ? state.photo.stickers : []).slice(0, 6).map(function (k) {
      return [k.id, Math.round(k.x * 1000), Math.round(k.y * 1000), Math.round(k.rot || 0)];
    });
    return {
      v: 1,
      n: String(state.shopName || '猫猫甜品屋').slice(0, 12),
      d: state.dayCount || 1,
      f: (state.photo && state.photo.filter) || 0,
      a: state.areas.slice(0, 5),
      x: state.dex.length,
      s: state.starSum,
      ds: (state.daily && state.daily.done) ? state.daily.dateKey : '',
      c: catsArr,
      p: dessArr,
      k: stkArr
    };
  }

  function parseVisitSnapshot(snap) {
    if (!snap || typeof snap !== 'object' || snap.v !== 1 || !Array.isArray(snap.a)) return null;
    return {
      shopName: String(snap.n || '好友的猫猫甜品屋').slice(0, 12),
      dayCount: Math.max(1, Number(snap.d) || 1),
      filter: Math.max(0, Math.min(3, Number(snap.f) || 0)),
      areas: snap.a.slice(0, 5).map(function (v) { return Math.max(0, Math.min(2, Number(v) || 0)); }),
      dexCount: Math.max(0, Math.min(20, Number(snap.x) || 0)),
      starSum: Math.max(0, Number(snap.s) || 0),
      dailyStamp: typeof snap.ds === 'string' ? snap.ds : '',
      cats: Array.isArray(snap.c) ? snap.c.slice(0, 6).map(function (c) {
        return { id: c[0], x: (c[1] || 300) / 1000, y: (c[2] || 700) / 1000, pose: c[3] || 0, scale: (c[4] || 100) / 100, flip: !!c[5] };
      }) : [],
      desserts: Array.isArray(snap.p) ? snap.p.slice(0, 8).map(function (d) {
        return { id: d[0], x: (d[1] || 500) / 1000, y: (d[2] || 650) / 1000 };
      }) : [],
      stickers: Array.isArray(snap.k) ? snap.k.slice(0, 6).map(function (k) {
        return { id: k[0], x: (k[1] || 200) / 1000, y: (k[2] || 200) / 1000, rot: k[3] || 0 };
      }) : []
    };
  }

  global.CatBakeryEngine = {
    SAVE_VERSION: SAVE_VERSION,
    MAX_ENERGY: MAX_ENERGY,
    OVERFLOW_ENERGY: OVERFLOW_ENERGY,
    ENERGY_REGEN_MS: ENERGY_REGEN_MS,
    FEVER_DURATION_MS: FEVER_DURATION_MS,
    idxOf: idxOf,
    rcOf: rcOf,
    createInitialState: createInitialState,
    getFridgeCapacity: getFridgeCapacity,
    getTotalAreaProgress: getTotalAreaProgress,
    isFeverActive: isFeverActive,
    tickTime: tickTime,
    tapGenerator: tapGenerator,
    moveOrMerge: moveOrMerge,
    popBubbleWithCoin: popBubbleWithCoin,
    consumeItem: consumeItem,
    sellItem: sellItem,
    undoSell: undoSell,
    storeInFridge: storeInFridge,
    takeFromFridge: takeFromFridge,
    findBoardIndicesForReq: findBoardIndicesForReq,
    deliverOrder: deliverOrder,
    deliverVipOrder: deliverVipOrder,
    refreshSlot3Order: refreshSlot3Order,
    deliverDailyDish: deliverDailyDish,
    petCat: petCat,
    canClaimCatTea: canClaimCatTea,
    claimCatTea: claimCatTea,
    getMilkPrice: getMilkPrice,
    buyMilkWithCoin: buyMilkWithCoin,
    renovateArea: renovateArea,
    getMealStatus: getMealStatus,
    claimMealSupply: claimMealSupply,
    claimTimedSupply: claimTimedSupply,
    getAchievementsProgress: getAchievementsProgress,
    claimAchievement: claimAchievement,
    getCurrentShopTitle: getCurrentShopTitle,
    claimDexReward: claimDexReward,
    getRedDotSummary: getRedDotSummary,
    findMergeHint: findMergeHint,
    serializeState: serializeState,
    deserializeState: deserializeState,
    buildVisitSnapshot: buildVisitSnapshot,
    parseVisitSnapshot: parseVisitSnapshot
  };
}(window));
