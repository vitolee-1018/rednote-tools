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

  // 切回前台、冷启动恢复或每秒 tick 校准（宽松防作弊：仅防系统时间倒流负数，绝不误杀真学霸）
  function evaluateFocusProgress(session, nowMs) {
    if (!session || !session.active) {
      return { status: 'idle', elapsedMs: 0, elapsedMin: 0, remainMs: 0, plantStage: 0 };
    }
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var rawElapsedMs = ts - session.startedAt;
    var safeElapsedMs = rawElapsedMs < 0
      ? Math.max(0, (session.lastTickAt || session.startedAt) - session.startedAt)
      : rawElapsedMs;
    var elapsedMin = Math.floor(safeElapsedMs / 60000);

    if (session.mode === 'pomodoro' && elapsedMin >= session.targetMinutes) {
      return {
        status: 'completed',
        elapsedMs: session.targetMinutes * 60000,
        elapsedMin: session.targetMinutes,
        remainMs: 0,
        plantStage: Math.min(3, Math.floor(session.targetMinutes / 5))
      };
    }

    if (session.mode === 'free' && elapsedMin >= FREE_MODE_SINGLE_CAP_MIN) {
      return {
        status: 'auto_sealed',
        elapsedMs: FREE_MODE_SINGLE_CAP_MIN * 60000,
        elapsedMin: FREE_MODE_SINGLE_CAP_MIN,
        remainMs: 0,
        plantStage: 3,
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
      plantStage: Math.min(3, Math.floor(elapsedMin / 5))
    };
  }

  // 结算（零倒挂：统一 2 币/分 + 每日首颗完整番茄(>=25m)额外 +30 币，单日硬顶 750 币 + 新手首局 >=5m 破冰 +90 币）
  function settleFocusSession(focusProfile, elapsedMin, isFullPomodoro, targetMinutes, dateKey) {
    var fp = focusProfile || {};
    var dk = String(dateKey || '');
    var mins = Math.max(0, Math.floor(Number(elapsedMin) || 0));
    var isSameDay = (fp.todayDate === dk && dk !== '');
    var todayMin = isSameDay ? (Number(fp.todayMinutes) || 0) : 0;
    var todayCoinsEarned = isSameDay ? (Number(fp.todayCoinsEarned) || 0) : 0;
    var firstTomatoClaimed = isSameDay ? !!fp.todayFirstTomatoDone : false;

    if (mins < 5) {
      return {
        coins: 0,
        sessionCoins: 0,
        validMin: 0,
        rewardableMin: 0,
        tomatoes: 0,
        gotStamp: false,
        dailyFirstTomatoBonus: false,
        firstBreakIce: false,
        reason: 'too_short',
        message: '这次专注未满 5 分钟，下次再接再厉~'
      };
    }

    var remainingQuota = Math.max(0, DAILY_MAX_REWARD_MINUTES - todayMin);
    var rewardableMin = Math.min(mins, remainingQuota);
    var baseCoins = rewardableMin * 2;
    var isValidFullTomato = !!(mins >= 25 && rewardableMin > 0);
    var dailyFirstTomatoBonus = (isValidFullTomato && !firstTomatoClaimed) ? 30 : 0;
    var cappedSessionCoins = Math.min(
      baseCoins + dailyFirstTomatoBonus,
      Math.max(0, DAILY_MAX_COINS - todayCoinsEarned)
    );
    var firstBreakIceBonus = (!fp.firstFocusDone) ? 90 : 0;

    return {
      coins: cappedSessionCoins + firstBreakIceBonus,
      sessionCoins: cappedSessionCoins,
      validMin: mins,
      rewardableMin: rewardableMin,
      tomatoes: Math.floor(mins / 25),
      gotStamp: isValidFullTomato,
      dailyFirstTomatoBonus: dailyFirstTomatoBonus > 0,
      firstBreakIce: firstBreakIceBonus > 0,
      reason: 'ok',
      message: isValidFullTomato ? '太棒啦！收获一颗饱满番茄！' : '专注完成，稳稳前进了一小步！'
    };
  }

  function applyFocusSettlement(focusProfile, settlement, dateKey) {
    if (!focusProfile) return focusProfile;
    var dk = String(dateKey || '');
    if (focusProfile.todayDate !== dk && dk !== '') {
      focusProfile.todayDate = dk;
      focusProfile.todayMinutes = 0;
      focusProfile.todayCoinsEarned = 0;
      focusProfile.todayFirstTomatoDone = false;
    }
    focusProfile.activeSession = null;
    if (!settlement || settlement.validMin < 5) {
      return focusProfile;
    }
    focusProfile.totalMinutes = (focusProfile.totalMinutes || 0) + settlement.validMin;
    focusProfile.totalTomatoes = (focusProfile.totalTomatoes || 0) + (settlement.tomatoes || 0);
    focusProfile.todayMinutes = Math.min(
      DAILY_MAX_REWARD_MINUTES,
      (focusProfile.todayMinutes || 0) + settlement.validMin
    );
    focusProfile.todayCoinsEarned = Math.min(
      DAILY_MAX_COINS,
      (focusProfile.todayCoinsEarned || 0) + (settlement.sessionCoins || 0)
    );
    if (settlement.dailyFirstTomatoBonus) {
      focusProfile.todayFirstTomatoDone = true;
    }
    if (settlement.firstBreakIce) {
      focusProfile.firstFocusDone = true;
    }
    return focusProfile;
  }

  function formatDurationMMSS(ms) {
    var totalSec = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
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
    applyFocusSettlement: applyFocusSettlement,
    formatDurationMMSS: formatDurationMMSS
  };

  global.FocusEngine = FocusEngine;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = FocusEngine;
  }
}(typeof window !== 'undefined' ? window : globalThis));
