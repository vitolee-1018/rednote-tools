(function (global) {
  'use strict';

  var Catalog = (typeof require !== 'undefined' && typeof window === 'undefined')
    ? require('./catalog.js')
    : global.SlackingCatalog;

  // Mulberry32 确定性 PRNG
  function createMulberry32(seed) {
    var a = seed >>> 0;
    return function nextFloat() {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function fnv1a32(str) {
    var h = 2166136261 >>> 0;
    var s = String(str || '');
    for (var i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function getBeijingDateKey(nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var bj = new Date(ts + 8 * 3600000);
    var y = bj.getUTCFullYear();
    var m = String(bj.getUTCMonth() + 1);
    if (m.length < 2) m = '0' + m;
    var d = String(bj.getUTCDate());
    if (d.length < 2) d = '0' + d;
    return '' + y + m + d;
  }

  function getDailySeed(dateKey) {
    return (fnv1a32('slacking_v3_' + String(dateKey)) & 0x3FFFF) || 1;
  }

  function isYesterdayBeijing(prevDateKey, curDateKey) {
    if (!/^\d{8}$/.test(String(prevDateKey || '')) || !/^\d{8}$/.test(String(curDateKey || ''))) {
      return false;
    }
    var py = Number(prevDateKey.slice(0, 4));
    var pm = Number(prevDateKey.slice(4, 6)) - 1;
    var pd = Number(prevDateKey.slice(6, 8));
    var cy = Number(curDateKey.slice(0, 4));
    var cm = Number(curDateKey.slice(4, 6)) - 1;
    var cd = Number(curDateKey.slice(6, 8));
    var diff = Date.UTC(cy, cm, cd) - Date.UTC(py, pm, pd);
    return diff === 86400000;
  }

  function clamp(min, max, val) {
    return Math.max(min, Math.min(max, val));
  }

  // 阶段流速与虚拟时间轴
  function getStagePhase(stageIndex) {
    // stageIndex: 1-based
    if (stageIndex <= 5) return { speed: 1.00, wageMult: 1.00, tierIdx: 0, label: '早高峰热身', clockStart: '09:00' };
    if (stageIndex <= 10) return { speed: 1.20, wageMult: 1.25, tierIdx: 1, label: '下午犯困突袭', clockStart: '13:30' };
    if (stageIndex <= 15) return { speed: 1.40, wageMult: 1.60, tierIdx: 2, label: '下班生死冲刺', clockStart: '16:00' };
    if (stageIndex <= 20) return { speed: 1.65, wageMult: 2.20, tierIdx: 3, label: '无尽加班 I', clockStart: '18:30' };
    if (stageIndex <= 25) return { speed: 1.85, wageMult: 2.60, tierIdx: 4, label: '无尽加班 II', clockStart: '21:00' };
    return { speed: 2.00, wageMult: 3.00, tierIdx: 5, label: '通宵福报封顶', clockStart: '23:30' };
  }

  function formatVirtualClock(stageIndex) {
    var idx = Math.max(1, stageIndex);
    if (idx <= 15) {
      var totalMin = 9 * 60 + Math.round(((idx - 1) / 14) * (9 * 60));
      var hh = Math.floor(totalMin / 60);
      var mm = totalMin % 60;
      return (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
    }
    var extraMin = (18 * 60) + (idx - 15) * 35;
    var eh = Math.floor(extraMin / 60) % 24;
    var em = extraMin % 60;
    return (eh < 10 ? '0' : '') + eh + ':' + (em < 10 ? '0' : '') + em;
  }

  // 高速档防死局钳制
  function computeStageTiming(baseTime, isBoss, speed) {
    var v = Math.max(1, Number(speed) || 1);
    var minFloor = isBoss ? 4.80 : 2.20;
    var realTime = Math.max(minFloor, Math.round((baseTime / v) * 100) / 100);
    var tapTarget = Math.max(8, Math.round(14 / Math.pow(v, 0.65)));
    var timingWindowMs = Math.max(95, Math.round(420 / Math.sqrt(v)));
    var holdRequired = Math.max(1.25, Math.round((2.2 / Math.sqrt(v)) * 100) / 100);
    return {
      realTime: realTime,
      tapTarget: tapTarget,
      timingWindowMs: timingWindowMs,
      holdRequired: holdRequired
    };
  }

  // 决定第 stageIndex 关的变体等级 (1, 2, 3)
  function getVariantLevel(stageIndex, rng) {
    if (stageIndex <= 4) return 1;
    if (stageIndex <= 10) return rng() < 0.65 ? 2 : 1;
    if (stageIndex <= 15) return rng() < 0.55 ? 2 : 3;
    return rng() < 0.35 ? 2 : 3;
  }

  // 生成一整局（或按需）确定的关卡调度器
  function buildStageDescriptor(stageIndex, seed, prevSceneId) {
    var stageSeed = ((seed ^ Math.imul(stageIndex, 2654435761)) >>> 0) || 1;
    var rng = createMulberry32(stageSeed);
    var phase = getStagePhase(stageIndex);

    // Boss 关固定节点: 5, 10, 15，无尽模式每 5 关轮换
    if (stageIndex % 5 === 0) {
      var bossOrder = Math.floor((stageIndex - 1) / 5) % Catalog.BOSSES.length;
      var boss = Catalog.BOSSES[bossOrder];
      var bTiming = computeStageTiming(boss.baseTime, true, phase.speed);
      return {
        stageIndex: stageIndex,
        stageSeed: stageSeed,
        isBoss: true,
        boss: boss,
        scene: null,
        variant: stageIndex > 15 ? 3 : (stageIndex >= 10 ? 2 : 1),
        modifier: null,
        phase: phase,
        clockText: formatVirtualClock(stageIndex),
        timing: bTiming
      };
    }

    // 常规关：相邻不重复
    var pool = Catalog.SCENES.filter(function (s) { return s.id !== prevSceneId; });
    var pickIdx = Math.floor(rng() * pool.length);
    var scene = pool[pickIdx];
    var variant = getVariantLevel(stageIndex, rng);
    var timing = computeStageTiming(scene.baseTime, false, phase.speed);

    // 第 6 关起 32% 概率叠加 1 个突发捣乱词条
    var modifier = null;
    if (stageIndex >= 6 && rng() < 0.32) {
      modifier = Catalog.MODIFIERS[Math.floor(rng() * Catalog.MODIFIERS.length)];
    }

    return {
      stageIndex: stageIndex,
      stageSeed: stageSeed,
      isBoss: false,
      boss: null,
      scene: scene,
      variant: variant,
      modifier: modifier,
      phase: phase,
      clockText: formatVirtualClock(stageIndex),
      timing: timing
    };
  }

  // 窝囊费计分
  function calcStageWage(stageDesc, isPerfect, streakCount) {
    var base = stageDesc.isBoss ? 80 : 30;
    var gradeMult = isPerfect ? 1.35 : 1.00;
    var modMult = stageDesc.modifier ? stageDesc.modifier.wageMult : 1.00;
    var streakBonus = Math.min(50, Math.max(0, streakCount) * 3);
    return Math.round(base * stageDesc.phase.wageMult * gradeMult * modMult) + streakBonus;
  }

  function calcClearBonus(sanityLeft) {
    if (sanityLeft >= 3) return 366;
    if (sanityLeft >= 1) return 188;
    return 0;
  }

  function clampRankScore(score) {
    return clamp(0, 999999, Math.round(Number(score) || 0));
  }

  // 4 维隐性行为标签（0~100）
  function computeBehaviorTags(metrics) {
    var m = metrics || {};
    var slackRate = m.slackTotal > 0 ? m.slackPass / m.slackTotal : 0.5;
    var calmRate = m.calmTotal > 0 ? m.calmPass / m.calmTotal : 0.5;
    var speedRate = m.speedTotal > 0 ? m.speedPass / m.speedTotal : 0.5;

    var avgCps = typeof m.avgCps === 'number' ? m.avgCps : 3.5;
    if (typeof m.avgCps !== 'number' && Array.isArray(m.cpsList) && m.cpsList.length > 0) {
      var sum = 0;
      for (var i = 0; i < m.cpsList.length; i += 1) sum += m.cpsList[i];
      avgCps = sum / m.cpsList.length;
    }

    var SL = Math.round(clamp(0, 100, 20 + 60 * slackRate + 10 * (m.perfectSlack || 0)));
    var PA = Math.round(clamp(0, 100, 15 + 55 * calmRate + 10 * (m.sanityLeft || 0)));
    var RB = Math.round(clamp(0, 100, 10 + 45 * (m.hitResistTrap ? 1 : 0) + 25 * (m.earlyInterrupt || 0) + 20 * (m.enteredEndless ? 1 : 0)));
    var SP = Math.round(clamp(0, 100, 25 + 45 * Math.min(1, avgCps / 6.5) + 20 * speedRate + 10 * Math.min(3, m.maxPhaseIdx || 0)));

    return { SL: SL, PA: PA, RB: RB, SP: SP };
  }

  // 12 基础诊断书确定性匹配（100% 完备无漏判）
  function resolveDiagnosis(runSummary) {
    var r = runSummary || {};
    var tags = r.tags || computeBehaviorTags(r.metrics);
    var cleared15 = !!r.cleared15;
    var sanityLeft = Number(r.sanityLeft || 0);
    var stagesCleared = Number(r.stagesCleared || 0);
    var fatalStageIndex = Number(r.fatalStageIndex || 0);
    var fatalSkeleton = String(r.fatalSkeleton || '');
    var fatalIsBoss = !!r.fatalIsBoss;

    var byId = function (id) {
      for (var i = 0; i < Catalog.DIAGNOSES.length; i += 1) {
        if (Catalog.DIAGNOSES[i].id === id) return Catalog.DIAGNOSES[i];
      }
      return Catalog.DIAGNOSES[0];
    };

    // 通关分支
    if (cleared15 && sanityLeft > 0) {
      var avgTag = (tags.SL + tags.PA + tags.RB + tags.SP) / 4;
      if (sanityLeft >= 3 && avgTag >= 75) return byId('C01');
      if (tags.SL >= 65 && tags.SL >= tags.PA && tags.SL >= tags.SP) return byId('C02');
      if (tags.PA >= 65 && tags.PA >= tags.SL && tags.PA >= tags.SP) return byId('C03');
      if (tags.SP >= 65 && tags.SP >= tags.SL && tags.SP >= tags.PA) return byId('C04');
      if (tags.RB >= 55 || r.perfectTimingCount > 0) return byId('C05');
      return byId('C06');
    }

    // 发疯掀桌分支
    if (cleared15 && fatalStageIndex >= 16) return byId('M03');
    if ((fatalSkeleton === 'resist' || fatalIsBoss) && tags.RB >= 60) return byId('M01');
    if (fatalStageIndex === 14 || fatalStageIndex === 15) return byId('M02');
    if (stagesCleared <= 3) return byId('M04');
    if ((fatalSkeleton === 'mash' || fatalSkeleton === 'dodge' || fatalSkeleton === 'maze') && tags.SP < 55) return byId('M05');
    return byId('M06');
  }

  // 8 档段位映射 + 临门一脚提示
  function resolveTier(score) {
    var s = Math.max(0, Number(score) || 0);
    var idx = 0;
    for (var i = 0; i < Catalog.TIERS.length; i += 1) {
      if (s >= Catalog.TIERS[i].minScore) idx = i;
    }
    var current = Catalog.TIERS[idx];
    var next = idx + 1 < Catalog.TIERS.length ? Catalog.TIERS[idx + 1] : null;
    var nextDiff = next ? Math.max(1, next.minScore - s) : 0;
    var percentile = Math.min(99, Math.max(8, Math.round(12 + 86 * (1 - Math.exp(-s / 2400)))));
    return {
      index: idx,
      tier: current,
      nextTier: next,
      nextDiff: nextDiff,
      percentile: percentile
    };
  }

  // 02 渐进成就可见与状态判定（阶梯链前一档领奖后才解锁下一档）
  function evaluateAchievements(stats, claimedIds) {
    var claimedMap = {};
    var list = Array.isArray(claimedIds) ? claimedIds : [];
    for (var i = 0; i < list.length; i += 1) claimedMap[list[i]] = true;

    // 找出每个 tierGroup 当前应当显示的那一档
    var groupActiveOrder = {};
    Catalog.ACHIEVEMENTS.forEach(function (ach) {
      if (!ach.tierGroup) return;
      var cur = groupActiveOrder[ach.tierGroup];
      if (!claimedMap[ach.id]) {
        if (cur === undefined || ach.order < cur) {
          groupActiveOrder[ach.tierGroup] = ach.order;
        }
      }
    });

    var result = [];
    Catalog.ACHIEVEMENTS.forEach(function (ach) {
      if (ach.tierGroup) {
        var activeOrder = groupActiveOrder[ach.tierGroup];
        // 若全部领完则显示最后一档
        if (activeOrder !== undefined && ach.order > activeOrder) return;
      }
      var curVal = Number((stats && stats[ach.targetType]) || 0);
      var completed = curVal >= ach.targetVal;
      var claimed = !!claimedMap[ach.id];
      result.push({
        ach: ach,
        currentVal: Math.min(curVal, ach.targetVal),
        completed: completed,
        claimed: claimed,
        hiddenMasked: !!(ach.isHidden && !completed && !claimed)
      });
    });
    return result;
  }

  // 03 神秘暗号兑换（幂等防重领）
  function redeemSecretCode(rawCode, unlockedDiagIds, redeemedCodes) {
    var code = String(rawCode || '').trim().toUpperCase();
    if (!code || !Catalog.SECRET_CODES[code]) {
      return { ok: false, reason: 'invalid', message: '暗号不对哦，去作者主页置顶笔记找找吧~' };
    }
    var used = Array.isArray(redeemedCodes) ? redeemedCodes : [];
    if (used.indexOf(code) !== -1) {
      return { ok: false, reason: 'already_used', message: '这个暗号已经兑换过啦~' };
    }
    var reward = Catalog.SECRET_CODES[code];
    var nextUnlocked = (Array.isArray(unlockedDiagIds) ? unlockedDiagIds.slice() : []);
    if (nextUnlocked.indexOf(reward.diagId) === -1) nextUnlocked.push(reward.diagId);
    var nextUsed = used.concat([code]);
    return {
      ok: true,
      diagId: reward.diagId,
      message: reward.title + '！',
      unlockedDiagIds: nextUnlocked,
      redeemedCodes: nextUsed
    };
  }

  // 6 位 Crockford Base32 工位挑战码编解码（30 bits）
  var B32_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  function encodeChallengeCode(seed, wage) {
    var s18 = (seed >>> 0) & 0x3FFFF;
    var w10 = clamp(0, 1023, Math.round((Number(wage) || 0) / 20));
    var c2 = ((s18 ^ (w10 * 7)) & 3);
    var val30 = ((s18 * 4096) + (w10 * 4) + c2) >>> 0;
    var out = '';
    for (var i = 0; i < 6; i += 1) {
      out = B32_ALPHABET.charAt(val30 & 31) + out;
      val30 = Math.floor(val30 / 32);
    }
    return out;
  }

  function decodeChallengeCode(code) {
    var clean = String(code || '').trim().toUpperCase()
      .replace(/O/g, '0').replace(/[IL]/g, '1');
    if (!/^[0-9A-HJKMNP-TV-Z]{6}$/.test(clean)) return null;
    var val30 = 0;
    for (var i = 0; i < 6; i += 1) {
      var idx = B32_ALPHABET.indexOf(clean.charAt(i));
      if (idx === -1) return null;
      val30 = val30 * 32 + idx;
    }
    var c2 = val30 & 3;
    var w10 = Math.floor(val30 / 4) & 1023;
    var s18 = Math.floor(val30 / 4096) & 0x3FFFF;
    if (((s18 ^ (w10 * 7)) & 3) !== c2) return null;
    return {
      code: clean,
      seed: s18 || 1,
      challengerScore: w10 * 20
    };
  }

  var Engine = {
    createMulberry32: createMulberry32,
    fnv1a32: fnv1a32,
    getBeijingDateKey: getBeijingDateKey,
    getDailySeed: getDailySeed,
    isYesterdayBeijing: isYesterdayBeijing,
    getStagePhase: getStagePhase,
    formatVirtualClock: formatVirtualClock,
    computeStageTiming: computeStageTiming,
    buildStageDescriptor: buildStageDescriptor,
    calcStageWage: calcStageWage,
    calcClearBonus: calcClearBonus,
    clampRankScore: clampRankScore,
    computeBehaviorTags: computeBehaviorTags,
    resolveDiagnosis: resolveDiagnosis,
    resolveTier: resolveTier,
    evaluateAchievements: evaluateAchievements,
    redeemSecretCode: redeemSecretCode,
    encodeChallengeCode: encodeChallengeCode,
    decodeChallengeCode: decodeChallengeCode
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Engine;
  } else {
    global.SlackingEngine = Engine;
  }
}(typeof window !== 'undefined' ? window : globalThis));
