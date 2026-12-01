(function (global) {
  'use strict';

  var Catalog = global.StudyCatalog;
  var RoomSync = global.RoomSyncEngine;
  var FocusEngine = global.FocusEngine;
  var Meta = global.MetaSystems;
  var AudioMixer = global.AudioMixer;
  var Renderer = global.SceneRenderer;
  var Icons = global.RednoteIcons;

  var Bridge = global.RednoteBridge ? global.RednoteBridge.create({
    storageKey: 'virtual_study_room_v1',
    defaultNoteTitle: '我的好同桌'
  }) : null;

  var HEARTBEAT_WRITE_MS = 6 * 60000;
  var ROOM_POLL_READ_MS = 60000;

  var profile = Catalog.migrateProfile({});
  var saveChain = Promise.resolve();
  var uiBusy = false;

  var runtime = {
    uiMode: 'LOBBY', // 'LOBBY' | 'FOCUSING' | 'BREAK_5M'
    selectedMode: 'pomodoro',
    selectedMinutes: 5,
    roomMode: 'public_board',
    lastSubmittedByBoard: {},
    lastSubmittedStudyRank: null,
    pendingAvatarSync: false,
    pendingStudyRankSubmit: false,
    settlingFocus: false,
    startingFocus: false,
    resumingForeground: false,
    activeModal: '',
    pendingReturnLobbyGuide: false,
    returnLobbyGuideHandled: false,
    roomReqSeq: 0,
    rankReqSeq: 0,
    botPoolState: null,
    seats: [],
    realListCount: 0,
    invitedBuddy: null,
    hitZones: [],
    plantStage: 0,
    petCheering: false,
    isLandscape: false,
    isDimScreen: false,
    deskTab: 'avatar',
    compTab: 'items',
    rankPeriod: 'day',
    photoStyle: 'polaroid',
    lastSettlement: null,
    lastBreakDrink: null,
    lastPhotoDataUrl: '',
    breakRemainSec: 300,
    canUseComment: false,
    canUseRank: false,
    followGuideShownThisSession: false,
    focusUiTimer: null,
    heartbeatTimer: null,
    pollTimer: null,
    toastTimer: null,
    holdTimer: null,
    breakTimer: null,
    petCheerTimer: null,
    holdStartAt: 0,
    cheerReplyTimers: [],
    hapticTimers: []
  };

  function $(id) { return document.getElementById(id); }

  function showToast(msg, durationMs) {
    var el = $('toastEl');
    if (!el) return;
    el.textContent = String(msg || '');
    el.classList.remove('hidden');
    if (runtime.toastTimer) global.clearTimeout(runtime.toastTimer);
    runtime.toastTimer = global.setTimeout(function () {
      el.classList.add('hidden');
    }, durationMs || 2400);
  }

  function showBubble(msg) {
    var layer = $('bubbleLayer');
    if (!layer) return;
    var node = document.createElement('div');
    node.className = 'float-bubble';
    node.textContent = String(msg || '');
    layer.appendChild(node);
    global.setTimeout(function () {
      if (node.parentNode) node.parentNode.removeChild(node);
    }, 2300);
  }

  function spawnJuiceSparks(x, y, colors, count) {
    var layer = $('bubbleLayer');
    if (!layer) return;
    var palette = Array.isArray(colors) && colors.length ? colors : ['#F6BD60', '#F28482', '#84A59D', '#FFD166'];
    var n = Math.min(12, Math.max(6, Number(count) || 8));
    for (var i = 0; i < n; i += 1) {
      var dot = document.createElement('span');
      dot.className = 'juice-spark';
      var angle = (Math.PI * 2 * i) / n + (Math.random() * 0.4 - 0.2);
      var dist = 24 + Math.random() * 34;
      dot.style.left = Math.round(x || 180) + 'px';
      dot.style.top = Math.round(y || 220) + 'px';
      dot.style.background = palette[i % palette.length];
      dot.style.setProperty('--dx', Math.round(Math.cos(angle) * dist) + 'px');
      dot.style.setProperty('--dy', Math.round(Math.sin(angle) * dist - 12) + 'px');
      layer.appendChild(dot);
      (function (el) {
        global.setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 680);
      }(dot));
    }
  }

  // =========================================================
  // 1. 串行持久化（严格仅走小红书容器 Storage）
  // =========================================================
  function persistProfile() {
    if (!Bridge || typeof Bridge.saveProfile !== 'function') return Promise.resolve(false);
    var snapshot = Catalog.deepClone(profile);
    saveChain = saveChain.then(function () {
      return Bridge.saveProfile(snapshot);
    }).catch(function () {
      return false;
    });
    return saveChain;
  }

  function flushPersistProfile() {
    return persistProfile();
  }

  // =========================================================
  // 2. 视口与横竖屏管理（横屏仅在 FOCUSING 态生效，退出强制归位竖屏）
  // =========================================================
  function syncViewportSize() {
    var vv = global.visualViewport;
    var w = (vv && vv.width) ? Math.round(vv.width) : (global.innerWidth || 390);
    var h = (vv && vv.height) ? Math.round(vv.height) : (global.innerHeight || 844);
    document.documentElement.style.setProperty('--app-width', w + 'px');
    document.documentElement.style.setProperty('--app-height', h + 'px');
    if (runtime.isLandscape) toggleLandscapeMode(true);
    renderStageCanvas();
  }

  function updateLandscapeBtnDom(isLandscape) {
    var btn = $('landscapeBtn');
    if (!btn) return;
    btn.textContent = '';
    var ic = document.createElement('span');
    ic.className = 'wc-icon wc-icon-sm wc-landscape';
    ic.style.marginRight = '5px';
    btn.appendChild(ic);
    var txtNode = (typeof document.createTextNode === 'function')
      ? document.createTextNode(isLandscape ? '竖屏' : '横屏立桌')
      : (function () { var s = document.createElement('span'); s.textContent = isLandscape ? '竖屏' : '横屏立桌'; return s; }());
    btn.appendChild(txtNode);
  }

  function toggleLandscapeMode(enable) {
    if (enable && runtime.uiMode !== 'FOCUSING') return;
    var shell = $('stageShell');
    if (!shell) return;
    var isNativeLandscape = (global.innerWidth || 390) > (global.innerHeight || 844);
    shell.classList.remove('is-landscape-rotated', 'is-landscape-native');
    if (!enable) {
      runtime.isLandscape = false;
      updateLandscapeBtnDom(false);
      renderStageCanvas();
      return;
    }
    runtime.isLandscape = true;
    shell.classList.add(isNativeLandscape ? 'is-landscape-native' : 'is-landscape-rotated');
    updateLandscapeBtnDom(true);
    renderStageCanvas();
  }

  function openInputModalSafe(openFn) {
    if (runtime.isLandscape) toggleLandscapeMode(false);
    if (typeof openFn === 'function') openFn();
  }

  function hideLeaderboardEntry() {
    var btn = $('navRankBtn');
    if (btn) btn.classList.add('hidden');
  }

  // =========================================================
  // 3. 顶栏 HUD、红点与三态切换
  // =========================================================
  function updateHudAndDots() {
    var coinsEl = $('coinsVal');
    var streakEl = $('streakVal');
    var roomLabelEl = $('roomLabel');
    var statsEl = $('ambientStatsText');
    if (coinsEl) coinsEl.textContent = String(profile.coins || 0);
    if (streakEl) streakEl.textContent = String((profile.checkin && profile.checkin.streakDays) || 0);
    if (roomLabelEl) roomLabelEl.textContent = (profile.room.roomNo || 101) + '房';

    var stats = RoomSync.calcTodayStudyStats(Date.now(), runtime.realListCount);
    if (statsEl) {
      statsEl.textContent = '今日已有 ' + stats.todayLearners.toLocaleString() + ' 位同桌在学 · 开放 ' + stats.openRooms + ' 间自习室';
    }

    var dotGacha = $('dotGacha');
    var dotCheckin = $('dotCheckin');
    var dotComp = $('dotCompendium');
    if (dotGacha) dotGacha.classList.toggle('hidden', !((profile.tickets || 0) > 0 || (profile.coins || 0) >= 100));
    if (dotCheckin) {
      var cs = Meta.getCheckinStatus(profile.checkin, Date.now());
      dotCheckin.classList.toggle('hidden', !cs.canClaimToday);
    }
    if (dotComp) {
      var ms = Meta.evaluateCompendiumMilestones(profile.compendium.unlockedIds, profile.compendium.claimedMilestones);
      var achs = Meta.evaluateAchievements(profile);
      var hasNewItems = Array.isArray(profile.compendium.newIds) && profile.compendium.newIds.length > 0;
      dotComp.classList.toggle('hidden', !(hasNewItems || ms.some(function (m) { return m.claimable; }) || achs.some(function (a) { return a.claimable; })));
    }

    var muteIcon = $('muteIcon');
    if (muteIcon && Icons) {
      muteIcon.setAttribute('data-icon', profile.settings.muted ? 'mute' : 'volume');
      Icons.hydrate(muteIcon.parentNode);
    }

    var banner = $('buddyBanner');
    var bannerText = $('buddyBannerText');
    if (banner && bannerText) {
      if (runtime.invitedBuddy && runtime.uiMode === 'LOBBY') {
        bannerText.textContent = runtime.invitedBuddy.nickname + '：' + (runtime.invitedBuddy.msg || '来坐我旁边一起学吧！');
        banner.classList.remove('hidden');
      } else {
        banner.classList.add('hidden');
      }
    }
  }

  function renderStageCanvas() {
    var canvas = $('studyCanvas');
    if (!canvas || !Renderer) return;
    var bj = RoomSync.getBeijingParts(Date.now());
    var stickyNotes = RoomSync.getDailyStickyNotes(bj.dateKey, profile.desk.flagText);
    runtime.hitZones = Renderer.renderStudyStage(canvas, {
      profile: profile,
      seats: runtime.seats,
      stickyNotes: stickyNotes,
      plantStage: runtime.plantStage,
      petCheering: runtime.petCheering,
      coStudyActive: !!(runtime.invitedBuddy && runtime.uiMode === 'FOCUSING'),
      nowMs: Date.now()
    }) || [];
  }

  function setUiMode(mode) {
    runtime.uiMode = mode;
    var shell = $('stageShell');
    var dock = $('bottomDock');
    var focusHud = $('focusHud');
    if (shell) {
      shell.classList.remove('mode-lobby', 'mode-focusing', 'mode-break');
      shell.classList.add(mode === 'FOCUSING' ? 'mode-focusing' : (mode === 'BREAK_5M' ? 'mode-break' : 'mode-lobby'));
    }
    if (dock) dock.classList.toggle('hidden', mode === 'FOCUSING');
    if (focusHud) focusHud.classList.toggle('hidden', mode !== 'FOCUSING');

    if (mode === 'FOCUSING') {
      if (profile.settings.landscapePref) toggleLandscapeMode(true);
    } else {
      toggleLandscapeMode(false);
      if (runtime.isDimScreen) {
        runtime.isDimScreen = false;
        var dim = $('dimOverlay');
        if (dim) dim.classList.add('hidden');
      }
    }

    if (runtime.breakTimer) { global.clearInterval(runtime.breakTimer); runtime.breakTimer = null; }
    if (mode === 'BREAK_5M') {
      runtime.breakRemainSec = 300;
      runtime.breakTimer = global.setInterval(function () {
        runtime.breakRemainSec = Math.max(0, runtime.breakRemainSec - 1);
        var el = $('breakCountdownVal');
        if (el) el.textContent = FocusEngine.formatDurationMMSS(runtime.breakRemainSec * 1000);
        if (runtime.breakRemainSec <= 0) {
          global.clearInterval(runtime.breakTimer);
          runtime.breakTimer = null;
        }
      }, 1000);
    }

    updateHudAndDots();
    renderStageCanvas();
  }

  // =========================================================
  // 4. 32 房心跳（按 board 分桶）+ 60s 只读轮询 + 溢流熔断
  // =========================================================
  function getCurrentStatusId() {
    if (runtime.uiMode === 'BREAK_5M') return 2;
    if (runtime.uiMode === 'FOCUSING') {
      var s = profile.focus.activeSession;
      if (s && s.mode === 'pomodoro' && s.targetMinutes >= 45) return 1;
    }
    return 0;
  }

  function refreshRoomSeatsWithBots(nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var roomNo = profile.room.roomNo || 101;
    var realUsers = [];
    for (var i = 0; i < runtime.seats.length; i += 1) {
      if (runtime.seats[i] && runtime.seats[i].isReal && !runtime.seats[i].isInvitedBuddy) {
        realUsers.push(runtime.seats[i]);
      }
    }
    var seatRes = RoomSync.composeRoomSeats(roomNo, realUsers, runtime.botPoolState, runtime.invitedBuddy, ts);
    runtime.botPoolState = seatRes.botPoolState;
    runtime.seats = seatRes.seats;
    renderStageCanvas();
  }

  function enterOverflowAiRoom(fixedRoomNo) {
    if (runtime.heartbeatTimer) { global.clearInterval(runtime.heartbeatTimer); runtime.heartbeatTimer = null; }
    if (runtime.pollTimer) { global.clearInterval(runtime.pollTimer); runtime.pollTimer = null; }
    var nowMs = Date.now();
    var bj = RoomSync.getBeijingParts(nowMs);
    if (profile.room.board >= 1 && profile.room.board <= 4) {
      profile.room.lastPublicBoard = profile.room.board;
    }
    var fallbackBoard = profile.room.lastPublicBoard || 1;
    var aiNo = fixedRoomNo || RoomSync.calcOverflowRoomNo(bj.dateKey, fallbackBoard, null);
    profile.room.mode = 'overflow_ai';
    profile.room.board = 0;
    profile.room.subRoom = aiNo - 501;
    profile.room.roomNo = aiNo;
    runtime.roomMode = 'overflow_ai';
    var seatRes = RoomSync.composeRoomSeats(aiNo, [], runtime.botPoolState, runtime.invitedBuddy, nowMs);
    runtime.botPoolState = seatRes.botPoolState;
    runtime.seats = seatRes.seats;
    updateHudAndDots();
    renderStageCanvas();
  }

  async function syncSelfHeartbeat(forceStatusId) {
    var board = profile.room.board;
    if (profile.room.mode !== 'public_board' || board < 1 || board > 4) return;
    if (!Bridge || typeof Bridge.submitScore !== 'function') return;
    var nowMs = Date.now();
    var bj = RoomSync.getBeijingParts(nowMs);
    var status = (forceStatusId !== undefined) ? Math.min(2, Math.max(0, forceStatusId)) : getCurrentStatusId();
    var score = RoomSync.encodeRoomHeartbeat({
      statusId: status,
      subRoom: profile.room.subRoom,
      avatarId: profile.avatar.avatarId,
      accId: profile.avatar.accId,
      petFlag: profile.avatar.petId ? 1 : 0
    }, nowMs);

    var prev = runtime.lastSubmittedByBoard[board];
    if (prev && prev.dateKey === bj.dateKey && score <= prev.bestScore) {
      runtime.pendingAvatarSync = true;
      return;
    }
    runtime.pendingAvatarSync = false;
    var res = await Bridge.submitScore(board, score);
    if (res && res.ok) {
      runtime.lastSubmittedByBoard[board] = {
        dateKey: bj.dateKey,
        tick6: bj.tick6,
        bestScore: Math.max(score, res.bestScore || score)
      };
    } else if (res && (res.errCode === 2009 || res.errCode === 1005 || res.errCode === 10003 || res.reason === 'cooldown' || res.reason === 'unavailable')) {
      enterOverflowAiRoom();
    }
  }

  async function pollCurrentRoom(forceRefresh) {
    var board = profile.room.board;
    if (profile.room.mode !== 'public_board' || board < 1 || board > 4) return;
    if (!Bridge || typeof Bridge.fetchRankListOnly !== 'function') {
      enterOverflowAiRoom();
      return;
    }
    var mySeq = ++runtime.roomReqSeq;
    var nowMs = Date.now();
    var bj = RoomSync.getBeijingParts(nowMs);
    checkMidnightRollover(nowMs);

    var prev = runtime.lastSubmittedByBoard[board];
    if (runtime.pendingAvatarSync && (!prev || bj.dateKey !== prev.dateKey || bj.tick6 > prev.tick6)) {
      await syncSelfHeartbeat();
      if (mySeq !== runtime.roomReqSeq) return;
      prev = runtime.lastSubmittedByBoard[board];
    }

    var res = await Bridge.fetchRankListOnly(board, 'day', !!forceRefresh);
    if (mySeq !== runtime.roomReqSeq) return;
    if (!res || !res.ok) {
      enterOverflowAiRoom();
      return;
    }
    var selfScore = (prev && prev.dateKey === bj.dateKey) ? prev.bestScore : 0;
    runtime.realListCount = (res.list && res.list.length) || 0;
    var realUsers = RoomSync.extractActiveRealUsers(res.list, board, profile.room.subRoom, nowMs, selfScore);
    var roomNo = board * 100 + (profile.room.subRoom + 1);
    profile.room.lastPublicBoard = board;
    profile.room.roomNo = roomNo;
    var seatRes = RoomSync.composeRoomSeats(roomNo, realUsers, runtime.botPoolState, runtime.invitedBuddy, nowMs);
    runtime.botPoolState = seatRes.botPoolState;
    runtime.seats = seatRes.seats;
    updateHudAndDots();
    renderStageCanvas();
  }

  function startRoomSyncTimers() {
    if (runtime.heartbeatTimer) { global.clearInterval(runtime.heartbeatTimer); runtime.heartbeatTimer = null; }
    if (runtime.pollTimer) { global.clearInterval(runtime.pollTimer); runtime.pollTimer = null; }
    if (profile.room.mode !== 'public_board') return;
    runtime.heartbeatTimer = global.setInterval(function () { syncSelfHeartbeat(); }, HEARTBEAT_WRITE_MS);
    runtime.pollTimer = global.setInterval(function () { pollCurrentRoom(false); }, ROOM_POLL_READ_MS);
  }

  async function allocateAndEnterRoom(targetBuilding, requestedSubRoom) {
    var b = Math.max(1, Math.min(4, Number(targetBuilding) || 1));
    var mySeq = ++runtime.roomReqSeq;
    var nowMs = Date.now();
    var bj = RoomSync.getBeijingParts(nowMs);
    var prev = runtime.lastSubmittedByBoard[b];
    var selfScore = (prev && prev.dateKey === bj.dateKey) ? prev.bestScore : 0;

    var fetchRes = (Bridge && typeof Bridge.fetchRankListOnly === 'function')
      ? await Bridge.fetchRankListOnly(b, 'day', false)
      : { ok: false };
    if (mySeq !== runtime.roomReqSeq) return;

    var alloc = RoomSync.routeRoomAllocation(fetchRes, b, nowMs, requestedSubRoom, selfScore);
    if (alloc.mode === 'overflow_ai') {
      enterOverflowAiRoom(alloc.roomNo);
      persistProfile();
      return { mode: 'overflow_ai', roomNo: alloc.roomNo, requestedFull: !!alloc.requestedFull };
    }
    profile.room.mode = 'public_board';
    profile.room.board = alloc.board;
    profile.room.lastPublicBoard = alloc.board;
    profile.room.subRoom = alloc.subRoom;
    profile.room.roomNo = alloc.roomNo;
    runtime.roomMode = 'public_board';
    var bMeta = Catalog.getBuildingByBoard ? Catalog.getBuildingByBoard(alloc.board) : null;
    if (bMeta && bMeta.defaultWeather && !runtime.invitedBuddy) {
      profile.desk.weather = bMeta.defaultWeather;
    }

    var realUsers = RoomSync.extractActiveRealUsers(fetchRes.list || [], alloc.board, alloc.subRoom, nowMs, selfScore);
    runtime.realListCount = (fetchRes.list && fetchRes.list.length) || 0;
    var seatRes = RoomSync.composeRoomSeats(alloc.roomNo, realUsers, runtime.botPoolState, runtime.invitedBuddy, nowMs);
    runtime.botPoolState = seatRes.botPoolState;
    runtime.seats = seatRes.seats;
    persistProfile();
    updateHudAndDots();
    renderStageCanvas();
    startRoomSyncTimers();
    syncSelfHeartbeat();
    if (alloc.requestedFull) showToast('目标房间已满，已为你安排到同楼 ' + alloc.roomNo + ' 房~');
    return { mode: 'public_board', roomNo: alloc.roomNo, requestedFull: !!alloc.requestedFull };
  }

  // =========================================================
  // 5. board: 5 学霸榜独立提交与并发序号锁
  // =========================================================
  async function submitStudyLeaderboard(todayRankMinutesBj) {
    if (!Bridge || typeof Bridge.submitScore !== 'function') return;
    var dateKeyBj = RoomSync.getBeijingParts(Date.now()).dateKey;
    if (profile.focus.lastRankDateBj !== dateKeyBj) {
      profile.focus.lastRankDateBj = dateKeyBj;
      profile.focus.todayRankMinutesBj = 0;
    }
    var rawMin = Math.floor(Number(todayRankMinutesBj != null ? todayRankMinutesBj : profile.focus.todayRankMinutesBj) || 0);
    if (rawMin < 5) return;
    var clamped = Math.min(360, rawMin);
    var prev = runtime.lastSubmittedStudyRank;
    if (prev && prev.dateKeyBj === dateKeyBj && clamped <= prev.bestScore) return;
    var res = await Bridge.submitScore(5, clamped);
    if (res && res.ok) {
      runtime.lastSubmittedStudyRank = { dateKeyBj: dateKeyBj, bestScore: res.bestScore };
      runtime.pendingStudyRankSubmit = false;
    } else if (res && (res.reason === 'cooldown' || res.errCode === 2009)) {
      runtime.pendingStudyRankSubmit = true;
    }
  }

  async function loadStudyLeaderboard(period) {
    if (period) runtime.rankPeriod = period;
    panels.renderStudyLeaderboard(null, true);
    if (runtime.pendingStudyRankSubmit && profile.focus.todayRankMinutesBj >= 5) {
      await submitStudyLeaderboard(profile.focus.todayRankMinutesBj);
    }
    var mySeq = ++runtime.rankReqSeq;
    var res = (Bridge && typeof Bridge.fetchLeaderboard === 'function')
      ? await Bridge.fetchLeaderboard(5, runtime.rankPeriod || 'day', false)
      : { ok: false, reason: 'unavailable' };
    if (mySeq !== runtime.rankReqSeq) return;
    panels.renderStudyLeaderboard(res);
  }

  // =========================================================
  // 6. 专注计时、原子落盘、防重入结算与跨日对账
  // =========================================================
  function updateFocusClockDom(prog) {
    var s = profile.focus.activeSession;
    if (!s || !s.active) return;
    var timeText = s.mode === 'pomodoro'
      ? FocusEngine.formatDurationMMSS(prog.remainMs, 'ceil')
      : FocusEngine.formatDurationMMSS(prog.elapsedMs, 'floor');
    if ($('focusClock')) $('focusClock').textContent = timeText;
    if ($('dimClock')) $('dimClock').textContent = timeText;
    if ($('focusModeLabel')) {
      $('focusModeLabel').textContent = s.mode === 'pomodoro' ? ('番茄专注 · 目标 ' + s.targetMinutes + ' 分钟') : '自由计时 · 沉浸学习中';
    }
    if ($('focusSubTip')) {
      $('focusSubTip').textContent = '已专注 ' + prog.elapsedMin + ' 分钟 · 多肉成长第 ' + (prog.plantStage + 1) + ' 阶';
    }
    if (prog.plantStage !== runtime.plantStage) {
      runtime.plantStage = prog.plantStage;
      renderStageCanvas();
    }
  }

  function applyFocusSettlementSync(evalRes, nowMs, startedAt) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var localKey = Meta.getLocalDateKey(ts);
    var yesterdayLocalKey = Meta.getYesterdayLocalDateKey(ts);
    var bjKey = RoomSync.getBeijingParts(ts).dateKey;

    var settlement = FocusEngine.settleFocusSession(profile.focus, evalRes.elapsedMin, localKey, !!evalRes.clockFrozen);
    profile.focus = settlement.nextFocusProfile;
    profile.focus.activeSession = null;
    profile.coins = (profile.coins || 0) + (settlement.totalCoins || 0);

    if (settlement.validMin >= 5) {
      if (profile.focus.lastRankDateBj !== bjKey) {
        profile.focus.lastRankDateBj = bjKey;
        profile.focus.todayRankMinutesBj = 0;
      }
      profile.focus.todayRankMinutesBj = Math.min(360, (profile.focus.todayRankMinutesBj || 0) + settlement.validMin);
      Meta.markDailyStudyActivity(profile.checkin, localKey, yesterdayLocalKey);
      profile.checkin.lastSeenAt = Math.max(profile.checkin.lastSeenAt || 0, ts);
      var hitMidnight = Meta.isMidnightWatchWindow(ts) || (typeof startedAt === 'number' && Meta.isMidnightWatchWindow(startedAt));
      if (settlement.validMin >= 25 && hitMidnight) {
        profile.achievements.counters.nightSessions = (profile.achievements.counters.nightSessions || 0) + 1;
      }
      submitStudyLeaderboard(profile.focus.todayRankMinutesBj);
    }

    Meta.evaluateAchievements(profile);
    runtime.lastSettlement = settlement;
    runtime.lastBreakDrink = null;
    return settlement;
  }

  async function finalizeFocusSession(evalRes, nowMs) {
    if (runtime.settlingFocus || !profile.focus.activeSession || !profile.focus.activeSession.active) return;
    runtime.settlingFocus = true;
    try {
      if (runtime.focusUiTimer) { global.clearInterval(runtime.focusUiTimer); runtime.focusUiTimer = null; }
      if (Bridge) Bridge.setKeepScreenOn(false);

      // 首个 await 前先暂存 startedAt 再同步置空 activeSession 防二次结算
      var startedAt = profile.focus.activeSession.startedAt;
      profile.focus.activeSession = null;
      var settlement = applyFocusSettlementSync(evalRes, nowMs || Date.now(), startedAt);
      await persistProfile();

      if (settlement.validMin < 5) {
        setUiMode('LOBBY');
        showToast(settlement.message);
        return;
      }

      AudioMixer.playCompleteChime();
      AudioMixer.triggerHaptic('medium');
      spawnJuiceSparks(180, 200, ['#F6BD60', '#E07A57', '#84A59D', '#FFD166'], 10);
      runtime.petCheering = true;
      runtime.plantStage = 3;
      renderStageCanvas();
      if (runtime.petCheerTimer) global.clearTimeout(runtime.petCheerTimer);
      runtime.petCheerTimer = global.setTimeout(function () { runtime.petCheerTimer = null; runtime.petCheering = false; renderStageCanvas(); }, 3500);

      if (evalRes.status === 'auto_sealed') {
        showToast(evalRes.message, 3500);
      }

      if (settlement.validMin >= 25) {
        setUiMode('BREAK_5M');
        syncSelfHeartbeat(2);
      } else {
        setUiMode('LOBBY');
      }
      openBreakModal();
    } finally {
      runtime.settlingFocus = false;
    }
  }

  function startFocusUiTimer() {
    if (runtime.focusUiTimer) global.clearInterval(runtime.focusUiTimer);
    runtime.focusUiTimer = global.setInterval(function () {
      var s = profile.focus.activeSession;
      if (!s || !s.active) {
        global.clearInterval(runtime.focusUiTimer);
        runtime.focusUiTimer = null;
        return;
      }
      var nowMs = Date.now();
      s.lastTickAt = Math.max(s.lastTickAt || 0, nowMs);
      checkMidnightRollover(nowMs);
      var prog = FocusEngine.evaluateFocusProgress(s, nowMs, profile.checkin.lastSeenAt);
      if (prog.status === 'completed' || prog.status === 'auto_sealed') {
        finalizeFocusSession(prog, nowMs);
        return;
      }
      updateFocusClockDom(prog);
    }, 1000);
  }

  async function startFocusSessionFlow(mode, targetMinutes) {
    if (runtime.startingFocus || (profile.focus.activeSession && profile.focus.activeSession.active)) return;
    runtime.startingFocus = true;
    try {
      // 必须在 await 之前同步调用 AudioMixer.unlockAndApply（兼容 iOS WKWebView 手势激活态）
      if (!profile.settings.muted) {
        AudioMixer.unlockAndApply(profile.settings);
      }
      AudioMixer.triggerHaptic('light');
      var nowMs = Date.now();
      profile.focus.activeSession = FocusEngine.startFocusSession(mode, targetMinutes, nowMs);
      runtime.plantStage = 0;
      await persistProfile();
      setUiMode('FOCUSING');
      if (Bridge) Bridge.setKeepScreenOn(true);
      updateFocusClockDom(FocusEngine.evaluateFocusProgress(profile.focus.activeSession, nowMs, profile.checkin.lastSeenAt));
      startFocusUiTimer();
      syncSelfHeartbeat();
    } finally {
      runtime.startingFocus = false;
    }
  }

  async function reconcileFocusOnReturn(nowMs) {
    if (runtime.settlingFocus) return false;
    var s = profile.focus && profile.focus.activeSession;
    if (!s || !s.active) return false;
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var prog = FocusEngine.evaluateFocusProgress(s, ts, profile.checkin.lastSeenAt);
    if (prog.status === 'completed' || prog.status === 'auto_sealed') {
      await finalizeFocusSession(prog, ts);
      return false;
    }
    setUiMode('FOCUSING');
    updateFocusClockDom(prog);
    return true;
  }

  function checkMidnightRollover(nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var localKey = Meta.getLocalDateKey(ts);
    var bjKey = RoomSync.getBeijingParts(ts).dateKey;
    if (profile.focus.todayDate && profile.focus.todayDate !== localKey) {
      profile.focus.todayDate = localKey;
      profile.focus.todayMinutes = 0;
      profile.focus.todayCoinsEarned = 0;
      profile.focus.todayFirstTomatoDone = false;
    }
    if (profile.focus.lastRankDateBj && profile.focus.lastRankDateBj !== bjKey) {
      profile.focus.lastRankDateBj = bjKey;
      profile.focus.todayRankMinutesBj = 0;
    }
    Meta.normalizeCheckinCycle(profile.checkin, localKey);
    updateHudAndDots();
  }

  // =========================================================
  // 7. 盲盒原子落盘、海报/评论区快照与桌面微交互
  // =========================================================
  async function handlePullBlindBox(count) {
    if (uiBusy) return;
    uiBusy = true;
    try {
      if (!profile.settings.muted) AudioMixer.unlockForSfx(profile.settings);
      var cost = Meta.calcBlindBoxCost(profile.tickets, profile.coins, count);
      if (!cost.ok) {
        showToast(count === 5 ? ('五连还需要 ' + (cost.needCoins - profile.coins) + ' 专注币哦~') : '专注币不足，专注 5 分钟就能赚币开盲盒啦~');
        return;
      }
      profile.tickets -= cost.usedTickets;
      profile.coins -= cost.needCoins;

      var pool = Catalog.getGachaPoolItems();
      var results = [];
      for (var i = 0; i < count; i += 1) {
        var r = Meta.pullOneBlindBox(profile.gacha, profile.compendium.unlockedIds, profile.compendium.newIds, pool);
        if (r.isNew) {
          if (r.item.category === 'deskProp' && !profile.desk.slots[r.item.slot]) {
            profile.desk.slots[r.item.slot] = r.item.id;
          } else if (r.item.category === 'pet' && !profile.avatar.petId) {
            profile.avatar.petId = r.item.id;
          }
        }
        results.push(r);
      }
      Meta.evaluateAchievements(profile);
      await persistProfile();
      var topRar = results.some(function (x) { return x.rarity === 'SSR'; }) ? 'SSR'
        : (results.some(function (x) { return x.rarity === 'SR'; }) ? 'SR' : 'N');
      AudioMixer.playGachaReveal(topRar);
      AudioMixer.triggerHaptic(topRar === 'SSR' ? 'heavy' : 'medium');
      updateHudAndDots();
      renderStageCanvas();
      panels.renderGachaModal(results);
    } finally {
      uiBusy = false;
    }
  }

  function buildPosterSnapshot() {
    var nowMs = Date.now();
    var localNow = new Date(nowMs);
    var pad2 = function (n) { return n < 10 ? '0' + n : String(n); };
    var tier = Meta.resolveStudyTier(profile.focus.totalMinutes);
    var bInfo = Catalog.getBuildingByBoard(profile.room.board || profile.room.lastPublicBoard || 1);
    var petObj = profile.avatar.petId ? Catalog.getItemById(profile.avatar.petId) : null;
    var myCode = RoomSync.encodeBuddyInviteCode({
      board: profile.room.board,
      lastPublicBoard: profile.room.lastPublicBoard || 1,
      subRoom: profile.room.subRoom || 0,
      avatarId: profile.avatar.avatarId,
      accId: profile.avatar.accId,
      petId: profile.avatar.petId,
      weather: profile.desk.weather,
      seed: RoomSync.fnv1a32(profile.desk.flagText || 'study') % 512
    });
    var localDateStr = Meta.getLocalDateKey(nowMs);
    var ownedFrames = (profile.desk && Array.isArray(profile.desk.ownedFrames)) ? profile.desk.ownedFrames : [];
    var ownedStickers = (profile.desk && Array.isArray(profile.desk.ownedStickers)) ? profile.desk.ownedStickers : [];
    var petAff = (profile.avatar.petId && profile.avatar.petAffinity && profile.avatar.petAffinity[profile.avatar.petId]) || { lv: 1 };
    return {
      roomNo: profile.room.roomNo || 101,
      buildingName: bInfo ? bInfo.shortName : '我的好同桌',
      nickname: profile.nickname || '认真学习的我',
      weather: profile.desk.weather,
      isMidnight: Meta.isMidnightWatchWindow(nowMs),
      avatarId: profile.avatar.avatarId,
      accId: profile.avatar.accId,
      petId: profile.avatar.petId,
      petName: petObj ? petObj.name : '值班橘猫',
      petAffinityLv: petAff.lv || 1,
      hasGoldFrame: ownedFrames.indexOf('FR_GOLD_21') >= 0,
      hasCodeSticker: ownedStickers.indexOf('STK_CODE_A') >= 0,
      themeId: profile.desk.themeId,
      slots: profile.desk.slots,
      selectedStamp: profile.desk.selectedStamp,
      receiptBadge: (profile.desk.ownedReceiptBadges && profile.desk.ownedReceiptBadges[0]) || '',
      flagText: profile.desk.flagText,
      countdown: Meta.calcCountdownDays(profile.desk.countdown, nowMs),
      sessionMin: (runtime.lastSettlement && typeof runtime.lastSettlement.validMin === 'number')
        ? runtime.lastSettlement.validMin
        : (typeof profile.focus.todayMinutes === 'number' ? profile.focus.todayMinutes : 0),
      todayMin: typeof profile.focus.todayMinutes === 'number' ? profile.focus.todayMinutes : 0,
      tomatoes: (runtime.lastSettlement && typeof runtime.lastSettlement.tomatoes === 'number')
        ? runtime.lastSettlement.tomatoes
        : Math.floor((typeof profile.focus.todayMinutes === 'number' ? profile.focus.todayMinutes : 0) / 25),
      gotStamp: !!(runtime.lastSettlement && runtime.lastSettlement.gotStamp),
      tierName: tier.name,
      receiptTag: tier.receiptTag,
      streakDays: Number(profile.checkin.streakDays) || 0,
      inviteCode: myCode,
      buddy: runtime.invitedBuddy,
      dateStr: localDateStr,
      dateTimeStr: localDateStr + '  ' + pad2(localNow.getHours()) + ':' + pad2(localNow.getMinutes()),
      soundLabel: (profile.settings.musicType === 'musicbox' ? '八音盒' : 'Lo-Fi') + ' + 白噪音',
      interactions: (profile.achievements.counters.lampToggles || 0) + (profile.achievements.counters.petTaps || 0) + 1
    };
  }

  async function handlePostBuddySnapshot(focusMin, noteMsg) {
    if (!Bridge || !(await Bridge.canUseCommentInteraction())) {
      showToast('请更新小红书至 9.49+ 体验评论区招搭子');
      return;
    }
    var snapObj = RoomSync.buildBuddyCommentSnapshot(profile, focusMin, noteMsg);
    var imgUrl = runtime.lastPhotoDataUrl || Renderer.generateStudyPolaroidDataUrl(buildPosterSnapshot());
    var content = '我在 ' + (profile.room.roomNo || 101) + ' 号自习室专注了 ' + (focusMin || 25) + ' 分钟，点卡片坐我旁边当同桌吧！';
    var res = await Bridge.postCommentWithSnapshot({ content: content, imageDataUrl: imgUrl, snapshotObj: snapObj });
    showToast(res.ok ? '已发送招同桌评论~' : '唤起评论区失败，请稍后重试');
    if (res.ok) recordPhotoOrNoteAction();
  }

  async function clearInvitedBuddy() {
    profile.growth.invitedBuddy = null;
    runtime.invitedBuddy = null;
    await persistProfile();
    refreshRoomSeatsWithBots(Date.now());
    updateHudAndDots();
  }

  function handleCanvasTap(clientX, clientY) {
    var canvas = $('studyCanvas');
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var shell = $('stageShell');
    var x;
    var y;
    // 顺时针 rotate(90deg) 横屏旋转态做比例缩放逆变换，确保台灯/桌宠/同桌点击 100% 命中
    if (shell && shell.classList.contains('is-landscape-rotated')) {
      var cw = canvas.clientWidth || 360;
      var ch = canvas.clientHeight || 480;
      x = (clientY - rect.top) * (cw / (rect.height || cw));
      y = (rect.right - clientX) * (ch / (rect.width || ch));
    } else {
      x = clientX - rect.left;
      y = clientY - rect.top;
    }
    for (var i = runtime.hitZones.length - 1; i >= 0; i -= 1) {
      var z = runtime.hitZones[i];
      if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) {
        onHitZoneActivated(z);
        return;
      }
    }
  }

  function onHitZoneActivated(zone) {
    if (!profile.settings.muted) AudioMixer.unlockForSfx(profile.settings);
    AudioMixer.triggerHaptic('light');
    if (zone.id === 'lamp') {
      profile.desk.lampOn = !profile.desk.lampOn;
      profile.achievements.counters.lampToggles = (profile.achievements.counters.lampToggles || 0) + 1;
      AudioMixer.playDeskPropAsmr('lamp');
      showBubble(profile.desk.lampOn ? '💡 暖黄台灯已点亮，安心学习吧' : '🌙 已关闭台灯，切换柔和自然光');
      renderStageCanvas(); persistProfile(); updateHudAndDots();
    } else if (zone.id === 'pet') {
      profile.achievements.counters.petTaps = (profile.achievements.counters.petTaps || 0) + 1;
      AudioMixer.playPetPurr();
      spawnJuiceSparks(zone.x + zone.w * 0.5, zone.y + zone.h * 0.3, ['#F4A261', '#F7C6CE', '#FFE08A'], 7);
      runtime.petCheering = true; renderStageCanvas();
      if (runtime.petCheerTimer) global.clearTimeout(runtime.petCheerTimer);
      runtime.petCheerTimer = global.setTimeout(function () { runtime.petCheerTimer = null; runtime.petCheering = false; renderStageCanvas(); }, 1600);
      var petId = profile.avatar.petId;
      var aff = (petId && profile.avatar.petAffinity[petId]) || { lv: 1 };
      var qList = Catalog.PET_AFFINITY_QUOTES;
      showBubble(zone.isDutyCat ? '🐾 值班橘猫呼噜噜陪你学习（累计签到 7 天就能带回家哦）' : ('🐾 ' + qList[Math.min(qList.length - 1, (aff.lv || 1) - 1)]));
      persistProfile(); updateHudAndDots();
    } else if (zone.id === 'plant') {
      AudioMixer.playWatering();
      showBubble('🪴 给多肉浇了点水，每专注 5 分钟它就会长高哦~');
    } else if (zone.id === 'drink') {
      AudioMixer.playDeskPropAsmr('ice_cup');
      showBubble('☕ ' + Catalog.COFFEE_FORTUNES[Math.floor(Math.random() * Catalog.COFFEE_FORTUNES.length)]);
    } else if (zone.id === 'leftProp' || zone.id === 'rightProp' || zone.id === 'deskAcc') {
      var item = Catalog.getItemById(zone.propId);
      AudioMixer.playDeskPropAsmr((item && item.asmrType) || 'calendar');
      showBubble('✨ 轻触「' + (item ? item.name : '摆件') + '」');
    } else if (zone.id === 'window') {
      var list = ['morning', 'rain', 'sunset', 'night'];
      var nextIdx = (list.indexOf(profile.desk.weather) + 1) % list.length;
      profile.desk.weather = list[nextIdx];
      AudioMixer.playUiClick();
      showBubble('🪟 窗外已切换为「' + Catalog.WEATHERS[nextIdx].name + '」');
      renderStageCanvas(); persistProfile();
    } else if (zone.id === 'flag') {
      openInputModalSafe(openFlagModal);
    } else if (zone.id === 'stickyWall') {
      openModal();
      panels.renderStickyModal();
    } else if (zone.id === 'emptySeat') {
      openRoomModal();
    } else if (zone.id === 'seat' && zone.seatData) {
      profile.achievements.counters.cheersSent = (profile.achievements.counters.cheersSent || 0) + 1;
      AudioMixer.playCheer();
      spawnJuiceSparks(zone.x + zone.w * 0.5, zone.y + zone.h * 0.4, ['#FFD166', '#F4A261', '#FFF3B0'], 8);
      showBubble('⭐ 已向 ' + zone.seatData.nickname + ' 送出一颗星光加油！');
      var tid = RoomSync.scheduleCheerBack(zone.seatData, function (reply) {
        var idx = runtime.cheerReplyTimers.indexOf(tid);
        if (idx >= 0) runtime.cheerReplyTimers.splice(idx, 1);
        showBubble('💬 ' + reply.nickname + '：' + reply.text);
      });
      if (tid) runtime.cheerReplyTimers.push(tid);
      persistProfile(); updateHudAndDots();
    }
  }

  // =========================================================
  // 8. 通用单弹窗打开入口、关注引导会话频控 & 生命周期守卫
  // =========================================================
  function closeAllModals(skipReturnGuide) {
    runtime.activeModal = '';
    var bd = $('modalBackdrop');
    if (bd) bd.classList.add('hidden');
    if (runtime.uiMode === 'BREAK_5M') {
      setUiMode('LOBBY');
    }
    if (skipReturnGuide) {
      runtime.pendingReturnLobbyGuide = false;
      return;
    }
    if (runtime.pendingReturnLobbyGuide && !runtime.returnLobbyGuideHandled) {
      runtime.returnLobbyGuideHandled = true;
      runtime.pendingReturnLobbyGuide = false;
      if (!profile.checkin.lastClaimDate) {
        openCheckinModal();
      } else {
        maybeShowFollowGuide();
      }
    }
  }

  function openModal() {
    var bd = $('modalBackdrop');
    var card = $('modalCard');
    if (bd) bd.classList.remove('hidden');
    if (Icons && card) Icons.hydrate(card);
  }

  function maybeShowFollowGuide() {
    if (profile.growth.followGuideMuted || runtime.followGuideShownThisSession) return;
    runtime.followGuideShownThisSession = true;
    var fg = $('followGuide');
    if (fg) fg.classList.remove('hidden');
  }

  function openDeskModal(tab) { runtime.activeModal = 'desk'; if (tab) runtime.deskTab = tab; openModal(); panels.renderDeskModal(); }
  function openGachaModal() { runtime.activeModal = 'gacha'; openModal(); panels.renderGachaModal(null); }
  function openCheckinModal() { runtime.activeModal = 'checkin'; openModal(); panels.renderCheckinModal(); }
  function openCompendiumModal(tab) { runtime.activeModal = 'compendium'; if (tab) runtime.compTab = tab; openModal(); panels.renderCompendiumModal(); }
  function openRankModal(period) { runtime.activeModal = 'rank'; openModal(); loadStudyLeaderboard(period || runtime.rankPeriod); }
  function openRoomModal() { openInputModalSafe(function () { runtime.activeModal = 'room'; openModal(); panels.renderRoomModal(); }); }
  function openAudioModal() { openInputModalSafe(function () { runtime.activeModal = 'audio'; openModal(); panels.renderAudioModal(); }); }
  function openFlagModal() { runtime.activeModal = 'flag'; openModal(); panels.renderFlagModal(); }
  function openBreakModal() { runtime.activeModal = 'break'; runtime.pendingReturnLobbyGuide = true; runtime.returnLobbyGuideHandled = false; openModal(); panels.renderBreakModal(); }
  function maybeEnableCloseRetention() {
    if (!Bridge || typeof Bridge.setCloseRetentionEnabled !== 'function') return;
    var hasPhoto = (profile.achievements.counters.notesOrPhotos || 0) >= 1;
    var ms = Meta.evaluateCompendiumMilestones(profile.compendium.unlockedIds, profile.compendium.claimedMilestones);
    var hasFullCat = ms.some(function (m) { return m.owned >= m.total && m.targetCount === m.total; });
    if (hasPhoto || hasFullCat) {
      Bridge.setCloseRetentionEnabled(true);
    }
  }

  function recordPhotoOrNoteAction() {
    profile.achievements.counters.notesOrPhotos = (profile.achievements.counters.notesOrPhotos || 0) + 1;
    Meta.evaluateAchievements(profile);
    persistProfile();
    maybeEnableCloseRetention();
    updateHudAndDots();
  }

  function openPhotoModal(style) {
    runtime.activeModal = 'photo';
    if (style) runtime.photoStyle = style;
    openModal();
    panels.renderPhotoModal();
  }

  function clearAllTimers() {
    if (runtime.focusUiTimer) { global.clearInterval(runtime.focusUiTimer); runtime.focusUiTimer = null; }
    if (runtime.heartbeatTimer) { global.clearInterval(runtime.heartbeatTimer); runtime.heartbeatTimer = null; }
    if (runtime.pollTimer) { global.clearInterval(runtime.pollTimer); runtime.pollTimer = null; }
    if (runtime.holdTimer) { global.clearInterval(runtime.holdTimer); runtime.holdTimer = null; }
    if (runtime.breakTimer) { global.clearInterval(runtime.breakTimer); runtime.breakTimer = null; }
    if (runtime.toastTimer) { global.clearTimeout(runtime.toastTimer); runtime.toastTimer = null; }
    if (runtime.petCheerTimer) { global.clearTimeout(runtime.petCheerTimer); runtime.petCheerTimer = null; }
    for (var i = 0; i < runtime.cheerReplyTimers.length; i += 1) global.clearTimeout(runtime.cheerReplyTimers[i]);
    runtime.cheerReplyTimers = [];
    for (var j = 0; j < runtime.hapticTimers.length; j += 1) global.clearTimeout(runtime.hapticTimers[j]);
    runtime.hapticTimers = [];
    if (AudioMixer && typeof AudioMixer.stopScheduler === 'function') AudioMixer.stopScheduler();
  }

  async function handleForegroundResume() {
    if (runtime.resumingForeground) return;
    runtime.resumingForeground = true;
    try {
      var nowMs = Date.now();
      checkMidnightRollover(nowMs);
      var stillRunning = false;
      if (profile.focus.activeSession && profile.focus.activeSession.active) {
        stillRunning = await reconcileFocusOnReturn(nowMs);
      }
      if (document.hidden) return;
      refreshRoomSeatsWithBots(nowMs);
      if (!profile.settings.muted && AudioMixer.hasActiveTrack()) {
        AudioMixer.resumeWithIosFallback(function () {
          var pill = $('resumeAudioPill');
          if (pill) pill.classList.remove('hidden');
        }, function () {
          var pill = $('resumeAudioPill');
          if (pill) pill.classList.add('hidden');
        });
      }
      if (stillRunning === true) {
        if (Bridge) Bridge.setKeepScreenOn(true);
        startFocusUiTimer();
      }
      if (profile.room.mode === 'public_board') startRoomSyncTimers();
      if (runtime.pendingStudyRankSubmit && profile.focus.todayRankMinutesBj >= 5) {
        submitStudyLeaderboard(profile.focus.todayRankMinutesBj);
      }
    } finally {
      runtime.resumingForeground = false;
    }
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      clearAllTimers();
      AudioMixer.suspendForBackground();
      if (Bridge) Bridge.setKeepScreenOn(false);
      if (profile.focus.activeSession && profile.focus.activeSession.active) {
        profile.focus.activeSession.lastTickAt = Math.max(profile.focus.activeSession.lastTickAt || 0, Date.now());
        flushPersistProfile();
      }
    } else {
      handleForegroundResume();
    }
  }

  var panels = global.StudyUiPanels.create({
    Bridge: Bridge,
    getProfile: function () { return profile; },
    getRuntime: function () { return runtime; },
    persistProfile: persistProfile,
    showToast: showToast,
    updateHudAndDots: updateHudAndDots,
    renderStageCanvas: renderStageCanvas,
    syncSelfHeartbeat: syncSelfHeartbeat,
    closeAllModals: closeAllModals,
    allocateAndEnterRoom: allocateAndEnterRoom,
    enterOverflowAiRoom: enterOverflowAiRoom,
    clearInvitedBuddy: clearInvitedBuddy,
    handlePullBlindBox: handlePullBlindBox,
    buildPosterSnapshot: buildPosterSnapshot,
    handlePostBuddySnapshot: handlePostBuddySnapshot,
    openPhotoModal: openPhotoModal,
    recordPhotoOrNoteAction: recordPhotoOrNoteAction,
    openGachaModal: openGachaModal,
    openCheckinModal: openCheckinModal,
    openInputModalSafe: openInputModalSafe,
    loadStudyLeaderboard: loadStudyLeaderboard,
    maybeShowFollowGuide: maybeShowFollowGuide,
    maybeEnableCloseRetention: maybeEnableCloseRetention,
    startFocusSessionFlow: startFocusSessionFlow,
    setUiMode: setUiMode
  });

  function bindEvents() {
    if ($('studyCanvas')) $('studyCanvas').addEventListener('click', function (ev) { handleCanvasTap(ev.clientX, ev.clientY); });
    if ($('durationStrip')) {
      $('durationStrip').addEventListener('click', function (ev) {
        var btn = ev.target.closest ? ev.target.closest('.dur-pill') : ev.target;
        if (!btn || !btn.classList.contains('dur-pill')) return;
        var pills = $('durationStrip').querySelectorAll('.dur-pill');
        for (var i = 0; i < pills.length; i += 1) pills[i].classList.remove('active');
        btn.classList.add('active');
        runtime.selectedMode = btn.getAttribute('data-mode') || 'pomodoro';
        runtime.selectedMinutes = runtime.selectedMode === 'free' ? 0 : (Number(btn.getAttribute('data-min')) || 25);
        AudioMixer.playUiClick();
      });
    }
    if ($('startFocusBtn')) $('startFocusBtn').addEventListener('click', function () { startFocusSessionFlow(runtime.selectedMode, runtime.selectedMinutes); });
    if ($('quickPhotoBtn')) $('quickPhotoBtn').addEventListener('click', function () { openPhotoModal('polaroid'); });
    if ($('roomBtn')) $('roomBtn').addEventListener('click', openRoomModal);
    if ($('countdownQuickBtn')) $('countdownQuickBtn').addEventListener('click', function () { openInputModalSafe(openFlagModal); });
    if ($('audioBtn')) $('audioBtn').addEventListener('click', openAudioModal);
    if ($('focusAudioBtn')) $('focusAudioBtn').addEventListener('click', openAudioModal);
    if ($('muteBtn')) {
      $('muteBtn').addEventListener('click', function () {
        profile.settings.muted = !profile.settings.muted;
        if (profile.settings.muted) {
          AudioMixer.applyVolumes(profile.settings);
        } else if (runtime.uiMode === 'FOCUSING' || AudioMixer.hasActiveTrack()) {
          AudioMixer.unlockAndApply(profile.settings);
        } else {
          AudioMixer.unlockForSfx(profile.settings);
        }
        persistProfile(); updateHudAndDots();
        if (profile.settings.muted) {
          showToast(profile.settings.haptic !== false ? '已静音（触感震动保持开启）' : '已静音（震动亦已关闭）');
        } else {
          showToast('已开启治愈音景');
        }
      });
    }
    if ($('resumeAudioPill')) {
      $('resumeAudioPill').addEventListener('click', function () {
        AudioMixer.unlockAndApply(profile.settings);
        $('resumeAudioPill').classList.add('hidden');
        showToast('白噪音已恢复~');
      });
    }
    if ($('dimScreenBtn') && $('dimOverlay')) {
      $('dimScreenBtn').addEventListener('click', function () { runtime.isDimScreen = true; $('dimOverlay').classList.remove('hidden'); });
      $('dimOverlay').addEventListener('click', function () { runtime.isDimScreen = false; $('dimOverlay').classList.add('hidden'); });
    }
    if ($('landscapeBtn')) {
      $('landscapeBtn').addEventListener('click', function () {
        var next = !runtime.isLandscape;
        profile.settings.landscapePref = next;
        toggleLandscapeMode(next);
        persistProfile();
      });
    }

    var holdBtn = $('holdEndBtn');
    var holdFill = $('holdEndFill');
    if (holdBtn) {
      var lastTouchEndTs = 0;
      var startHold = function (ev) {
        if (ev && ev.type === 'touchstart') {
          if (typeof ev.preventDefault === 'function') ev.preventDefault();
        } else if (ev && ev.type === 'mousedown' && Date.now() - lastTouchEndTs < 600) {
          return; // 拦截移动端松手后兼容 mousedown 穿透重燃
        }
        if (runtime.holdTimer) global.clearInterval(runtime.holdTimer);
        runtime.holdStartAt = Date.now();
        runtime.holdTimer = global.setInterval(function () {
          var pct = Math.min(100, ((Date.now() - runtime.holdStartAt) / 1500) * 100);
          if (holdFill) holdFill.style.width = pct + '%';
          if (pct >= 100) {
            global.clearInterval(runtime.holdTimer); runtime.holdTimer = null;
            if (holdFill) holdFill.style.width = '0%';
            var nowMs = Date.now();
            var prog = FocusEngine.evaluateFocusProgress(profile.focus.activeSession, nowMs, profile.checkin.lastSeenAt);
            finalizeFocusSession(prog, nowMs);
          }
        }, 50);
      };
      var cancelHold = function (ev) {
        if (ev && (ev.type === 'touchend' || ev.type === 'touchcancel')) lastTouchEndTs = Date.now();
        if (runtime.holdTimer) { global.clearInterval(runtime.holdTimer); runtime.holdTimer = null; }
        if (holdFill) holdFill.style.width = '0%';
      };
      var moveHold = function (ev) {
        if (!runtime.holdTimer) return;
        var t = ev && ev.touches && ev.touches[0];
        if (!t || typeof holdBtn.getBoundingClientRect !== 'function') return;
        var rect = holdBtn.getBoundingClientRect();
        if (t.clientX < rect.left || t.clientX > rect.right || t.clientY < rect.top || t.clientY > rect.bottom) {
          cancelHold(ev);
        }
      };
      holdBtn.addEventListener('mousedown', startHold);
      holdBtn.addEventListener('touchstart', startHold, { passive: false });
      holdBtn.addEventListener('touchmove', moveHold, { passive: false });
      holdBtn.addEventListener('mouseup', cancelHold);
      holdBtn.addEventListener('mouseleave', cancelHold);
      holdBtn.addEventListener('touchend', cancelHold);
      holdBtn.addEventListener('touchcancel', cancelHold);
    }

    if ($('navDeskBtn')) $('navDeskBtn').addEventListener('click', function () { openDeskModal('avatar'); });
    if ($('navGachaBtn')) $('navGachaBtn').addEventListener('click', openGachaModal);
    if ($('navCheckinBtn')) $('navCheckinBtn').addEventListener('click', openCheckinModal);
    if ($('navCompendiumBtn')) $('navCompendiumBtn').addEventListener('click', function () { openCompendiumModal('items'); });
    if ($('navRankBtn')) $('navRankBtn').addEventListener('click', function () { openRankModal('day'); });
    if ($('buddyCoStudyBtn')) $('buddyCoStudyBtn').addEventListener('click', function () { startFocusSessionFlow('pomodoro', 25); });
    if ($('closeFollowGuideBtn')) {
      $('closeFollowGuideBtn').addEventListener('click', function () {
        if ($('followGuide')) $('followGuide').classList.add('hidden');
      });
    }
    if ($('muteFollowGuideBtn')) {
      $('muteFollowGuideBtn').addEventListener('click', function () {
        profile.growth.followGuideMuted = true;
        if ($('followGuide')) $('followGuide').classList.add('hidden');
        persistProfile();
      });
    }

    var bd = $('modalBackdrop');
    if (bd) {
      bd.addEventListener('click', function (ev) {
        if (ev.target === bd) { closeAllModals(); return; }
        if (ev.target.closest && ev.target.closest('[data-close-modal]')) { closeAllModals(); }
      });
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (global.visualViewport) global.visualViewport.addEventListener('resize', syncViewportSize);
    global.addEventListener('resize', syncViewportSize);
  }

  async function boot() {
    if (Icons) Icons.hydrate(document);
    syncViewportSize();
    bindEvents();

    if (Bridge) {
      Bridge.applyCapsuleSafeTop();
      Bridge.onRankAvailabilityChange(function (available) {
        if (!available) {
          hideLeaderboardEntry();
          enterOverflowAiRoom();
        }
      });
      var saved = await Bridge.loadProfile();
      if (saved) profile = Catalog.migrateProfile(saved);
      runtime.canUseComment = await Bridge.canUseCommentInteraction();
      runtime.canUseRank = await Bridge.canUseLeaderboard();
      if (!runtime.canUseRank) hideLeaderboardEntry();

      var rawSnap = await Bridge.getLaunchSnapshot();
      var buddy = RoomSync.parseLaunchBuddySnapshot(rawSnap);
      if (buddy) {
        profile.growth.invitedBuddy = buddy;
        runtime.invitedBuddy = buddy;
        profile.desk.weather = buddy.weather;
        persistProfile();
      } else if (profile.growth.invitedBuddy) {
        runtime.invitedBuddy = profile.growth.invitedBuddy;
      }
    }
    AudioMixer.applyVolumes(profile.settings);

    if (!profile.nickname && Catalog.BOT_NICKNAMES.length) {
      profile.nickname = Catalog.BOT_NICKNAMES[Math.floor(Math.random() * Catalog.BOT_NICKNAMES.length)];
      persistProfile();
    }
    maybeEnableCloseRetention();

    if (profile.focus.firstFocusDone) {
      runtime.selectedMinutes = 25;
      var pills = document.querySelectorAll('#durationStrip .dur-pill');
      for (var i = 0; i < pills.length; i += 1) pills[i].classList.toggle('active', pills[i].getAttribute('data-min') === '25');
    }

    Renderer.preloadAtlases(function () { renderStageCanvas(); });
    updateHudAndDots();

    if (profile.room.preferOffline) {
      enterOverflowAiRoom();
    } else {
      var targetBoard = (runtime.invitedBuddy && runtime.invitedBuddy.board) || (profile.room.board || profile.room.lastPublicBoard || 1);
      var targetSub = (runtime.invitedBuddy && typeof runtime.invitedBuddy.subRoom === 'number') ? runtime.invitedBuddy.subRoom : undefined;
      await allocateAndEnterRoom(targetBoard, targetSub);
    }

    var stillRunning = await reconcileFocusOnReturn(Date.now());
    if (stillRunning) {
      if (Bridge) Bridge.setKeepScreenOn(true);
      startFocusUiTimer();
    }
  }

  global.StudyRoomApp = {
    boot: boot,
    getProfile: function () { return profile; },
    getRuntime: function () { return runtime; },
    setUiMode: setUiMode,
    toggleLandscapeMode: toggleLandscapeMode,
    openInputModalSafe: openInputModalSafe,
    closeAllModals: closeAllModals,
    handleCanvasTap: handleCanvasTap,
    openPhotoModal: openPhotoModal,
    recordPhotoOrNoteAction: recordPhotoOrNoteAction,
    recordPhotoOrNoteAction: recordPhotoOrNoteAction,
    buildPosterSnapshot: buildPosterSnapshot,
    maybeShowFollowGuide: maybeShowFollowGuide,
    maybeEnableCloseRetention: maybeEnableCloseRetention,
    pollCurrentRoom: pollCurrentRoom,
    loadStudyLeaderboard: loadStudyLeaderboard,
    submitStudyLeaderboard: submitStudyLeaderboard,
    startFocusSessionFlow: startFocusSessionFlow,
    reconcileFocusOnReturn: reconcileFocusOnReturn,
    handleForegroundResume: handleForegroundResume,
    handleVisibilityChange: handleVisibilityChange,
    clearAllTimers: clearAllTimers
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}(window));
