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
    defaultNoteTitle: '云端自习室'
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
    roomMode: 'public_board', // 'public_board' | 'overflow_ai'
    lastSubmittedScore: 0,
    lastSubmittedBoard: 0,
    pendingAvatarSync: false,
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
    canUseComment: false,
    canUseRank: false,
    focusUiTimer: null,
    heartbeatTimer: null,
    pollTimer: null,
    toastTimer: null,
    holdTimer: null,
    holdStartAt: 0,
    cheerReplyTimers: []
  };

  function $(id) {
    return document.getElementById(id);
  }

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
  // 2. 视口与横竖屏管理 + 软键盘回竖屏守卫
  // =========================================================
  function updateViewportVars() {
    var vv = global.visualViewport;
    var w = (vv && vv.width) ? Math.round(vv.width) : (global.innerWidth || 390);
    var h = (vv && vv.height) ? Math.round(vv.height) : (global.innerHeight || 844);
    document.documentElement.style.setProperty('--app-width', w + 'px');
    document.documentElement.style.setProperty('--app-height', h + 'px');
    if (runtime.isLandscape) {
      toggleLandscapeMode(true);
    }
    renderStageCanvas();
  }

  function toggleLandscapeMode(enable) {
    var shell = $('stageShell');
    if (!shell) return;
    var isNativeLandscape = (global.innerWidth || 390) > (global.innerHeight || 844);
    shell.classList.remove('is-landscape-rotated', 'is-landscape-native');
    if (!enable) {
      runtime.isLandscape = false;
      profile.settings.landscapePref = false;
      renderStageCanvas();
      return;
    }
    runtime.isLandscape = true;
    profile.settings.landscapePref = true;
    shell.classList.add(isNativeLandscape ? 'is-landscape-native' : 'is-landscape-rotated');
    renderStageCanvas();
  }

  function openInputModalSafe(openFn) {
    if (runtime.isLandscape) {
      toggleLandscapeMode(false);
    }
    if (typeof openFn === 'function') openFn();
  }

  // =========================================================
  // 3. 顶部 HUD / 红点 / 舞台渲染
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

    // 红点更新（FOCUSING 态底栏隐藏）
    var dotGacha = $('dotGacha');
    var dotCheckin = $('dotCheckin');
    var dotComp = $('dotCompendium');
    if (dotGacha) {
      dotGacha.classList.toggle('hidden', !((profile.tickets || 0) > 0 || (profile.coins || 0) >= 100));
    }
    if (dotCheckin) {
      var cs = Meta.getCheckinStatus(profile.checkin, Date.now());
      dotCheckin.classList.toggle('hidden', !cs.canClaimToday);
    }
    if (dotComp) {
      var ms = Meta.evaluateCompendiumMilestones(profile.compendium.unlockedIds, profile.compendium.claimedMilestones);
      var achs = Meta.evaluateAchievements(profile);
      var hasClaimable = ms.some(function (m) { return m.claimable; }) || achs.some(function (a) { return a.claimable; });
      dotComp.classList.toggle('hidden', !hasClaimable);
    }

    // 静音图标同步
    var muteIcon = $('muteIcon');
    if (muteIcon && Icons) {
      muteIcon.setAttribute('data-icon', profile.settings.muted ? 'mute' : 'volume');
      Icons.hydrate(muteIcon.parentNode);
    }

    // 同桌邀请横幅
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
    if (mode !== 'FOCUSING' && runtime.isDimScreen) {
      runtime.isDimScreen = false;
      var dim = $('dimOverlay');
      if (dim) dim.classList.add('hidden');
    }
    updateHudAndDots();
    renderStageCanvas();
  }

  // =========================================================
  // 4. 32 房心跳、60s 只读轮询与溢流熔断
  // =========================================================
  function getCurrentStatusId() {
    if (runtime.uiMode === 'BREAK_5M') return 2;
    if (runtime.uiMode === 'FOCUSING') {
      var s = profile.focus.activeSession;
      if (s && s.mode === 'pomodoro' && s.targetMinutes >= 45) return 1;
      return 0;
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
    runtime.roomMode = 'overflow_ai';
    if (runtime.heartbeatTimer) { global.clearInterval(runtime.heartbeatTimer); runtime.heartbeatTimer = null; }
    if (runtime.pollTimer) { global.clearInterval(runtime.pollTimer); runtime.pollTimer = null; }
    var nowMs = Date.now();
    var bj = RoomSync.getBeijingParts(nowMs);
    var aiNo = fixedRoomNo || (501 + (RoomSync.fnv1a32('overflow_' + bj.dateKey + '_' + (profile.room.board || 1)) % 99));
    profile.room.roomNo = aiNo;
    profile.room.board = 0;
    profile.room.subRoom = aiNo - 501;
    var seatRes = RoomSync.composeRoomSeats(aiNo, [], runtime.botPoolState, runtime.invitedBuddy, nowMs);
    runtime.botPoolState = seatRes.botPoolState;
    runtime.seats = seatRes.seats;
    updateHudAndDots();
    renderStageCanvas();
  }

  async function pollCurrentRoom(forceRefresh) {
    var currentBoard = profile.room.board;
    if (runtime.roomMode !== 'public_board' || currentBoard < 1 || currentBoard > 4) return;
    if (!Bridge || typeof Bridge.fetchRankListOnly !== 'function') {
      enterOverflowAiRoom();
      return;
    }
    var reqId = ++runtime.roomReqSeq;
    var res = await Bridge.fetchRankListOnly(currentBoard, 'day', !!forceRefresh);
    if (reqId !== runtime.roomReqSeq) return; // 丢弃过期异步返回
    if (!res || !res.ok) {
      enterOverflowAiRoom();
      return;
    }
    runtime.realListCount = (res.list && res.list.length) || 0;
    var realUsers = RoomSync.extractActiveRealUsers(
      res.list,
      profile.room.subRoom,
      Date.now(),
      runtime.lastSubmittedScore
    );
    var roomNo = profile.room.roomNo || (currentBoard * 100 + profile.room.subRoom + 1);
    var seatRes = RoomSync.composeRoomSeats(roomNo, realUsers, runtime.botPoolState, runtime.invitedBuddy, Date.now());
    runtime.botPoolState = seatRes.botPoolState;
    runtime.seats = seatRes.seats;
    updateHudAndDots();
    renderStageCanvas();
  }

  async function syncSelfHeartbeat(forceStatusId) {
    var currentBoard = profile.room.board;
    if (runtime.roomMode !== 'public_board' || currentBoard < 1 || currentBoard > 4) return;
    if (!Bridge || typeof Bridge.submitScore !== 'function') return;
    var status = (forceStatusId !== undefined) ? Math.min(2, Math.max(0, forceStatusId)) : getCurrentStatusId();
    var score = RoomSync.encodeRoomHeartbeat({
      statusId: status,
      subRoom: profile.room.subRoom,
      avatarId: profile.avatar.avatarId,
      accId: profile.avatar.accId,
      petFlag: profile.avatar.petId ? 1 : 0
    }, Date.now());

    if (score <= runtime.lastSubmittedScore && runtime.lastSubmittedBoard === currentBoard) {
      runtime.pendingAvatarSync = true;
      return;
    }
    runtime.pendingAvatarSync = false;
    var res = await Bridge.submitScore(currentBoard, score);
    if (res && res.ok) {
      runtime.lastSubmittedScore = score;
      runtime.lastSubmittedBoard = currentBoard;
    } else if (res && res.errCode === 2009) {
      enterOverflowAiRoom();
    }
  }

  function startRoomSyncTimers() {
    if (runtime.roomMode !== 'public_board') return;
    if (!runtime.heartbeatTimer) {
      runtime.heartbeatTimer = global.setInterval(function () {
        syncSelfHeartbeat();
      }, HEARTBEAT_WRITE_MS);
    }
    if (!runtime.pollTimer) {
      runtime.pollTimer = global.setInterval(function () {
        pollCurrentRoom(false);
      }, ROOM_POLL_READ_MS);
    }
  }

  async function allocateAndEnterRoom(targetBuilding, requestedSubRoom) {
    var b = Math.max(1, Math.min(4, Number(targetBuilding) || 1));
    var reqId = ++runtime.roomReqSeq;
    var fetchRes = (Bridge && typeof Bridge.fetchRankListOnly === 'function')
      ? await Bridge.fetchRankListOnly(b, 'day', false)
      : { ok: false };
    if (reqId !== runtime.roomReqSeq) return;
    var alloc = RoomSync.routeRoomAllocation(fetchRes, b, Date.now(), requestedSubRoom);
    if (alloc.mode === 'overflow_ai') {
      enterOverflowAiRoom(alloc.roomNo);
      return;
    }
    runtime.roomMode = 'public_board';
    profile.room.board = alloc.board;
    profile.room.subRoom = alloc.subRoom;
    profile.room.roomNo = alloc.roomNo;
    var bInfo = Catalog.getBuildingByBoard(alloc.board);
    if (bInfo && !profile.desk.weather) profile.desk.weather = bInfo.defaultWeather;

    var realUsers = RoomSync.extractActiveRealUsers(fetchRes.list || [], alloc.subRoom, Date.now(), runtime.lastSubmittedScore);
    runtime.realListCount = (fetchRes.list && fetchRes.list.length) || 0;
    var seatRes = RoomSync.composeRoomSeats(alloc.roomNo, realUsers, runtime.botPoolState, runtime.invitedBuddy, Date.now());
    runtime.botPoolState = seatRes.botPoolState;
    runtime.seats = seatRes.seats;
    updateHudAndDots();
    renderStageCanvas();
    startRoomSyncTimers();
    syncSelfHeartbeat();
    if (alloc.requestedFull) {
      showToast('目标房间已满，已为你安排到同楼 ' + alloc.roomNo + ' 房~');
    }
  }

  // =========================================================
  // 5. 专注计时、原子落盘、断点续算与结算
  // =========================================================
  function updateFocusClockDom(prog) {
    var clockEl = $('focusClock');
    var dimClockEl = $('dimClock');
    var labelEl = $('focusModeLabel');
    var tipEl = $('focusSubTip');
    var s = profile.focus.activeSession;
    if (!s || !s.active) return;

    var timeText = s.mode === 'pomodoro'
      ? FocusEngine.formatDurationMMSS(prog.remainMs)
      : FocusEngine.formatDurationMMSS(prog.elapsedMs);
    if (clockEl) clockEl.textContent = timeText;
    if (dimClockEl) dimClockEl.textContent = timeText;
    if (labelEl) {
      labelEl.textContent = s.mode === 'pomodoro'
        ? ('番茄专注 · 目标 ' + s.targetMinutes + ' 分钟')
        : '自由计时 · 沉浸学习中';
    }
    if (tipEl) {
      tipEl.textContent = '已专注 ' + prog.elapsedMin + ' 分钟 · 多肉成长第 ' + (prog.plantStage + 1) + ' 阶';
    }
    if (prog.plantStage !== runtime.plantStage) {
      runtime.plantStage = prog.plantStage;
      renderStageCanvas();
    }
  }

  async function finalizeFocusSession(elapsedMin, isAutoSealed) {
    if (runtime.focusUiTimer) { global.clearInterval(runtime.focusUiTimer); runtime.focusUiTimer = null; }
    if (Bridge) Bridge.setKeepScreenOn(false);

    var s = profile.focus.activeSession;
    var targetMin = s ? s.targetMinutes : 25;
    var isFull = !!(s && s.mode === 'pomodoro' && elapsedMin >= targetMin);
    var bj = RoomSync.getBeijingParts(Date.now());

    var settlement = FocusEngine.settleFocusSession(profile.focus, elapsedMin, isFull, targetMin, bj.dateKey);
    FocusEngine.applyFocusSettlement(profile.focus, settlement, bj.dateKey);
    profile.coins = (profile.coins || 0) + (settlement.coins || 0);

    if (settlement.validMin >= 5) {
      Meta.markDailyStudyActivity(profile.checkin, bj.dateKey, bj.yesterdayDateKey);
      if (settlement.validMin >= 25 && Meta.isMidnightWatchWindow(Date.now())) {
        profile.achievements.counters.nightSessions = (profile.achievements.counters.nightSessions || 0) + 1;
      }
      // 同步 board: 5 学霸时长榜（固定提交当日有效分钟 todayMinutes 5~360）
      if (Bridge && profile.focus.todayMinutes >= 5) {
        Bridge.submitScore(5, profile.focus.todayMinutes);
      }
    }

    Meta.evaluateAchievements(profile);
    await persistProfile();

    runtime.lastSettlement = settlement;
    runtime.lastBreakDrink = null;

    if (settlement.validMin < 5) {
      setUiMode('LOBBY');
      showToast(settlement.message);
      return;
    }

    AudioMixer.playCompleteChime();
    AudioMixer.triggerHaptic('medium');
    runtime.petCheering = true;
    runtime.plantStage = 3;
    renderStageCanvas();
    global.setTimeout(function () {
      runtime.petCheering = false;
      renderStageCanvas();
    }, 3500);

    if (isAutoSealed) {
      showToast('已专注满 3 小时，记得起身喝水休息，已自动封存本段学时并结算奖励', 3500);
    }

    if (settlement.validMin >= 25) {
      setUiMode('BREAK_5M');
      syncSelfHeartbeat(2);
      openBreakModal();
    } else {
      setUiMode('LOBBY');
      var extraMsg = settlement.firstBreakIce ? '（含首局破冰 +90 币，快去抽盲盒吧！）' : '';
      showToast('专注完成！获得 +' + settlement.coins + ' 专注币' + extraMsg, 3200);
      openBreakModal();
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
      s.lastTickAt = nowMs;
      var prog = FocusEngine.evaluateFocusProgress(s, nowMs);
      if (prog.status === 'completed' || prog.status === 'auto_sealed') {
        finalizeFocusSession(prog.elapsedMin, prog.status === 'auto_sealed');
        return;
      }
      updateFocusClockDom(prog);
    }, 1000);
  }

  async function startFocusSessionFlow(mode, targetMinutes) {
    AudioMixer.unlockAndApply(profile.settings);
    AudioMixer.triggerHaptic('light');
    var nowMs = Date.now();
    profile.focus.activeSession = FocusEngine.startFocusSession(mode, targetMinutes, nowMs);
    runtime.plantStage = 0;
    await persistProfile();
    setUiMode('FOCUSING');
    if (Bridge) Bridge.setKeepScreenOn(true);
    updateFocusClockDom(FocusEngine.evaluateFocusProgress(profile.focus.activeSession, nowMs));
    startFocusUiTimer();
    syncSelfHeartbeat();
  }

  async function reconcileFocusOnReturn(nowMs) {
    var s = profile.focus && profile.focus.activeSession;
    if (!s || !s.active) return;
    var prog = FocusEngine.evaluateFocusProgress(s, nowMs || Date.now());
    if (prog.status === 'completed' || prog.status === 'auto_sealed') {
      await finalizeFocusSession(prog.elapsedMin, prog.status === 'auto_sealed');
    } else if (prog.status === 'running') {
      setUiMode('FOCUSING');
      updateFocusClockDom(prog);
      startFocusUiTimer();
    }
  }

  function checkMidnightRollover(nowMs) {
    var bj = RoomSync.getBeijingParts(nowMs || Date.now());
    if (profile.focus.todayDate && profile.focus.todayDate !== bj.dateKey) {
      profile.focus.todayDate = bj.dateKey;
      profile.focus.todayMinutes = 0;
      profile.focus.todayCoinsEarned = 0;
      profile.focus.todayFirstTomatoDone = false;
    }
    updateHudAndDots();
    renderStageCanvas();
  }

  // =========================================================
  // 6. 桌面 7 大微交互（画布点击命中测试）
  // =========================================================
  function handleCanvasTap(clientX, clientY) {
    var canvas = $('studyCanvas');
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var x = clientX - rect.left;
    var y = clientY - rect.top;
    // 从上层往底层反向命中
    for (var i = runtime.hitZones.length - 1; i >= 0; i -= 1) {
      var z = runtime.hitZones[i];
      if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) {
        onHitZoneActivated(z);
        return;
      }
    }
  }

  function onHitZoneActivated(zone) {
    AudioMixer.unlockAndApply(profile.settings);
    AudioMixer.triggerHaptic('light');

    if (zone.id === 'lamp') {
      profile.desk.lampOn = !profile.desk.lampOn;
      profile.achievements.counters.lampToggles = (profile.achievements.counters.lampToggles || 0) + 1;
      AudioMixer.playDeskPropAsmr('lamp');
      showBubble(profile.desk.lampOn ? '💡 暖黄台灯已点亮，安心学习吧' : '🌙 已关闭台灯，切换柔和自然光');
      renderStageCanvas();
      persistProfile();
      updateHudAndDots();
    } else if (zone.id === 'pet') {
      profile.achievements.counters.petTaps = (profile.achievements.counters.petTaps || 0) + 1;
      AudioMixer.playPetPurr();
      runtime.petCheering = true;
      renderStageCanvas();
      global.setTimeout(function () { runtime.petCheering = false; renderStageCanvas(); }, 1600);
      var petId = profile.avatar.petId;
      var aff = (profile.avatar.petAffinity && profile.avatar.petAffinity[petId]) || { lv: 1 };
      var qList = Catalog.PET_AFFINITY_QUOTES;
      showBubble('🐾 ' + qList[Math.min(qList.length - 1, (aff.lv || 1) - 1)]);
      persistProfile();
      updateHudAndDots();
    } else if (zone.id === 'plant') {
      AudioMixer.playWatering();
      showBubble('🪴 给多肉浇了点水，每专注 5 分钟它就会长高哦~');
    } else if (zone.id === 'drink') {
      AudioMixer.playDeskPropAsmr('ice_cup');
      var fortunes = Catalog.COFFEE_FORTUNES;
      var pick = fortunes[Math.floor(Math.random() * fortunes.length)];
      showBubble('☕ ' + pick);
    } else if (zone.id === 'leftProp' || zone.id === 'rightProp') {
      var item = Catalog.getItemById(zone.propId);
      AudioMixer.playDeskPropAsmr((item && item.asmrType) || 'calendar');
      showBubble('✨ 轻触「' + (item ? item.name : '摆件') + '」');
    } else if (zone.id === 'window') {
      var list = ['morning', 'rain', 'sunset', 'night'];
      var nextIdx = (list.indexOf(profile.desk.weather) + 1) % list.length;
      profile.desk.weather = list[nextIdx];
      var wObj = Catalog.WEATHERS[nextIdx];
      AudioMixer.playUiClick();
      showBubble('🪟 窗外已切换为「' + wObj.name + '」');
      renderStageCanvas();
      persistProfile();
    } else if (zone.id === 'flag') {
      openInputModalSafe(openFlagModal);
    } else if (zone.id === 'stickyWall') {
      openStickyModal();
    } else if (zone.id === 'seat' && zone.seatData) {
      profile.achievements.counters.cheersSent = (profile.achievements.counters.cheersSent || 0) + 1;
      AudioMixer.playCheer();
      showBubble('⭐ 已向 ' + zone.seatData.nickname + ' 送出一颗星光加油！');
      var tid = RoomSync.scheduleCheerBack(zone.seatData, function (reply) {
        showBubble('💬 ' + reply.nickname + '：' + reply.text);
      });
      if (tid) runtime.cheerReplyTimers.push(tid);
      persistProfile();
      updateHudAndDots();
    }
  }

  // =========================================================
  // 7. 弹窗管理与渲染
  // =========================================================
  function closeAllModals() {
    var bd = $('modalBackdrop');
    if (bd) bd.classList.add('hidden');
    var cards = document.querySelectorAll('.modal-card');
    for (var i = 0; i < cards.length; i += 1) {
      cards[i].classList.add('hidden');
    }
  }

  function openModal(modalId) {
    closeAllModals();
    var bd = $('modalBackdrop');
    var card = $(modalId);
    if (bd) bd.classList.remove('hidden');
    if (card) card.classList.remove('hidden');
    if (Icons && card) Icons.hydrate(card);
  }

  // 7.1 桌搭与小卖部面板
  function openDeskModal(tab) {
    if (tab) runtime.deskTab = tab;
    openModal('deskModal');
    renderDeskModal();
  }

  function renderDeskModal() {
    var body = $('deskModalBody');
    if (!body) return;
    var tabs = document.querySelectorAll('#deskTabs .tab-btn');
    for (var t = 0; t < tabs.length; t += 1) {
      tabs[t].classList.toggle('active', tabs[t].getAttribute('data-desk-tab') === runtime.deskTab);
    }
    body.textContent = '';

    if (runtime.deskTab === 'shop') {
      renderWorkshopShop(body);
      return;
    }
    if (runtime.deskTab === 'code') {
      renderSecretCodeTab(body);
      return;
    }

    var catItems = Catalog.ITEMS.filter(function (it) { return it.category === runtime.deskTab; });
    var grid = document.createElement('div');
    grid.className = 'grid-2';

    for (var i = 0; i < catItems.length; i += 1) {
      (function (item) {
        var owned = profile.compendium.unlockedIds.indexOf(item.id) !== -1;
        var equipped = isItemEquipped(item);
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'grid-2-item' + (equipped ? ' equipped' : '') + (!owned ? ' locked' : '');

        var top = document.createElement('div');
        var rar = document.createElement('span');
        rar.className = 'tag-rarity rar-' + item.rarity;
        rar.textContent = item.rarity;
        top.appendChild(rar);
        var nm = document.createElement('strong');
        nm.textContent = item.name;
        top.appendChild(nm);
        btn.appendChild(top);

        var desc = document.createElement('div');
        desc.style.cssText = 'font-size:11px;color:#8A6B52;margin:4px 0 6px 0;';
        desc.textContent = item.desc;
        btn.appendChild(desc);

        var st = document.createElement('div');
        st.style.cssText = 'font-size:11px;font-weight:700;color:' + (equipped ? '#C95B42' : (owned ? '#5E8E5C' : '#9A785B')) + ';';
        if (equipped) st.textContent = '✓ 已摆上书桌';
        else if (owned) st.textContent = '点击换上';
        else if (item.source === 'checkin_day7') st.textContent = '首轮签到第7天赠送';
        else st.textContent = '盲盒获取 / ' + Catalog.GACHA_CONFIG.exchangeShards[item.rarity] + '星尘兑换';
        btn.appendChild(st);

        btn.addEventListener('click', function () {
          if (!owned) {
            if (item.source === 'gacha') {
              var ex = Meta.exchangeByShards(profile.gacha, profile.compendium.unlockedIds, item.id);
              if (ex.ok) {
                equipItem(item);
                showToast('星尘兑换成功！已换上「' + item.name + '」');
                persistProfile();
                renderDeskModal();
                renderStageCanvas();
              } else {
                showToast(ex.message);
              }
            } else {
              showToast('完成首轮第 7 天签到即可免费领橘猫团子~');
            }
            return;
          }
          equipItem(item);
          AudioMixer.playUiClick();
          showToast('已换上「' + item.name + '」');
          persistProfile();
          syncSelfHeartbeat();
          renderDeskModal();
          renderStageCanvas();
        });
        grid.appendChild(btn);
      }(catItems[i]));
    }
    body.appendChild(grid);
  }

  function isItemEquipped(item) {
    if (item.category === 'avatar') return profile.avatar.avatarId === item.avatarIdx;
    if (item.category === 'accessory') return profile.avatar.accId === item.accIdx;
    if (item.category === 'pet') return profile.avatar.petId === item.id;
    if (item.category === 'deskProp') return profile.desk.slots[item.slot] === item.id;
    return false;
  }

  function equipItem(item) {
    if (item.category === 'avatar') profile.avatar.avatarId = item.avatarIdx;
    else if (item.category === 'accessory') profile.avatar.accId = item.accIdx;
    else if (item.category === 'pet') profile.avatar.petId = item.id;
    else if (item.category === 'deskProp') profile.desk.slots[item.slot] = item.id;
  }

  function renderWorkshopShop(body) {
    // 1. 桌宠零食罐
    var snackCard = document.createElement('div');
    snackCard.className = 'card-box';
    var petId = profile.avatar.petId;
    var aff = (petId && profile.avatar.petAffinity[petId]) || { lv: 1, exp: 0 };
    snackCard.innerHTML = '';
    var sTitle = document.createElement('div');
    sTitle.style.cssText = 'font-weight:800;font-size:14px;margin-bottom:4px;';
    sTitle.textContent = '🥫 桌宠零食罐（当前亲密度 Lv.' + aff.lv + '/10）';
    var sDesc = document.createElement('div');
    sDesc.style.cssText = 'font-size:12px;color:#8A6B52;margin-bottom:8px;';
    sDesc.textContent = '喂食提升亲密度，解锁暖心语录与小票专属脚印签名（星尘余量：' + (profile.gacha.shards || 0) + '）';
    var sBtns = document.createElement('div');
    var bCoin = document.createElement('button');
    bCoin.type = 'button'; bCoin.className = 'btn-primary-sm'; bCoin.style.marginRight = '8px';
    bCoin.textContent = '80 币投喂';
    bCoin.addEventListener('click', function () {
      var res = Meta.feedPetSnack(profile, false);
      showToast(res.message);
      if (res.ok) { persistProfile(); updateHudAndDots(); renderDeskModal(); }
    });
    var bShard = document.createElement('button');
    bShard.type = 'button'; bShard.className = 'btn-secondary-sm';
    bShard.textContent = '15 星尘投喂';
    bShard.addEventListener('click', function () {
      var res = Meta.feedPetSnack(profile, true);
      showToast(res.message);
      if (res.ok) { persistProfile(); updateHudAndDots(); renderDeskModal(); }
    });
    sBtns.appendChild(bCoin); sBtns.appendChild(bShard);
    snackCard.appendChild(sTitle); snackCard.appendChild(sDesc); snackCard.appendChild(sBtns);
    body.appendChild(snackCard);

    // 2. 6 套付费桌垫主题
    var tHead = document.createElement('div');
    tHead.style.cssText = 'font-weight:800;font-size:13px;margin:10px 0 6px 0;';
    tHead.textContent = '🎨 桌面氛围桌垫（纯矢量渲染）';
    body.appendChild(tHead);
    var tGrid = document.createElement('div');
    tGrid.className = 'grid-2';
    for (var i = 0; i < Catalog.WORKBENCH_THEMES.length; i += 1) {
      (function (th) {
        var owned = profile.desk.ownedThemes.indexOf(th.id) !== -1;
        var eq = profile.desk.themeId === th.id;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'grid-2-item' + (eq ? ' equipped' : '');
        var nm = document.createElement('div');
        nm.style.fontWeight = '700';
        nm.textContent = th.name;
        var info = document.createElement('div');
        info.style.cssText = 'font-size:11px;color:#8A6B52;margin-top:4px;';
        info.textContent = eq ? '✓ 使用中' : (owned ? '点击铺上' : (th.price + ' 专注币解锁'));
        btn.appendChild(nm); btn.appendChild(info);
        btn.addEventListener('click', function () {
          var res = Meta.buyWorkbenchTheme(profile, th.id);
          showToast(res.message);
          if (res.ok) { persistProfile(); updateHudAndDots(); renderStageCanvas(); renderDeskModal(); }
        });
        tGrid.appendChild(btn);
      }(Catalog.WORKBENCH_THEMES[i]));
    }
    body.appendChild(tGrid);

    // 3. 4 款限定出片印章
    var stHead = document.createElement('div');
    stHead.style.cssText = 'font-weight:800;font-size:13px;margin:12px 0 6px 0;';
    stHead.textContent = '💮 限定打卡出片印章（400 币或 40 星尘）';
    body.appendChild(stHead);
    var stGrid = document.createElement('div');
    stGrid.className = 'grid-2';
    for (var j = 0; j < Catalog.PHOTO_STAMPS.length; j += 1) {
      (function (st) {
        var owned = profile.desk.ownedStamps.indexOf(st.id) !== -1;
        var eq = profile.desk.selectedStamp === st.id;
        var box = document.createElement('div');
        box.className = 'grid-2-item' + (eq ? ' equipped' : '');
        var nm = document.createElement('div');
        nm.style.cssText = 'font-weight:800;color:' + st.color + ';';
        nm.textContent = '「' + st.name + '」';
        box.appendChild(nm);
        var act = document.createElement('div');
        act.style.marginTop = '6px';
        if (owned) {
          var useBtn = document.createElement('button');
          useBtn.type = 'button'; useBtn.className = 'btn-secondary-sm';
          useBtn.textContent = eq ? '已选用' : '选用此章';
          useBtn.addEventListener('click', function () {
            profile.desk.selectedStamp = st.id;
            persistProfile(); renderDeskModal(); showToast('已选用印章「' + st.name + '」');
          });
          act.appendChild(useBtn);
        } else {
          var b1 = document.createElement('button');
          b1.type = 'button'; b1.className = 'btn-primary-sm'; b1.style.marginRight = '4px';
          b1.textContent = '400币';
          b1.addEventListener('click', function () {
            var res = Meta.buyPhotoStamp(profile, st.id, false);
            showToast(res.message);
            if (res.ok) { persistProfile(); updateHudAndDots(); renderDeskModal(); }
          });
          var b2 = document.createElement('button');
          b2.type = 'button'; b2.className = 'btn-secondary-sm';
          b2.textContent = '40星尘';
          b2.addEventListener('click', function () {
            var res = Meta.buyPhotoStamp(profile, st.id, true);
            showToast(res.message);
            if (res.ok) { persistProfile(); updateHudAndDots(); renderDeskModal(); }
          });
          act.appendChild(b1); act.appendChild(b2);
        }
        box.appendChild(act);
        stGrid.appendChild(box);
      }(Catalog.PHOTO_STAMPS[j]));
    }
    body.appendChild(stGrid);
  }

  function renderSecretCodeTab(body) {
    var box = document.createElement('div');
    box.className = 'card-box';
    var title = document.createElement('div');
    title.style.cssText = 'font-weight:800;font-size:14px;margin-bottom:6px;';
    title.textContent = '🔑 博主粉丝福利暗号';
    var desc = document.createElement('div');
    desc.style.cssText = 'font-size:12px;color:#8A6B52;margin-bottom:10px;line-height:1.5;';
    desc.textContent = '去博主小红书主页置顶笔记找隐藏福利暗号，输入即可离线领取专注币与限定小票角标！';
    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'text-input';
    input.placeholder = '输入大写或小写暗号';
    input.style.marginBottom = '10px';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-primary-sm';
    btn.textContent = '立即兑换';
    btn.addEventListener('click', function () {
      var res = Meta.redeemSecretCode(input.value, profile);
      showToast(res.message);
      if (res.ok) {
        input.value = '';
        persistProfile();
        updateHudAndDots();
      }
    });
    box.appendChild(title); box.appendChild(desc); box.appendChild(input); box.appendChild(btn);
    body.appendChild(box);
  }

  // 7.2 盲盒机（防 SL 原子落盘）
  function openGachaModal(lastResults) {
    openModal('gachaModal');
    renderGachaModal(lastResults || null);
  }

  function renderGachaModal(lastResults) {
    var body = $('gachaModalBody');
    if (!body) return;
    body.textContent = '';

    var info = document.createElement('div');
    info.className = 'card-box';
    var l1 = document.createElement('div');
    l1.style.cssText = 'font-weight:800;font-size:14px;margin-bottom:4px;';
    l1.textContent = '🎟️ 盲盒券：' + (profile.tickets || 0) + ' 张   ·   🪙 专注币：' + (profile.coins || 0) + '   ·   ✨ 星尘：' + (profile.gacha.shards || 0);
    var l2 = document.createElement('div');
    l2.style.cssText = 'font-size:12px;color:#8A6B52;line-height:1.5;';
    var srLeft = Math.max(1, 10 - (profile.gacha.pitySR || 0));
    var ssrLeft = Math.max(1, 30 - (profile.gacha.pitySSR || 0));
    l2.textContent = (!profile.gacha.firstPullDone)
      ? '✨ 新手迎新福利：首抽必出高颜值 SR 书桌摆件，立即可摆上书桌！'
      : ('再抽 ' + srLeft + ' 次必出 SR 以上 · 再抽 ' + ssrLeft + ' 次必出 SSR 桌宠/顶配摆件');
    info.appendChild(l1); info.appendChild(l2);
    body.appendChild(info);

    var btnRow = document.createElement('div');
    btnRow.style.cssText = 'display:flex;margin-bottom:12px;';
    var b1 = document.createElement('button');
    b1.type = 'button'; b1.className = 'btn-primary-sm'; b1.style.cssText = 'flex:1;margin-right:8px;height:42px;';
    b1.textContent = (profile.tickets || 0) > 0 ? '🎟️ 免费开 1 个盲盒' : '🪙 100 币开 1 个';
    b1.addEventListener('click', function () { handlePullBlindBox(1); });

    var b5 = document.createElement('button');
    b5.type = 'button'; b5.className = 'btn-secondary-sm'; b5.style.cssText = 'flex:1;height:42px;';
    b5.textContent = '🎁 450 币五连开盒';
    b5.addEventListener('click', function () { handlePullBlindBox(5); });
    btnRow.appendChild(b1); btnRow.appendChild(b5);
    body.appendChild(btnRow);

    if (lastResults && lastResults.length) {
      var resBox = document.createElement('div');
      resBox.className = 'card-box';
      var rHead = document.createElement('div');
      rHead.style.cssText = 'font-weight:800;font-size:14px;margin-bottom:8px;color:#C95B42;';
      rHead.textContent = '✨ 开盒收获';
      resBox.appendChild(rHead);
      var hasSSR = false;
      for (var i = 0; i < lastResults.length; i += 1) {
        var r = lastResults[i];
        if (r.rarity === 'SSR') hasSSR = true;
        var row = document.createElement('div');
        row.style.cssText = 'padding:6px 0;border-bottom:1px dashed #E8D7C2;font-size:13px;';
        var tag = document.createElement('span');
        tag.className = 'tag-rarity rar-' + r.rarity;
        tag.textContent = r.rarity;
        row.appendChild(tag);
        var txt = document.createElement('span');
        txt.textContent = r.item.name + (r.isNew ? '  [NEW · 已收录]' : ('  (重复转化为 +' + r.shardsGained + ' 星尘)'));
        row.appendChild(txt);
        resBox.appendChild(row);
      }
      if (hasSSR) {
        var bragBtn = document.createElement('button');
        bragBtn.type = 'button';
        bragBtn.className = 'btn-primary-sm';
        bragBtn.style.marginTop = '10px';
        bragBtn.textContent = '✨ 晒出欧气打卡照';
        bragBtn.addEventListener('click', function () { openPhotoModal('polaroid'); });
        resBox.appendChild(bragBtn);
      }
      if (lastResults[lastResults.length - 1].allCollected) {
        var tip = document.createElement('div');
        tip.style.cssText = 'font-size:12px;color:#8A6B52;margin-top:8px;';
        tip.textContent = '🎉 盲盒常驻物品已全部集齐！星尘可前往「桌搭 → 小卖部」兑换限定印章与桌宠零食罐~';
        resBox.appendChild(tip);
      }
      body.appendChild(resBox);
    }
  }

  async function handlePullBlindBox(count) {
    if (uiBusy) return;
    uiBusy = true;
    try {
      AudioMixer.unlockAndApply(profile.settings);
      if (count === 1) {
        if ((profile.tickets || 0) >= 1) {
          profile.tickets -= 1;
        } else if ((profile.coins || 0) >= 100) {
          profile.coins -= 100;
        } else {
          showToast('专注币不足，专注 5 分钟就能赚币开盲盒啦~');
          return;
        }
      } else {
        if ((profile.coins || 0) < 450) {
          showToast('五连需要 450 专注币哦~');
          return;
        }
        profile.coins -= 450;
      }

      var pool = Catalog.getGachaPoolItems();
      var results = [];
      for (var i = 0; i < count; i += 1) {
        var r = Meta.pullOneBlindBox(profile.gacha, profile.compendium.unlockedIds, pool);
        if (r.isNew) {
          profile.compendium.newIds.push(r.item.id);
          // 迎新首抽或空槽摆件自动帮玩家摆上桌
          if (r.item.category === 'deskProp' && !profile.desk.slots[r.item.slot]) {
            profile.desk.slots[r.item.slot] = r.item.id;
          } else if (r.item.category === 'pet' && !profile.avatar.petId) {
            profile.avatar.petId = r.item.id;
          }
        }
        results.push(r);
      }
      Meta.evaluateAchievements(profile);
      // 严格防 SL：先原子落盘完成，再播放音效与展示开盒结果
      await persistProfile();
      var topRar = results.some(function (x) { return x.rarity === 'SSR'; }) ? 'SSR'
        : (results.some(function (x) { return x.rarity === 'SR'; }) ? 'SR' : 'N');
      AudioMixer.playGachaReveal(topRar);
      AudioMixer.triggerHaptic(topRar === 'SSR' ? 'heavy' : 'medium');
      updateHudAndDots();
      renderStageCanvas();
      renderGachaModal(results);
    } finally {
      uiBusy = false;
    }
  }

  // 7.3 每日签到弹窗
  function openCheckinModal() {
    openModal('checkinModal');
    renderCheckinModal();
  }

  function renderCheckinModal() {
    var body = $('checkinModalBody');
    if (!body) return;
    body.textContent = '';
    var st = Meta.getCheckinStatus(profile.checkin, Date.now());

    var head = document.createElement('div');
    head.style.cssText = 'font-size:12px;color:#8A6B52;margin-bottom:10px;';
    head.textContent = '第 ' + st.round + ' 轮 7 日签到 · 当前连续学习 ' + st.streakDays + ' 天（签到或专注满 5 分钟均可续连签）';
    body.appendChild(head);

    var grid = document.createElement('div');
    grid.className = 'checkin-grid';
    for (var i = 0; i < st.rewards.length; i += 1) {
      var rw = st.rewards[i];
      var done = i < st.claimedCount;
      var isToday = !st.claimedToday && i === st.claimedCount;
      var cell = document.createElement('div');
      cell.className = 'checkin-day' + (rw.day === 7 ? ' day7' : '') + (done ? ' done' : '') + (isToday ? ' today' : '');
      var dLbl = document.createElement('div');
      dLbl.style.cssText = 'font-size:11px;font-weight:800;color:#8A6B52;';
      dLbl.textContent = '第 ' + rw.day + ' 天';
      var rLbl = document.createElement('div');
      rLbl.style.cssText = 'font-size:12px;font-weight:700;margin-top:4px;color:#4B3626;';
      rLbl.textContent = done ? ('✓ ' + rw.label) : rw.label;
      cell.appendChild(dLbl); cell.appendChild(rLbl);
      grid.appendChild(cell);
    }
    body.appendChild(grid);

    var actions = document.createElement('div');
    if (st.canClaimToday) {
      var claimBtn = document.createElement('button');
      claimBtn.type = 'button'; claimBtn.className = 'btn-primary-sm'; claimBtn.style.width = '100%';
      claimBtn.textContent = '✨ 领取今日签到奖励';
      claimBtn.addEventListener('click', async function () {
        var res = Meta.claimDailyCheckin(profile.checkin, profile, Date.now());
        if (res.ok) {
          AudioMixer.playCompleteChime();
          await persistProfile();
          showToast('签到成功！获得 ' + res.reward.label);
          updateHudAndDots(); renderStageCanvas(); renderCheckinModal();
        } else {
          showToast(res.message);
        }
      });
      actions.appendChild(claimBtn);
    } else if (st.canDoubleToday) {
      var dblBtn = document.createElement('button');
      dblBtn.type = 'button'; dblBtn.className = 'btn-primary-sm'; dblBtn.style.width = '100%';
      dblBtn.textContent = '📤 分享给同桌，再领双倍奖励';
      dblBtn.addEventListener('click', async function () {
        if (Bridge) Bridge.shareMiniToolCard();
        var res = Meta.claimDoubleByShare(profile.checkin, profile, Date.now());
        showToast(res.message);
        if (res.ok) { await persistProfile(); updateHudAndDots(); renderCheckinModal(); }
      });
      actions.appendChild(dblBtn);
    } else {
      var doneTip = document.createElement('div');
      doneTip.style.cssText = 'text-align:center;font-size:12px;color:#6A9B68;font-weight:700;';
      doneTip.textContent = '✓ 今日签到与双倍福利已全部领完，明天见！';
      actions.appendChild(doneTip);
    }

    if (st.canRepairStreak) {
      var repBtn = document.createElement('button');
      repBtn.type = 'button'; repBtn.className = 'btn-secondary-sm'; repBtn.style.cssText = 'width:100%;margin-top:8px;';
      repBtn.textContent = '🩹 分享一次恢复断签（每轮限 1 次）';
      repBtn.addEventListener('click', async function () {
        if (Bridge) Bridge.shareMiniToolCard();
        var res = Meta.repairStreakByShare(profile.checkin, Date.now());
        showToast(res.message);
        if (res.ok) { await persistProfile(); updateHudAndDots(); renderCheckinModal(); }
      });
      actions.appendChild(repBtn);
    }
    body.appendChild(actions);
  }

  // 7.4 图鉴、成就与课间特调弹窗
  function openCompendiumModal(tab) {
    if (tab) runtime.compTab = tab;
    openModal('compendiumModal');
    renderCompendiumModal();
  }

  function renderCompendiumModal() {
    var body = $('compendiumModalBody');
    if (!body) return;
    var tabs = document.querySelectorAll('#compendiumTabs .tab-btn');
    for (var t = 0; t < tabs.length; t += 1) {
      tabs[t].classList.toggle('active', tabs[t].getAttribute('data-comp-tab') === runtime.compTab);
    }
    body.textContent = '';

    if (runtime.compTab === 'items') {
      var ms = Meta.evaluateCompendiumMilestones(profile.compendium.unlockedIds, profile.compendium.claimedMilestones);
      var chestCard = document.createElement('div');
      chestCard.className = 'card-box';
      var cHead = document.createElement('div');
      cHead.style.cssText = 'font-weight:800;font-size:13px;margin-bottom:6px;';
      cHead.textContent = '🎁 图鉴收集宝箱（已收集 ' + profile.compendium.unlockedIds.length + ' / 36）';
      chestCard.appendChild(cHead);
      for (var i = 0; i < ms.length; i += 1) {
        (function (m) {
          var row = document.createElement('div');
          row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:5px 0;border-bottom:1px dashed #EADBC8;font-size:12px;';
          var left = document.createElement('span');
          left.textContent = m.title + '（' + m.owned + '/' + m.total + '）';
          row.appendChild(left);
          if (m.claimable) {
            var b = document.createElement('button');
            b.type = 'button'; b.className = 'btn-primary-sm';
            b.textContent = '领 +' + m.coins + '币';
            b.addEventListener('click', async function () {
              var r = Meta.claimCompendiumMilestone(profile, m.id);
              if (r.ok) { await persistProfile(); showToast('领取宝箱 +' + r.coins + ' 专注币！'); updateHudAndDots(); renderCompendiumModal(); }
            });
            row.appendChild(b);
          } else {
            var st = document.createElement('span');
            st.style.color = m.claimed ? '#6A9B68' : '#9A785B';
            st.textContent = m.claimed ? '✓ 已领取' : ('+' + m.coins + '币');
            row.appendChild(st);
          }
          chestCard.appendChild(row);
        }(ms[i]));
      }
      body.appendChild(chestCard);
    } else if (runtime.compTab === 'achievements') {
      var achs = Meta.evaluateAchievements(profile);
      for (var j = 0; j < achs.length; j += 1) {
        (function (a) {
          var card = document.createElement('div');
          card.className = 'card-box';
          card.style.cssText = 'display:flex;align-items:center;justify-content:space-between;';
          var info = document.createElement('div');
          var tEl = document.createElement('div');
          tEl.style.cssText = 'font-weight:800;font-size:13px;';
          tEl.textContent = (a.hidden && !a.reached ? '🔒 隐藏成就' : a.title);
          var dEl = document.createElement('div');
          dEl.style.cssText = 'font-size:11px;color:#8A6B52;margin-top:3px;';
          dEl.textContent = (a.hidden && !a.reached ? '在特殊时刻或耐心互动中触发' : (a.desc + '（' + a.current + '/' + a.target + '）'));
          info.appendChild(tEl); info.appendChild(dEl);
          card.appendChild(info);
          if (a.claimable) {
            var cb = document.createElement('button');
            cb.type = 'button'; cb.className = 'btn-primary-sm';
            cb.textContent = '领 +' + a.coins + '币';
            cb.addEventListener('click', async function () {
              var r = Meta.claimAchievement(profile, a.id);
              if (r.ok) { await persistProfile(); showToast('成就达成 +' + r.coins + ' 专注币！'); updateHudAndDots(); renderCompendiumModal(); }
            });
            card.appendChild(cb);
          } else {
            var lbl = document.createElement('span');
            lbl.style.cssText = 'font-size:12px;font-weight:700;color:' + (a.claimed ? '#6A9B68' : '#9A785B') + ';';
            lbl.textContent = a.claimed ? '✓ 已领' : ('+' + a.coins + '币');
            card.appendChild(lbl);
          }
          body.appendChild(card);
        }(achs[j]));
      }
    } else {
      var unlocked = profile.compendium.unlockedDrinks || [];
      var hdr = document.createElement('div');
      hdr.style.cssText = 'font-size:12px;color:#8A6B52;margin-bottom:8px;';
      hdr.textContent = '每次专注满 25 分钟免费摇一杯课间特调（已品鉴 ' + unlocked.length + '/16 款，凌晨 00:00~04:00 必出隐藏款）';
      body.appendChild(hdr);
      var dg = document.createElement('div');
      dg.className = 'grid-2';
      for (var k = 0; k < Catalog.BREAK_DRINKS.length; k += 1) {
        var dr = Catalog.BREAK_DRINKS[k];
        var has = unlocked.indexOf(k) !== -1;
        var itemBox = document.createElement('div');
        itemBox.className = 'grid-2-item' + (!has ? ' locked' : '');
        var nm = document.createElement('div');
        nm.style.fontWeight = '700';
        nm.textContent = has ? ('🧋 ' + dr.name) : (dr.isHidden ? '🌙 深夜隐藏款' : '🧋 未解锁特调');
        var nt = document.createElement('div');
        nt.style.cssText = 'font-size:11px;color:#8A6B52;margin-top:4px;';
        nt.textContent = has ? dr.note : '专注满 25 分钟课间摇杯解锁';
        itemBox.appendChild(nm); itemBox.appendChild(nt);
        dg.appendChild(itemBox);
      }
      body.appendChild(dg);
    }
  }

  // 7.5 学霸时长榜（仅展示 board: 5，带 reqSeq 防串台）
  function openRankModal(period) {
    if (period) runtime.rankPeriod = period;
    openModal('rankModal');
    renderRankModal();
  }

  async function renderRankModal() {
    var body = $('rankModalBody');
    if (!body) return;
    var tabs = document.querySelectorAll('#rankTabs .tab-btn');
    for (var t = 0; t < tabs.length; t += 1) {
      tabs[t].classList.toggle('active', tabs[t].getAttribute('data-rank-period') === runtime.rankPeriod);
    }
    body.textContent = '';

    // 8 档学霸段位进度卡
    var tier = Meta.resolveStudyTier(profile.focus.totalMinutes);
    var tierCard = document.createElement('div');
    tierCard.className = 'card-box';
    var t1 = document.createElement('div');
    t1.style.cssText = 'font-weight:800;font-size:15px;color:' + tier.color + ';';
    t1.textContent = '🏅 当前段位：' + tier.name + '（生涯累计 ' + (profile.focus.totalMinutes || 0) + ' 分钟）';
    var t2 = document.createElement('div');
    t2.style.cssText = 'font-size:12px;color:#8A6B52;margin-top:4px;';
    t2.textContent = tier.nextName
      ? ('距离下一段位「' + tier.nextName + '」仅差 ' + tier.nextTierDiff + ' 分钟')
      : '你已登顶图书馆传说！';
    tierCard.appendChild(t1); tierCard.appendChild(t2);
    body.appendChild(tierCard);

    var listBox = document.createElement('div');
    listBox.className = 'card-box';
    listBox.textContent = '正在加载学霸榜…';
    body.appendChild(listBox);

    var reqId = ++runtime.rankReqSeq;
    var res = (Bridge && typeof Bridge.fetchLeaderboard === 'function')
      ? await Bridge.fetchLeaderboard(5, runtime.rankPeriod, false)
      : { ok: false, reason: 'unavailable' };
    if (reqId !== runtime.rankReqSeq) return; // 防并发串台

    listBox.textContent = '';
    if (!res || !res.ok) {
      listBox.textContent = (Bridge && Bridge.getRankUnavailableReason ? Bridge.getRankUnavailableReason() : '当前环境暂未开放排行榜，本地段位已为你完整记录~');
      return;
    }
    var list = res.list || [];
    if (!list.length) {
      listBox.textContent = '今日学霸榜虚位以待，完成一次专注马上登顶！';
      return;
    }
    for (var i = 0; i < Math.min(20, list.length); i += 1) {
      var row = document.createElement('div');
      row.style.cssText = 'display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px dashed #EADBC8;font-size:13px;';
      var left = document.createElement('span');
      left.textContent = '#' + (i + 1) + '  ' + (list[i].nickname || '匿名学霸');
      var right = document.createElement('strong');
      right.textContent = (list[i].score || 0) + ' 分钟';
      row.appendChild(left); row.appendChild(right);
      listBox.appendChild(row);
    }
  }

  // 7.6 切换房间与 6 位同桌码弹窗
  function openRoomModal() {
    openInputModalSafe(function () {
      openModal('roomModal');
      renderRoomModal();
    });
  }

  function renderRoomModal() {
    var body = $('roomModalBody');
    if (!body) return;
    body.textContent = '';

    // 4 栋主题楼快捷切换
    var bGrid = document.createElement('div');
    bGrid.className = 'grid-2';
    for (var i = 0; i < Catalog.BUILDINGS.length; i += 1) {
      (function (b) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'grid-2-item' + (profile.room.board === b.board ? ' equipped' : '');
        var nm = document.createElement('div');
        nm.style.fontWeight = '800';
        nm.textContent = b.prefix + '号楼 · ' + b.shortName;
        var ds = document.createElement('div');
        ds.style.cssText = 'font-size:11px;color:#8A6B52;margin-top:4px;';
        ds.textContent = '房号 ' + b.prefix + '01~' + b.prefix + '08';
        btn.appendChild(nm); btn.appendChild(ds);
        btn.addEventListener('click', function () {
          closeAllModals();
          allocateAndEnterRoom(b.board);
          showToast('已切换至 ' + b.name);
        });
        bGrid.appendChild(btn);
      }(Catalog.BUILDINGS[i]));
    }
    body.appendChild(bGrid);

    // 精准输入房号或 6 位同桌码
    var joinCard = document.createElement('div');
    joinCard.className = 'card-box';
    joinCard.style.marginTop = '10px';
    var jTitle = document.createElement('div');
    jTitle.style.cssText = 'font-weight:800;font-size:13px;margin-bottom:6px;';
    jTitle.textContent = '🚪 输入 3 位房号（101~408 / 501~599）或 6 位同桌码';
    var input = document.createElement('input');
    input.type = 'text'; input.className = 'text-input';
    input.placeholder = '例如 205 或 6 位同桌码';
    input.style.marginBottom = '8px';
    var goBtn = document.createElement('button');
    goBtn.type = 'button'; goBtn.className = 'btn-primary-sm';
    goBtn.textContent = '立即入座';
    goBtn.addEventListener('click', function () {
      var val = String(input.value || '').trim();
      var parsedRoom = RoomSync.parseRoomNo(val);
      if (parsedRoom) {
        closeAllModals();
        if (parsedRoom.mode === 'overflow_ai') {
          enterOverflowAiRoom(parsedRoom.roomNo);
          showToast('已进入云端静音自习间 ' + parsedRoom.roomNo + ' 房');
        } else {
          allocateAndEnterRoom(parsedRoom.board, parsedRoom.subRoom);
        }
        return;
      }
      var buddy = RoomSync.decodeBuddyInviteCode(val);
      if (buddy) {
        runtime.invitedBuddy = buddy;
        profile.desk.weather = buddy.weather;
        closeAllModals();
        allocateAndEnterRoom(buddy.board, buddy.subRoom);
        showToast('已锁定好友专属同桌位（' + buddy.roomNo + '房）！');
        return;
      }
      showToast('房号或 6 位同桌码格式不正确，请检查后再试~');
    });
    joinCard.appendChild(jTitle); joinCard.appendChild(input); joinCard.appendChild(goBtn);
    body.appendChild(joinCard);

    // 我的 6 位同桌邀请码（.selectable-text 长按选中，禁用剪贴板 API）
    var myCode = RoomSync.encodeBuddyInviteCode({
      board: profile.room.board || 1,
      subRoom: profile.room.subRoom || 0,
      avatarId: profile.avatar.avatarId,
      accId: profile.avatar.accId,
      petId: profile.avatar.petId,
      weather: profile.desk.weather,
      seed: RoomSync.fnv1a32(profile.desk.flagText || 'study') % 1024
    });
    var codeCard = document.createElement('div');
    codeCard.className = 'card-box';
    var c1 = document.createElement('div');
    c1.style.cssText = 'font-size:12px;color:#8A6B52;margin-bottom:4px;';
    c1.textContent = '🎟️ 我的专属 6 位同桌码（长按下方选中复制发给研友/闺蜜）：';
    var c2 = document.createElement('div');
    c2.className = 'selectable-text';
    c2.style.cssText = 'font-size:24px;font-weight:800;letter-spacing:4px;color:#C95B42;text-align:center;padding:8px;background:#FFF5EE;border-radius:10px;';
    c2.textContent = myCode;
    codeCard.appendChild(c1); codeCard.appendChild(c2);
    body.appendChild(codeCard);
  }

  // 7.7 双轨混音台弹窗
  function openAudioModal() {
    openModal('audioModal');
    renderAudioModal();
  }

  function renderAudioModal() {
    var body = $('audioModalBody');
    if (!body) return;
    body.textContent = '';

    var typeRow = document.createElement('div');
    typeRow.style.cssText = 'display:flex;margin-bottom:14px;';
    var mkBtn = function (type, label) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = profile.settings.musicType === type ? 'btn-primary-sm' : 'btn-secondary-sm';
      b.style.cssText = 'flex:1;margin-right:6px;';
      b.textContent = label;
      b.addEventListener('click', function () {
        profile.settings.musicType = type;
        AudioMixer.unlockAndApply(profile.settings);
        persistProfile();
        renderAudioModal();
      });
      return b;
    };
    typeRow.appendChild(mkBtn('lofi', '🎹 Lo-Fi 暖调电钢'));
    typeRow.appendChild(mkBtn('musicbox', '🎼 雨夜八音盒'));
    body.appendChild(typeRow);

    var tracks = [
      { key: 'music', label: '🎵 轻音乐' },
      { key: 'rain', label: '🌧️ 窗外细雨' },
      { key: 'page', label: '📖 翻书写字' },
      { key: 'fire', label: '🔥 温暖壁炉' },
      { key: 'clock', label: '🕰️ 轻柔钟表' }
    ];
    for (var i = 0; i < tracks.length; i += 1) {
      (function (tr) {
        var row = document.createElement('div');
        row.className = 'slider-row';
        var lbl = document.createElement('span');
        lbl.className = 'slider-label';
        lbl.textContent = tr.label;
        var inp = document.createElement('input');
        inp.type = 'range'; inp.min = '0'; inp.max = '100';
        inp.value = String(Math.round((profile.settings.volumes[tr.key] || 0) * 100));
        inp.className = 'slider-input';
        var val = document.createElement('span');
        val.className = 'slider-val';
        val.textContent = inp.value + '%';
        inp.addEventListener('input', function () {
          profile.settings.volumes[tr.key] = Number(inp.value) / 100;
          val.textContent = inp.value + '%';
          AudioMixer.unlockAndApply(profile.settings);
        });
        inp.addEventListener('change', function () { persistProfile(); });
        row.appendChild(lbl); row.appendChild(inp); row.appendChild(val);
        body.appendChild(row);
      }(tracks[i]));
    }

    var toggleRow = document.createElement('div');
    toggleRow.style.cssText = 'display:flex;margin-top:10px;';
    var hapticBtn = document.createElement('button');
    hapticBtn.type = 'button'; hapticBtn.className = 'btn-secondary-sm'; hapticBtn.style.flex = '1';
    hapticBtn.textContent = profile.settings.haptic ? '📳 触感震动：开启' : '📴 触感震动：关闭';
    hapticBtn.addEventListener('click', function () {
      profile.settings.haptic = !profile.settings.haptic;
      AudioMixer.applyVolumes(profile.settings);
      persistProfile();
      renderAudioModal();
    });
    toggleRow.appendChild(hapticBtn);
    body.appendChild(toggleRow);
  }

  // 7.8 3:4 双风格打卡照与四动作
  function buildPosterSnapshot() {
    var bj = RoomSync.getBeijingParts(Date.now());
    var tier = Meta.resolveStudyTier(profile.focus.totalMinutes);
    var bInfo = Catalog.getBuildingByBoard(profile.room.board || 1);
    var petObj = profile.avatar.petId ? Catalog.getItemById(profile.avatar.petId) : null;
    var myCode = RoomSync.encodeBuddyInviteCode({
      board: profile.room.board || 1,
      subRoom: profile.room.subRoom || 0,
      avatarId: profile.avatar.avatarId,
      accId: profile.avatar.accId,
      petId: profile.avatar.petId,
      weather: profile.desk.weather,
      seed: RoomSync.fnv1a32(profile.desk.flagText || 'study') % 1024
    });
    return {
      roomNo: profile.room.roomNo || 101,
      buildingName: bInfo ? bInfo.shortName : '云端自习室',
      weather: profile.desk.weather,
      isMidnight: Meta.isMidnightWatchWindow(Date.now()),
      avatarId: profile.avatar.avatarId,
      accId: profile.avatar.accId,
      petId: profile.avatar.petId,
      petName: petObj ? petObj.name : '',
      themeId: profile.desk.themeId,
      slots: profile.desk.slots,
      selectedStamp: profile.desk.selectedStamp,
      receiptBadge: profile.growth.receiptBadge || '',
      flagText: profile.desk.flagText,
      countdown: Meta.calcCountdownDays(profile.desk.countdown, Date.now()),
      sessionMin: (runtime.lastSettlement && runtime.lastSettlement.validMin) || Math.max(5, profile.focus.todayMinutes || 25),
      todayMin: profile.focus.todayMinutes || 25,
      tomatoes: (runtime.lastSettlement && runtime.lastSettlement.tomatoes) || Math.max(1, Math.floor((profile.focus.todayMinutes || 25) / 25)),
      gotStamp: !!(runtime.lastSettlement && runtime.lastSettlement.gotStamp),
      tierName: tier.name,
      receiptTag: tier.receiptTag,
      streakDays: profile.checkin.streakDays || 1,
      inviteCode: myCode,
      buddy: runtime.invitedBuddy,
      dateStr: bj.isoDate,
      dateTimeStr: bj.isoDate + '  ' + (bj.hour < 10 ? '0' : '') + bj.hour + ':' + (bj.minute < 10 ? '0' : '') + bj.minute,
      soundLabel: (profile.settings.musicType === 'musicbox' ? '八音盒' : 'Lo-Fi') + ' + 白噪音',
      interactions: (profile.achievements.counters.lampToggles || 0) + (profile.achievements.counters.petTaps || 0) + 1
    };
  }

  function openPhotoModal(style) {
    if (style) runtime.photoStyle = style;
    profile.achievements.counters.notesOrPhotos = (profile.achievements.counters.notesOrPhotos || 0) + 1;
    Meta.evaluateAchievements(profile);
    persistProfile();
    updateHudAndDots();
    openModal('photoModal');
    renderPhotoModal();
  }

  function renderPhotoModal() {
    var body = $('photoModalBody');
    if (!body) return;
    var tabs = document.querySelectorAll('#photoTabs .tab-btn');
    for (var t = 0; t < tabs.length; t += 1) {
      tabs[t].classList.toggle('active', tabs[t].getAttribute('data-photo-style') === runtime.photoStyle);
    }
    body.textContent = '';

    var snap = buildPosterSnapshot();
    var dataUrl = runtime.photoStyle === 'receipt'
      ? Renderer.generateStudyReceiptDataUrl(snap)
      : Renderer.generateStudyPolaroidDataUrl(snap);
    runtime.lastPhotoDataUrl = dataUrl;

    if (dataUrl) {
      var img = document.createElement('img');
      img.className = 'photo-preview-img';
      img.alt = '3:4 自习打卡照';
      img.src = dataUrl;
      body.appendChild(img);
    }

    var row = document.createElement('div');
    row.className = 'action-4-row';

    var mkAct = function (iconName, text, cls, handler) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'action-4-btn' + (cls ? (' ' + cls) : '');
      var ic = document.createElement('span');
      ic.setAttribute('data-icon', iconName);
      ic.setAttribute('data-icon-size', '16');
      var tx = document.createElement('span');
      tx.textContent = text;
      b.appendChild(ic); b.appendChild(tx);
      b.addEventListener('click', handler);
      return b;
    };

    row.appendChild(mkAct('save', '保存相册', '', async function () {
      if (!Bridge) return showToast('请在小红书 App 内保存到相册');
      var r = await Bridge.saveImageToAlbum(runtime.lastPhotoDataUrl);
      showToast(r.message);
    }));

    row.appendChild(mkAct('share', '分享给同桌', '', async function () {
      if (!Bridge) return showToast('请在小红书 App 内分享');
      var r = await Bridge.shareMiniToolCard();
      showToast(r.message);
    }));

    row.appendChild(mkAct('note', '一键发笔记', 'highlight', async function () {
      if (!Bridge) return showToast('请在小红书 App 内一键发笔记');
      var tpls = Catalog.NOTE_TEMPLATES;
      var tpl = tpls[Math.floor(Math.random() * tpls.length)];
      var note = Meta.formatNoteFromTemplate(tpl, {
        min: snap.sessionMin,
        todayMin: snap.todayMin,
        roomNo: snap.roomNo,
        flag: snap.flagText,
        code: snap.inviteCode,
        tier: snap.tierName,
        streak: snap.streakDays
      });
      var r = await Bridge.postResultNote({
        title: note.title,
        content: note.content,
        imageDataUrl: runtime.lastPhotoDataUrl
      });
      showToast(r.message);
      if (r.ok) {
        profile.growth.notesPostedCount = (profile.growth.notesPostedCount || 0) + 1;
        persistProfile();
      }
    }));

    if (runtime.canUseComment) {
      row.appendChild(mkAct('comment', '评论区招搭子', '', function () {
        handlePostBuddySnapshot(snap.sessionMin, '坐我旁边一起专心学习吧！');
      }));
    } else {
      row.appendChild(mkAct('retry', '继续学习', '', function () {
        closeAllModals();
        setUiMode('LOBBY');
      }));
    }

    body.appendChild(row);
    if (Icons) Icons.hydrate(row);
  }

  async function handlePostBuddySnapshot(focusMin, noteMsg) {
    if (!Bridge || !(await Bridge.canUseCommentInteraction())) {
      showToast('请更新小红书至 9.49+ 体验评论区招搭子');
      return;
    }
    var snapObj = RoomSync.buildBuddyCommentSnapshot(profile, focusMin, noteMsg);
    var imgUrl = runtime.lastPhotoDataUrl || Renderer.generateStudyPolaroidDataUrl(buildPosterSnapshot());
    var content = '我在 ' + (profile.room.roomNo || 101) + ' 号自习室专注了 ' + (focusMin || 25) + ' 分钟，点卡片坐我旁边当同桌吧！';
    var res = await Bridge.postCommentWithSnapshot({
      content: content,
      imageDataUrl: imgUrl,
      snapshotObj: snapObj
    });
    showToast(res.message);
  }

  // 7.9 课间 5 分钟高光卡弹窗
  function openBreakModal() {
    openModal('breakModal');
    renderBreakModal();
  }

  function renderBreakModal() {
    var body = $('breakModalBody');
    if (!body) return;
    body.textContent = '';

    var st = runtime.lastSettlement || { validMin: 25, coins: 50, tomatoes: 1 };
    var tier = Meta.resolveStudyTier(profile.focus.totalMinutes);

    var summary = document.createElement('div');
    summary.className = 'card-box';
    var s1 = document.createElement('div');
    s1.style.cssText = 'font-size:18px;font-weight:800;color:#C95B42;margin-bottom:4px;';
    s1.textContent = '🍅 专注 ' + st.validMin + ' 分钟 · 获赠 +' + st.coins + ' 专注币';
    var s2 = document.createElement('div');
    s2.style.cssText = 'font-size:12px;color:#8A6B52;';
    s2.textContent = tier.nextName
      ? ('当前段位「' + tier.name + '」，距「' + tier.nextName + '」仅差 ' + tier.nextTierDiff + ' 分钟！')
      : ('已达成最高段位「' + tier.name + '」！');
    summary.appendChild(s1); summary.appendChild(s2);
    body.appendChild(summary);

    // 课间免费摇一杯特调（仅 >=25m 赠送）
    if (st.validMin >= 25) {
      var drinkBox = document.createElement('div');
      drinkBox.className = 'card-box';
      if (!runtime.lastBreakDrink) {
        var shakeBtn = document.createElement('button');
        shakeBtn.type = 'button'; shakeBtn.className = 'btn-primary-sm'; shakeBtn.style.width = '100%';
        shakeBtn.textContent = '🧋 免费摇一杯课间特调';
        shakeBtn.addEventListener('click', async function () {
          AudioMixer.playShakeDrink();
          AudioMixer.triggerHaptic('medium');
          runtime.lastBreakDrink = Meta.shakeBreakDrink(profile.compendium.unlockedDrinks, Date.now());
          profile.achievements.counters.drinksBrewed = (profile.achievements.counters.drinksBrewed || 0) + 1;
          Meta.evaluateAchievements(profile);
          await persistProfile();
          updateHudAndDots();
          renderBreakModal();
        });
        drinkBox.appendChild(shakeBtn);
      } else {
        var dr = runtime.lastBreakDrink;
        var dt = document.createElement('div');
        dt.style.cssText = 'font-weight:800;font-size:14px;color:#5B3E2B;';
        dt.textContent = '🧋 今日特调：' + dr.drinkName + (dr.isNew ? ' [NEW · 已收录小册]' : '');
        var dn = document.createElement('div');
        dn.style.cssText = 'font-size:12px;color:#8A6B52;margin-top:4px;';
        dn.textContent = dr.drink.note;
        drinkBox.appendChild(dt); drinkBox.appendChild(dn);
      }
      body.appendChild(drinkBox);
    }

    var btns = document.createElement('div');
    btns.className = 'action-4-row';
    var mkB = function (txt, hl, fn) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'action-4-btn' + (hl ? ' highlight' : '');
      b.textContent = txt;
      b.addEventListener('click', fn);
      return b;
    };
    btns.appendChild(mkB('📷 拍打卡照/小票', true, function () { openPhotoModal('polaroid'); }));
    btns.appendChild(mkB('🎁 去开盲盒', false, function () { openGachaModal(); }));
    if (runtime.canUseComment) {
      btns.appendChild(mkB('💬 评论区招搭子', false, function () { handlePostBuddySnapshot(st.validMin); }));
    }
    btns.appendChild(mkB('✨ 继续学习', false, function () {
      closeAllModals();
      setUiMode('LOBBY');
      if (!profile.growth.followGuideMuted) {
        var fg = $('followGuide');
        if (fg) fg.classList.remove('hidden');
      }
    }));
    body.appendChild(btns);
  }

  // 7.10 改 Flag 与自定义倒数立牌弹窗
  function openFlagModal() {
    openModal('flagModal');
    var body = $('flagModalBody');
    if (!body) return;
    body.textContent = '';

    var c1 = document.createElement('div');
    c1.className = 'card-box';
    var l1 = document.createElement('div');
    l1.style.cssText = 'font-weight:800;font-size:13px;margin-bottom:6px;';
    l1.textContent = '📝 我的今日学习 Flag（同步印在打卡照与便利贴墙）';
    var flagInput = document.createElement('input');
    flagInput.type = 'text'; flagInput.className = 'text-input';
    flagInput.maxLength = 24;
    flagInput.value = profile.desk.flagText || '';
    c1.appendChild(l1); c1.appendChild(flagInput);
    body.appendChild(c1);

    var c2 = document.createElement('div');
    c2.className = 'card-box';
    var l2 = document.createElement('div');
    l2.style.cssText = 'font-weight:800;font-size:13px;margin-bottom:6px;';
    l2.textContent = '📅 目标倒数翻页立牌（最多 8 字，如「考研初试」）';
    var cdTitle = document.createElement('input');
    cdTitle.type = 'text'; cdTitle.className = 'text-input';
    cdTitle.maxLength = 8;
    cdTitle.placeholder = '输入考试或目标名（最多8字）';
    cdTitle.value = (profile.desk.countdown && profile.desk.countdown.title) || '';
    cdTitle.style.marginBottom = '8px';
    var cdDate = document.createElement('input');
    cdDate.type = 'date'; cdDate.className = 'text-input';
    cdDate.value = (profile.desk.countdown && profile.desk.countdown.targetDate) || '';
    c2.appendChild(l2); c2.appendChild(cdTitle); c2.appendChild(cdDate);
    body.appendChild(c2);

    var saveBtn = document.createElement('button');
    saveBtn.type = 'button'; saveBtn.className = 'btn-primary-sm'; saveBtn.style.width = '100%';
    saveBtn.textContent = '保存并贴上书桌';
    saveBtn.addEventListener('click', async function () {
      var f = String(flagInput.value || '').trim().slice(0, 24);
      if (f) profile.desk.flagText = f;
      profile.desk.countdown = {
        title: String(cdTitle.value || '').trim().slice(0, 8),
        targetDate: String(cdDate.value || '').trim()
      };
      await persistProfile();
      renderStageCanvas();
      closeAllModals();
      showToast('书桌 Flag 与倒数立牌已更新！');
    });
    body.appendChild(saveBtn);
  }

  // 7.11 每日便利贴墙弹窗
  function openStickyModal() {
    openModal('stickyModal');
    var body = $('stickyModalBody');
    if (!body) return;
    body.textContent = '';
    var bj = RoomSync.getBeijingParts(Date.now());
    var notes = RoomSync.getDailyStickyNotes(bj.dateKey, profile.desk.flagText);
    for (var i = 0; i < notes.length; i += 1) {
      var n = notes[i];
      var card = document.createElement('div');
      card.className = 'sticky-card' + (n.isMine ? ' mine' : '');
      card.textContent = (n.isMine ? '⭐ 我的 Flag：' : '📌 ') + n.text;
      body.appendChild(card);
    }
  }

  // =========================================================
  // 8. 定时器清理 & 生命周期守卫
  // =========================================================
  function clearAllTimers() {
    if (runtime.focusUiTimer) { global.clearInterval(runtime.focusUiTimer); runtime.focusUiTimer = null; }
    if (runtime.heartbeatTimer) { global.clearInterval(runtime.heartbeatTimer); runtime.heartbeatTimer = null; }
    if (runtime.pollTimer) { global.clearInterval(runtime.pollTimer); runtime.pollTimer = null; }
    if (runtime.holdTimer) { global.clearInterval(runtime.holdTimer); runtime.holdTimer = null; }
    for (var i = 0; i < runtime.cheerReplyTimers.length; i += 1) {
      global.clearTimeout(runtime.cheerReplyTimers[i]);
    }
    runtime.cheerReplyTimers = [];
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      clearAllTimers();
      AudioMixer.suspendForBackground();
      if (Bridge) Bridge.setKeepScreenOn(false);
      if (profile.focus.activeSession && profile.focus.activeSession.active) {
        profile.focus.activeSession.lastTickAt = Date.now();
        flushPersistProfile();
      }
    } else {
      var nowMs = Date.now();
      checkMidnightRollover(nowMs);
      if (profile.focus.activeSession && profile.focus.activeSession.active) {
        reconcileFocusOnReturn(nowMs);
      }
      refreshRoomSeatsWithBots(nowMs);
      if (profile.focus.activeSession && profile.focus.activeSession.active) {
        if (Bridge) Bridge.setKeepScreenOn(true);
        AudioMixer.resumeWithIosFallback(function () {
          var pill = $('resumeAudioPill');
          if (pill) pill.classList.remove('hidden');
        });
        startFocusUiTimer();
      }
      if (runtime.roomMode === 'public_board') startRoomSyncTimers();
    }
  }

  // =========================================================
  // 9. 事件绑定与启动 boot()
  // =========================================================
  function bindEvents() {
    var canvas = $('studyCanvas');
    if (canvas) {
      canvas.addEventListener('click', function (ev) {
        handleCanvasTap(ev.clientX, ev.clientY);
      });
    }

    // 时长胶囊切换
    var strip = $('durationStrip');
    if (strip) {
      strip.addEventListener('click', function (ev) {
        var btn = ev.target.closest ? ev.target.closest('.dur-pill') : ev.target;
        if (!btn || !btn.classList.contains('dur-pill')) return;
        var pills = strip.querySelectorAll('.dur-pill');
        for (var i = 0; i < pills.length; i += 1) pills[i].classList.remove('active');
        btn.classList.add('active');
        runtime.selectedMode = btn.getAttribute('data-mode') || 'pomodoro';
        runtime.selectedMinutes = Number(btn.getAttribute('data-min')) || 25;
        AudioMixer.playUiClick();
      });
    }

    var startBtn = $('startFocusBtn');
    if (startBtn) {
      startBtn.addEventListener('click', function () {
        startFocusSessionFlow(runtime.selectedMode, runtime.selectedMinutes);
      });
    }

    var photoBtn = $('quickPhotoBtn');
    if (photoBtn) photoBtn.addEventListener('click', function () { openPhotoModal('polaroid'); });

    var roomBtn = $('roomBtn');
    if (roomBtn) roomBtn.addEventListener('click', openRoomModal);

    var cdBtn = $('countdownQuickBtn');
    if (cdBtn) cdBtn.addEventListener('click', function () { openInputModalSafe(openFlagModal); });

    var audioBtn = $('audioBtn');
    if (audioBtn) audioBtn.addEventListener('click', openAudioModal);

    var focusAudioBtn = $('focusAudioBtn');
    if (focusAudioBtn) focusAudioBtn.addEventListener('click', openAudioModal);

    var muteBtn = $('muteBtn');
    if (muteBtn) {
      muteBtn.addEventListener('click', function () {
        profile.settings.muted = !profile.settings.muted;
        AudioMixer.applyVolumes(profile.settings);
        persistProfile();
        updateHudAndDots();
        showToast(profile.settings.muted ? '已静音（触感震动保持开启）' : '已开启治愈音景');
      });
    }

    var resumePill = $('resumeAudioPill');
    if (resumePill) {
      resumePill.addEventListener('click', function () {
        AudioMixer.unlockAndApply(profile.settings);
        resumePill.classList.add('hidden');
        showToast('白噪音已恢复~');
      });
    }

    var dimBtn = $('dimScreenBtn');
    var dimOverlay = $('dimOverlay');
    if (dimBtn && dimOverlay) {
      dimBtn.addEventListener('click', function () {
        runtime.isDimScreen = true;
        dimOverlay.classList.remove('hidden');
      });
      dimOverlay.addEventListener('click', function () {
        runtime.isDimScreen = false;
        dimOverlay.classList.add('hidden');
      });
    }

    var landBtn = $('landscapeBtn');
    if (landBtn) {
      landBtn.addEventListener('click', function () {
        toggleLandscapeMode(!runtime.isLandscape);
      });
    }

    // 长按 1.5s 提前结束专注（防误触）
    var holdBtn = $('holdEndBtn');
    var holdFill = $('holdEndFill');
    if (holdBtn) {
      var startHold = function () {
        if (runtime.holdTimer) global.clearInterval(runtime.holdTimer);
        runtime.holdStartAt = Date.now();
        runtime.holdTimer = global.setInterval(function () {
          var pct = Math.min(100, ((Date.now() - runtime.holdStartAt) / 1500) * 100);
          if (holdFill) holdFill.style.width = pct + '%';
          if (pct >= 100) {
            global.clearInterval(runtime.holdTimer);
            runtime.holdTimer = null;
            if (holdFill) holdFill.style.width = '0%';
            var prog = FocusEngine.evaluateFocusProgress(profile.focus.activeSession, Date.now());
            finalizeFocusSession(prog.elapsedMin, false);
          }
        }, 50);
      };
      var cancelHold = function () {
        if (runtime.holdTimer) { global.clearInterval(runtime.holdTimer); runtime.holdTimer = null; }
        if (holdFill) holdFill.style.width = '0%';
      };
      holdBtn.addEventListener('mousedown', startHold);
      holdBtn.addEventListener('touchstart', startHold);
      holdBtn.addEventListener('mouseup', cancelHold);
      holdBtn.addEventListener('mouseleave', cancelHold);
      holdBtn.addEventListener('touchend', cancelHold);
      holdBtn.addEventListener('touchcancel', cancelHold);
    }

    // 底栏 5 键
    if ($('navDeskBtn')) $('navDeskBtn').addEventListener('click', function () { openDeskModal('avatar'); });
    if ($('navGachaBtn')) $('navGachaBtn').addEventListener('click', function () { openGachaModal(); });
    if ($('navCheckinBtn')) $('navCheckinBtn').addEventListener('click', openCheckinModal);
    if ($('navCompendiumBtn')) $('navCompendiumBtn').addEventListener('click', function () { openCompendiumModal('items'); });
    if ($('navRankBtn')) $('navRankBtn').addEventListener('click', function () { openRankModal('day'); });

    // 同桌横幅 CTA
    if ($('buddyCoStudyBtn')) {
      $('buddyCoStudyBtn').addEventListener('click', function () {
        startFocusSessionFlow('pomodoro', 25);
      });
    }

    // 胶囊关注关闭
    if ($('closeFollowGuideBtn')) {
      $('closeFollowGuideBtn').addEventListener('click', function () {
        profile.growth.followGuideMuted = true;
        var fg = $('followGuide');
        if (fg) fg.classList.add('hidden');
        persistProfile();
      });
    }

    // 弹窗关闭 & Tab 切换委托
    var bd = $('modalBackdrop');
    if (bd) {
      bd.addEventListener('click', function (ev) {
        if (ev.target === bd) { closeAllModals(); return; }
        var closeBtn = ev.target.closest ? ev.target.closest('[data-close-modal]') : null;
        if (closeBtn) { closeAllModals(); return; }

        var dTab = ev.target.closest ? ev.target.closest('[data-desk-tab]') : null;
        if (dTab) {
          var nextTab = dTab.getAttribute('data-desk-tab');
          if (nextTab === 'code') {
            openInputModalSafe(function () { runtime.deskTab = 'code'; renderDeskModal(); });
          } else {
            runtime.deskTab = nextTab;
            renderDeskModal();
          }
          return;
        }
        var cTab = ev.target.closest ? ev.target.closest('[data-comp-tab]') : null;
        if (cTab) { runtime.compTab = cTab.getAttribute('data-comp-tab'); renderCompendiumModal(); return; }

        var rTab = ev.target.closest ? ev.target.closest('[data-rank-period]') : null;
        if (rTab) { runtime.rankPeriod = rTab.getAttribute('data-rank-period'); renderRankModal(); return; }

        var pTab = ev.target.closest ? ev.target.closest('[data-photo-style]') : null;
        if (pTab) { runtime.photoStyle = pTab.getAttribute('data-photo-style'); renderPhotoModal(); }
      });
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    if (global.visualViewport) {
      global.visualViewport.addEventListener('resize', updateViewportVars);
    }
    global.addEventListener('resize', updateViewportVars);
  }

  async function boot() {
    if (Icons) Icons.hydrate(document);
    updateViewportVars();
    bindEvents();

    if (Bridge) {
      Bridge.applyCapsuleSafeTop();
      var saved = await Bridge.loadProfile();
      if (saved) profile = Catalog.migrateProfile(saved);
      runtime.canUseComment = await Bridge.canUseCommentInteraction();
      runtime.canUseRank = await Bridge.canUseLeaderboard();
      var rawSnap = await Bridge.getLaunchSnapshot();
      var buddy = RoomSync.parseLaunchBuddySnapshot(rawSnap);
      if (buddy) {
        runtime.invitedBuddy = buddy;
        profile.desk.weather = buddy.weather;
      }
    }

    // 首局完成后默认高亮 25 分钟，新手默认高亮 5 分钟试学
    if (profile.focus.firstFocusDone) {
      runtime.selectedMinutes = 25;
      var pills = document.querySelectorAll('#durationStrip .dur-pill');
      for (var i = 0; i < pills.length; i += 1) {
        pills[i].classList.toggle('active', pills[i].getAttribute('data-min') === '25');
      }
    }

    Renderer.preloadAtlases(function () { renderStageCanvas(); });
    updateHudAndDots();

    // 分配房间（优先同桌快照目标房，否则单楼探测 1 号楼）
    var targetBoard = (runtime.invitedBuddy && runtime.invitedBuddy.board) || (profile.room.board || 1);
    var targetSub = (runtime.invitedBuddy && typeof runtime.invitedBuddy.subRoom === 'number') ? runtime.invitedBuddy.subRoom : undefined;
    await allocateAndEnterRoom(targetBoard, targetSub);

    // 专注断点续算
    await reconcileFocusOnReturn(Date.now());
  }

  global.StudyRoomApp = {
    boot: boot,
    getProfile: function () { return profile; },
    getRuntime: function () { return runtime; },
    toggleLandscapeMode: toggleLandscapeMode,
    openInputModalSafe: openInputModalSafe,
    pollCurrentRoom: pollCurrentRoom,
    renderRankModal: renderRankModal,
    startFocusSessionFlow: startFocusSessionFlow,
    handleVisibilityChange: handleVisibilityChange,
    clearAllTimers: clearAllTimers
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}(window));
