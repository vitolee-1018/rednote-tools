(function (global) {
  'use strict';

  var CC = global.ColorChallenge = global.ColorChallenge || {};

  var STORAGE_KEY = 'cc_profile_v1';
  var CACHE_TTL_MS = 45000;       // 45s 缓存，防 150 QPS 限频 (2009)
  var COOLDOWN_2009_MS = 60000;   // 触发 2009 后 60s 冷却
  var BACKOFF_2002 = [500, 1000, 2000, 4000];

  var buildVersionPromise = null;
  var rankDisabled = false;
  var rankUnavailableReason = '排行榜暂不可用，请更新小红书后重试';
  var rankCooldownUntil = 0;
  var rankCache = {};             // key: board_period -> { ts, list, myRank }
  var rankStateListeners = [];

  function readBuildVersionFromOptions(launchOptions) {
    var env = launchOptions && launchOptions.miniToolEnv;
    var val = env && env.buildVersion;
    if (typeof val !== 'number' && typeof val !== 'string') return null;
    if (!/^[1-9]\d{6,}$/.test(String(val))) return null;
    var n = Number(val);
    return Number.isSafeInteger(n) ? n : null;
  }

  function getBuildVersion() {
    if (buildVersionPromise) return buildVersionPromise;
    buildVersionPromise = (async function () {
      var xhs = global.xhs;
      var syncBv = readBuildVersionFromOptions(xhs && xhs.launchOptions);
      if (syncBv !== null) return syncBv;

      var miniTool = xhs && xhs.miniTool;
      if (!miniTool || typeof miniTool.getLaunchOptions !== 'function') return null;
      try {
        var opts = await miniTool.getLaunchOptions();
        return readBuildVersionFromOptions(opts);
      } catch (err) {
        return null;
      }
    }());
    return buildVersionPromise;
  }

  function getClientVersion(buildVersion) {
    return (typeof buildVersion === 'number' && Number.isSafeInteger(buildVersion) && buildVersion > 0)
      ? Math.floor(buildVersion / 1000)
      : null;
  }

  async function isClientAtLeast(minClientVer) {
    var bv = await getBuildVersion();
    var cv = getClientVersion(bv);
    return cv !== null && cv >= minClientVer;
  }

  function getMiniTool() {
    return (global.xhs && global.xhs.miniTool) ? global.xhs.miniTool : null;
  }

  function delayMs(ms) {
    return new Promise(function (resolve) {
      global.setTimeout(resolve, ms);
    });
  }

  // =========================================================
  // 1. 窗口与胶囊避让（客户端 9.49+；9.55+ 返回 capsule）
  // =========================================================
  async function applyCapsuleSafeTop() {
    var okVer = await isClientAtLeast(9490);
    var miniTool = getMiniTool();
    if (!okVer || !miniTool || typeof miniTool.getWindowInfo !== 'function') return null;
    try {
      var info = await miniTool.getWindowInfo();
      var menu = (info && info.menuButtons) || {};
      var capsule = menu.capsule;
      var isVis = function (rect) { return rect && rect.width > 0 && rect.height > 0; };
      var rects = isVis(capsule) ? [capsule] : [menu.back, menu.me, menu.share].filter(isVis);
      var baseTop = (info && info.safeArea && typeof info.safeArea.top === 'number') ? info.safeArea.top : 0;
      var contentTop = rects.reduce(function (acc, r) { return Math.max(acc, r.bottom); }, baseTop);
      if (contentTop > 0) {
        document.documentElement.style.setProperty('--header-safe-top', Math.round(contentTop + 8) + 'px');
      }
      if (isVis(capsule) && typeof info.windowWidth === 'number' && info.windowWidth > 0) {
        document.documentElement.style.setProperty('--follow-tip-top', Math.round(capsule.bottom + 10) + 'px');
        // 胶囊左侧区域为「更多 ···」按钮，将箭头精准对准该位置
        var moreCenterX = capsule.left + capsule.width * 0.28;
        var arrowFromRight = Math.max(18, Math.min(120, Math.round(info.windowWidth - moreCenterX - 18)));
        document.documentElement.style.setProperty('--follow-arrow-right', arrowFromRight + 'px');
      }
      return info;
    } catch (err) {
      return null;
    }
  }

  // =========================================================
  // 2. 容器本地 Storage（客户端 9.46+，严守 iOS 空串与不回退规范）
  // =========================================================
  async function loadProfile() {
    var okVer = await isClientAtLeast(9460);
    var miniTool = getMiniTool();
    if (!okVer || !miniTool || typeof miniTool.getStorage !== 'function') return null;
    try {
      var res = await miniTool.getStorage({ key: STORAGE_KEY });
      // iOS 读不存在 key 会返回 { data: "" }，必须先判空再 parse
      if (!res || res.data === null || res.data === undefined || res.data === '') {
        return null;
      }
      var parsed = JSON.parse(res.data);
      return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch (err) {
      return null;
    }
  }

  async function saveProfile(profile) {
    var okVer = await isClientAtLeast(9460);
    var miniTool = getMiniTool();
    if (!okVer || !miniTool || typeof miniTool.setStorage !== 'function') return false;
    var serialized;
    try {
      serialized = JSON.stringify(profile);
    } catch (err) {
      return false;
    }
    if (typeof serialized !== 'string') return false;
    try {
      var res = await miniTool.setStorage({ key: STORAGE_KEY, data: serialized });
      return !!(res && res.errMsg === 'setStorage:ok');
    } catch (err2) {
      return false;
    }
  }

  // =========================================================
  // 3. 排行榜（客户端 9.51+ 内测：board 1=无尽榜, board 2=今日同题榜）
  // =========================================================
  function onRankAvailabilityChange(cb) {
    if (typeof cb === 'function') rankStateListeners.push(cb);
  }

  function disableRankSilently() {
    if (rankDisabled) return;
    rankDisabled = true;
    for (var i = 0; i < rankStateListeners.length; i += 1) {
      try {
        rankStateListeners[i](false);
      } catch (err) {
        // 忽略监听器异常
      }
    }
  }

  async function canUseLeaderboard() {
    if (rankDisabled) return false;
    var miniTool = getMiniTool();
    if (!miniTool) {
      rankUnavailableReason = '排行榜需在小红书中体验';
      return false;
    }
    var hasMethods = typeof miniTool.submitScore === 'function'
      && typeof miniTool.getRankList === 'function'
      && typeof miniTool.getMyRank === 'function';
    if (!hasMethods) {
      rankUnavailableReason = '当前环境暂未开放排行榜';
      console.warn('[rank] unavailable: missing platform methods');
      return false;
    }
    var okVer = await isClientAtLeast(9510);
    // 版本读取完成前可能收到其他请求的权限错误，不能再把入口打开。
    if (!okVer) {
      rankUnavailableReason = '排行榜需小红书 9.51 或以上版本';
      console.warn('[rank] unavailable: client version', getClientVersion(await getBuildVersion()));
    }
    return okVer && !rankDisabled;
  }

  function handleRankErrorCode(err) {
    var code = Number(err && err.errCode) || 0;
    console.warn('[rank] request failed', code, (err && err.errMsg) || '');
    if (code === 1005 || code === 10003) {
      rankUnavailableReason = '当前版本暂未开通排行榜';
      disableRankSilently();
    } else if (code === 2009) {
      rankCooldownUntil = Date.now() + COOLDOWN_2009_MS;
    }
    return code;
  }

  function invalidateBoardCache(board) {
    var prefix = String(board) + '_';
    var keys = Object.keys(rankCache);
    for (var i = 0; i < keys.length; i += 1) {
      if (keys[i].indexOf(prefix) === 0) {
        delete rankCache[keys[i]];
      }
    }
  }

  async function submitScore(board, score) {
    var available = await canUseLeaderboard();
    if (!available) return { ok: false, reason: 'unavailable' };
    if (Date.now() < rankCooldownUntil) return { ok: false, reason: 'cooldown' };

    var b = (board === 2) ? 2 : 1;
    var s = Math.max(0, Math.min(999999, Math.round(Number(score) || 0)));
    if (!Number.isFinite(s) || s <= 0) return { ok: false, reason: 'zero' };

    var miniTool = getMiniTool();
    try {
      var res = await miniTool.submitScore({ board: b, score: s });
      invalidateBoardCache(b);
      return { ok: true, bestScore: res && typeof res.score === 'number' ? res.score : s };
    } catch (err) {
      var code = handleRankErrorCode(err);
      return { ok: false, errCode: code, errMsg: (err && err.errMsg) || '' };
    }
  }

  async function callWith2002Backoff(fn) {
    var lastErr = null;
    for (var attempt = 0; attempt <= BACKOFF_2002.length; attempt += 1) {
      try {
        return await fn();
      } catch (err) {
        lastErr = err;
        var code = handleRankErrorCode(err);
        if (code === 2002 && attempt < BACKOFF_2002.length) {
          await delayMs(BACKOFF_2002[attempt]);
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  }

  async function fetchLeaderboard(board, period, forceRefresh) {
    var available = await canUseLeaderboard();
    if (!available) return { ok: false, reason: 'unavailable' };

    var b = (board === 2) ? 2 : 1;
    var validPeriods = ['all', 'month', 'week', 'day'];
    var p = validPeriods.indexOf(period) !== -1 ? period : 'day';
    var cacheKey = b + '_' + p;
    var now = Date.now();

    if (!forceRefresh && rankCache[cacheKey] && (now - rankCache[cacheKey].ts) < CACHE_TTL_MS) {
      return {
        ok: true,
        cached: true,
        list: rankCache[cacheKey].list,
        myRank: rankCache[cacheKey].myRank
      };
    }

    if (now < rankCooldownUntil) {
      if (rankCache[cacheKey]) {
        return {
          ok: true,
          cached: true,
          list: rankCache[cacheKey].list,
          myRank: rankCache[cacheKey].myRank
        };
      }
      return { ok: false, reason: 'cooldown', errCode: 2009 };
    }

    var miniTool = getMiniTool();
    try {
      var listRes = await callWith2002Backoff(function () {
        return miniTool.getRankList({ board: b, period: p });
      });
      var myRes = await callWith2002Backoff(function () {
        return miniTool.getMyRank({ board: b, period: p });
      });
      var list = (listRes && Array.isArray(listRes.data)) ? listRes.data : [];
      var myRank = myRes || { status: 'NOT_PARTICIPATING', rank: null, score: null };

      rankCache[cacheKey] = { ts: Date.now(), list: list, myRank: myRank };
      return { ok: true, cached: false, list: list, myRank: myRank };
    } catch (err) {
      var code = handleRankErrorCode(err);
      return { ok: false, errCode: code, errMsg: (err && err.errMsg) || '' };
    }
  }

  async function fetchMyRankOnly(board, period) {
    var available = await canUseLeaderboard();
    if (!available) return null;
    if (Date.now() < rankCooldownUntil) return null;

    var b = (board === 2) ? 2 : 1;
    var p = period || 'day';
    var miniTool = getMiniTool();
    try {
      return await callWith2002Backoff(function () {
        return miniTool.getMyRank({ board: b, period: p });
      });
    } catch (err) {
      handleRankErrorCode(err);
      return null;
    }
  }

  // =========================================================
  // 4. 触感反馈 vibrateShort（9.50+）与屏幕常亮 setKeepScreenOn（9.55+）
  // =========================================================
  var cachedVibrateOk = null;
  var vibrateUnavailableLogged = false;

  async function vibrateShort(type) {
    var miniTool = getMiniTool();
    if (!miniTool || typeof miniTool.vibrateShort !== 'function') {
      if (!vibrateUnavailableLogged) console.warn('[haptic] unavailable: missing vibrateShort');
      vibrateUnavailableLogged = true;
      return;
    }
    if (cachedVibrateOk === null) {
      cachedVibrateOk = await isClientAtLeast(9500);
    }
    if (!cachedVibrateOk) {
      if (!vibrateUnavailableLogged) console.warn('[haptic] unavailable: client version', getClientVersion(await getBuildVersion()));
      vibrateUnavailableLogged = true;
      return;
    }
    var level = (type === 'heavy' || type === 'medium' || type === 'light') ? type : 'light';
    try {
      await miniTool.vibrateShort({ type: level });
    } catch (err) {
      console.warn('[haptic] vibrateShort failed', err && err.errCode, err && err.errMsg);
    }
  }

  async function setKeepScreenOn(keep) {
    var okVer = await isClientAtLeast(9550);
    var miniTool = getMiniTool();
    if (!okVer || !miniTool || typeof miniTool.setKeepScreenOn !== 'function') return;
    try {
      await miniTool.setKeepScreenOn({ keepScreenOn: !!keep });
    } catch (err) {
      // 静默降级
    }
  }

  CC.Bridge = {
    getBuildVersion: getBuildVersion,
    getClientVersion: getClientVersion,
    isClientAtLeast: isClientAtLeast,
    applyCapsuleSafeTop: applyCapsuleSafeTop,
    loadProfile: loadProfile,
    saveProfile: saveProfile,
    canUseLeaderboard: canUseLeaderboard,
    getRankUnavailableReason: function () { return rankUnavailableReason; },
    onRankAvailabilityChange: onRankAvailabilityChange,
    submitScore: submitScore,
    fetchLeaderboard: fetchLeaderboard,
    fetchMyRankOnly: fetchMyRankOnly,
    vibrateShort: vibrateShort,
    setKeepScreenOn: setKeepScreenOn
  };
}(window));