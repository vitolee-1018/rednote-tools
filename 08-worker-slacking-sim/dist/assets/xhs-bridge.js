// AUTO-SYNCED FROM shared/xhs-bridge.js — DO NOT EDIT DIRECTLY (run `node scripts/sync-shared.mjs`)
(function (global) {
  'use strict';

  var CACHE_TTL_DEFAULT = 45000;      // 45s 缓存，防 150 QPS 限频 (2009)
  var COOLDOWN_2009_DEFAULT = 60000;  // 触发 2009 后 60s 冷却
  var BACKOFF_2002 = [500, 1000, 2000, 4000];

  function createBridge(config) {
    var cfg = config || {};
    var STORAGE_KEY = String(cfg.storageKey || 'rednote_tool_profile_v1');
    var DEFAULT_NOTE_TITLE = String(cfg.defaultNoteTitle || '小红书互动小工具');
    var CACHE_TTL_MS = typeof cfg.cacheTtlMs === 'number' ? cfg.cacheTtlMs : CACHE_TTL_DEFAULT;
    var COOLDOWN_2009_MS = typeof cfg.cooldown2009Ms === 'number' ? cfg.cooldown2009Ms : COOLDOWN_2009_DEFAULT;

    var buildVersionPromise = null;
    var rankDisabled = false;
    var rankUnavailableReason = '排行榜暂不可用，请更新小红书后重试';
    var rankCooldownUntil = 0;
    var rankCache = {};             // key: board_period -> { ts, list, myRank }
    var rankListOnlyCache = {};     // key: board_period -> { ts, list }（独立缓存，不污染 fetchLeaderboard 的 myRank 契约）
    var rankStateListeners = [];
    var cachedVibrateOk = null;
    var vibrateUnavailableLogged = false;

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
    async function loadProfile(customKey) {
      var okVer = await isClientAtLeast(9460);
      var miniTool = getMiniTool();
      if (!okVer || !miniTool || typeof miniTool.getStorage !== 'function') return null;
      try {
        var res = await miniTool.getStorage({ key: customKey || STORAGE_KEY });
        if (!res || res.data === null || res.data === undefined || res.data === '') {
          return null;
        }
        var parsed = JSON.parse(res.data);
        return (parsed && typeof parsed === 'object') ? parsed : null;
      } catch (err) {
        return null;
      }
    }

    async function saveProfile(profile, customKey) {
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
        var res = await miniTool.setStorage({ key: customKey || STORAGE_KEY, data: serialized });
        return !!(res && res.errMsg === 'setStorage:ok');
      } catch (err2) {
        return false;
      }
    }

    // =========================================================
    // 3. 排行榜（客户端 9.51+ 内测：board 1~5）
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

    function clearCacheByPrefix(cacheObj, prefix) {
      var keys = Object.keys(cacheObj);
      for (var i = 0; i < keys.length; i += 1) {
        if (keys[i].indexOf(prefix) === 0) {
          delete cacheObj[keys[i]];
        }
      }
    }

    function invalidateBoardCache(board) {
      var prefix = String(board) + '_';
      clearCacheByPrefix(rankCache, prefix);
      clearCacheByPrefix(rankListOnlyCache, prefix);
    }

    function normalizeBoard(board) {
      var n = Math.round(Number(board) || 1);
      return (n >= 1 && n <= 5) ? n : 1;
    }

    async function submitScore(board, score) {
      var available = await canUseLeaderboard();
      if (!available) return { ok: false, reason: 'unavailable' };
      if (Date.now() < rankCooldownUntil) return { ok: false, reason: 'cooldown' };

      var b = normalizeBoard(board);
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

      var b = normalizeBoard(board);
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

    async function fetchRankListOnly(board, period, forceRefresh) {
      var available = await canUseLeaderboard();
      if (!available) return { ok: false, reason: 'unavailable' };

      var b = normalizeBoard(board);
      var validPeriods = ['all', 'month', 'week', 'day'];
      var p = validPeriods.indexOf(period) !== -1 ? period : 'day';
      var cacheKey = b + '_' + p;
      var now = Date.now();

      if (!forceRefresh) {
        if (rankCache[cacheKey] && (now - rankCache[cacheKey].ts) < CACHE_TTL_MS) {
          return { ok: true, cached: true, list: rankCache[cacheKey].list };
        }
        if (rankListOnlyCache[cacheKey] && (now - rankListOnlyCache[cacheKey].ts) < CACHE_TTL_MS) {
          return { ok: true, cached: true, list: rankListOnlyCache[cacheKey].list };
        }
      }

      if (now < rankCooldownUntil) {
        var stale = rankCache[cacheKey] || rankListOnlyCache[cacheKey];
        if (stale) {
          return { ok: true, cached: true, list: stale.list };
        }
        return { ok: false, reason: 'cooldown', errCode: 2009 };
      }

      var miniTool = getMiniTool();
      try {
        var listRes = await callWith2002Backoff(function () {
          return miniTool.getRankList({ board: b, period: p });
        });
        var list = (listRes && Array.isArray(listRes.data)) ? listRes.data : [];
        rankListOnlyCache[cacheKey] = { ts: Date.now(), list: list };
        return { ok: true, cached: false, list: list };
      } catch (err) {
        var code = handleRankErrorCode(err);
        return { ok: false, errCode: code, errMsg: (err && err.errMsg) || '' };
      }
    }

    async function fetchMyRankOnly(board, period) {
      var available = await canUseLeaderboard();
      if (!available) return null;
      if (Date.now() < rankCooldownUntil) return null;

      var b = normalizeBoard(board);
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

    // =========================================================
    // 5. 海报保存相册、小工具分享面板（9.53+）与发笔记（postNote）
    // =========================================================
    async function writeImageToTempFile(dataUrl) {
      var miniTool = getMiniTool();
      if (!dataUrl || !miniTool || typeof miniTool.writeTempFile !== 'function') {
        return dataUrl || '';
      }
      try {
        var res = await miniTool.writeTempFile({ data: dataUrl });
        if (res && typeof res.filePath === 'string' && res.filePath) {
          return res.filePath;
        }
      } catch (err) {
        console.warn('[media] writeTempFile failed, fallback to dataUrl', err && err.errCode, err && err.errMsg);
      }
      return dataUrl;
    }

    async function saveImageToAlbum(dataUrl) {
      var miniTool = getMiniTool();
      if (!miniTool || typeof miniTool.saveImageToPhotosAlbum !== 'function') {
        return { ok: false, reason: 'unavailable', message: '请在小红书 App 内保存到相册' };
      }
      if (!dataUrl) {
        return { ok: false, reason: 'empty', message: '战绩海报生成失败，请重试' };
      }
      try {
        var filePath = await writeImageToTempFile(dataUrl);
        await miniTool.saveImageToPhotosAlbum({ filePath: filePath });
        return { ok: true, filePath: filePath, message: '战绩海报已保存到相册' };
      } catch (err) {
        console.warn('[media] saveImageToPhotosAlbum failed', err && err.errCode, err && err.errMsg);
        return { ok: false, reason: 'failed', errCode: err && err.errCode, message: '保存失败，请检查相册权限后重试' };
      }
    }

    async function shareMiniToolCard() {
      var miniTool = getMiniTool();
      if (!miniTool || typeof miniTool.share !== 'function') {
        return { ok: false, reason: 'unavailable', message: '请在小红书 App 内点击右上角「···」分享' };
      }
      var okVer = await isClientAtLeast(9530);
      if (!okVer) {
        return { ok: false, reason: 'version', message: '请更新小红书至 9.53+ 或点右上角「···」分享' };
      }
      try {
        await miniTool.share({ type: 'card' });
        return { ok: true, message: '已拉起分享面板' };
      } catch (err) {
        console.warn('[share] miniTool.share failed', err && err.errCode, err && err.errMsg);
        return { ok: false, reason: 'failed', errCode: err && err.errCode, message: '分享已取消或暂不可用' };
      }
    }

    async function postResultNote(options) {
      var miniTool = getMiniTool();
      if (!miniTool || typeof miniTool.postNote !== 'function') {
        return { ok: false, reason: 'unavailable', message: '请在小红书 App 内一键发笔记' };
      }
      var opts = options || {};
      var title = String(opts.title || DEFAULT_NOTE_TITLE).slice(0, 20);
      var content = String(opts.content || '').slice(0, 1000);
      var mediaUrl = await writeImageToTempFile(opts.imageDataUrl || '');
      if (!mediaUrl) {
        return { ok: false, reason: 'empty', message: '战绩海报生成失败，无法发布笔记' };
      }
      try {
        await miniTool.postNote({
          title: title,
          content: content,
          pageType: 'photo_publish',
          mediaInfo: {
            image_resources: [{ url: mediaUrl }]
          }
        });
        return { ok: true, message: '已唤起笔记发布页' };
      } catch (err) {
        console.warn('[postNote] failed', err && err.errCode, err && err.errMsg);
        return { ok: false, reason: 'failed', errCode: err && err.errCode, message: '唤起发布页失败，请稍后重试' };
      }
    }

    // =========================================================
    // 6. 评论区晒图与快照串门（9.49+ interactionOpenApi）
    // =========================================================
    async function canUseCommentInteraction() {
      var okVer = await isClientAtLeast(9490);
      var miniTool = getMiniTool();
      return !!(okVer && miniTool && typeof miniTool.interactionOpenApi === 'function');
    }

    async function postCommentWithSnapshot(options) {
      var available = await canUseCommentInteraction();
      if (!available) {
        return { ok: false, reason: 'unavailable', message: '请更新小红书至 9.49+ 体验评论区晒店' };
      }
      var opts = options || {};
      var miniTool = getMiniTool();
      var payload = {
        action: 'post_comment',
        content: String(opts.content || '').slice(0, 300)
      };

      if (opts.imageDataUrl) {
        var filePath = await writeImageToTempFile(opts.imageDataUrl);
        if (filePath && filePath.indexOf('data:') !== 0) {
          payload.media_bean = [{
            media_type: 'image',
            cover_image_url: filePath
          }];
        }
      }

      if (opts.snapshotObj && typeof opts.snapshotObj === 'object') {
        try {
          var snapStr = JSON.stringify(opts.snapshotObj);
          // 严格守住 2KB 硬上限（预留安全余量至 1900 字符）
          if (snapStr.length <= 1900) {
            payload.miniToolSnapshotInfo = snapStr;
          }
        } catch (err) {
          // 忽略非法快照对象
        }
      }

      try {
        var res = await miniTool.interactionOpenApi({
          payload: payload,
          saveToAlbum: opts.saveToAlbum !== false
        });
        return {
          ok: true,
          routed: !!(res && res.routed),
          savedToAlbum: !!(res && res.savedToAlbum),
          message: '已唤起评论区，快发图邀请大家来串门吧'
        };
      } catch (err2) {
        console.warn('[comment] interactionOpenApi failed', err2 && err2.errCode, err2 && err2.errMsg);
        return { ok: false, reason: 'failed', errCode: err2 && err2.errCode, message: '唤起评论区失败，请稍后重试' };
      }
    }

    async function getLaunchSnapshot() {
      var xhs = global.xhs;
      var raw = null;
      if (xhs && xhs.launchOptions && xhs.launchOptions.miniToolSnapshotInfo) {
        raw = xhs.launchOptions.miniToolSnapshotInfo;
      } else {
        var miniTool = getMiniTool();
        if (miniTool && typeof miniTool.getLaunchOptions === 'function') {
          try {
            var opts = await miniTool.getLaunchOptions();
            raw = opts && opts.miniToolSnapshotInfo;
          } catch (err) {
            raw = null;
          }
        }
      }
      if (!raw) return null;
      if (typeof raw === 'object') return raw;
      if (typeof raw === 'string' && raw.length <= 2048) {
        try {
          var parsed = JSON.parse(raw);
          return (parsed && typeof parsed === 'object') ? parsed : null;
        } catch (err2) {
          return null;
        }
      }
      return null;
    }

    // =========================================================
    // 7. 赞赏与赞赏挽留开关（9.53.3+ 内测，严格版本门禁）
    // =========================================================
    async function canUseRewardAuthor() {
      var okVer = await isClientAtLeast(9533);
      var miniTool = getMiniTool();
      return !!(okVer && miniTool && typeof miniTool.rewardAuthor === 'function');
    }

    async function triggerRewardAuthor() {
      var available = await canUseRewardAuthor();
      if (!available) return { ok: false, reason: 'unavailable' };
      try {
        await getMiniTool().rewardAuthor();
        return { ok: true };
      } catch (err) {
        return { ok: false, reason: 'failed', errCode: err && err.errCode };
      }
    }

    async function setCloseRetentionEnabled(enabled) {
      var okVer = await isClientAtLeast(9533);
      var miniTool = getMiniTool();
      if (!okVer || !miniTool || typeof miniTool.setCloseRetentionEnabled !== 'function') return false;
      try {
        await miniTool.setCloseRetentionEnabled({ enabled: !!enabled });
        return true;
      } catch (err) {
        return false;
      }
    }

    var instance = {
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
      fetchRankListOnly: fetchRankListOnly,
      fetchMyRankOnly: fetchMyRankOnly,
      vibrateShort: vibrateShort,
      setKeepScreenOn: setKeepScreenOn,
      writeImageToTempFile: writeImageToTempFile,
      saveImageToAlbum: saveImageToAlbum,
      shareMiniToolCard: shareMiniToolCard,
      postResultNote: postResultNote,
      canUseCommentInteraction: canUseCommentInteraction,
      postCommentWithSnapshot: postCommentWithSnapshot,
      getLaunchSnapshot: getLaunchSnapshot,
      canUseRewardAuthor: canUseRewardAuthor,
      triggerRewardAuthor: triggerRewardAuthor,
      setCloseRetentionEnabled: setCloseRetentionEnabled
    };
    return instance;
  }

  var activeBridge = null;
  global.RednoteBridge = {
    create: function (config) {
      activeBridge = createBridge(config);
      return activeBridge;
    },
    getActive: function () {
      if (!activeBridge) activeBridge = createBridge({});
      return activeBridge;
    }
  };
}(window));
