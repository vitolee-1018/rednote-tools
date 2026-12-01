(function (global) {
  'use strict';

  var DAILY_MAX_REWARD_MINUTES = 360;
  var FREE_MODE_SINGLE_CAP_MIN = 180;
  var DAILY_MAX_COINS = 750;
  var VALID_POMODORO_MINUTES = [5, 15, 25, 45, 60];

  function startFocusSession(mode, targetMinutes, nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var m = (mode === 'free') ? 'free' : 'pomodoro';
    var target = 25;
    if (m === 'pomodoro') {
      var n = Math.round(Number(targetMinutes) || 25);
      target = VALID_POMODORO_MINUTES.indexOf(n) !== -1 ? n : Math.max(5, Math.min(180, n));
    } else {
      target = 0;
    }
    return {
      active: true,
      mode: m,
      targetMinutes: target,
      startedAt: ts,
      lastTickAt: ts
    };
  }

  // 切回前台、冷启动恢复或每秒 tick 校准：
  // - 单调时间 Math.max(nowMs, lastTickAt) 防系统时间部分回拨导致已学时长倒退
  // - 接入 lastSeenAt：系统时间回拨 > 1h 标记 clockFrozen=true 冻结发币
  function evaluateFocusProgress(session, nowMs, lastSeenAt) {
    if (!session || !session.active) {
      return { status: 'idle', elapsedMs: 0, elapsedMin: 0, remainMs: 0, plantStage: 0, clockFrozen: false };
    }
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var timeRollback = !!(lastSeenAt && ts < lastSeenAt - 3600000);
    var safeNow = Math.max(ts, session.lastTickAt || session.startedAt);
    var safeElapsedMs = Math.max(0, safeNow - session.startedAt);
    var elapsedMin = Math.floor(safeElapsedMs / 60000);

    if (session.mode === 'pomodoro' && elapsedMin >= session.targetMinutes) {
      return {
        status: 'completed',
        elapsedMs: session.targetMinutes * 60000,
        elapsedMin: session.targetMinutes,
        remainMs: 0,
        plantStage: Math.min(3, Math.floor(session.targetMinutes / 5)),
        clockFrozen: timeRollback
      };
    }

    if (session.mode === 'free' && elapsedMin >= FREE_MODE_SINGLE_CAP_MIN) {
      return {
        status: 'auto_sealed',
        elapsedMs: FREE_MODE_SINGLE_CAP_MIN * 60000,
        elapsedMin: FREE_MODE_SINGLE_CAP_MIN,
        remainMs: 0,
        plantStage: 3,
        clockFrozen: timeRollback,
        message: '已专注满 3 小时，记得起身喝水休息，已自动封存本段学时并结算奖励'
      };
    }

    return {
      status: 'running',
      elapsedMs: safeElapsedMs,
      elapsedMin: elapsedMin,
      remainMs: session.mode === 'pomodoro'
        ? Math.max(0, session.targetMinutes * 60000 - safeElapsedMs)
        : 0,
      plantStage: Math.min(3, Math.floor(elapsedMin / 5)),
      clockFrozen: timeRollback
    };
  }

  // 结算（零倒挂：统一 2 币/分 + 每日首颗 >=25m 番茄额外 +30 币，单日硬顶 750 币；新手首局 +90 币独立破冰不占日上限）
  function settleFocusSession(focusProfile, elapsedMin, localDateKey, clockFrozen) {
    var fp = focusProfile || {};
    var mins = Math.floor(Math.max(0, Number(elapsedMin) || 0));
    var dk = String(localDateKey || '');
    var isSameDay = (fp.todayDate === dk && dk !== '');
    var todayMin = isSameDay ? (Number(fp.todayMinutes) || 0) : 0;
    var todayCoinsEarned = isSameDay ? (Number(fp.todayCoinsEarned) || 0) : 0;
    var firstTomatoClaimed = isSameDay ? !!fp.todayFirstTomatoDone : false;

    if (clockFrozen) {
      return {
        sessionCoins: 0,
        breakIceCoins: 0,
        totalCoins: 0,
        coins: 0,
        validMin: 0,
        rewardableMin: 0,
        tomatoes: 0,
        gotStamp: false,
        dailyFirstTomatoBonus: false,
        firstBreakIce: false,
        nextFocusProfile: fp,
        rankScore: Math.min(360, todayMin),
        reason: 'clock_frozen',
        message: '检测到系统时间回拨超过 1 小时，请校准时间后再领奖~'
      };
    }

    if (mins < 5) {
      return {
        sessionCoins: 0,
        breakIceCoins: 0,
        totalCoins: 0,
        coins: 0,
        validMin: 0,
        rewardableMin: 0,
        tomatoes: 0,
        gotStamp: false,
        dailyFirstTomatoBonus: false,
        firstBreakIce: false,
        nextFocusProfile: fp,
        rankScore: Math.min(360, todayMin),
        reason: 'too_short',
        message: '这次专注未满 5 分钟，下次再接再厉~'
      };
    }

    var remainingQuota = Math.max(0, DAILY_MAX_REWARD_MINUTES - todayMin);
    var rewardableMin = Math.min(mins, remainingQuota);
    var baseCoins = rewardableMin * 2;
    var tomatoes = Math.floor(mins / 25);
    var gotStamp = (mins >= 25);
    var dailyFirstTomatoBonus = (gotStamp && rewardableMin > 0 && !firstTomatoClaimed) ? 30 : 0;
    var sessionCoins = Math.min(
      baseCoins + dailyFirstTomatoBonus,
      Math.max(0, DAILY_MAX_COINS - todayCoinsEarned)
    );
    var breakIceCoins = (!fp.firstFocusDone) ? 90 : 0;
    var nextTodayMinutes = todayMin + mins;

    var nextFocusProfile = Object.assign({}, fp, {
      firstFocusDone: true,
      totalMinutes: (fp.totalMinutes || 0) + mins,
      totalTomatoes: (fp.totalTomatoes || 0) + tomatoes,
      todayDate: dk,
      todayMinutes: nextTodayMinutes,
      todayCoinsEarned: todayCoinsEarned + sessionCoins,
      todayFirstTomatoDone: firstTomatoClaimed || (dailyFirstTomatoBonus > 0),
      activeSession: null
    });

    return {
      sessionCoins: sessionCoins,
      breakIceCoins: breakIceCoins,
      totalCoins: sessionCoins + breakIceCoins,
      coins: sessionCoins + breakIceCoins,
      validMin: mins,
      rewardableMin: rewardableMin,
      tomatoes: tomatoes,
      gotStamp: gotStamp,
      dailyFirstTomatoBonus: dailyFirstTomatoBonus > 0,
      firstBreakIce: breakIceCoins > 0,
      nextFocusProfile: nextFocusProfile,
      rankScore: Math.min(360, nextTodayMinutes),
      reason: 'ok',
      message: gotStamp ? '太棒啦！收获一颗饱满番茄！' : '专注完成，稳稳前进了一小步！'
    };
  }

  function formatDurationMMSS(ms, roundMode) {
    var secFloat = (Number(ms) || 0) / 1000;
    var totalSec = Math.max(0, roundMode === 'floor' ? Math.floor(secFloat) : Math.ceil(secFloat));
    var mins = Math.floor(totalSec / 60);
    var secs = totalSec % 60;
    return (mins < 10 ? '0' + mins : String(mins)) + ':' + (secs < 10 ? '0' + secs : String(secs));
  }

  var FocusEngine = {
    DAILY_MAX_REWARD_MINUTES: DAILY_MAX_REWARD_MINUTES,
    FREE_MODE_SINGLE_CAP_MIN: FREE_MODE_SINGLE_CAP_MIN,
    DAILY_MAX_COINS: DAILY_MAX_COINS,
    VALID_POMODORO_MINUTES: VALID_POMODORO_MINUTES,
    startFocusSession: startFocusSession,
    evaluateFocusProgress: evaluateFocusProgress,
    settleFocusSession: settleFocusSession,
    formatDurationMMSS: formatDurationMMSS
  };

  global.FocusEngine = FocusEngine;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = FocusEngine;
  }
}(typeof window !== 'undefined' ? window : globalThis));
