(function (global) {
  'use strict';

  var SAVE_VERSION = 2;
  var BOARD_DIM = 4;
  var BOARD_SIZE = 16;

  var TAP_DEBOUNCE_MS = 65;
  var COMBO_WINDOW_MS = 1200;
  var FLOW_COMBO_STEP = 10;
  var FLOW_BASE_MS = 5000;
  var FLOW_LOTUS_MS = 6500;

  var BLESS_COST_BASE = 20;
  var BLESS_COST_NEBULA = 15;
  var BLESS_MAX_PER_RUN = 15;

  var CLEANSE_BUY_COST = 80;
  var CLEANSE_BUY_DAILY_MAX = 3;
  var CLEANSE_REFUND_CAP = 60;

  var SWAP_COST = 100;
  var SWAP_MAX_PER_RUN = 3;

  var UPGRADE_COST = 150;
  var UPGRADE_MAX_PER_RUN = 2;
  var UPGRADE_MAX_LV = 5;

  var UNDO_MAX_PER_RUN = 3;
  var MAKEUP_COST = 120;
  var MAKEUP_MONTHLY_MAX = 2;

  var DAILY_STEPS_INIT = 60;
  var DAILY_FIRST_REWARD_MERIT = 60;

  var RUSH_DURATION_MS = 60000;
  var RUSH_BONUS_PER_LV4_MS = 2000;
  var RUSH_BONUS_CAP_MS = 20000;
  var RUSH_TICKET_COST = 50;
  var RUSH_DAILY_MAX = 5;

  var GIFT_MAX_FAILS = 5;
  var GIFT_LOCK_MS = 30000;
  var CLOCK_ROLLBACK_TOLERANCE_MS = 3600000;
  var MAX_THEORETICAL_SCORES = {
    1: 50000,   // 今日功德上限
    2: 80000,   // 今日同题赛上限
    3: 500000,  // 2048 巅峰上限
    4: 3650     // 连签天数上限
  };

  function isClockRolledBack(state, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    var last = (state && typeof state.updatedAt === 'number') ? state.updatedAt : 0;
    return last > 0 && now < (last - CLOCK_ROLLBACK_TOLERANCE_MS);
  }

  function clampRankScore(board, score) {
    var cap = MAX_THEORETICAL_SCORES[board] || 999999;
    var n = Math.round(Number(score) || 0);
    if (n <= 0) return 0;
    return Math.min(cap, n);
  }

  function cat() {
    return global.CyberMuyuCatalog;
  }

  function cloneCell(c) {
    if (!c) return null;
    if (c.type === 'tile') return { type: 'tile', lv: c.lv, lucky: !!c.lucky };
    return { type: c.type };
  }

  function cloneGrid(grid) {
    var out = new Array(BOARD_SIZE);
    for (var i = 0; i < BOARD_SIZE; i += 1) out[i] = cloneCell(grid[i]);
    return out;
  }

  function createEmptyGrid() {
    var g = new Array(BOARD_SIZE);
    for (var i = 0; i < BOARD_SIZE; i += 1) g[i] = null;
    return g;
  }

  function makeRng(seedState) {
    return cat().mulberry32(seedState >>> 0);
  }

  function getBoardMaxLv(grid) {
    var m = 0;
    for (var i = 0; i < BOARD_SIZE; i += 1) {
      if (grid[i] && grid[i].type === 'tile' && grid[i].lv > m) m = grid[i].lv;
    }
    return m;
  }

  function countEmpty(grid) {
    var n = 0;
    for (var i = 0; i < BOARD_SIZE; i += 1) {
      if (!grid[i]) n += 1;
    }
    return n;
  }

  function countType(grid, type) {
    var n = 0;
    for (var i = 0; i < BOARD_SIZE; i += 1) {
      if (grid[i] && grid[i].type === type) n += 1;
    }
    return n;
  }

  function countMaxLvTiles(grid, maxLv) {
    var n = 0;
    for (var i = 0; i < BOARD_SIZE; i += 1) {
      if (grid[i] && grid[i].type === 'tile' && grid[i].lv === maxLv) n += 1;
    }
    return n;
  }

  function getEmptyIndices(grid) {
    var arr = [];
    for (var i = 0; i < BOARD_SIZE; i += 1) {
      if (!grid[i]) arr.push(i);
    }
    return arr;
  }

  function pickRegularSpawnLv(maxLv, rng, isLuckyCat) {
    var r = rng.next();
    var p2, p3;
    if (maxLv <= 4) {
      p2 = isLuckyCat ? 0.18 : 0.12;
      p3 = 0;
    } else if (maxLv <= 7) {
      p2 = isLuckyCat ? 0.26 : 0.20;
      p3 = 0.05;
    } else {
      p2 = isLuckyCat ? 0.31 : 0.25;
      p3 = 0.10;
    }
    if (r < p3) return 3;
    if (r < p3 + p2) return 2;
    return 1;
  }

  function spawnTileInGrid(grid, rng, lv, lucky) {
    var empties = getEmptyIndices(grid);
    if (empties.length === 0) return -1;
    var pick = empties[Math.floor(rng.next() * empties.length)];
    grid[pick] = { type: 'tile', lv: lv, lucky: !!lucky };
    return pick;
  }

  // 生成初始自由盘（默认两枚相邻 Lv1 方便首屏一滑即合）
  function createClassicBoard(seed) {
    var rng = makeRng(seed || 20261129);
    var grid = createEmptyGrid();
    grid[5] = { type: 'tile', lv: 1, lucky: false };
    grid[6] = { type: 'tile', lv: 1, lucky: false };
    return {
      grid: grid,
      score: 0,
      maxLv: 1,
      blessUsed: 0,
      swapUsed: 0,
      upgradeUsed: 0,
      undoLeft: UNDO_MAX_PER_RUN,
      undoSnap: null,
      luckyCounter: 0,
      cloudCounter: 0,
      rngState: rng.getState()
    };
  }

  // 生成每日全服同题福运赛棋盘（确定性种子 + 2 格固定中圈水逆石块 + 2 枚 Lv1）
  function createDailyBoard(dateKey) {
    var seed = cat().hashFNV1a('CMUYU_DAILY_V3_' + String(dateKey || '2026-11-29'));
    var rng = makeRng(seed);
    var grid = createEmptyGrid();
    // 中圈候选位（避开 4 个角落，保证不锁死）
    var innerPool = [5, 6, 9, 10, 1, 2, 4, 7, 8, 11, 13, 14];
    var r1Idx = Math.floor(rng.next() * 4); // 必有 1 枚在核心 2x2
    var rock1 = innerPool[r1Idx];
    grid[rock1] = { type: 'rock' };
    var rock2 = -1;
    for (var tries = 0; tries < 20; tries += 1) {
      var cand = innerPool[Math.floor(rng.next() * innerPool.length)];
      if (!grid[cand]) {
        rock2 = cand;
        grid[rock2] = { type: 'rock' };
        break;
      }
    }
    spawnTileInGrid(grid, rng, 1, false);
    spawnTileInGrid(grid, rng, 1, false);
    return {
      date: dateKey,
      grid: grid,
      mergeScore: 0,
      score: 0,
      maxLv: 1,
      stepsLeft: DAILY_STEPS_INIT,
      clearedRocks: 0,
      kits: { cleanse: 1, swap: 1, steps5: 1 },
      done: false,
      rewardedToday: false,
      bestTodayScore: 0,
      rngState: rng.getState()
    };
  }

  function createRushBoard(seed) {
    var rng = makeRng(seed || 99991);
    var grid = createEmptyGrid();
    spawnTileInGrid(grid, rng, 1, false);
    spawnTileInGrid(grid, rng, 1, false);
    return {
      active: false,
      grid: grid,
      score: 0,
      maxLv: 1,
      timeLeftMs: RUSH_DURATION_MS,
      bonusAddedMs: 0,
      merges: 0,
      autoCrits: 0,
      rngState: rng.getState()
    };
  }

  function createInitialState(nowMs, userSalt) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    var today = cat().getBeijingDateKey(now);
    var month = cat().getBeijingMonthKey(now);
    var salt = userSalt || ((cat().hashFNV1a('SALT_' + now) & 0xFFFF).toString(16).padStart(4, '0'));
    var baseSeed = cat().hashFNV1a('INIT_' + today + '_' + salt);

    var state = {
      schemaVersion: SAVE_VERSION,
      updatedAt: now,
      userSalt: salt,
      totalMerit: 20, // 新手初始结缘功德
      meritEarned: 20,
      meritSpent: 0,
      todayDate: today,
      todayMerit: 0,
      todayMaxLv: 1,
      totalTaps: 0,
      flowCount: 0,
      tapCombo: 0,
      lastTapAt: 0,
      flowUntil: 0,
      bestClassicScore: 0,
      bestDailyScore: 0,
      bestRushScore: 0,
      maxUnlockedLv: 1,
      unlockedLvs: [1],
      newLvs: [],
      claimedMilestones: [],
      unlockedSkins: ['rosewood'],
      activeSkin: 'rosewood',
      unlockedMallets: [],
      activeMallet: 'default',
      shrine: [0, 0, 0, 0, 0],
      checkin: {
        round: 1,
        streakDays: 0,
        maxStreakDays: 0,
        lastCheckinDate: '',
        checkedInToday: false,
        cycleDay: 0,       // 已领到的 1..7 天序号
        cycleClaimedToday: false,
        lastDoubleDate: '',
        lastClaimMerit: 0,
        repairedInRound: false,
        makeupMonth: month,
        makeupLeft: MAKEUP_MONTHLY_MAX,
        makeupCard: 0,
        mealsDay: today,
        mealsClaimed: []
      },
      props: {
        cleanseFreeDate: today,
        cleanseFreeLeft: 2,
        cleanseBoughtToday: 0,
        cleanseTickets: 0,
        blessTickets: 0,
        swapTickets: 0,
        upgradeTickets: 0,
        flowGuarantee: 0
      },
      stats: {
        cleanseCount: 0,
        cloudCleared: 0,
        propUsed: 0,
        dailyPlayed: 0,
        dailyStreak: 0,
        lastDailyDate: '',
        dailySealedDate: ''
      },
      achClaimed: [],
      redeemedGifts: [],
      hasFanBadge: false,
      followGuideMuted: false,
      giftFailCount: 0,
      giftLockUntil: 0,
      claimedSolarTerms: [],
      rushDay: today,
      rushPlaysToday: 0,
      claimedSnapDate: '',
      fortunes: [],
      classic: createClassicBoard(baseSeed),
      daily: createDailyBoard(today),
      rush: createRushBoard(baseSeed ^ 0xA5A5),
      settings: { sfx: true, haptic: true, gyro: true, dpad: false },
      shareDaily: { date: today, count: 0 }
    };

    checkSolarTermBonus(state, today);
    return state;
  }

  // 跨自然日同步刷新 (防时钟回拨：仅当 today > state.todayDate 时推进日切)
  function syncDayRollover(state, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    var today = cat().getBeijingDateKey(now);
    var month = cat().getBeijingMonthKey(now);
    state.updatedAt = Math.max(state.updatedAt || 0, now);

    if (today > state.todayDate) {
      state.todayDate = today;
      state.todayMerit = 0;
      state.todayMaxLv = Math.max(1, getBoardMaxLv(state.classic.grid));
      state.checkin.checkedInToday = false;
      state.checkin.cycleClaimedToday = false;
      state.checkin.mealsDay = today;
      state.checkin.mealsClaimed = [];

      // 若昨日未打卡且不是昨天，streak 保留等待补签，但若隔了 >= 2 天则归零
      var prevDay = cat().getPrevDateKey(today);
      if (state.checkin.lastCheckinDate && state.checkin.lastCheckinDate < prevDay) {
        var prev2 = cat().getPrevDateKey(prevDay);
        if (state.checkin.lastCheckinDate < prev2) {
          state.checkin.streakDays = 0;
        }
      }

      state.props.cleanseFreeDate = today;
      state.props.cleanseFreeLeft = getDailyFreeCleanseMax(state);
      state.props.cleanseBoughtToday = 0;

      state.rushDay = today;
      state.rushPlaysToday = 0;
      state.shareDaily = { date: today, count: 0 };

      // 切换新一天的同题福运赛
      state.daily = createDailyBoard(today);
    }

    if (month > state.checkin.makeupMonth) {
      state.checkin.makeupMonth = month;
      state.checkin.makeupLeft = MAKEUP_MONTHLY_MAX;
    }

    checkSolarTermBonus(state, state.todayDate);
    return state;
  }

  function checkSolarTermBonus(state, dateKey) {
    var term = cat().getSolarTerm(dateKey);
    if (!term) return null;
    var tag = dateKey.slice(0, 4) + '-' + term;
    if (state.claimedSolarTerms.indexOf(tag) === -1) {
      state.claimedSolarTerms.push(tag);
      unlockSkinInternal(state, 'jade');
      return { term: term, unlockedJade: true };
    }
    return null;
  }

  function getDailyFreeCleanseMax(state) {
    return state.activeSkin === 'jade' ? 3 : 2;
  }

  function getAutoZenMaxMinutes(state) {
    var lv = state.shrine[0] || 0;
    if (lv >= 3) return 30;
    if (lv === 2) return 25;
    if (lv === 1) return 20;
    return 15;
  }

  function getShrineSum(state) {
    var s = 0;
    for (var i = 0; i < state.shrine.length; i += 1) s += (state.shrine[i] || 0);
    return s;
  }

  function addMerit(state, amount, countToday) {
    var n = Math.max(0, Math.round(amount || 0));
    if (n <= 0) return 0;
    state.totalMerit += n;
    state.meritEarned += n;
    if (countToday !== false) {
      state.todayMerit += n;
    }
    return n;
  }

  function spendMerit(state, amount) {
    var n = Math.max(0, Math.round(amount || 0));
    if (state.totalMerit < n) return false;
    state.totalMerit -= n;
    state.meritSpent += n;
    return true;
  }

  function unlockSkinInternal(state, skinId) {
    if (state.unlockedSkins.indexOf(skinId) === -1) {
      state.unlockedSkins.push(skinId);
      return true;
    }
    return false;
  }

  function recordUnlockedLv(state, lv) {
    var newlyUnlocked = false;
    var bonusMerit = 0;
    var unlockedSkin = null;
    if (lv > state.maxUnlockedLv) state.maxUnlockedLv = lv;
    if (lv > state.todayMaxLv) state.todayMaxLv = lv;
    if (state.unlockedLvs.indexOf(lv) === -1) {
      state.unlockedLvs.push(lv);
      state.unlockedLvs.sort(function (a, b) { return a - b; });
      if (state.newLvs.indexOf(lv) === -1) state.newLvs.push(lv);
      newlyUnlocked = true;
      var tile = cat().getTileByLv(lv);
      bonusMerit = tile.firstMerit || 0;
      addMerit(state, bonusMerit, true);
      if (lv === 4 && unlockSkinInternal(state, 'cyber')) unlockedSkin = 'cyber';
      if (lv === 6 && unlockSkinInternal(state, 'lucky_cat')) unlockedSkin = 'lucky_cat';
      if (lv === 9 && unlockSkinInternal(state, 'jade')) unlockedSkin = 'jade';
    }
    return { newlyUnlocked: newlyUnlocked, bonusMerit: bonusMerit, unlockedSkin: unlockedSkin };
  }

  // 统一每日打卡推进（7日签到 或 首次摇签 任一触发，绝不双计）
  function markDailyCheckinInternal(state) {
    if (state.checkin.checkedInToday) return { firstToday: false, streakDays: state.checkin.streakDays };
    var today = state.todayDate;
    var prev = cat().getPrevDateKey(today);
    if (state.checkin.lastCheckinDate === prev) {
      state.checkin.streakDays += 1;
    } else if (state.checkin.lastCheckinDate === today) {
      // 同日防御
    } else {
      state.checkin.streakDays = 1;
    }
    state.checkin.lastCheckinDate = today;
    state.checkin.checkedInToday = true;
    if (state.checkin.streakDays > state.checkin.maxStreakDays) {
      state.checkin.maxStreakDays = state.checkin.streakDays;
    }
    var unlockedSkin = null;
    if (state.checkin.streakDays >= 2 && unlockSkinInternal(state, 'lucky_cat')) {
      unlockedSkin = 'lucky_cat';
    }
    if (state.checkin.streakDays >= 7 && unlockSkinInternal(state, 'jade')) {
      unlockedSkin = 'jade';
    }
    return { firstToday: true, streakDays: state.checkin.streakDays, unlockedSkin: unlockedSkin };
  }

  // =========================================================
  // 1. 电子木鱼敲击与心流系统
  // =========================================================
  function tapMuyu(state, nowMs, isAuto, randFn) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    syncDayRollover(state, now);

    if (!isAuto && (now - state.lastTapAt) < TAP_DEBOUNCE_MS) {
      return { ok: false, reason: 'debounce' };
    }
    var rnd = typeof randFn === 'function' ? randFn : Math.random;

    var enteredFlow = false;
    var isCrit = false;
    var gained = 1;

    if (!isAuto) {
      if (state.lastTapAt > 0 && (now - state.lastTapAt) <= COMBO_WINDOW_MS) {
        state.tapCombo += 1;
      } else {
        state.tapCombo = 1;
      }
      state.lastTapAt = now;

      if (state.tapCombo % FLOW_COMBO_STEP === 0) {
        var dur = state.activeSkin === 'golden_lotus' ? FLOW_LOTUS_MS : FLOW_BASE_MS;
        var wasInFlow = now < state.flowUntil;
        state.flowUntil = now + dur;
        if (!wasInFlow) {
          state.flowCount += 1;
          enteredFlow = true;
        }
      }

      if (now < state.flowUntil) {
        var critRate = state.activeSkin === 'cyber' ? 0.25 : 0.20;
        if (state.props.flowGuarantee > 0) {
          state.props.flowGuarantee -= 1;
          isCrit = true;
        } else if (rnd() < critRate) {
          isCrit = true;
        }
        if (isCrit) gained = 2;
      }
    }

    state.totalTaps += 1;
    addMerit(state, gained, true);

    var unlockedSkin = null;
    if (state.totalTaps >= 108 && unlockSkinInternal(state, 'cyber')) {
      unlockedSkin = 'cyber';
    }

    // 选飘字
    var floatText;
    var texts = cat().FLOAT_TEXTS;
    if (isCrit) {
      floatText = texts.crit[Math.floor(rnd() * texts.crit.length)];
    } else if (rnd() < 0.22) {
      floatText = texts.work[Math.floor(rnd() * texts.work.length)];
    } else {
      floatText = texts.daily[Math.floor(rnd() * texts.daily.length)];
    }

    return {
      ok: true,
      gained: gained,
      isCrit: isCrit,
      enteredFlow: enteredFlow,
      inFlow: now < state.flowUntil,
      combo: state.tapCombo,
      floatText: floatText,
      unlockedSkin: unlockedSkin
    };
  }

  // =========================================================
  // 2. 通用 4x4 滑动核心引擎（支持锚定障碍 + 单次单合 + 奇遇判定）
  // =========================================================
  function getLineIndices(dir, lineIdx) {
    var idxs = [];
    for (var i = 0; i < BOARD_DIM; i += 1) {
      if (dir === 'left') idxs.push(lineIdx * 4 + i);
      else if (dir === 'right') idxs.push(lineIdx * 4 + (3 - i));
      else if (dir === 'up') idxs.push(i * 4 + lineIdx);
      else idxs.push((3 - i) * 4 + lineIdx);
    }
    return idxs;
  }

  function simulateSlide(grid, dir) {
    var nextGrid = cloneGrid(grid);
    var moved = false;
    var merges = []; // { idx, lv, luckyMerged }
    var scoreGain = 0;

    for (var line = 0; line < BOARD_DIM; line += 1) {
      var idxs = getLineIndices(dir, line);
      // 按锚定障碍 (cloud / rock) 分段处理
      var segStart = 0;
      while (segStart < BOARD_DIM) {
        var cell0 = nextGrid[idxs[segStart]];
        if (cell0 && cell0.type !== 'tile') {
          segStart += 1;
          continue;
        }
        var segEnd = segStart;
        while (segEnd < BOARD_DIM) {
          var c = nextGrid[idxs[segEnd]];
          if (c && c.type !== 'tile') break;
          segEnd += 1;
        }
        // 提取段内非空 tile
        var tiles = [];
        for (var k = segStart; k < segEnd; k += 1) {
          if (nextGrid[idxs[k]]) tiles.push(nextGrid[idxs[k]]);
        }
        // 标准 2048 单次单合
        var out = [];
        var t = 0;
        while (t < tiles.length) {
          if (t + 1 < tiles.length && tiles[t].lv === tiles[t + 1].lv && tiles[t].lv < 12) {
            var newLv = tiles[t].lv + 1;
            var luckyHit = !!(tiles[t].lucky || tiles[t + 1].lucky);
            out.push({ type: 'tile', lv: newLv, lucky: false, _merged: true, _luckyHit: luckyHit });
            t += 2;
          } else {
            out.push({ type: 'tile', lv: tiles[t].lv, lucky: !!tiles[t].lucky, _merged: false, _luckyHit: false });
            t += 1;
          }
        }
        // 写回段内
        for (var p = segStart; p < segEnd; p += 1) {
          var rel = p - segStart;
          var oldCell = grid[idxs[p]];
          var newEntry = rel < out.length ? out[rel] : null;
          if (newEntry) {
            nextGrid[idxs[p]] = { type: 'tile', lv: newEntry.lv, lucky: newEntry.lucky };
            if (newEntry._merged) {
              moved = true;
              scoreGain += cat().getTileByLv(newEntry.lv).score;
              merges.push({ idx: idxs[p], lv: newEntry.lv, luckyMerged: newEntry._luckyHit });
            } else if (!oldCell || oldCell.type !== 'tile' || oldCell.lv !== newEntry.lv || !!oldCell.lucky !== !!newEntry.lucky) {
              moved = true;
            }
          } else {
            nextGrid[idxs[p]] = null;
            if (oldCell) moved = true;
          }
        }
        segStart = segEnd;
      }
    }

    // 检查四向相邻障碍驱散 (cloud / rock)
    var clearedObstacles = [];
    var clearedMap = {};
    for (var m = 0; m < merges.length; m += 1) {
      var idx = merges[m].idx;
      var r = Math.floor(idx / 4);
      var cIdx = idx % 4;
      var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      for (var d = 0; d < dirs.length; d += 1) {
        var nr = r + dirs[d][0];
        var nc = cIdx + dirs[d][1];
        if (nr < 0 || nr >= 4 || nc < 0 || nc >= 4) continue;
        var nIdx = nr * 4 + nc;
        var nb = nextGrid[nIdx];
        if (nb && (nb.type === 'cloud' || nb.type === 'rock') && !clearedMap[nIdx]) {
          clearedMap[nIdx] = true;
          clearedObstacles.push({ idx: nIdx, type: nb.type });
          nextGrid[nIdx] = null;
        }
      }
    }

    return {
      moved: moved,
      grid: nextGrid,
      merges: merges,
      scoreGain: scoreGain,
      clearedObstacles: clearedObstacles
    };
  }

  function hasAnyValidMove(grid) {
    var dirs = ['left', 'right', 'up', 'down'];
    for (var i = 0; i < dirs.length; i += 1) {
      if (simulateSlide(grid, dirs[i]).moved) return true;
    }
    return false;
  }

  // =========================================================
  // 3. 模式一：禅意自由盘 (Classic)
  // =========================================================
  function captureClassicSnapshot(state) {
    var b = state.classic;
    return {
      grid: cloneGrid(b.grid),
      score: b.score,
      maxLv: b.maxLv,
      blessUsed: b.blessUsed,
      swapUsed: b.swapUsed,
      upgradeUsed: b.upgradeUsed,
      luckyCounter: b.luckyCounter,
      cloudCounter: b.cloudCounter,
      rngState: b.rngState,
      totalMerit: state.totalMerit,
      todayMerit: state.todayMerit,
      meritEarned: state.meritEarned,
      meritSpent: state.meritSpent,
      cleanseFreeLeft: state.props.cleanseFreeLeft,
      cleanseBoughtToday: state.props.cleanseBoughtToday,
      cleanseTickets: state.props.cleanseTickets,
      blessTickets: state.props.blessTickets,
      swapTickets: state.props.swapTickets,
      upgradeTickets: state.props.upgradeTickets
    };
  }

  function slideClassic(state, dir, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    syncDayRollover(state, now);

    var sim = simulateSlide(state.classic.grid, dir);
    if (!sim.moved) {
      return { ok: false, reason: 'no_move' };
    }

    var snap = captureClassicSnapshot(state);
    var b = state.classic;
    var rng = makeRng(b.rngState);

    b.grid = sim.grid;
    b.score = Math.min(999999, b.score + sim.scoreGain);
    b.undoSnap = snap;

    var luckyBonusMerit = 0;
    var luckyJumped = false;
    var toadLv = state.shrine[1] || 0;
    var toadMult = toadLv >= 3 ? 1.35 : (toadLv === 2 ? 1.20 : (toadLv === 1 ? 1.10 : 1.0));

    var firstUnlocks = [];
    for (var i = 0; i < sim.merges.length; i += 1) {
      var mg = sim.merges[i];
      var finalLv = mg.lv;
      if (mg.luckyMerged) {
        var rawBonus = 18 + Math.floor(rng.next() * 18); // 18..35
        var bon = Math.round(rawBonus * toadMult);
        luckyBonusMerit += bon;
        addMerit(state, bon, true);
        if (finalLv < 6 && rng.next() < 0.25) {
          finalLv += 1;
          b.grid[mg.idx].lv = finalLv;
          luckyJumped = true;
        }
      }
      var rec = recordUnlockedLv(state, finalLv);
      if (rec.newlyUnlocked) firstUnlocks.push(Object.assign({ lv: finalLv }, rec));
    }

    // 处理驱散水逆乌云
    var cloudsCleared = 0;
    for (var o = 0; o < sim.clearedObstacles.length; o += 1) {
      if (sim.clearedObstacles[o].type === 'cloud') {
        cloudsCleared += 1;
        state.stats.cloudCleared += 1;
        addMerit(state, 25, true);
        var fDur = state.activeSkin === 'golden_lotus' ? FLOW_LOTUS_MS : FLOW_BASE_MS;
        var wasFlow = now < state.flowUntil;
        state.flowUntil = Math.max(state.flowUntil, now) + fDur;
        if (!wasFlow) state.flowCount += 1;
      }
    }

    // 更新奇遇计数 & 常规 0 功德免费生成 1 枚词条
    b.luckyCounter += sim.merges.length;
    var spawnLucky = false;
    if (b.luckyCounter >= 12) {
      b.luckyCounter -= 12;
      spawnLucky = true;
    }

    b.maxLv = getBoardMaxLv(b.grid);
    var spawnLv = pickRegularSpawnLv(b.maxLv, rng, state.activeSkin === 'lucky_cat');
    var spawnedIdx = spawnTileInGrid(b.grid, rng, spawnLv, spawnLucky);

    // 每 25 步在 Lv6+ 且无乌云且空格 >= 4 时落下 1 朵水逆乌云
    b.cloudCounter += 1;
    var spawnedCloudIdx = -1;
    if (b.maxLv >= 6 && b.cloudCounter >= 25 && countType(b.grid, 'cloud') === 0 && countEmpty(b.grid) >= 4) {
      b.cloudCounter = 0;
      var empties = getEmptyIndices(b.grid);
      spawnedCloudIdx = empties[Math.floor(rng.next() * empties.length)];
      b.grid[spawnedCloudIdx] = { type: 'cloud' };
    }

    b.rngState = rng.getState();
    b.maxLv = getBoardMaxLv(b.grid);
    if (b.maxLv > state.todayMaxLv) state.todayMaxLv = b.maxLv;
    if (b.score > state.bestClassicScore) state.bestClassicScore = b.score;

    var gameOver = !hasAnyValidMove(b.grid);
    return {
      ok: true,
      scoreGain: sim.scoreGain,
      merges: sim.merges,
      luckyBonusMerit: luckyBonusMerit,
      luckyJumped: luckyJumped,
      cloudsCleared: cloudsCleared,
      spawnedIdx: spawnedIdx,
      spawnedLv: spawnLv,
      spawnLucky: spawnLucky,
      spawnedCloudIdx: spawnedCloudIdx,
      firstUnlocks: firstUnlocks,
      gameOver: gameOver
    };
  }

  // ✨ 赐福召唤（自由盘自愿加速器，每局限 15 次）
  function blessSummon(state, nowMs) {
    syncDayRollover(state, nowMs);
    var b = state.classic;
    if (b.blessUsed >= BLESS_MAX_PER_RUN) return { ok: false, reason: 'run_limit' };
    if (countEmpty(b.grid) <= 0) return { ok: false, reason: 'full' };

    var snap = captureClassicSnapshot(state);
    var rng = makeRng(b.rngState);
    var usedTicket = false;
    var freeByBrush = false;
    var cost = state.activeSkin === 'star_nebula' ? BLESS_COST_NEBULA : BLESS_COST_BASE;

    if (state.props.blessTickets > 0) {
      state.props.blessTickets -= 1;
      usedTicket = true;
      cost = 0;
    } else {
      var brushLv = state.shrine[3] || 0;
      var freeChance = brushLv >= 3 ? 0.15 : (brushLv === 2 ? 0.10 : (brushLv === 1 ? 0.05 : 0));
      if (freeChance > 0 && rng.next() < freeChance) {
        freeByBrush = true;
        cost = 0;
      } else if (!spendMerit(state, cost)) {
        return { ok: false, reason: 'no_merit', cost: cost };
      }
    }

    var maxLv = getBoardMaxLv(b.grid);
    var targetLv = maxLv >= 8 ? 4 : (maxLv >= 5 ? 3 : 2);
    var idx = spawnTileInGrid(b.grid, rng, targetLv, true);
    b.blessUsed += 1;
    b.rngState = rng.getState();
    b.undoSnap = snap;
    recordUnlockedLv(state, targetLv);

    return {
      ok: true,
      idx: idx,
      lv: targetLv,
      cost: cost,
      usedTicket: usedTicket,
      freeByBrush: freeByBrush,
      remain: BLESS_MAX_PER_RUN - b.blessUsed
    };
  }

  // 🧹 消业障（清 1 格，严格返还 <= 60 < 80 兑价，保护唯一最高阶，不可清乌云）
  function useCleanseClassic(state, cellIdx, nowMs) {
    syncDayRollover(state, nowMs);
    var b = state.classic;
    var cell = b.grid[cellIdx];
    if (!cell) return { ok: false, reason: 'empty' };
    if (cell.type !== 'tile') return { ok: false, reason: 'obstacle_blocked' };

    var maxLv = getBoardMaxLv(b.grid);
    if (cell.lv === maxLv && countMaxLvTiles(b.grid, maxLv) <= 1) {
      return { ok: false, reason: 'protect_max' };
    }

    var snap = captureClassicSnapshot(state);
    var payMode = 'free';
    var cost = 0;
    if (state.props.cleanseFreeLeft > 0) {
      state.props.cleanseFreeLeft -= 1;
    } else if (state.props.cleanseTickets > 0) {
      state.props.cleanseTickets -= 1;
      payMode = 'ticket';
    } else {
      if (state.props.cleanseBoughtToday >= CLEANSE_BUY_DAILY_MAX) {
        return { ok: false, reason: 'daily_buy_limit' };
      }
      if (!spendMerit(state, CLEANSE_BUY_COST)) {
        return { ok: false, reason: 'no_merit', cost: CLEANSE_BUY_COST };
      }
      state.props.cleanseBoughtToday += 1;
      payMode = 'merit';
      cost = CLEANSE_BUY_COST;
    }

    var refund = Math.min(CLEANSE_REFUND_CAP, Math.pow(2, cell.lv) * 2);
    b.grid[cellIdx] = null;
    b.maxLv = getBoardMaxLv(b.grid);
    b.undoSnap = snap;
    addMerit(state, refund, false);
    state.stats.cleanseCount += 1;

    return { ok: true, payMode: payMode, cost: cost, refund: refund };
  }

  // 🔀 移形换影（交换四向相邻两枚词条）
  function useSwapClassic(state, idxA, idxB, nowMs) {
    syncDayRollover(state, nowMs);
    var b = state.classic;
    if (b.swapUsed >= SWAP_MAX_PER_RUN) return { ok: false, reason: 'run_limit' };
    var rA = Math.floor(idxA / 4);
    var cA = idxA % 4;
    var rB = Math.floor(idxB / 4);
    var cB = idxB % 4;
    if (Math.abs(rA - rB) + Math.abs(cA - cB) !== 1) return { ok: false, reason: 'not_adjacent' };

    var cellA = b.grid[idxA];
    var cellB = b.grid[idxB];
    if (!cellA || !cellB || cellA.type !== 'tile' || cellB.type !== 'tile') {
      return { ok: false, reason: 'invalid_target' };
    }

    var snap = captureClassicSnapshot(state);
    var cost = 0;
    if (state.props.swapTickets > 0) {
      state.props.swapTickets -= 1;
    } else {
      if (!spendMerit(state, SWAP_COST)) return { ok: false, reason: 'no_merit', cost: SWAP_COST };
      cost = SWAP_COST;
    }

    b.grid[idxA] = cellB;
    b.grid[idxB] = cellA;
    b.swapUsed += 1;
    b.undoSnap = snap;
    state.stats.propUsed += 1;

    return { ok: true, cost: cost, remain: SWAP_MAX_PER_RUN - b.swapUsed };
  }

  // ⬆️ 点石成金（限 Lv1~Lv5 升 1 级，严禁 Lv6+）
  function useUpgradeClassic(state, cellIdx, nowMs) {
    syncDayRollover(state, nowMs);
    var b = state.classic;
    if (b.upgradeUsed >= UPGRADE_MAX_PER_RUN) return { ok: false, reason: 'run_limit' };
    var cell = b.grid[cellIdx];
    if (!cell || cell.type !== 'tile') return { ok: false, reason: 'invalid_target' };
    if (cell.lv > UPGRADE_MAX_LV) return { ok: false, reason: 'lv_too_high' };

    var snap = captureClassicSnapshot(state);
    var cost = 0;
    if (state.props.upgradeTickets > 0) {
      state.props.upgradeTickets -= 1;
    } else {
      if (!spendMerit(state, UPGRADE_COST)) return { ok: false, reason: 'no_merit', cost: UPGRADE_COST };
      cost = UPGRADE_COST;
    }

    cell.lv += 1;
    b.upgradeUsed += 1;
    b.maxLv = getBoardMaxLv(b.grid);
    b.undoSnap = snap;
    state.stats.propUsed += 1;
    recordUnlockedLv(state, cell.lv);

    return { ok: true, newLv: cell.lv, cost: cost, remain: UPGRADE_MAX_PER_RUN - b.upgradeUsed };
  }

  // ↩ Exact Undo（完整还原棋盘、分数、功德、道具、奇遇计数与 rngState）
  function undoClassic(state) {
    var b = state.classic;
    if (b.undoLeft <= 0) return { ok: false, reason: 'no_undo' };
    if (!b.undoSnap) return { ok: false, reason: 'no_snap' };
    var s = b.undoSnap;
    b.grid = cloneGrid(s.grid);
    b.score = s.score;
    b.maxLv = s.maxLv;
    b.blessUsed = s.blessUsed;
    b.swapUsed = s.swapUsed;
    b.upgradeUsed = s.upgradeUsed;
    b.luckyCounter = s.luckyCounter;
    b.cloudCounter = s.cloudCounter;
    b.rngState = s.rngState;
    b.undoLeft -= 1;
    b.undoSnap = null;

    state.totalMerit = s.totalMerit;
    state.todayMerit = s.todayMerit;
    state.meritEarned = s.meritEarned;
    state.meritSpent = s.meritSpent;
    state.props.cleanseFreeLeft = s.cleanseFreeLeft;
    state.props.cleanseBoughtToday = s.cleanseBoughtToday;
    state.props.cleanseTickets = s.cleanseTickets;
    state.props.blessTickets = s.blessTickets;
    state.props.swapTickets = s.swapTickets;
    state.props.upgradeTickets = s.upgradeTickets;

    return { ok: true, undoLeft: b.undoLeft };
  }

  function restartClassic(state, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    syncDayRollover(state, now);
    var seed = cat().hashFNV1a('RESTART_' + now + '_' + state.totalTaps + '_' + state.userSalt);
    state.classic = createClassicBoard(seed);
    return { ok: true };
  }

  // =========================================================
  // 4. 模式二：今日同题福运赛 (100% 隔离外部功德与皮肤/祈福龛增益)
  // =========================================================
  function calcDailyScore(d) {
    var maxBonus = Math.pow(2, d.maxLv || 1) * 5;
    var rockBonus = (d.clearedRocks || 0) * 100;
    var stepBonus = (d.stepsLeft || 0) * 15;
    return Math.min(999999, Math.round((d.mergeScore || 0) + maxBonus + rockBonus + stepBonus));
  }

  function finalizeDailyIfEnded(state) {
    var d = state.daily;
    if (d.done) return { ended: false };
    var noMoves = !hasAnyValidMove(d.grid);
    if (d.stepsLeft > 0 && !noMoves) return { ended: false };

    d.done = true;
    d.score = calcDailyScore(d);
    if (d.score > d.bestTodayScore) d.bestTodayScore = d.score;
    if (d.score > state.bestDailyScore) state.bestDailyScore = d.score;
    state.stats.dailyPlayed += 1;

    var firstReward = 0;
    if (!d.rewardedToday) {
      d.rewardedToday = true;
      firstReward = DAILY_FIRST_REWARD_MERIT;
      addMerit(state, firstReward, true);
      var prevDailyDay = cat().getPrevDateKey(state.todayDate);
      if (state.stats.lastDailyDate !== state.todayDate) {
        if (state.stats.lastDailyDate === prevDailyDay) {
          state.stats.dailyStreak = (state.stats.dailyStreak || 0) + 1;
        } else {
          state.stats.dailyStreak = 1;
        }
        state.stats.lastDailyDate = state.todayDate;
      }
      state.stats.dailySealedDate = state.todayDate;
    }
    return { ended: true, score: d.score, firstReward: firstReward, dailyStreak: state.stats.dailyStreak || 0 };
  }

  function slideDaily(state, dir, nowMs) {
    syncDayRollover(state, nowMs);
    var d = state.daily;
    if (d.done || d.stepsLeft <= 0) return { ok: false, reason: 'done' };

    var sim = simulateSlide(d.grid, dir);
    if (!sim.moved) return { ok: false, reason: 'no_move' };

    var rng = makeRng(d.rngState);
    d.grid = sim.grid;
    d.mergeScore += sim.scoreGain;
    d.stepsLeft -= 1;

    for (var o = 0; o < sim.clearedObstacles.length; o += 1) {
      if (sim.clearedObstacles[o].type === 'rock') d.clearedRocks += 1;
    }

    d.maxLv = getBoardMaxLv(d.grid);
    // 严格隔离皮肤增益：isLuckyCat 恒为 false
    var spawnLv = pickRegularSpawnLv(d.maxLv, rng, false);
    var spawnedIdx = spawnTileInGrid(d.grid, rng, spawnLv, false);
    d.rngState = rng.getState();
    d.maxLv = getBoardMaxLv(d.grid);
    if (d.maxLv > state.todayMaxLv) state.todayMaxLv = d.maxLv;
    d.score = calcDailyScore(d);

    var fin = finalizeDailyIfEnded(state);
    return {
      ok: true,
      scoreGain: sim.scoreGain,
      merges: sim.merges,
      clearedRocks: sim.clearedObstacles.length,
      spawnedIdx: spawnedIdx,
      stepsLeft: d.stepsLeft,
      score: d.score,
      ended: fin.ended,
      firstReward: fin.firstReward || 0
    };
  }

  function useDailyKit(state, kitType, idxA, idxB, nowMs) {
    syncDayRollover(state, nowMs);
    var d = state.daily;
    if (d.done) return { ok: false, reason: 'done' };
    if (!d.kits || (d.kits[kitType] || 0) <= 0) return { ok: false, reason: 'no_kit' };

    if (kitType === 'steps5') {
      d.kits.steps5 -= 1;
      d.stepsLeft += 5;
      d.score = calcDailyScore(d);
      return { ok: true, stepsLeft: d.stepsLeft };
    }
    if (kitType === 'cleanse') {
      var c = d.grid[idxA];
      if (!c || c.type !== 'tile') return { ok: false, reason: 'invalid_target' };
      var maxLv = getBoardMaxLv(d.grid);
      if (c.lv === maxLv && countMaxLvTiles(d.grid, maxLv) <= 1) return { ok: false, reason: 'protect_max' };
      d.kits.cleanse -= 1;
      d.grid[idxA] = null;
      d.maxLv = getBoardMaxLv(d.grid);
      return { ok: true };
    }
    if (kitType === 'swap') {
      var rA = Math.floor(idxA / 4);
      var cA = idxA % 4;
      var rB = Math.floor(idxB / 4);
      var cB = idxB % 4;
      if (Math.abs(rA - rB) + Math.abs(cA - cB) !== 1) return { ok: false, reason: 'not_adjacent' };
      var ca = d.grid[idxA];
      var cb = d.grid[idxB];
      if (!ca || !cb || ca.type !== 'tile' || cb.type !== 'tile') return { ok: false, reason: 'invalid_target' };
      d.kits.swap -= 1;
      d.grid[idxA] = cb;
      d.grid[idxB] = ca;
      return { ok: true };
    }
    return { ok: false, reason: 'unknown_kit' };
  }

  function restartDaily(state, nowMs) {
    syncDayRollover(state, nowMs);
    var prevBest = state.daily.bestTodayScore || 0;
    var prevRewarded = !!state.daily.rewardedToday;
    state.daily = createDailyBoard(state.todayDate);
    state.daily.bestTodayScore = prevBest;
    state.daily.rewardedToday = prevRewarded;
    return { ok: true };
  }

  // =========================================================
  // 5. 模式三：60 秒暴富极速赛 (独立临时盘 + 加时硬锁 + 5档宝箱)
  // =========================================================
  function calcRushReward(score) {
    if (score >= 6000) return 115;
    if (score >= 3000) return 95;
    if (score >= 1500) return 75;
    if (score >= 500) return 55;
    return 35;
  }

  function startRush(state, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    syncDayRollover(state, now);
    if (state.rushPlaysToday >= RUSH_DAILY_MAX) {
      return { ok: false, reason: 'daily_limit', max: RUSH_DAILY_MAX };
    }
    var cost = state.rushPlaysToday === 0 ? 0 : RUSH_TICKET_COST;
    if (cost > 0 && !spendMerit(state, cost)) {
      return { ok: false, reason: 'no_merit', cost: cost };
    }
    state.rushPlaysToday += 1;
    var seed = cat().hashFNV1a('RUSH_' + now + '_' + state.rushPlaysToday);
    state.rush = createRushBoard(seed);
    state.rush.active = true;
    return { ok: true, cost: cost, playsLeft: RUSH_DAILY_MAX - state.rushPlaysToday };
  }

  function slideRush(state, dir) {
    var r = state.rush;
    if (!r || !r.active || r.timeLeftMs <= 0) return { ok: false, reason: 'inactive' };
    var sim = simulateSlide(r.grid, dir);
    if (!sim.moved) return { ok: false, reason: 'no_move' };

    var rng = makeRng(r.rngState);
    r.grid = sim.grid;
    r.score = Math.min(999999, r.score + sim.scoreGain);
    r.merges += sim.merges.length;

    // 每次有效合成自动联动 2 次木鱼暴击加分，合出 Lv4+ 加时 +2s（总加时封顶 +20s）
    var addedMs = 0;
    if (sim.merges.length > 0) {
      r.autoCrits += sim.merges.length * 2;
      r.score = Math.min(999999, r.score + sim.merges.length * 16);
      for (var i = 0; i < sim.merges.length; i += 1) {
        if (sim.merges[i].lv >= 4 && r.bonusAddedMs < RUSH_BONUS_CAP_MS) {
          var gain = Math.min(RUSH_BONUS_PER_LV4_MS, RUSH_BONUS_CAP_MS - r.bonusAddedMs);
          r.bonusAddedMs += gain;
          r.timeLeftMs += gain;
          addedMs += gain;
        }
      }
    }

    r.maxLv = getBoardMaxLv(r.grid);
    var spawnLv = pickRegularSpawnLv(r.maxLv, rng, false);
    var spawnedIdx = spawnTileInGrid(r.grid, rng, spawnLv, false);
    r.rngState = rng.getState();
    r.maxLv = getBoardMaxLv(r.grid);

    var ended = !hasAnyValidMove(r.grid);
    var rewardMerit = 0;
    if (ended) {
      rewardMerit = finishRush(state).rewardMerit;
    }

    return {
      ok: true,
      scoreGain: sim.scoreGain,
      merges: sim.merges,
      addedMs: addedMs,
      spawnedIdx: spawnedIdx,
      ended: ended,
      rewardMerit: rewardMerit
    };
  }

  function tickRush(state, deltaMs) {
    var r = state.rush;
    if (!r || !r.active) return { active: false, ended: false };
    var dt = Math.max(0, Math.min(5000, deltaMs || 0));
    r.timeLeftMs = Math.max(0, r.timeLeftMs - dt);
    if (r.timeLeftMs <= 0) {
      var res = finishRush(state);
      return { active: false, ended: true, score: res.score, rewardMerit: res.rewardMerit };
    }
    return { active: true, ended: false, timeLeftMs: r.timeLeftMs };
  }

  function finishRush(state) {
    var r = state.rush;
    if (!r || !r.active) return { ok: false, score: r ? r.score : 0, rewardMerit: 0 };
    r.active = false;
    var reward = calcRushReward(r.score);
    addMerit(state, reward, true);
    if (r.score > state.bestRushScore) state.bestRushScore = r.score;
    return { ok: true, score: r.score, maxLv: r.maxLv, rewardMerit: reward };
  }

  // =========================================================
  // 6. 祈福龛、皮肤与木槌长线养成
  // =========================================================
  function upgradeShrine(state, index) {
    var item = cat().SHRINE_ITEMS[index];
    if (!item) return { ok: false, reason: 'invalid_index' };
    var curLv = state.shrine[index] || 0;
    if (curLv >= 3) return { ok: false, reason: 'max_lv' };
    var cost = item.costs[curLv];
    if (!spendMerit(state, cost)) return { ok: false, reason: 'no_merit', cost: cost };
    state.shrine[index] = curLv + 1;
    return { ok: true, newLv: curLv + 1, cost: cost, shrineSum: getShrineSum(state) };
  }

  function buyOrEquipSkin(state, skinId) {
    var skin = cat().getSkinById(skinId);
    if (!skin || skin.id !== skinId) return { ok: false, reason: 'invalid_skin' };
    if (state.unlockedSkins.indexOf(skinId) !== -1) {
      state.activeSkin = skinId;
      state.props.cleanseFreeLeft = Math.min(getDailyFreeCleanseMax(state), state.props.cleanseFreeLeft);
      return { ok: true, action: 'equip', skinId: skinId };
    }
    if (skin.cost <= 0) return { ok: false, reason: 'locked_by_condition', unlockDesc: skin.unlockDesc };
    if (skin.requireLv && state.maxUnlockedLv < skin.requireLv) {
      return { ok: false, reason: 'require_lv', requireLv: skin.requireLv };
    }
    if (!spendMerit(state, skin.cost)) return { ok: false, reason: 'no_merit', cost: skin.cost };
    state.unlockedSkins.push(skinId);
    state.activeSkin = skinId;
    return { ok: true, action: 'buy', skinId: skinId, cost: skin.cost };
  }

  function buyOrEquipMallet(state, malletId) {
    if (malletId === 'default') {
      state.activeMallet = 'default';
      return { ok: true, action: 'equip', malletId: 'default' };
    }
    var m = cat().getMalletById(malletId);
    if (!m) return { ok: false, reason: 'invalid_mallet' };
    if (state.unlockedMallets.indexOf(malletId) !== -1) {
      state.activeMallet = malletId;
      return { ok: true, action: 'equip', malletId: malletId };
    }
    if (!spendMerit(state, m.cost)) return { ok: false, reason: 'no_merit', cost: m.cost };
    state.unlockedMallets.push(malletId);
    state.activeMallet = malletId;
    return { ok: true, action: 'buy', malletId: malletId, cost: m.cost };
  }

  // =========================================================
  // 7. 统一双轨签到（首轮/循环7日 + 分享双倍 + 分享免费补签/功德补签 + 三时辰轻补给）
  // =========================================================
  function claimDailyCheckin(state, nowMs) {
    if (isClockRolledBack(state, nowMs)) return { ok: false, reason: 'clock_rollback' };
    syncDayRollover(state, nowMs);
    if (state.checkin.cycleClaimedToday) return { ok: false, reason: 'already_claimed' };

    var chk = markDailyCheckinInternal(state);
    if (state.checkin.cycleDay >= 7) {
      state.checkin.round = (state.checkin.round || 1) + 1;
      state.checkin.cycleDay = 0;
      state.checkin.repairedInRound = false;
    }
    var nextDay = state.checkin.cycleDay + 1;
    var def = cat().getCheckinDayDef(state.checkin.round || 1, nextDay);

    state.checkin.cycleDay = nextDay;
    state.checkin.cycleClaimedToday = true;
    state.checkin.lastClaimMerit = def.merit;
    addMerit(state, def.merit, true);

    var extra = def.extra || {};
    if (extra.cleanseTicket) state.props.cleanseTickets += extra.cleanseTicket;
    if (extra.swapTickets) state.props.swapTickets += extra.swapTickets;
    if (extra.blessTickets) state.props.blessTickets += extra.blessTickets;
    if (extra.upgradeTickets) state.props.upgradeTickets += extra.upgradeTickets;
    if (extra.flowGuarantee) state.props.flowGuarantee += extra.flowGuarantee;
    if (extra.unlockJade) unlockSkinInternal(state, 'jade');

    return {
      ok: true,
      round: state.checkin.round || 1,
      cycleDay: nextDay,
      merit: def.merit,
      label: def.label,
      streakDays: state.checkin.streakDays,
      firstToday: chk.firstToday
    };
  }

  function claimCheckinDouble(state, nowMs) {
    if (isClockRolledBack(state, nowMs)) return { ok: false, reason: 'clock_rollback' };
    syncDayRollover(state, nowMs);
    if (!state.checkin.cycleClaimedToday) return { ok: false, reason: 'not_claimed_today' };
    if (state.checkin.lastDoubleDate === state.todayDate) return { ok: false, reason: 'already_doubled' };
    var bonus = Math.max(50, state.checkin.lastClaimMerit || 50);
    state.checkin.lastDoubleDate = state.todayDate;
    addMerit(state, bonus, true);
    return { ok: true, merit: bonus };
  }

  function isStreakBrokenYesterday(state, nowMs) {
    syncDayRollover(state, nowMs);
    var prev = cat().getPrevDateKey(state.todayDate);
    var prev2 = cat().getPrevDateKey(prev);
    return state.checkin.lastCheckinDate === prev2 && !state.checkin.checkedInToday;
  }

  function canRepairStreakByShare(state, nowMs) {
    if (isClockRolledBack(state, nowMs)) return false;
    return isStreakBrokenYesterday(state, nowMs) && !state.checkin.repairedInRound;
  }

  function repairStreakByShare(state, nowMs) {
    if (isClockRolledBack(state, nowMs)) return { ok: false, reason: 'clock_rollback' };
    syncDayRollover(state, nowMs);
    if (!isStreakBrokenYesterday(state, nowMs)) return { ok: false, reason: 'not_eligible' };
    if (state.checkin.repairedInRound) return { ok: false, reason: 'already_repaired_in_round' };
    var prev = cat().getPrevDateKey(state.todayDate);
    state.checkin.repairedInRound = true;
    state.checkin.lastCheckinDate = prev;
    state.checkin.streakDays += 1;
    if (state.checkin.streakDays > state.checkin.maxStreakDays) {
      state.checkin.maxStreakDays = state.checkin.streakDays;
    }
    return { ok: true, streakDays: state.checkin.streakDays };
  }

  function canMakeupCheckin(state, nowMs) {
    if (isClockRolledBack(state, nowMs)) return false;
    var brokenYesterday = isStreakBrokenYesterday(state, nowMs);
    var hasQuota = state.checkin.makeupLeft > 0 || state.checkin.makeupCard > 0;
    return brokenYesterday && hasQuota;
  }

  function makeupCheckin(state, nowMs) {
    if (isClockRolledBack(state, nowMs)) return { ok: false, reason: 'clock_rollback' };
    syncDayRollover(state, nowMs);
    if (!canMakeupCheckin(state, nowMs)) return { ok: false, reason: 'not_eligible' };

    var usedCard = false;
    if (state.checkin.makeupCard > 0) {
      state.checkin.makeupCard -= 1;
      usedCard = true;
    } else {
      if (state.checkin.makeupLeft <= 0) return { ok: false, reason: 'no_quota' };
      if (!spendMerit(state, MAKEUP_COST)) return { ok: false, reason: 'no_merit', cost: MAKEUP_COST };
      state.checkin.makeupLeft -= 1;
    }

    var prev = cat().getPrevDateKey(state.todayDate);
    state.checkin.lastCheckinDate = prev;
    state.checkin.streakDays += 1;
    if (state.checkin.streakDays > state.checkin.maxStreakDays) {
      state.checkin.maxStreakDays = state.checkin.streakDays;
    }
    return { ok: true, usedCard: usedCard, streakDays: state.checkin.streakDays, makeupLeft: state.checkin.makeupLeft };
  }

  function getMealStatus(state, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    syncDayRollover(state, now);
    var hour = cat().getBeijingHour(now);
    var chimeLv = state.shrine[2] || 0;
    var chimeBonus = chimeLv >= 3 ? 18 : (chimeLv === 2 ? 10 : (chimeLv === 1 ? 5 : 0));
    var slots = cat().MEAL_SLOTS;
    var out = [];
    for (var i = 0; i < slots.length; i += 1) {
      var s = slots[i];
      var claimed = state.checkin.mealsClaimed.indexOf(s.id) !== -1;
      var inWindow = hour >= s.startHour && hour < s.endHour;
      out.push({
        id: s.id,
        name: s.name,
        merit: s.merit + chimeBonus,
        desc: s.desc,
        claimed: claimed,
        inWindow: inWindow,
        canClaim: !claimed && inWindow
      });
    }
    return out;
  }

  function claimMealSlot(state, slotId, nowMs) {
    if (isClockRolledBack(state, nowMs)) return { ok: false, reason: 'clock_rollback' };
    var status = getMealStatus(state, nowMs);
    var target = null;
    for (var i = 0; i < status.length; i += 1) {
      if (status[i].id === slotId) { target = status[i]; break; }
    }
    if (!target) return { ok: false, reason: 'invalid_slot' };
    if (target.claimed) return { ok: false, reason: 'claimed' };
    if (!target.inWindow) return { ok: false, reason: 'out_of_window' };

    state.checkin.mealsClaimed.push(slotId);
    addMerit(state, target.merit, true);
    if (slotId === 'afternoon') state.props.blessTickets += 1;
    if (slotId === 'evening') state.props.cleanseFreeLeft += 1;

    return { ok: true, slotId: slotId, merit: target.merit };
  }

  // =========================================================
  // 8. 20 项成就与 8 阶修行境界称号
  // =========================================================
  function getMetricValue(state, metric) {
    if (metric === 'totalTaps') return state.totalTaps || 0;
    if (metric === 'flowCount') return state.flowCount || 0;
    if (metric === 'maxUnlockedLv') return state.maxUnlockedLv || 1;
    if (metric === 'cleanseCount') return state.stats.cleanseCount || 0;
    if (metric === 'cloudCleared') return state.stats.cloudCleared || 0;
    if (metric === 'propUsed') return state.stats.propUsed || 0;
    if (metric === 'skinCount') return state.unlockedSkins.length;
    if (metric === 'shrineSum') return getShrineSum(state);
    if (metric === 'maxStreakDays') return state.checkin.maxStreakDays || 0;
    if (metric === 'dailyPlayed') return state.stats.dailyPlayed || 0;
    if (metric === 'uniqueSigns') {
      var seen = {};
      var cnt = 0;
      for (var i = 0; i < state.fortunes.length; i += 1) {
        var fid = state.fortunes[i].fid;
        if (fid && !seen[fid]) { seen[fid] = true; cnt += 1; }
      }
      return cnt;
    }
    return 0;
  }

  function getAchievementsProgress(state) {
    var list = cat().ACHIEVEMENTS;
    var out = [];
    for (var i = 0; i < list.length; i += 1) {
      var a = list[i];
      var cur = getMetricValue(state, a.metric);
      var claimed = state.achClaimed.indexOf(a.id) !== -1;
      var lockedByPrev = !!(a.prevId && state.achClaimed.indexOf(a.prevId) === -1);
      var ready = !claimed && !lockedByPrev && cur >= a.target;
      out.push({
        id: a.id,
        cat: a.cat,
        chain: a.chain || null,
        prevId: a.prevId || null,
        title: a.title,
        desc: a.desc,
        cur: Math.min(cur, a.target),
        target: a.target,
        merit: a.merit,
        claimed: claimed,
        lockedByPrev: lockedByPrev,
        ready: ready
      });
    }
    return out;
  }

  // 渐进式阶梯展示：同链条仅展示当前未领奖的前沿档（已全领则展示最高档），消除新手压迫感
  function getVisibleAchievements(state) {
    var all = getAchievementsProgress(state);
    var out = [];
    var seenChainActive = {};
    var lastClaimedByChain = {};
    for (var i = 0; i < all.length; i += 1) {
      var item = all[i];
      if (!item.chain) {
        out.push(item);
        continue;
      }
      if (item.claimed) {
        lastClaimedByChain[item.chain] = item;
        continue;
      }
      if (!item.lockedByPrev && !seenChainActive[item.chain]) {
        seenChainActive[item.chain] = true;
        out.push(item);
      }
    }
    for (var ck in lastClaimedByChain) {
      if (Object.prototype.hasOwnProperty.call(lastClaimedByChain, ck) && !seenChainActive[ck]) {
        out.push(lastClaimedByChain[ck]);
      }
    }
    // 可领奖排最前，进行中其次，已领垫底
    out.sort(function (a, b) {
      var ra = a.ready ? 0 : (a.claimed ? 2 : 1);
      var rb = b.ready ? 0 : (b.claimed ? 2 : 1);
      return ra - rb;
    });
    return out;
  }

  function claimAchievement(state, achId) {
    if (state.achClaimed.indexOf(achId) !== -1) return { ok: false, reason: 'claimed' };
    var list = cat().ACHIEVEMENTS;
    var target = null;
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === achId) { target = list[i]; break; }
    }
    if (!target) return { ok: false, reason: 'not_found' };
    if (target.prevId && state.achClaimed.indexOf(target.prevId) === -1) {
      return { ok: false, reason: 'prev_not_claimed' };
    }
    var cur = getMetricValue(state, target.metric);
    if (cur < target.target) return { ok: false, reason: 'not_ready' };

    state.achClaimed.push(achId);
    addMerit(state, target.merit, true);
    return { ok: true, merit: target.merit, title: getCurrentTitle(state) };
  }

  function getCompendiumMilestonesStatus(state) {
    var list = cat().COMPENDIUM_MILESTONES;
    var cur = state.unlockedLvs.length;
    var out = [];
    for (var i = 0; i < list.length; i += 1) {
      var m = list[i];
      var claimed = state.claimedMilestones.indexOf(m.id) !== -1;
      out.push({
        id: m.id,
        need: m.need,
        cur: Math.min(cur, m.need),
        label: m.label,
        rewardDesc: m.rewardDesc,
        merit: m.merit,
        claimed: claimed,
        ready: !claimed && cur >= m.need
      });
    }
    return out;
  }

  function claimCompendiumMilestone(state, milestoneId) {
    if (state.claimedMilestones.indexOf(milestoneId) !== -1) return { ok: false, reason: 'claimed' };
    var list = cat().COMPENDIUM_MILESTONES;
    var target = null;
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === milestoneId) { target = list[i]; break; }
    }
    if (!target) return { ok: false, reason: 'not_found' };
    if (state.unlockedLvs.length < target.need) return { ok: false, reason: 'not_ready' };
    state.claimedMilestones.push(milestoneId);
    addMerit(state, target.merit, true);
    if (target.blessTickets) state.props.blessTickets += target.blessTickets;
    if (target.upgradeTickets) state.props.upgradeTickets += target.upgradeTickets;
    return { ok: true, merit: target.merit, rewardDesc: target.rewardDesc };
  }

  function clearCompendiumNew(state) {
    state.newLvs = [];
  }

  function getCurrentTitle(state) {
    var cnt = state.achClaimed.length;
    var titles = cat().TITLES;
    var cur = titles[0].title;
    for (var i = 0; i < titles.length; i += 1) {
      if (cnt >= titles[i].minAch) cur = titles[i].title;
    }
    return cur;
  }

  // =========================================================
  // 9. 个人主页「关注领礼包码」纯离线双哈希兑换（5次错码锁30秒）
  // =========================================================
  function redeemGiftCode(state, rawCode, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    syncDayRollover(state, now);

    if (state.giftLockUntil > now) {
      return {
        ok: false,
        reason: 'locked',
        waitSec: Math.ceil((state.giftLockUntil - now) / 1000)
      };
    }

    var hashed = cat().hashGiftCode(rawCode);
    if (!hashed) return { ok: false, reason: 'empty' };

    var catalog = cat().GIFT_CATALOG;
    var matched = null;
    for (var i = 0; i < catalog.length; i += 1) {
      if (catalog[i].hash === hashed) { matched = catalog[i]; break; }
    }

    if (!matched) {
      state.giftFailCount = (state.giftFailCount || 0) + 1;
      if (state.giftFailCount >= GIFT_MAX_FAILS) {
        state.giftLockUntil = now + GIFT_LOCK_MS;
        state.giftFailCount = 0;
        return { ok: false, reason: 'locked', waitSec: Math.ceil(GIFT_LOCK_MS / 1000) };
      }
      return {
        ok: false,
        reason: 'invalid',
        remainTries: GIFT_MAX_FAILS - state.giftFailCount
      };
    }

    state.giftFailCount = 0;
    if (state.redeemedGifts.indexOf(matched.id) !== -1) {
      return { ok: false, reason: 'already_redeemed', name: matched.name };
    }

    state.redeemedGifts.push(matched.id);
    var r = matched.reward;
    var meritGain = r.merit || 0;
    if (r.cleanseTicket) state.props.cleanseTickets += r.cleanseTicket;
    if (r.swapTickets) state.props.swapTickets += r.swapTickets;
    if (r.upgradeTickets) state.props.upgradeTickets += r.upgradeTickets;
    if (r.blessTickets) state.props.blessTickets += r.blessTickets;
    if (r.makeupCard) state.checkin.makeupCard += r.makeupCard;
    if (r.fanBadge) state.hasFanBadge = true;

    var unlockedSkin = null;
    if (r.unlockSkin) {
      if (unlockSkinInternal(state, r.unlockSkin)) {
        unlockedSkin = r.unlockSkin;
      } else if (r.dupSkinMerit) {
        meritGain += r.dupSkinMerit;
      }
    }
    addMerit(state, meritGain, true);

    return {
      ok: true,
      giftId: matched.id,
      name: matched.name,
      desc: matched.desc,
      meritGain: meritGain,
      unlockedSkin: unlockedSkin,
      fanBadge: !!r.fanBadge
    };
  }

  // =========================================================
  // 10. 每日运势签判定、同日升阶与 7 日锦鲤保底
  // =========================================================
  function getRarityForLv(effectiveLv) {
    if (effectiveLv >= 10) return 'KOI_SSR';
    if (effectiveLv >= 8) return 'SUPER';
    if (effectiveLv >= 6) return 'GOOD';
    return 'COMMON';
  }

  function previewTodayRarity(state) {
    var nextStreak = state.checkin.checkedInToday
      ? state.checkin.streakDays
      : (state.checkin.lastCheckinDate === cat().getPrevDateKey(state.todayDate) ? state.checkin.streakDays + 1 : 1);
    var streakBonus = (nextStreak > 0 && nextStreak % 7 === 0) ? 2 : 0;
    var effLv = Math.min(12, Math.max(1, state.todayMaxLv) + streakBonus);
    return {
      effectiveLv: effLv,
      streakBonus: streakBonus,
      rarity: getRarityForLv(effLv),
      meta: cat().RARITY_META[getRarityForLv(effLv)]
    };
  }

  function findTodayFortune(state) {
    for (var i = 0; i < state.fortunes.length; i += 1) {
      if (state.fortunes[i].d === state.todayDate) return state.fortunes[i];
    }
    return null;
  }

  function drawDailyFortune(state, nowMs) {
    syncDayRollover(state, nowMs);
    var chk = markDailyCheckinInternal(state);

    var streakBonus = (state.checkin.streakDays > 0 && state.checkin.streakDays % 7 === 0) ? 2 : 0;
    var effLv = Math.min(12, Math.max(1, state.todayMaxLv) + streakBonus);
    var rarity = getRarityForLv(effLv);
    var pool = cat().FORTUNES[rarity];
    var hash = cat().hashFNV1a('CMUYU_V1_' + state.todayDate + '_' + rarity + '_' + state.userSalt);
    var picked = pool[hash % pool.length];

    var existing = findTodayFortune(state);
    var upgraded = false;
    var isFirstToday = !existing;
    var steleBonus = 0;

    if (isFirstToday) {
      var steleLv = state.shrine[4] || 0;
      steleBonus = steleLv >= 3 ? 100 : (steleLv === 2 ? 60 : (steleLv === 1 ? 30 : 0));
      if (steleBonus > 0) addMerit(state, steleBonus, true);
    } else {
      var oldRank = cat().RARITY_META[existing.r].rank;
      var newRank = cat().RARITY_META[rarity].rank;
      if (newRank > oldRank) {
        upgraded = true;
      } else {
        // 同日未升档，返回已有签面保持确定性仪式感
        return {
          ok: true,
          isFirstToday: false,
          upgraded: false,
          record: existing,
          fortune: cat().getFortuneById(existing.fid),
          meta: cat().RARITY_META[existing.r],
          steleBonus: 0
        };
      }
    }

    var record = {
      d: state.todayDate,
      fid: picked.id,
      r: rarity,
      lv: state.todayMaxLv,
      merit: state.todayMerit,
      st: state.checkin.streakDays,
      term: cat().getSolarTerm(state.todayDate)
    };

    if (existing) {
      for (var i = 0; i < state.fortunes.length; i += 1) {
        if (state.fortunes[i].d === state.todayDate) {
          state.fortunes[i] = record;
          break;
        }
      }
    } else {
      state.fortunes.unshift(record);
      if (state.fortunes.length > 60) state.fortunes = state.fortunes.slice(0, 60);
    }

    return {
      ok: true,
      isFirstToday: isFirstToday,
      upgraded: upgraded,
      firstCheckinToday: chk.firstToday,
      record: record,
      fortune: picked,
      meta: cat().RARITY_META[rarity],
      steleBonus: steleBonus
    };
  }

  // =========================================================
  // 11. 红点汇总、评论快照与紧凑序列化存档 (Schema V2)
  // =========================================================
  function getRedDots(state, nowMs) {
    var meals = getMealStatus(state, nowMs);
    var checkinCount = state.checkin.cycleClaimedToday ? 0 : 1;
    for (var i = 0; i < meals.length; i += 1) {
      if (meals[i].canClaim) checkinCount += 1;
    }
    var achs = getAchievementsProgress(state);
    var achCount = 0;
    for (var j = 0; j < achs.length; j += 1) {
      if (achs[j].ready) achCount += 1;
    }
    var shrineCanUpgrade = 0;
    for (var k = 0; k < cat().SHRINE_ITEMS.length; k += 1) {
      var lv = state.shrine[k] || 0;
      if (lv < 3 && state.totalMerit >= cat().SHRINE_ITEMS[k].costs[lv]) {
        shrineCanUpgrade += 1;
      }
    }
    var compList = getCompendiumMilestonesStatus(state);
    var compReady = 0;
    for (var c = 0; c < compList.length; c += 1) {
      if (compList[c].ready) compReady += 1;
    }
    var newLvsCount = state.newLvs ? state.newLvs.length : 0;
    return {
      checkin: checkinCount,
      ach: achCount,
      shrine: shrineCanUpgrade,
      compendium: compReady + (newLvsCount > 0 ? 1 : 0),
      hall: achCount + compReady + (shrineCanUpgrade > 0 ? 1 : 0) + (newLvsCount > 0 ? 1 : 0)
    };
  }

  function encodeGrid(grid) {
    var arr = new Array(BOARD_SIZE);
    for (var i = 0; i < BOARD_SIZE; i += 1) {
      var c = grid[i];
      if (!c) arr[i] = 0;
      else if (c.type === 'cloud') arr[i] = -1;
      else if (c.type === 'rock') arr[i] = -2;
      else arr[i] = c.lucky ? (100 + c.lv) : c.lv;
    }
    return arr;
  }

  function decodeGrid(arr) {
    var g = createEmptyGrid();
    if (!Array.isArray(arr) || arr.length !== BOARD_SIZE) return g;
    for (var i = 0; i < BOARD_SIZE; i += 1) {
      var v = Number(arr[i]) || 0;
      if (v === -1) g[i] = { type: 'cloud' };
      else if (v === -2) g[i] = { type: 'rock' };
      else if (v > 100 && v <= 112) g[i] = { type: 'tile', lv: v - 100, lucky: true };
      else if (v >= 1 && v <= 12) g[i] = { type: 'tile', lv: v, lucky: false };
    }
    return g;
  }

  function serializeState(state) {
    return {
      v: SAVE_VERSION,
      ts: state.updatedAt,
      salt: state.userSalt,
      tm: state.totalMerit,
      me: state.meritEarned,
      ms: state.meritSpent,
      td: state.todayDate,
      tdm: state.todayMerit,
      tdl: state.todayMaxLv,
      taps: state.totalTaps,
      fc: state.flowCount,
      bcs: state.bestClassicScore,
      bds: state.bestDailyScore,
      brs: state.bestRushScore,
      mlv: state.maxUnlockedLv,
      ulv: state.unlockedLvs,
      nlv: state.newLvs || [],
      cm: state.claimedMilestones || [],
      usk: state.unlockedSkins,
      ask: state.activeSkin,
      uml: state.unlockedMallets,
      aml: state.activeMallet,
      shr: state.shrine,
      chk: state.checkin,
      prp: state.props,
      sts: state.stats,
      ach: state.achClaimed,
      gft: state.redeemedGifts,
      fan: state.hasFanBadge ? 1 : 0,
      fgm: state.followGuideMuted ? 1 : 0,
      gfc: state.giftFailCount,
      glk: state.giftLockUntil,
      sol: state.claimedSolarTerms,
      rd: state.rushDay,
      rp: state.rushPlaysToday,
      csd: state.claimedSnapDate || '',
      ft: state.fortunes.slice(0, 60),
      set: state.settings,
      shd: state.shareDaily,
      cb: {
        g: encodeGrid(state.classic.grid),
        sc: state.classic.score,
        bu: state.classic.blessUsed,
        su: state.classic.swapUsed,
        uu: state.classic.upgradeUsed,
        ul: state.classic.undoLeft,
        lc: state.classic.luckyCounter,
        cc: state.classic.cloudCounter,
        rs: state.classic.rngState
      },
      db: {
        d: state.daily.date,
        g: encodeGrid(state.daily.grid),
        msc: state.daily.mergeScore,
        sc: state.daily.score,
        st: state.daily.stepsLeft,
        cr: state.daily.clearedRocks,
        kt: state.daily.kits,
        dn: state.daily.done ? 1 : 0,
        rw: state.daily.rewardedToday ? 1 : 0,
        bs: state.daily.bestTodayScore,
        rs: state.daily.rngState
      }
    };
  }

  function deserializeState(raw, nowMs) {
    var base = createInitialState(nowMs);
    if (!raw || typeof raw !== 'object') return base;
    if (typeof raw.v === 'number' && raw.v > SAVE_VERSION) return base;

    base.updatedAt = typeof raw.ts === 'number' ? raw.ts : base.updatedAt;
    if (typeof raw.salt === 'string' && raw.salt) base.userSalt = raw.salt;
    if (typeof raw.tm === 'number') base.totalMerit = Math.max(0, Math.round(raw.tm));
    if (typeof raw.me === 'number') base.meritEarned = Math.max(base.totalMerit, Math.round(raw.me));
    if (typeof raw.ms === 'number') base.meritSpent = Math.max(0, Math.round(raw.ms));
    if (typeof raw.td === 'string' && raw.td.length === 10) base.todayDate = raw.td;
    if (typeof raw.tdm === 'number') base.todayMerit = Math.max(0, Math.round(raw.tdm));
    if (typeof raw.tdl === 'number') base.todayMaxLv = Math.max(1, Math.min(12, Math.round(raw.tdl)));
    if (typeof raw.taps === 'number') base.totalTaps = Math.max(0, Math.round(raw.taps));
    if (typeof raw.fc === 'number') base.flowCount = Math.max(0, Math.round(raw.fc));
    if (typeof raw.bcs === 'number') base.bestClassicScore = Math.max(0, Math.round(raw.bcs));
    if (typeof raw.bds === 'number') base.bestDailyScore = Math.max(0, Math.round(raw.bds));
    if (typeof raw.brs === 'number') base.bestRushScore = Math.max(0, Math.round(raw.brs));
    if (typeof raw.mlv === 'number') base.maxUnlockedLv = Math.max(1, Math.min(12, Math.round(raw.mlv)));
    if (Array.isArray(raw.ulv) && raw.ulv.length) base.unlockedLvs = raw.ulv.slice();
    if (Array.isArray(raw.nlv)) base.newLvs = raw.nlv.slice();
    if (Array.isArray(raw.cm)) base.claimedMilestones = raw.cm.slice();
    if (Array.isArray(raw.usk) && raw.usk.length) base.unlockedSkins = raw.usk.slice();
    if (typeof raw.ask === 'string') base.activeSkin = raw.ask;
    if (Array.isArray(raw.uml)) base.unlockedMallets = raw.uml.slice();
    if (typeof raw.aml === 'string') base.activeMallet = raw.aml;
    if (Array.isArray(raw.shr) && raw.shr.length === 5) base.shrine = raw.shr.slice();
    if (raw.chk && typeof raw.chk === 'object') base.checkin = Object.assign({}, base.checkin, raw.chk);
    if (raw.prp && typeof raw.prp === 'object') base.props = Object.assign({}, base.props, raw.prp);
    if (raw.sts && typeof raw.sts === 'object') base.stats = Object.assign({}, base.stats, raw.sts);
    if (Array.isArray(raw.ach)) base.achClaimed = raw.ach.slice();
    if (Array.isArray(raw.gft)) base.redeemedGifts = raw.gft.slice();
    base.hasFanBadge = !!raw.fan;
    base.followGuideMuted = !!raw.fgm;
    if (typeof raw.gfc === 'number') base.giftFailCount = Math.max(0, raw.gfc);
    if (typeof raw.glk === 'number') base.giftLockUntil = Math.max(0, raw.glk);
    if (Array.isArray(raw.sol)) base.claimedSolarTerms = raw.sol.slice();
    if (typeof raw.rd === 'string') base.rushDay = raw.rd;
    if (typeof raw.rp === 'number') base.rushPlaysToday = Math.max(0, raw.rp);
    if (typeof raw.csd === 'string') base.claimedSnapDate = raw.csd;
    if (Array.isArray(raw.ft)) base.fortunes = raw.ft.slice(0, 60);
    if (raw.set && typeof raw.set === 'object') base.settings = Object.assign({}, base.settings, raw.set);
    if (raw.shd && typeof raw.shd === 'object') base.shareDaily = Object.assign({}, base.shareDaily, raw.shd);

    if (raw.cb && Array.isArray(raw.cb.g)) {
      base.classic.grid = decodeGrid(raw.cb.g);
      base.classic.score = Number(raw.cb.sc) || 0;
      base.classic.maxLv = getBoardMaxLv(base.classic.grid);
      base.classic.blessUsed = Number(raw.cb.bu) || 0;
      base.classic.swapUsed = Number(raw.cb.su) || 0;
      base.classic.upgradeUsed = Number(raw.cb.uu) || 0;
      base.classic.undoLeft = typeof raw.cb.ul === 'number' ? raw.cb.ul : UNDO_MAX_PER_RUN;
      base.classic.luckyCounter = Number(raw.cb.lc) || 0;
      base.classic.cloudCounter = Number(raw.cb.cc) || 0;
      if (typeof raw.cb.rs === 'number') base.classic.rngState = raw.cb.rs >>> 0;
    }

    if (raw.db && raw.db.d === base.todayDate && Array.isArray(raw.db.g)) {
      base.daily.date = raw.db.d;
      base.daily.grid = decodeGrid(raw.db.g);
      base.daily.mergeScore = Number(raw.db.msc) || 0;
      base.daily.score = Number(raw.db.sc) || 0;
      base.daily.maxLv = getBoardMaxLv(base.daily.grid);
      base.daily.stepsLeft = typeof raw.db.st === 'number' ? raw.db.st : DAILY_STEPS_INIT;
      base.daily.clearedRocks = Number(raw.db.cr) || 0;
      if (raw.db.kt && typeof raw.db.kt === 'object') base.daily.kits = Object.assign({}, base.daily.kits, raw.db.kt);
      base.daily.done = !!raw.db.dn;
      base.daily.rewardedToday = !!raw.db.rw;
      base.daily.bestTodayScore = Number(raw.db.bs) || 0;
      if (typeof raw.db.rs === 'number') base.daily.rngState = raw.db.rs >>> 0;
    }

    syncDayRollover(base, nowMs);
    return base;
  }

  function buildCommentSnapshot(state, record) {
    var rec = record || findTodayFortune(state);
    return {
      v: 2,
      d: state.todayDate,
      fid: rec ? rec.fid : 'F01',
      r: rec ? rec.r : 'COMMON',
      lv: state.todayMaxLv,
      st: state.checkin.streakDays,
      merit: state.todayMerit,
      ds: state.daily.bestTodayScore || 0,
      title: getCurrentTitle(state)
    };
  }

  function parseCommentSnapshot(raw) {
    if (!raw || typeof raw !== 'object' || !raw.d || !raw.fid) return null;
    return {
      date: String(raw.d).slice(0, 10),
      fid: String(raw.fid).slice(0, 6),
      rarity: cat().RARITY_META[raw.r] ? raw.r : 'COMMON',
      lv: Math.max(1, Math.min(12, Number(raw.lv) || 1)),
      streak: Math.max(0, Number(raw.st) || 0),
      merit: Math.max(0, Number(raw.merit) || 0),
      dailyScore: Math.max(0, Number(raw.ds) || 0),
      title: String(raw.title || '有缘人').slice(0, 12)
    };
  }

  function claimCommentSnapshotBlessing(state, rawSnap, nowMs) {
    syncDayRollover(state, nowMs);
    var parsed = parseCommentSnapshot(rawSnap);
    if (!parsed || parsed.date !== state.todayDate) return { ok: false, reason: 'expired_or_invalid' };
    if (state.claimedSnapDate === state.todayDate) return { ok: false, reason: 'already_claimed' };
    state.claimedSnapDate = state.todayDate;
    addMerit(state, 15, true);
    return { ok: true, merit: 15, title: parsed.title };
  }

  global.CyberMuyuEngine = {
    SAVE_VERSION: SAVE_VERSION,
    BLESS_COST_BASE: BLESS_COST_BASE,
    BLESS_COST_NEBULA: BLESS_COST_NEBULA,
    BLESS_MAX_PER_RUN: BLESS_MAX_PER_RUN,
    CLEANSE_BUY_COST: CLEANSE_BUY_COST,
    CLEANSE_REFUND_CAP: CLEANSE_REFUND_CAP,
    SWAP_COST: SWAP_COST,
    UPGRADE_COST: UPGRADE_COST,
    UPGRADE_MAX_LV: UPGRADE_MAX_LV,
    MAKEUP_COST: MAKEUP_COST,
    RUSH_DURATION_MS: RUSH_DURATION_MS,
    RUSH_BONUS_CAP_MS: RUSH_BONUS_CAP_MS,
    RUSH_TICKET_COST: RUSH_TICKET_COST,
    RUSH_DAILY_MAX: RUSH_DAILY_MAX,
    createInitialState: createInitialState,
    isClockRolledBack: isClockRolledBack,
    clampRankScore: clampRankScore,
    syncDayRollover: syncDayRollover,
    getDailyFreeCleanseMax: getDailyFreeCleanseMax,
    getAutoZenMaxMinutes: getAutoZenMaxMinutes,
    getShrineSum: getShrineSum,
    getBoardMaxLv: getBoardMaxLv,
    hasAnyValidMove: hasAnyValidMove,
    simulateSlide: simulateSlide,
    tapMuyu: tapMuyu,
    slideClassic: slideClassic,
    blessSummon: blessSummon,
    useCleanseClassic: useCleanseClassic,
    useSwapClassic: useSwapClassic,
    useUpgradeClassic: useUpgradeClassic,
    undoClassic: undoClassic,
    restartClassic: restartClassic,
    slideDaily: slideDaily,
    useDailyKit: useDailyKit,
    restartDaily: restartDaily,
    calcDailyScore: calcDailyScore,
    startRush: startRush,
    slideRush: slideRush,
    tickRush: tickRush,
    finishRush: finishRush,
    calcRushReward: calcRushReward,
    upgradeShrine: upgradeShrine,
    buyOrEquipSkin: buyOrEquipSkin,
    buyOrEquipMallet: buyOrEquipMallet,
    claimDailyCheckin: claimDailyCheckin,
    claimCheckinDouble: claimCheckinDouble,
    canRepairStreakByShare: canRepairStreakByShare,
    repairStreakByShare: repairStreakByShare,
    canMakeupCheckin: canMakeupCheckin,
    makeupCheckin: makeupCheckin,
    getMealStatus: getMealStatus,
    claimMealSlot: claimMealSlot,
    getAchievementsProgress: getAchievementsProgress,
    getVisibleAchievements: getVisibleAchievements,
    claimAchievement: claimAchievement,
    getCompendiumMilestonesStatus: getCompendiumMilestonesStatus,
    claimCompendiumMilestone: claimCompendiumMilestone,
    clearCompendiumNew: clearCompendiumNew,
    getCurrentTitle: getCurrentTitle,
    redeemGiftCode: redeemGiftCode,
    previewTodayRarity: previewTodayRarity,
    findTodayFortune: findTodayFortune,
    drawDailyFortune: drawDailyFortune,
    getRedDots: getRedDots,
    serializeState: serializeState,
    deserializeState: deserializeState,
    buildCommentSnapshot: buildCommentSnapshot,
    parseCommentSnapshot: parseCommentSnapshot,
    claimCommentSnapshotBlessing: claimCommentSnapshotBlessing
  };
}(window));
