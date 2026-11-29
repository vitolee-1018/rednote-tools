(function (global) {
  'use strict';

  var Cat = global.CyberMuyuCatalog;
  var Eng = global.CyberMuyuEngine;
  var Audio = global.CyberMuyuAudio;
  var Painter = global.CyberMuyuPainter;
  var Bridge = global.RednoteBridge.create({
    storageKey: 'cmuyu_v2_profile',
    defaultNoteTitle: '赛博木鱼·好运合成签'
  });

  var state = Eng.createInitialState(Date.now());
  var activeMode = 'classic'; // 'classic' | 'daily' | 'rush'
  var zenFocus = false;
  var autoZenLevel = 0; // 0:off, 1:1.2/s, 2:2.0/s, 3:3.0/s
  var autoZenTimer = 0;
  var autoZenStartedAt = 0;
  var rushTimer = 0;
  var rushLastTick = 0;

  var propMode = null; // null | 'cleanse' | 'swap' | 'upgrade' | 'daily_cleanse' | 'daily_swap'
  var swapFirstIdx = -1;
  var currentModal = null;
  var hallTab = 'shrine'; // 'shrine' | 'wardrobe' | 'ach'
  var rankBoard = 1;
  var rankPeriod = 'day';
  var rankReqSeq = 0;
  var lastPosterDataUrl = '';
  var lastFortuneResult = null;
  var followGuideShownThisSession = false;

  var saveQueue = Promise.resolve();
  var saveDebounceTimer = 0;
  var toastTimer = 0;
  var lastMeritRankSubmitAt = 0;
  var lastMeritRankSubmitted = 0;
  var lastClassicRankSubmitAt = 0;
  var lastClassicRankSubmitted = 0;
  var sessionRewarded = false;
  var stagePainter = null;

  var el = {
    hudTitle: document.getElementById('hud-title'),
    hudMerit: document.getElementById('hud-merit'),
    dotCheckin: document.getElementById('dot-checkin'),
    dotHall: document.getElementById('dot-hall'),
    btnCheckin: document.getElementById('btn-checkin'),
    btnRank: document.getElementById('btn-rank'),
    btnGift: document.getElementById('btn-gift'),
    btnMute: document.getElementById('btn-mute'),
    icoMute: document.getElementById('ico-mute'),
    txtFocus: document.getElementById('txt-focus'),
    txtAutoZen: document.getElementById('txt-auto-zen'),
    txtBless: document.getElementById('txt-bless'),
    txtProps: document.getElementById('txt-props'),
    txtUndo: document.getElementById('txt-undo'),
    txtFortune: document.getElementById('txt-fortune'),
    metaLeft: document.getElementById('meta-left'),
    metaRight: document.getElementById('meta-right'),
    boardTouch: document.getElementById('board-touch-area'),
    boardGrid: document.getElementById('board-grid'),
    boardOverlay: document.getElementById('board-overlay'),
    overlayTitle: document.getElementById('overlay-title'),
    overlayDesc: document.getElementById('overlay-desc'),
    btnOverlayPrimary: document.getElementById('btn-overlay-primary'),
    btnOverlaySecondary: document.getElementById('btn-overlay-secondary'),
    muyuCanvas: document.getElementById('muyu-canvas'),
    comboPill: document.getElementById('combo-pill'),
    btnFocus: document.getElementById('btn-focus'),
    btnAutoZen: document.getElementById('btn-auto-zen'),
    propDrawer: document.getElementById('prop-drawer'),
    btnPropCleanse: document.getElementById('btn-prop-cleanse'),
    btnPropSwap: document.getElementById('btn-prop-swap'),
    btnPropUpgrade: document.getElementById('btn-prop-upgrade'),
    btnBless: document.getElementById('btn-bless'),
    btnPropsToggle: document.getElementById('btn-props-toggle'),
    btnUndo: document.getElementById('btn-undo'),
    btnHall: document.getElementById('btn-hall'),
    btnDrawFortune: document.getElementById('btn-draw-fortune'),
    modalBackdrop: document.getElementById('modal-backdrop'),
    modalTitle: document.getElementById('modal-title'),
    modalBody: document.getElementById('modal-body'),
    btnModalClose: document.getElementById('btn-modal-close'),
    followGuide: document.getElementById('follow-guide'),
    followGuideTitle: document.getElementById('follow-guide-title'),
    followGuideDesc: document.getElementById('follow-guide-desc'),
    btnFollowOk: document.getElementById('btn-follow-ok'),
    btnFollowMute: document.getElementById('btn-follow-mute'),
    toast: document.getElementById('toast')
  };

  function syncViewportHeight() {
    var h = (global.visualViewport && global.visualViewport.height) || global.innerHeight;
    var w = (global.visualViewport && global.visualViewport.width) || global.innerWidth;
    if (h && h > 0) {
      document.documentElement.style.setProperty('--app-height', Math.round(h) + 'px');
    }
    if (el.boardTouch && w > 0 && h > 0) {
      var side = Math.max(220, Math.min(288, Math.floor(w - 52), Math.floor(h * 0.36)));
      el.boardTouch.style.width = side + 'px';
      el.boardTouch.style.height = side + 'px';
    }
  }

  function showToast(msg) {
    if (!el.toast) return;
    el.toast.textContent = String(msg || '');
    el.toast.classList.add('visible');
    if (toastTimer) global.clearTimeout(toastTimer);
    toastTimer = global.setTimeout(function () {
      el.toast.classList.remove('visible');
    }, 2200);
  }

  function scheduleSave(immediate) {
    if (saveDebounceTimer) {
      global.clearTimeout(saveDebounceTimer);
      saveDebounceTimer = 0;
    }
    var run = function () {
      var payload = Eng.serializeState(state);
      saveQueue = saveQueue.then(function () {
        return Bridge.saveProfile(payload);
      }).catch(function () {});
    };
    if (immediate) run();
    else saveDebounceTimer = global.setTimeout(run, 400);
  }

  function applyTheme() {
    var skin = Cat.getSkinById(state.activeSkin);
    var classes = document.body.className.split(/\s+/).filter(function (c) {
      return c && c.indexOf('theme-') !== 0;
    });
    classes.push(skin.theme);
    document.body.className = classes.join(' ');
  }

  function renderHud() {
    el.hudTitle.textContent = Eng.getCurrentTitle(state);
    el.hudMerit.textContent = String(state.totalMerit);
    if (el.icoMute) {
      el.icoMute.className = 'aigc-ico ' + (state.settings.sfx ? 'ico-sound-on' : 'ico-sound-off');
    }

    var dots = Eng.getRedDots(state, Date.now());
    el.dotCheckin.className = 'red-dot' + (dots.checkin > 0 ? ' visible' : '');
    el.dotHall.className = 'red-dot' + (dots.hall > 0 ? ' visible' : '');

    // 更新底部按钮文案
    if (activeMode === 'classic') {
      var blessCost = state.activeSkin === 'star_nebula' ? Eng.BLESS_COST_NEBULA : Eng.BLESS_COST_BASE;
      el.txtBless.textContent = state.props.blessTickets > 0
        ? ('赐福(券' + state.props.blessTickets + ')')
        : ('赐福 -' + blessCost);
      el.txtProps.textContent = '法宝';
      el.txtUndo.textContent = '撤回(' + state.classic.undoLeft + ')';
      el.btnUndo.disabled = state.classic.undoLeft <= 0 || !state.classic.undoSnap;
      el.btnBless.disabled = false;
      el.btnPropsToggle.disabled = false;
    } else if (activeMode === 'daily') {
      var k = state.daily.kits;
      el.txtBless.textContent = '加5步(' + (k.steps5 || 0) + ')';
      el.btnBless.disabled = state.daily.done || (k.steps5 || 0) <= 0;
      el.txtProps.textContent = '锦囊';
      el.btnPropsToggle.disabled = state.daily.done;
      el.txtUndo.textContent = '重开同题';
      el.btnUndo.disabled = false;
    } else {
      el.txtBless.textContent = state.rush.active ? '极速中' : (state.rushPlaysToday === 0 ? '免费开局' : '开局 -50');
      el.btnBless.disabled = state.rush.active;
      el.txtProps.textContent = '提前结算';
      el.btnPropsToggle.disabled = !state.rush.active;
      el.txtUndo.textContent = '剩' + (Eng.RUSH_DAILY_MAX - state.rushPlaysToday) + '次';
      el.btnUndo.disabled = true;
    }

    // 底部主 CTA 签运预览
    var prev = Eng.previewTodayRarity(state);
    var existing = Eng.findTodayFortune(state);
    if (existing && Cat.RARITY_META[prev.rarity].rank > Cat.RARITY_META[existing.r].rank) {
      el.txtFortune.textContent = '签运跃升！免费升级【' + prev.meta.name + '】↗';
    } else if (existing) {
      el.txtFortune.textContent = '查看今日【' + Cat.RARITY_META[existing.r].name + '】· 晒图接好运';
    } else {
      el.txtFortune.textContent = '摇今日好运签 · 当前: ' + prev.meta.name + (prev.streakBonus ? ' (7日+2阶!)' : '');
    }

    // 更新法宝抽屉文案（纯文字清爽无 Emoji 混搭）
    if (activeMode === 'daily') {
      el.btnPropCleanse.textContent = '锦囊消格(' + (state.daily.kits.cleanse || 0) + ')';
      el.btnPropSwap.textContent = '锦囊换位(' + (state.daily.kits.swap || 0) + ')';
      el.btnPropUpgrade.textContent = '同题赛禁用点金';
      el.btnPropUpgrade.disabled = true;
    } else {
      var freeC = state.props.cleanseFreeLeft + state.props.cleanseTickets;
      el.btnPropCleanse.textContent = freeC > 0 ? ('消业障(免' + freeC + ')') : '消业障 -80';
      el.btnPropSwap.textContent = state.props.swapTickets > 0 ? ('换位(券' + state.props.swapTickets + ')') : '换位 -100';
      el.btnPropUpgrade.textContent = state.props.upgradeTickets > 0 ? ('点金(券' + state.props.upgradeTickets + ')') : '点金 -150';
      el.btnPropUpgrade.disabled = false;
    }

    el.btnPropCleanse.className = 'prop-chip' + ((propMode === 'cleanse' || propMode === 'daily_cleanse') ? ' active' : '');
    el.btnPropSwap.className = 'prop-chip' + ((propMode === 'swap' || propMode === 'daily_swap') ? ' active' : '');
    el.btnPropUpgrade.className = 'prop-chip' + (propMode === 'upgrade' ? ' active' : '');
  }

  function renderBoard() {
    var grid, metaL, metaR;
    if (activeMode === 'classic') {
      grid = state.classic.grid;
      metaL = '本局分 <strong>' + state.classic.score + '</strong>';
      metaR = '今日最高 <strong>' + Cat.getTileByLv(state.todayMaxLv).name + '</strong>';
    } else if (activeMode === 'daily') {
      grid = state.daily.grid;
      metaL = '同题分 <strong>' + state.daily.score + '</strong> · 剩 <strong>' + state.daily.stepsLeft + '</strong> 步';
      metaR = '今日最佳 <strong>' + state.daily.bestTodayScore + '</strong>';
    } else {
      grid = state.rush.grid;
      var sec = (state.rush.timeLeftMs / 1000).toFixed(1);
      metaL = '极速分 <strong>' + state.rush.score + '</strong> · <strong>' + sec + 's</strong>';
      metaR = '历史最佳 <strong>' + state.bestRushScore + '</strong>';
    }
    el.metaLeft.innerHTML = metaL;
    el.metaRight.innerHTML = metaR;

    var html = '';
    for (var i = 0; i < 16; i += 1) {
      var cell = grid[i];
      var cls = 'cell-tile';
      var style = '';
      var inner = '';
      if (propMode && cell && cell.type === 'tile') {
        cls += ' selectable';
        if (swapFirstIdx === i) cls += ' selected';
      }
      if (cell) {
        if (cell.type === 'cloud') {
          cls += ' cell-cloud';
          inner = '<span class="fx-sprite fx-cloud" aria-hidden="true"></span><span class="tile-name" style="font-size:9px">邻合驱散</span>';
        } else if (cell.type === 'rock') {
          cls += ' cell-rock';
          inner = '<span class="fx-sprite fx-rock" aria-hidden="true"></span><span class="tile-name" style="font-size:9px">邻合破除</span>';
        } else {
          var t = Cat.getTileByLv(cell.lv);
          style = t.bg2
            ? ('background:linear-gradient(135deg,' + t.bg + ',' + t.bg2 + ');color:' + t.fg + ';border:1.5px solid ' + t.border + ';')
            : ('background:' + t.bg + ';color:' + t.fg + ';border:1px solid ' + t.border + ';');
          if (cell.lucky) cls += ' lucky-halo';
          inner = '<span class="tile-num">' + t.val + '</span>'
            + (cell.lucky ? '<span class="fx-halo" aria-hidden="true"></span>' : '')
            + '<span class="tile-name">' + t.name + '</span>';
        }
      }
      html += '<div class="cell-slot"><div class="' + cls + '" data-idx="' + i + '" style="' + style + '">' + inner + '</div></div>';
    }
    el.boardGrid.innerHTML = html;

    // 浮层显隐
    if (activeMode === 'classic' && !Eng.hasAnyValidMove(state.classic.grid)) {
      el.overlayTitle.textContent = '今日棋盘圆满';
      el.overlayDesc.textContent = '可用「法宝」清格或换位续命，或重开新盘（今日最高阶永久保留）';
      el.btnOverlayPrimary.textContent = '重开新盘';
      el.boardOverlay.classList.add('visible');
    } else if (activeMode === 'daily' && state.daily.done) {
      el.overlayTitle.textContent = '今日同题赛结算：' + state.daily.score + ' 分';
      el.overlayDesc.textContent = '破除石块 ' + state.daily.clearedRocks + ' 个 · 今日最佳 ' + state.daily.bestTodayScore + ' 分，可无限重开冲榜！';
      el.btnOverlayPrimary.textContent = '再战同题';
      el.boardOverlay.classList.add('visible');
    } else if (activeMode === 'rush' && !state.rush.active) {
      el.overlayTitle.textContent = '60 秒暴富极速赛';
      el.overlayDesc.textContent = '独立临时盘，合成联动木鱼双倍暴击！合出 Lv4+ 加时 +2s（上限+20s），赢 35~115 功德礼盒';
      el.btnOverlayPrimary.textContent = state.rushPlaysToday === 0 ? '免费开启挑战' : '花费 50 功德开启';
      el.boardOverlay.classList.add('visible');
    } else {
      el.boardOverlay.classList.remove('visible');
    }
  }

  function syncStageVisual() {
    if (!stagePainter) return;
    stagePainter.setVisualState({
      skinId: state.activeSkin,
      malletId: state.activeMallet,
      flowUntil: state.flowUntil,
      focusMode: zenFocus,
      shrine: state.shrine
    });
  }

  function renderAll() {
    applyTheme();
    renderHud();
    renderBoard();
    syncStageVisual();
  }

  function maybeSubmitMeritRank(force) {
    var now = Date.now();
    var sc = Eng.clampRankScore(1, state.todayMerit);
    if (sc <= 0) return;
    if (!force && (sc - lastMeritRankSubmitted < 30 || now - lastMeritRankSubmitAt < 45000)) return;
    lastMeritRankSubmitAt = now;
    lastMeritRankSubmitted = sc;
    Bridge.submitScore(1, sc);
  }

  function maybeSubmitClassicRank(force) {
    var now = Date.now();
    var sc = Eng.clampRankScore(3, state.classic.score);
    if (sc < 140 || sc <= lastClassicRankSubmitted) return;
    if (!force && (now - lastClassicRankSubmitAt < 30000)) return;
    lastClassicRankSubmitAt = now;
    lastClassicRankSubmitted = sc;
    Bridge.submitScore(3, sc);
  }

  function maybeShowFollowGuide(titleText, descText) {
    if (followGuideShownThisSession || state.followGuideMuted || !el.followGuide) return;
    followGuideShownThisSession = true;
    if (titleText && el.followGuideTitle) el.followGuideTitle.textContent = titleText;
    if (descText && el.followGuideDesc) el.followGuideDesc.textContent = descText;
    el.followGuide.classList.add('visible');
  }

  function hideFollowGuide(muteForever) {
    if (el.followGuide) el.followGuide.classList.remove('visible');
    if (muteForever) {
      state.followGuideMuted = true;
      scheduleSave(true);
    }
  }

  function checkRetentionTrigger() {
    if (sessionRewarded) return;
    if (state.totalTaps >= 66 || state.todayMaxLv >= 7 || Eng.findTodayFortune(state)) {
      Bridge.setCloseRetentionEnabled(true);
    }
  }

  // =========================================================
  // 木鱼敲击与自动禅敲
  // =========================================================
  function handleTapMuyu(isAuto) {
    Audio.unlock();
    var res = Eng.tapMuyu(state, Date.now(), isAuto);
    if (!res.ok) return;

    Audio.playMuyu(state.activeSkin, res.isCrit);
    if (!isAuto) {
      Audio.vibrate(res.isCrit ? 'medium' : 'light', Bridge);
    }
    if (stagePainter) {
      stagePainter.setVisualState({ flowUntil: state.flowUntil });
      stagePainter.triggerTap(res.floatText, res.isCrit);
    }
    el.comboPill.textContent = res.inFlow
      ? ('✨ 心流顿悟中 · 连击 ' + res.combo)
      : ('连击 ' + res.combo + ' · 满10进心流');

    if (res.unlockedSkin) {
      showToast('🎉 解锁新木鱼皮肤「' + Cat.getSkinById(res.unlockedSkin).name + '」！');
      Audio.playRewardDing();
    }

    renderHud();
    scheduleSave(false);
    maybeSubmitMeritRank(false);
    checkRetentionTrigger();
  }

  function stopAutoZen() {
    autoZenLevel = 0;
    if (autoZenTimer) {
      global.clearInterval(autoZenTimer);
      autoZenTimer = 0;
    }
    if (el.txtAutoZen) el.txtAutoZen.textContent = '禅敲:关';
    el.btnAutoZen.classList.remove('active');
    Bridge.setKeepScreenOn(false);
  }

  function cycleAutoZen() {
    Audio.unlock();
    autoZenLevel = (autoZenLevel + 1) % 4;
    if (autoZenTimer) {
      global.clearInterval(autoZenTimer);
      autoZenTimer = 0;
    }
    if (autoZenLevel === 0) {
      stopAutoZen();
      return;
    }
    var labels = ['', '舒缓', '专注', '减压'];
    var intervals = [0, 833, 500, 333];
    autoZenStartedAt = Date.now();
    if (el.txtAutoZen) el.txtAutoZen.textContent = labels[autoZenLevel];
    el.btnAutoZen.classList.add('active');
    Bridge.setKeepScreenOn(true);

    autoZenTimer = global.setInterval(function () {
      var maxMs = Eng.getAutoZenMaxMinutes(state) * 60000;
      if (Date.now() - autoZenStartedAt >= maxMs) {
        stopAutoZen();
        showToast('自动禅敲已达 ' + Eng.getAutoZenMaxMinutes(state) + ' 分钟上限，柔和暂停省电');
        return;
      }
      handleTapMuyu(true);
    }, intervals[autoZenLevel]);
  }

  // =========================================================
  // 棋盘滑动与三模式调度
  // =========================================================
  function stopRushLoop() {
    if (rushTimer) {
      global.clearInterval(rushTimer);
      rushTimer = 0;
    }
  }

  function startRushLoop() {
    stopRushLoop();
    rushLastTick = Date.now();
    rushTimer = global.setInterval(function () {
      if (activeMode !== 'rush' || currentModal || document.hidden) {
        rushLastTick = Date.now();
        return;
      }
      var now = Date.now();
      var dt = now - rushLastTick;
      rushLastTick = now;
      var tick = Eng.tickRush(state, dt);
      if (activeMode === 'rush') renderBoard();
      if (tick.ended) {
        stopRushLoop();
        Audio.playRewardDing();
        var ti = Cat.getRushTierInfo(tick.score);
        var diffTxt = ti.nextDiff > 0 ? (' · 距「' + ti.nextName + '」还差 ' + ti.nextDiff + ' 分') : ' · 已登顶最高宝箱档！';
        showToast('极速赛结束！' + tick.score + '分 领+' + tick.rewardMerit + '功德' + diffTxt);
        renderAll();
        scheduleSave(true);
      }
    }, 100);
  }

  function handleSlide(dir) {
    if (currentModal || zenFocus) return;
    Audio.unlock();

    if (activeMode === 'classic') {
      var res = Eng.slideClassic(state, dir, Date.now());
      if (!res.ok) {
        Audio.vibrate('light', Bridge);
        return;
      }
      if (res.merges.length > 0) {
        var topMergeLv = 2;
        for (var i = 0; i < res.merges.length; i += 1) {
          if (res.merges[i].lv > topMergeLv) topMergeLv = res.merges[i].lv;
        }
        Audio.playMerge(topMergeLv);
        Audio.vibrate(topMergeLv >= 11 ? 'long' : (topMergeLv >= 9 ? 'heavy' : (topMergeLv >= 5 ? 'medium' : 'light')), Bridge);
        if (topMergeLv >= 11) {
          Audio.playKoiFanfare();
          if (stagePainter) stagePainter.triggerKoiRain();
        }
      } else {
        Audio.playSlide();
      }
      if (res.luckyBonusMerit > 0) showToast('✨ 金色福签连爆！+' + res.luckyBonusMerit + ' 功德' + (res.luckyJumped ? ' · 额外跳升1阶!' : ''));
      if (res.cloudsCleared > 0) showToast('☁️ 驱散水逆乌云！+25 功德 + 5秒心流');
      if (res.firstUnlocks.length > 0) {
        var u = res.firstUnlocks[res.firstUnlocks.length - 1];
        showToast('发现新词条「' + Cat.getTileByLv(u.lv).name + '」+' + u.bonusMerit + '功德');
        if (u.lv >= 6) {
          maybeShowFollowGuide('恭喜合出高阶词条！', '点右上角「··· → 关注作者」，去个人简介领全套粉丝礼包码，第一时间收新皮肤通知~');
        }
      }
      maybeSubmitClassicRank(res.gameOver);
      renderAll();
      scheduleSave(false);
      checkRetentionTrigger();
      return;
    }

    if (activeMode === 'daily') {
      var dRes = Eng.slideDaily(state, dir, Date.now());
      if (!dRes.ok) return;
      if (dRes.merges.length > 0) Audio.playMerge(dRes.merges[0].lv);
      else Audio.playSlide();
      if (dRes.clearedRocks > 0) showToast('🪨 破除水逆石块！+100 分');
      if (dRes.ended) {
        Audio.playRewardDing();
        Bridge.submitScore(2, Eng.clampRankScore(2, state.daily.bestTodayScore));
        showToast('同题赛完成！' + dRes.score + ' 分' + (dRes.firstReward ? (' · 首通+' + dRes.firstReward + '功德 · 已盖今日同题金印') : ''));
      }
      renderAll();
      scheduleSave(dRes.ended);
      return;
    }

    if (activeMode === 'rush') {
      var rRes = Eng.slideRush(state, dir);
      if (!rRes.ok) return;
      if (rRes.merges.length > 0) {
        Audio.playMerge(rRes.merges[0].lv);
        if (stagePainter) stagePainter.triggerTap('极速暴击!', true);
      } else {
        Audio.playSlide();
      }
      if (rRes.addedMs > 0) showToast('⚡ 合出高阶！+' + (rRes.addedMs / 1000) + 's');
      if (rRes.ended) {
        stopRushLoop();
        Audio.playRewardDing();
        var rti = Cat.getRushTierInfo(state.rush.score);
        var rDiff = rti.nextDiff > 0 ? (' · 距「' + rti.nextName + '」差 ' + rti.nextDiff + ' 分') : ' · 已登顶最高档！';
        showToast('极速赛结束！领 +' + rRes.rewardMerit + ' 功德' + rDiff);
      }
      renderAll();
      scheduleSave(rRes.ended);
    }
  }

  // 法宝点选格逻辑
  function handleCellClick(idx) {
    if (!propMode) return;
    if (propMode === 'cleanse') {
      var r = Eng.useCleanseClassic(state, idx, Date.now());
      if (!r.ok) {
        var msgMap = {
          empty: '请选择有词条的格子',
          obstacle_blocked: '水逆乌云只能通过相邻合成驱散哦',
          protect_max: '已保护当前唯一最高阶词条，防手滑误删',
          daily_buy_limit: '今日功德兑换消业障已达 3 次上限',
          no_merit: '功德不足（需 80 功德），敲木鱼攒功德吧'
        };
        showToast(msgMap[r.reason] || '无法清除该格');
        return;
      }
      Audio.playCleanse();
      Audio.vibrate('medium', Bridge);
      showToast('🧹 消业障成功！返还 +' + r.refund + ' 功德');
      propMode = null;
      el.propDrawer.classList.remove('visible');
      renderAll();
      scheduleSave(true);
      return;
    }

    if (propMode === 'upgrade') {
      var u = Eng.useUpgradeClassic(state, idx, Date.now());
      if (!u.ok) {
        var uMap = {
          run_limit: '本局点石成金已用完（限 2 次）',
          lv_too_high: '点石成金仅限 Lv1~Lv5 使用（保持高阶挑战乐趣）',
          no_merit: '功德不足（需 150 功德）'
        };
        showToast(uMap[u.reason] || '请选择 Lv1~Lv5 词条');
        return;
      }
      Audio.playMerge(u.newLv);
      Audio.vibrate('medium', Bridge);
      showToast('⬆️ 点石成金！升阶为「' + Cat.getTileByLv(u.newLv).name + '」');
      propMode = null;
      el.propDrawer.classList.remove('visible');
      renderAll();
      scheduleSave(true);
      return;
    }

    if (propMode === 'swap' || propMode === 'daily_swap') {
      if (swapFirstIdx === -1) {
        swapFirstIdx = idx;
        showToast('请再点击相邻的另一枚词条互换');
        renderBoard();
        return;
      }
      if (swapFirstIdx === idx) {
        swapFirstIdx = -1;
        renderBoard();
        return;
      }
      var sw = propMode === 'swap'
        ? Eng.useSwapClassic(state, swapFirstIdx, idx, Date.now())
        : Eng.useDailyKit(state, 'swap', swapFirstIdx, idx, Date.now());
      swapFirstIdx = -1;
      if (!sw.ok) {
        showToast(sw.reason === 'not_adjacent' ? '只能互换上下左右相邻的两格哦' : '功德不足或无法互换');
        renderBoard();
        return;
      }
      Audio.playCleanse();
      Audio.vibrate('medium', Bridge);
      showToast('🔀 移形换影成功！');
      propMode = null;
      el.propDrawer.classList.remove('visible');
      renderAll();
      scheduleSave(true);
      return;
    }

    if (propMode === 'daily_cleanse') {
      var dc = Eng.useDailyKit(state, 'cleanse', idx, -1, Date.now());
      if (!dc.ok) {
        showToast(dc.reason === 'protect_max' ? '保护场上唯一最高阶词条' : '请选择普通词条格');
        return;
      }
      Audio.playCleanse();
      showToast('🧹 锦囊消格成功！');
      propMode = null;
      el.propDrawer.classList.remove('visible');
      renderAll();
      scheduleSave(true);
    }
  }

  // =========================================================
  // 弹窗系统：签到 / 排行榜 / 主页礼包码 / 功德堂(祈福龛·皮肤·成就) / 摇签出片
  // =========================================================
  function openModal(type, title) {
    currentModal = type;
    el.modalTitle.textContent = title;
    el.modalBackdrop.classList.add('visible');
  }

  function closeModal() {
    currentModal = null;
    el.modalBackdrop.classList.remove('visible');
  }

  // 1. 每日双轨签到弹窗（首轮/循环隔离 + 四态区分 + Day 7 高亮 + 分享双倍 + 分享免费补签）
  function openCheckinModal() {
    openModal('checkin', '每日祈福签到');
    var now = Date.now();
    var meals = Eng.getMealStatus(state, now);
    var canMakeup = Eng.canMakeupCheckin(state, now);
    var canShareRepair = Eng.canRepairStreakByShare(state, now);
    var canDouble = state.checkin.cycleClaimedToday && state.checkin.lastDoubleDate !== state.todayDate;
    var displayRound = (state.checkin.cycleDay >= 7 && !state.checkin.cycleClaimedToday)
      ? ((state.checkin.round || 1) + 1)
      : (state.checkin.round || 1);
    var effectiveClaimed = (state.checkin.cycleDay >= 7 && !state.checkin.cycleClaimedToday) ? 0 : state.checkin.cycleDay;
    var nextDay = (effectiveClaimed % 7) + 1;

    var repairBtns = '';
    if (canShareRepair) {
      repairBtns += '<button class="action-btn" id="btn-share-repair" type="button">分享免费补签</button>';
    } else if (canMakeup) {
      repairBtns += '<button class="action-btn secondary" id="btn-do-makeup" type="button">功德补签</button>';
    }

    var html = '<div class="list-item"><div class="list-info"><div class="list-title">连续禅敲打卡：第 ' + state.checkin.streakDays + ' 天</div>'
      + '<div class="list-sub">满 7 天触发今日签运 +2 阶锦鲤保底 · 断签绝不清零 7 日累计进度</div></div>'
      + repairBtns + '</div>';

    if (canDouble) {
      var dblAmt = Math.max(50, state.checkin.lastClaimMerit || 50);
      html += '<div class="list-item checkin-today"><div class="list-info"><div class="list-title">今日签到双倍福利</div>'
        + '<div class="list-sub">分享给好友立即再领 +' + dblAmt + ' 功德（每日限 1 次）</div></div>'
        + '<button class="action-btn" id="btn-checkin-double" type="button">分享双倍领</button></div>';
    }

    html += '<div style="margin:8px 0 6px;font-weight:700;color:var(--accent-gold)">第 ' + displayRound + ' 轮 · 7 日祈福礼'
      + (displayRound === 1 ? '（首轮 Day 7 送翡翠皮肤）' : '（常规循环轮）') + '</div>';

    for (var day = 1; day <= 7; day += 1) {
      var d = Cat.getCheckinDayDef(displayRound, day);
      var done = day <= effectiveClaimed;
      var isToday = !state.checkin.cycleClaimedToday && day === nextDay;
      var isTomorrow = (state.checkin.cycleClaimedToday && day === ((effectiveClaimed % 7) + 1) && effectiveClaimed < 7)
        || (!state.checkin.cycleClaimedToday && day === nextDay + 1);
      var itemCls = 'list-item';
      if (done) itemCls += ' checkin-done';
      else if (isToday) itemCls += ' checkin-today';
      else if (day === 7) itemCls += ' checkin-day7';

      var badgeHtml = '';
      if (isTomorrow) badgeHtml = '<span class="checkin-tag">明日可领</span>';
      else if (day === 7 && !done) badgeHtml = '<span class="checkin-tag">终极大奖</span>';

      html += '<div class="' + itemCls + '"><div class="list-info"><div class="list-title">第 ' + day + ' 天' + badgeHtml + '</div>'
        + '<div class="list-sub">' + d.label + '</div></div>'
        + (isToday ? '<button class="action-btn" id="btn-claim-cycle" type="button">领取今日</button>'
          : '<button class="action-btn secondary" disabled type="button">' + (done ? '已领 ✓' : (isTomorrow ? '明日可领' : '待解锁')) + '</button>')
        + '</div>';
    }

    html += '<div style="margin:10px 0 6px;font-weight:700;color:var(--accent-gold)">每日「三时辰敲一敲」轻补给</div>';
    for (var m = 0; m < meals.length; m += 1) {
      var ml = meals[m];
      html += '<div class="list-item"><div class="list-info"><div class="list-title">' + ml.name + '</div>'
        + '<div class="list-sub">' + ml.desc + '</div></div>'
        + '<button class="action-btn' + (ml.canClaim ? '' : ' secondary') + '" data-meal="' + ml.id + '" ' + (ml.canClaim ? '' : 'disabled') + ' type="button">'
        + (ml.claimed ? '已领 ✓' : (ml.canClaim ? '立即领' : '未到点')) + '</button></div>';
    }

    html += '<div class="follow-banner">粉丝专属福利：去作者小红书个人主页点「关注」查看个人简介获取专属礼包码，回顶栏礼盒图标一次领全套好礼！</div>';
    el.modalBody.innerHTML = html;

    var btnClaim = document.getElementById('btn-claim-cycle');
    if (btnClaim) {
      btnClaim.addEventListener('click', function () {
        var r = Eng.claimDailyCheckin(state, Date.now());
        if (!r.ok) {
          showToast(r.reason === 'clock_rollback' ? '请校准系统时间后再试' : '今日已签到');
          return;
        }
        Audio.playRewardDing();
        Audio.vibrate('medium', Bridge);
        Bridge.submitScore(4, Eng.clampRankScore(4, state.checkin.streakDays));
        showToast('签到成功！' + r.label);
        renderAll();
        scheduleSave(true);
        openCheckinModal();
      });
    }

    var btnDouble = document.getElementById('btn-checkin-double');
    if (btnDouble) {
      btnDouble.addEventListener('click', function () {
        Bridge.shareMiniToolCard().catch(function () {});
        var r = Eng.claimCheckinDouble(state, Date.now());
        if (!r.ok) {
          showToast(r.reason === 'clock_rollback' ? '请校准系统时间后再试' : '今日双倍已领取');
          return;
        }
        Audio.playRewardDing();
        Audio.vibrate('medium', Bridge);
        showToast('分享双倍到账！再领 +' + r.merit + ' 功德');
        renderAll();
        scheduleSave(true);
        openCheckinModal();
      });
    }

    var btnShareRepair = document.getElementById('btn-share-repair');
    if (btnShareRepair) {
      btnShareRepair.addEventListener('click', function () {
        Bridge.shareMiniToolCard().catch(function () {});
        var r = Eng.repairStreakByShare(state, Date.now());
        if (!r.ok) {
          showToast(r.reason === 'clock_rollback' ? '请校准系统时间后再试' : '暂不可免费补签');
          return;
        }
        Audio.playRewardDing();
        showToast('分享补签成功！连续打卡恢复至第 ' + r.streakDays + ' 天');
        renderAll();
        scheduleSave(true);
        openCheckinModal();
      });
    }

    var btnMakeup = document.getElementById('btn-do-makeup');
    if (btnMakeup) {
      btnMakeup.addEventListener('click', function () {
        var r = Eng.makeupCheckin(state, Date.now());
        if (!r.ok) {
          showToast(r.reason === 'clock_rollback' ? '请校准系统时间后再试' : (r.reason === 'no_merit' ? '功德不足（补签需 120 功德）' : '暂不可补签'));
          return;
        }
        Audio.playRewardDing();
        showToast('补签成功！连续打卡恢复至第 ' + r.streakDays + ' 天');
        renderAll();
        scheduleSave(true);
        openCheckinModal();
      });
    }

    var mealBtns = el.modalBody.querySelectorAll('[data-meal]');
    for (var k = 0; k < mealBtns.length; k += 1) {
      mealBtns[k].addEventListener('click', function (ev) {
        var sid = ev.currentTarget.getAttribute('data-meal');
        var r = Eng.claimMealSlot(state, sid, Date.now());
        if (!r.ok) {
          if (r.reason === 'clock_rollback') showToast('请校准系统时间后再试');
          return;
        }
        Audio.playRewardDing();
        showToast('领取成功！+' + r.merit + ' 功德');
        renderAll();
        scheduleSave(true);
        openCheckinModal();
      });
    }
  }

  // 2. 个人主页「关注领礼包码」弹窗（精简为单一全量福利大礼包）
  function openGiftModal() {
    openModal('gift', '主页粉丝礼包码');
    var g = Cat.GIFT_CATALOG[0];
    var got = state.redeemedGifts.indexOf(g.id) !== -1;

    el.modalBody.innerHTML =
      '<div class="follow-banner"><strong>如何获取专属礼包码？</strong><br>点击右上角进入作者小红书个人主页并点「关注」，在<strong>个人简介</strong>里即可直接看到专属礼包码，回这里输入一次性领取全套粉丝福利！</div>'
      + '<div class="gift-input-row">'
      + '<input class="gift-input" id="gift-code-input" type="text" maxlength="16" placeholder="输入个人简介里的礼包码">'
      + '<button class="action-btn" id="btn-redeem-submit" type="button"' + (got ? ' disabled' : '') + '>' + (got ? '已领取' : '立即兑换') + '</button>'
      + '</div>'
      + '<div id="gift-feedback" style="font-size:12px;color:var(--accent-gold);min-height:18px;margin-bottom:8px"></div>'
      + '<div style="font-weight:700;margin-bottom:6px;color:var(--accent-gold)">关注专属全套大礼包内容</div>'
      + '<div class="list-item"><div class="list-info"><div class="list-title">' + g.name + '</div>'
      + '<div class="list-sub">' + g.desc + '</div></div>'
      + '<span style="font-size:12px;color:' + (got ? '#52C41A' : 'var(--text-muted)') + '">' + (got ? '已兑换' : '待领取') + '</span></div>';

    var input = document.getElementById('gift-code-input');
    var btn = document.getElementById('btn-redeem-submit');
    var fb = document.getElementById('gift-feedback');

    btn.addEventListener('click', function () {
      var res = Eng.redeemGiftCode(state, input.value, Date.now());
      if (!res.ok) {
        if (res.reason === 'locked') fb.textContent = '输错次数较多，请 ' + res.waitSec + ' 秒后再试（可先去作者主页核对哦~）';
        else if (res.reason === 'already_redeemed') fb.textContent = '「' + res.name + '」已经兑换过啦，感谢关注支持！';
        else if (res.reason === 'empty') fb.textContent = '请先输入礼包码哦';
        else fb.textContent = '礼包码不正确，还剩 ' + res.remainTries + ' 次机会';
        scheduleSave(false);
        return;
      }
      Audio.playKoiFanfare();
      Audio.vibrate('heavy', Bridge);
      fb.textContent = '🎉 兑换成功！「' + res.name + '」已发放：' + res.desc;
      input.value = '';
      showToast('🎁 兑换成功！获得 +' + res.meritGain + ' 功德');
      renderAll();
      scheduleSave(true);
      global.setTimeout(openGiftModal, 600);
    });
  }

  // 3. 功德堂 4-Tab（祈福龛 / 皮肤木槌 / 20项成就 / 签册与12阶图鉴）
  function openHallModal(tab) {
    if (tab) hallTab = tab;
    openModal('hall', '赛博功德堂');
    var tabsHtml = '<div class="sub-tabs">'
      + '<button class="sub-tab' + (hallTab === 'shrine' ? ' active' : '') + '" data-htab="shrine" type="button">祈福龛</button>'
      + '<button class="sub-tab' + (hallTab === 'wardrobe' ? ' active' : '') + '" data-htab="wardrobe" type="button">皮肤槌</button>'
      + '<button class="sub-tab' + (hallTab === 'ach' ? ' active' : '') + '" data-htab="ach" type="button">成就(' + state.achClaimed.length + ')</button>'
      + '<button class="sub-tab' + (hallTab === 'album' ? ' active' : '') + '" data-htab="album" type="button">签册图鉴</button>'
      + '</div>';

    var bodyHtml = '';
    if (hallTab === 'shrine') {
      bodyHtml += '<div class="list-sub" style="margin-bottom:8px">消耗功德点亮 5 件国潮摆件，升满 15 阶解锁 3:4 海报「祈福金框」与满堂彩装饰！</div>';
      for (var i = 0; i < Cat.SHRINE_ITEMS.length; i += 1) {
        var it = Cat.SHRINE_ITEMS[i];
        var lv = state.shrine[i] || 0;
        var nextCost = lv < 3 ? it.costs[lv] : 0;
        var perkText = lv > 0 ? it.perkLabels[lv - 1] : ('Lv1: ' + it.perkLabels[0]);
        var sPos = (it.grid[0] * 50) + '% ' + (it.grid[1] * 100) + '%';
        bodyHtml += '<div class="list-item"><span class="sprite-thumb thumb-shrine" style="background-position:' + sPos + '"></span>'
          + '<div class="list-info"><div class="list-title">' + it.name + ' · Lv.' + lv + '/3</div>'
          + '<div class="list-sub">' + perkText + '</div></div>'
          + (lv >= 3 ? '<button class="action-btn secondary" disabled type="button">已满阶</button>'
            : '<button class="action-btn" data-shrine="' + i + '" ' + (state.totalMerit < nextCost ? 'disabled' : '') + ' type="button">供奉 ' + nextCost + '</button>')
          + '</div>';
      }
    } else if (hallTab === 'wardrobe') {
      bodyHtml += '<div style="font-weight:700;margin-bottom:6px;color:var(--accent-gold)">6 款木鱼皮肤</div>';
      for (var s = 0; s < Cat.SKINS.length; s += 1) {
        var sk = Cat.SKINS[s];
        var owned = state.unlockedSkins.indexOf(sk.id) !== -1;
        var active = state.activeSkin === sk.id;
        var lvBlocked = !owned && sk.requireLv && state.maxUnlockedLv < sk.requireLv;
        var btnTxt = active ? '使用中' : (owned ? '换上' : (lvBlocked ? ('需Lv' + sk.requireLv) : (sk.cost > 0 ? ('供奉 ' + sk.cost) : '未解锁')));
        var disabled = active || lvBlocked || (!owned && sk.cost <= 0) || (!owned && sk.cost > 0 && state.totalMerit < sk.cost);
        var skPos = (sk.grid[0] * 50) + '% ' + (sk.grid[1] * 100) + '%';
        bodyHtml += '<div class="list-item"><span class="sprite-thumb thumb-muyu" style="background-position:' + skPos + '"></span>'
          + '<div class="list-info"><div class="list-title">' + sk.name + '</div>'
          + '<div class="list-sub">' + sk.perkDesc + '<br>' + (owned ? '已拥有' : sk.unlockDesc) + '</div></div>'
          + '<button class="action-btn' + (active ? ' secondary' : '') + '" data-skin="' + sk.id + '" ' + (disabled ? 'disabled' : '') + ' type="button">' + btnTxt + '</button></div>';
      }
      bodyHtml += '<div style="font-weight:700;margin:10px 0 6px;color:var(--accent-gold)">4 款国潮木槌外观</div>';
      for (var m = 0; m < Cat.MALLETS.length; m += 1) {
        var ml = Cat.MALLETS[m];
        var mOwned = state.unlockedMallets.indexOf(ml.id) !== -1;
        var mActive = state.activeMallet === ml.id;
        var mlPos = (ml.grid[0] * 100) + '% ' + (ml.grid[1] * 100) + '%';
        bodyHtml += '<div class="list-item"><span class="sprite-thumb thumb-mallet" style="background-position:' + mlPos + '"></span>'
          + '<div class="list-info"><div class="list-title">' + ml.name + '</div>'
          + '<div class="list-sub">' + ml.desc + '</div></div>'
          + '<button class="action-btn' + (mActive ? ' secondary' : '') + '" data-mallet="' + ml.id + '" ' + (mActive || (!mOwned && state.totalMerit < ml.cost) ? 'disabled' : '') + ' type="button">'
          + (mActive ? '使用中' : (mOwned ? '装备' : ('供奉 ' + ml.cost))) + '</button></div>';
      }
    } else if (hallTab === 'ach') {
      bodyHtml += '<div class="list-item"><div class="list-info"><div class="list-title">当前境界：' + Eng.getCurrentTitle(state) + '</div>'
        + '<div class="list-sub">已完成成就 ' + state.achClaimed.length + '/20 · 阶梯成就领奖后自动解锁下一档</div></div></div>';
      var achs = Eng.getVisibleAchievements(state);
      for (var a = 0; a < achs.length; a += 1) {
        var ac = achs[a];
        bodyHtml += '<div class="list-item"><div class="list-info"><div class="list-title">[' + ac.cat + '] ' + ac.title + '</div>'
          + '<div class="list-sub">' + ac.desc + '（' + ac.cur + '/' + ac.target + '） · +' + ac.merit + ' 功德</div></div>'
          + '<button class="action-btn' + (ac.ready ? '' : ' secondary') + '" data-ach="' + ac.id + '" ' + (ac.ready ? '' : 'disabled') + ' type="button">'
          + (ac.claimed ? '已领 ✓' : (ac.ready ? '领取' : '进行中')) + '</button></div>';
      }
      bodyHtml += '<div class="follow-banner">下期上新预告：更多国潮限定木鱼皮肤与节气签持续研发中，点右上角「··· → 关注作者」第一时间收上新通知~</div>';
    } else {
      var newSnap = (state.newLvs || []).slice();
      if (newSnap.length > 0) {
        Eng.clearCompendiumNew(state);
        renderHud();
        scheduleSave(false);
      }
      var pct = Math.round((state.unlockedLvs.length / 12) * 100);
      bodyHtml += '<div style="font-weight:700;margin-bottom:4px;color:var(--accent-gold)">12 阶好运词条图鉴（' + state.unlockedLvs.length + '/12 · ' + pct + '%）</div>'
        + '<div class="comp-progress-wrap"><div class="comp-progress-fill" style="width:' + pct + '%"></div></div>';

      var compMs = Eng.getCompendiumMilestonesStatus(state);
      for (var cm = 0; cm < compMs.length; cm += 1) {
        var cmi = compMs[cm];
        bodyHtml += '<div class="list-item"><div class="list-info"><div class="list-title">' + cmi.label + '（' + cmi.cur + '/' + cmi.need + '）</div>'
          + '<div class="list-sub">' + cmi.rewardDesc + '</div></div>'
          + '<button class="action-btn' + (cmi.ready ? '' : ' secondary') + '" data-comp-ms="' + cmi.id + '" ' + (cmi.ready ? '' : 'disabled') + ' type="button">'
          + (cmi.claimed ? '已领 ✓' : (cmi.ready ? '开宝箱' : '集齐解锁')) + '</button></div>';
      }

      bodyHtml += '<div style="display:flex;flex-wrap:wrap;margin:6px -3px 10px">';
      for (var ti2 = 0; ti2 < Cat.TILES.length; ti2 += 1) {
        var td = Cat.TILES[ti2];
        var gotLv = state.unlockedLvs.indexOf(td.lv) !== -1;
        var isNewLv = newSnap.indexOf(td.lv) !== -1;
        bodyHtml += '<div style="width:33.33%;padding:3px"><div style="border-radius:8px;padding:7px 4px;text-align:center;font-size:11px;font-weight:700;'
          + (gotLv ? ('background:' + td.bg + ';color:' + td.fg + ';border:1px solid ' + td.border) : 'background:rgba(255,255,255,0.05);color:var(--text-muted);border:1px dashed rgba(229,185,98,0.2)')
          + '">' + (gotLv ? (td.val + (isNewLv ? '<span class="new-tag">NEW</span>' : '') + '<br>' + td.name) : ('Lv' + td.lv + '<br>合成解锁')) + '</div></div>';
      }
      bodyHtml += '</div><div style="font-weight:700;margin-bottom:6px;color:var(--accent-gold)">我的运势签册（已收 ' + state.fortunes.length + ' 张）</div>';
      if (state.fortunes.length === 0) {
        bodyHtml += '<div class="list-item"><div class="list-info"><div class="list-title">尚未收集日签</div><div class="list-sub">点击底部「摇今日好运签」收藏你的第一张 3:4 烫金日签吧~</div></div></div>';
      } else {
        for (var fi = 0; fi < state.fortunes.length; fi += 1) {
          var fr = state.fortunes[fi];
          var fd = Cat.getFortuneById(fr.fid);
          var rm = Cat.RARITY_META[fr.r] || Cat.RARITY_META.COMMON;
          bodyHtml += '<div class="list-item"><div class="list-info"><div class="list-title">' + fr.d + ' · ' + fd.title + '（' + rm.name + '）</div>'
            + '<div class="list-sub">当日功德 ' + fr.merit + ' · 最高「' + Cat.getTileByLv(fr.lv).name + '」</div></div>'
            + '<button class="action-btn secondary" data-view-fortune="' + fi + '" type="button">重晒海报</button></div>';
        }
      }
      bodyHtml += '<div class="follow-banner">下期上新预告：新节气限定签与隐藏锦鲤皮肤筹备中，点右上角「··· → 关注作者」不错过更新！</div>';
    }

    el.modalBody.innerHTML = tabsHtml + bodyHtml;

    var tBtns = el.modalBody.querySelectorAll('[data-htab]');
    for (var ti = 0; ti < tBtns.length; ti += 1) {
      tBtns[ti].addEventListener('click', function (ev) {
        openHallModal(ev.currentTarget.getAttribute('data-htab'));
      });
    }

    var shBtns = el.modalBody.querySelectorAll('[data-shrine]');
    for (var si = 0; si < shBtns.length; si += 1) {
      shBtns[si].addEventListener('click', function (ev) {
        var idx = Number(ev.currentTarget.getAttribute('data-shrine'));
        var r = Eng.upgradeShrine(state, idx);
        if (r.ok) {
          Audio.playRewardDing();
          Audio.vibrate('heavy', Bridge);
          showToast('供奉成功！升至 Lv.' + r.newLv);
          renderAll();
          scheduleSave(true);
          openHallModal('shrine');
          maybeShowFollowGuide('祈福龛香火更旺啦！', '点右上角「··· → 关注作者」，去个人简介领粉丝礼包码加速点亮满堂摆件~');
        }
      });
    }

    var skBtns = el.modalBody.querySelectorAll('[data-skin]');
    for (var ki = 0; ki < skBtns.length; ki += 1) {
      skBtns[ki].addEventListener('click', function (ev) {
        var sid = ev.currentTarget.getAttribute('data-skin');
        var r = Eng.buyOrEquipSkin(state, sid);
        if (!r.ok) {
          showToast(r.reason === 'require_lv' ? '需先合出 Lv11 天选锦鲤' : '条件未满足');
          return;
        }
        Audio.playMuyu(sid, true);
        showToast(r.action === 'buy' ? '🎉 供奉解锁并换上新皮肤！' : '已切换皮肤');
        renderAll();
        scheduleSave(true);
        openHallModal('wardrobe');
      });
    }

    var mlBtns = el.modalBody.querySelectorAll('[data-mallet]');
    for (var mi = 0; mi < mlBtns.length; mi += 1) {
      mlBtns[mi].addEventListener('click', function (ev) {
        var mid = ev.currentTarget.getAttribute('data-mallet');
        var r = Eng.buyOrEquipMallet(state, mid);
        if (r.ok) {
          Audio.playRewardDing();
          showToast(r.action === 'buy' ? '🎉 已供奉并装备新木槌！' : '已切换木槌');
          renderAll();
          scheduleSave(true);
          openHallModal('wardrobe');
        }
      });
    }

    var acBtns = el.modalBody.querySelectorAll('[data-ach]');
    for (var ai = 0; ai < acBtns.length; ai += 1) {
      acBtns[ai].addEventListener('click', function (ev) {
        var aid = ev.currentTarget.getAttribute('data-ach');
        var r = Eng.claimAchievement(state, aid);
        if (r.ok) {
          Audio.playRewardDing();
          Audio.vibrate('heavy', Bridge);
          showToast('领取成就 +' + r.merit + ' 功德！当前境界：' + r.title);
          renderAll();
          scheduleSave(true);
          openHallModal('ach');
        }
      });
    }

    var compBtns = el.modalBody.querySelectorAll('[data-comp-ms]');
    for (var cbi = 0; cbi < compBtns.length; cbi += 1) {
      compBtns[cbi].addEventListener('click', function (ev) {
        var mid = ev.currentTarget.getAttribute('data-comp-ms');
        var r = Eng.claimCompendiumMilestone(state, mid);
        if (r.ok) {
          Audio.playKoiFanfare();
          Audio.vibrate('heavy', Bridge);
          showToast('图鉴宝箱已开！' + r.rewardDesc);
          renderAll();
          scheduleSave(true);
          openHallModal('album');
        }
      });
    }

    var vfBtns = el.modalBody.querySelectorAll('[data-view-fortune]');
    for (var vi = 0; vi < vfBtns.length; vi += 1) {
      vfBtns[vi].addEventListener('click', function (ev) {
        var fIdx = Number(ev.currentTarget.getAttribute('data-view-fortune'));
        var rec = state.fortunes[fIdx];
        if (!rec) return;
        showPosterModalForRecord(rec, Cat.getFortuneById(rec.fid), Cat.RARITY_META[rec.r] || Cat.RARITY_META.COMMON);
      });
    }
  }

  // 4. 4 大原生排行榜弹窗
  function openRankModal() {
    openModal('rank', '赛博福运排行榜');
    var boards = [
      { id: 1, name: '今日功德', defPeriod: 'day' },
      { id: 2, name: '今日同题', defPeriod: 'day' },
      { id: 3, name: '2048巅峰', defPeriod: 'all' },
      { id: 4, name: '连签天数', defPeriod: 'all' }
    ];
    var tabs = '<div class="sub-tabs">';
    for (var i = 0; i < boards.length; i += 1) {
      tabs += '<button class="sub-tab' + (rankBoard === boards[i].id ? ' active' : '') + '" data-rb="' + boards[i].id + '" data-rp="' + boards[i].defPeriod + '" type="button">' + boards[i].name + '</button>';
    }
    tabs += '</div><div id="rank-list-box" class="list-sub">榜单祈福统计中…</div>';
    el.modalBody.innerHTML = tabs;

    var btns = el.modalBody.querySelectorAll('[data-rb]');
    for (var j = 0; j < btns.length; j += 1) {
      btns[j].addEventListener('click', function (ev) {
        rankBoard = Number(ev.currentTarget.getAttribute('data-rb'));
        rankPeriod = ev.currentTarget.getAttribute('data-rp');
        openRankModal();
      });
    }

    rankReqSeq += 1;
    var mySeq = rankReqSeq;
    Bridge.fetchLeaderboard(rankBoard, rankPeriod, false).then(function (res) {
      if (mySeq !== rankReqSeq || currentModal !== 'rank') return;
      var box = document.getElementById('rank-list-box');
      if (!box) return;
      if (!res.ok) {
        box.innerHTML = '<div class="list-item"><div class="list-info"><div class="list-title">' + Bridge.getRankUnavailableReason() + '</div>'
          + '<div class="list-sub">本地纪录：今日功德 ' + state.todayMerit + ' · 同题最佳 ' + state.daily.bestTodayScore + ' · 巅峰 ' + state.bestClassicScore + '</div></div></div>';
        return;
      }
      var rows = '';
      if (res.list.length === 0) {
        rows = '<div class="list-item"><div class="list-info"><div class="list-title">虚位以待</div><div class="list-sub">敲几下木鱼或打一局同题赛即可抢占榜一！</div></div></div>';
      } else {
        for (var r = 0; r < Math.min(30, res.list.length); r += 1) {
          var item = res.list[r];
          rows += '<div class="list-item"><div class="list-info"><div class="list-title">#' + item.rank + ' ' + (item.nickname || '匿名有缘人') + '</div></div>'
            + '<strong style="color:var(--accent-gold)">' + item.score + (rankBoard === 4 ? ' 天' : '') + '</strong></div>';
        }
      }
      var my = res.myRank || {};
      var myTxt = my.status === 'EXACT' ? ('我的排名：第 ' + my.rank + ' 名（' + my.score + '）')
        : (my.status === 'OVER_LIMIT' ? '我的排名：500+ 名' : '尚未上榜，继续修行冲榜吧');
      box.innerHTML = '<div class="follow-banner" style="margin:0 0 8px">' + myTxt + '</div>' + rows;
    });
  }

  function showPosterModalForRecord(record, fortune, meta) {
    lastPosterDataUrl = Painter.renderFortunePoster({
      meta: meta,
      fortune: fortune,
      record: record,
      titleName: Eng.getCurrentTitle(state),
      shrineSum: Eng.getShrineSum(state),
      hasGoldFrame: (state.shrine[4] || 0) >= 1,
      hasFanBadge: state.hasFanBadge,
      dailyScore: state.daily.bestTodayScore,
      dailySealed: state.stats.dailySealedDate === record.d,
      dailyStreak: state.stats.dailyStreak || 0
    });

    openModal('fortune', '好运日签 · ' + meta.name);
    el.modalBody.innerHTML =
      '<img class="poster-preview" src="' + lastPosterDataUrl + '" alt="今日好运签海报">'
      + '<div class="poster-actions">'
      + '<button class="action-btn secondary" id="btn-poster-save" type="button">保存相册</button>'
      + '<button class="action-btn secondary" id="btn-poster-share" type="button">分享好友</button>'
      + '<button class="action-btn" id="btn-poster-note" type="button">一键发笔记</button>'
      + '</div>'
      + '<div id="reward-author-wrap" style="text-align:center;margin-top:6px"></div>'
      + '<div class="follow-banner">点右上角「··· → 关注」，在作者个人简介获取专属关注礼包码，一次领全套粉丝好礼 ↗</div>';

    document.getElementById('btn-poster-save').addEventListener('click', function () {
      Bridge.saveImageToAlbum(lastPosterDataUrl).then(function (r) {
        showToast(r.message || (r.ok ? '已保存到相册' : '保存失败'));
      });
    });

    document.getElementById('btn-poster-share').addEventListener('click', function () {
      if (state.shareDaily.count >= 10) {
        showToast('今日直接分享次数已满，可保存相册或发笔记传好运');
        return;
      }
      Bridge.shareMiniToolCard().then(function (r) {
        if (r.ok) {
          state.shareDaily.count += 1;
          scheduleSave(false);
        }
        showToast(r.message);
      });
    });

    document.getElementById('btn-poster-note').addEventListener('click', function () {
      var tpl = Cat.NOTE_TEMPLATES[Math.floor(Math.random() * Cat.NOTE_TEMPLATES.length)];
      var maxTile = Cat.getTileByLv(record.lv).name;
      var fill = function (s) {
        return s.replace(/\{rarityName\}/g, meta.name)
          .replace(/\{maxTile\}/g, maxTile)
          .replace(/\{signTitle\}/g, fortune.title)
          .replace(/\{streak\}/g, String(record.st || 1))
          .replace(/\{dailyScore\}/g, String(state.daily.bestTodayScore || 0));
      };
      Bridge.postResultNote({
        title: fill(tpl.title),
        content: fill(tpl.content),
        imageDataUrl: lastPosterDataUrl
      }).then(function (r) {
        showToast(r.message);
      });
    });

    Bridge.canUseRewardAuthor().then(function (ok) {
      var wrap = document.getElementById('reward-author-wrap');
      if (!ok || !wrap) return;
      if (meta.code === 'SUPER' || meta.code === 'KOI_SSR' || state.checkin.streakDays >= 3) {
        wrap.innerHTML = '<button class="action-btn secondary" id="btn-reward-author" type="button">请作者喝杯好运茶</button>';
        document.getElementById('btn-reward-author').addEventListener('click', function () {
          Bridge.triggerRewardAuthor().then(function (rr) {
            if (rr.ok) {
              sessionRewarded = true;
              Bridge.setCloseRetentionEnabled(false);
              showToast('感谢请喝好运茶，祝你诸事顺遂！');
            }
          });
        });
      }
    });
  }

  // 5. 摇今日好运签 & 3:4 海报出片弹窗
  function openFortuneModal() {
    Audio.unlock();
    Audio.playShakeTube();
    var res = Eng.drawDailyFortune(state, Date.now());
    lastFortuneResult = res;

    if (res.meta.code === 'KOI_SSR') {
      Audio.playKoiFanfare();
      Audio.vibrate('long', Bridge);
      if (stagePainter) stagePainter.triggerKoiRain();
    } else if (res.isFirstToday || res.upgraded) {
      Audio.playRewardDing();
      Audio.vibrate(res.meta.code === 'SUPER' ? 'heavy' : 'medium', Bridge);
    }

    if (res.firstCheckinToday) {
      Bridge.submitScore(4, Eng.clampRankScore(4, state.checkin.streakDays));
    }
    maybeSubmitMeritRank(true);
    checkRetentionTrigger();
    renderAll();
    scheduleSave(true);

    showPosterModalForRecord(res.record, res.fortune, res.meta);
    if (res.meta.code === 'SUPER' || res.meta.code === 'KOI_SSR') {
      maybeShowFollowGuide('欧气爆棚摇出' + res.meta.name + '！', '点右上角「··· → 关注作者」，去个人简介领粉丝礼包码接满全套好运~');
    }
  }

  // =========================================================
  // 手势绑定（含左侧 ≥20px 边缘防误滑保护 + 键盘调试支持）
  // =========================================================
  function bindBoardGestures() {
    var startX = 0;
    var startY = 0;
    var tracking = false;
    var fired = false;

    el.boardTouch.addEventListener('touchstart', function (e) {
      if (!e.touches || e.touches.length !== 1) return;
      var t = e.touches[0];
      if (t.clientX < 20) return; // 避开旧版容器系统左边缘返回手势
      startX = t.clientX;
      startY = t.clientY;
      tracking = true;
      fired = false;
    }, { passive: true });

    el.boardTouch.addEventListener('touchmove', function (e) {
      if (!tracking || fired || !e.touches || e.touches.length !== 1) return;
      e.preventDefault();
      var dx = e.touches[0].clientX - startX;
      var dy = e.touches[0].clientY - startY;
      var ax = Math.abs(dx);
      var ay = Math.abs(dy);
      if (Math.max(ax, ay) < 24) return;
      if (ax > ay * 1.35) {
        fired = true;
        handleSlide(dx > 0 ? 'right' : 'left');
      } else if (ay > ax * 1.35) {
        fired = true;
        handleSlide(dy > 0 ? 'down' : 'up');
      }
    }, { passive: false });

    el.boardTouch.addEventListener('touchend', function () {
      tracking = false;
    }, { passive: true });

    // PC 模拟器鼠标拖拽支持
    var mouseDown = false;
    el.boardTouch.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      startX = e.clientX;
      startY = e.clientY;
      mouseDown = true;
      fired = false;
    });
    global.addEventListener('mousemove', function (e) {
      if (!mouseDown || fired) return;
      var dx = e.clientX - startX;
      var dy = e.clientY - startY;
      var ax = Math.abs(dx);
      var ay = Math.abs(dy);
      if (Math.max(ax, ay) < 24) return;
      if (ax > ay * 1.35) {
        fired = true;
        handleSlide(dx > 0 ? 'right' : 'left');
      } else if (ay > ax * 1.35) {
        fired = true;
        handleSlide(dy > 0 ? 'down' : 'up');
      }
    });
    global.addEventListener('mouseup', function () {
      mouseDown = false;
    });

    // 格子点击（法宝选格）
    el.boardGrid.addEventListener('click', function (e) {
      var node = e.target;
      while (node && node !== el.boardGrid && !node.getAttribute('data-idx')) {
        node = node.parentNode;
      }
      if (node && node.getAttribute && node.getAttribute('data-idx') !== null) {
        handleCellClick(Number(node.getAttribute('data-idx')));
      }
    });

    // 键盘方向键 / WASD（方便 PC 模拟器体验）
    document.addEventListener('keydown', function (e) {
      if (currentModal) return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') handleSlide('left');
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') handleSlide('right');
      else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') handleSlide('up');
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') handleSlide('down');
      else if (e.key === ' ') handleTapMuyu(false);
    });
  }

  function bindEvents() {
    el.muyuCanvas.addEventListener('pointerdown', function () {
      handleTapMuyu(false);
    });

    el.btnFocus.addEventListener('click', function () {
      zenFocus = !zenFocus;
      document.body.classList.toggle('zen-focus', zenFocus);
      if (el.txtFocus) el.txtFocus.textContent = zenFocus ? '恢复棋盘' : '专注';
      if (stagePainter) {
        stagePainter.setVisualState({ focusMode: zenFocus });
        global.setTimeout(function () { stagePainter.resize(); }, 50);
      }
    });

    el.btnAutoZen.addEventListener('click', cycleAutoZen);

    el.btnMute.addEventListener('click', function () {
      state.settings.sfx = !state.settings.sfx;
      Audio.setMuted(!state.settings.sfx);
      renderHud();
      scheduleSave(false);
    });

    el.btnCheckin.addEventListener('click', openCheckinModal);
    el.btnRank.addEventListener('click', openRankModal);
    el.btnGift.addEventListener('click', openGiftModal);
    el.btnHall.addEventListener('click', function () { openHallModal(hallTab); });
    el.btnDrawFortune.addEventListener('click', openFortuneModal);
    el.btnModalClose.addEventListener('click', closeModal);
    el.modalBackdrop.addEventListener('click', function (e) {
      if (e.target === el.modalBackdrop) closeModal();
    });
    if (el.btnFollowOk) {
      el.btnFollowOk.addEventListener('click', function () { hideFollowGuide(false); });
    }
    if (el.btnFollowMute) {
      el.btnFollowMute.addEventListener('click', function () { hideFollowGuide(true); });
    }

    // 三模式切换
    var modeBtns = document.querySelectorAll('.mode-tab');
    for (var i = 0; i < modeBtns.length; i += 1) {
      modeBtns[i].addEventListener('click', function (ev) {
        var next = ev.currentTarget.getAttribute('data-mode');
        if (next === activeMode) return;
        activeMode = next;
        propMode = null;
        swapFirstIdx = -1;
        el.propDrawer.classList.remove('visible');
        for (var j = 0; j < modeBtns.length; j += 1) {
          modeBtns[j].classList.toggle('active', modeBtns[j].getAttribute('data-mode') === activeMode);
        }
        renderAll();
      });
    }

    // 赐福 / 锦囊+5步 / 开启极速赛
    el.btnBless.addEventListener('click', function () {
      Audio.unlock();
      if (activeMode === 'classic') {
        var r = Eng.blessSummon(state, Date.now());
        if (!r.ok) {
          showToast(r.reason === 'no_merit' ? ('功德不足（需 ' + r.cost + ' 功德）') : (r.reason === 'full' ? '棋盘已满，先合成或用法宝吧' : '本局赐福已达 15 次上限'));
          return;
        }
        Audio.playRewardDing();
        showToast('✨ 赐福空降「' + Cat.getTileByLv(r.lv).name + '」' + (r.freeByBrush ? '（文昌笔架免消耗！）' : ''));
        renderAll();
        scheduleSave(false);
      } else if (activeMode === 'daily') {
        var d = Eng.useDailyKit(state, 'steps5', -1, -1, Date.now());
        if (d.ok) {
          Audio.playRewardDing();
          showToast('➕ 锦囊生效！步数 +5');
          renderAll();
          scheduleSave(false);
        }
      } else if (activeMode === 'rush' && !state.rush.active) {
        var sr = Eng.startRush(state, Date.now());
        if (!sr.ok) {
          showToast(sr.reason === 'no_merit' ? '功德不足（需 50 功德门票）' : '今日极速赛已达 5 次上限');
          return;
        }
        Audio.playRewardDing();
        startRushLoop();
        renderAll();
      }
    });

    el.btnPropsToggle.addEventListener('click', function () {
      if (activeMode === 'rush') {
        if (state.rush.active) {
          stopRushLoop();
          var fr = Eng.finishRush(state);
          Audio.playRewardDing();
          showToast('🏁 提前结算！得分 ' + fr.score + '，领 +' + fr.rewardMerit + ' 功德');
          renderAll();
          scheduleSave(true);
        }
        return;
      }
      el.propDrawer.classList.toggle('visible');
      if (!el.propDrawer.classList.contains('visible')) {
        propMode = null;
        swapFirstIdx = -1;
        renderBoard();
      }
    });

    el.btnPropCleanse.addEventListener('click', function () {
      var target = activeMode === 'daily' ? 'daily_cleanse' : 'cleanse';
      propMode = propMode === target ? null : target;
      swapFirstIdx = -1;
      if (propMode) showToast('请点击棋盘上要清除的词条格');
      renderAll();
    });

    el.btnPropSwap.addEventListener('click', function () {
      var target = activeMode === 'daily' ? 'daily_swap' : 'swap';
      propMode = propMode === target ? null : target;
      swapFirstIdx = -1;
      if (propMode) showToast('请依次点击相邻的两枚词条互换');
      renderAll();
    });

    el.btnPropUpgrade.addEventListener('click', function () {
      if (activeMode !== 'classic') return;
      propMode = propMode === 'upgrade' ? null : 'upgrade';
      swapFirstIdx = -1;
      if (propMode) showToast('请点击 Lv1~Lv5 词条直接升 1 阶');
      renderAll();
    });

    el.btnUndo.addEventListener('click', function () {
      if (activeMode === 'classic') {
        var u = Eng.undoClassic(state);
        if (u.ok) {
          Audio.playSlide();
          showToast('↩ 已精确撤回上一步');
          renderAll();
          scheduleSave(false);
        }
      } else if (activeMode === 'daily') {
        Eng.restartDaily(state, Date.now());
        showToast('↻ 已重置今日同题开局，冲更高分！');
        renderAll();
        scheduleSave(true);
      }
    });

    el.btnOverlayPrimary.addEventListener('click', function () {
      if (activeMode === 'classic') {
        Eng.restartClassic(state, Date.now());
        showToast('开启新盘！今日最高阶已保留');
        renderAll();
        scheduleSave(true);
      } else if (activeMode === 'daily') {
        Eng.restartDaily(state, Date.now());
        renderAll();
        scheduleSave(true);
      } else {
        el.btnBless.click();
      }
    });

    el.btnOverlaySecondary.addEventListener('click', function () {
      el.boardOverlay.classList.remove('visible');
    });

    bindBoardGestures();

    // 切后台强冻结生命周期
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopAutoZen();
        Audio.suspend();
        if (stagePainter) stagePainter.stop();
        Bridge.setKeepScreenOn(false);
        scheduleSave(true);
      } else {
        Eng.syncDayRollover(state, Date.now());
        renderAll();
      }
    });

    global.addEventListener('resize', function () {
      syncViewportHeight();
      if (stagePainter) stagePainter.resize();
    });
  }

  async function boot() {
    syncViewportHeight();
    Bridge.applyCapsuleSafeTop();
    if (global.RednoteIcons) global.RednoteIcons.hydrate(document);

    var saved = await Bridge.loadProfile();
    if (saved) {
      state = Eng.deserializeState(saved, Date.now());
    }
    Audio.setMuted(!state.settings.sfx);
    Audio.setHaptic(state.settings.haptic);

    stagePainter = Painter.createStagePainter(el.muyuCanvas);
    Painter.preloadAigcSheets(function () {
      if (stagePainter) stagePainter.drawOnce();
    });

    // 探测 AIGC 祈福台背景图
    var bgProbe = new global.Image();
    bgProbe.onload = function () {
      if (bgProbe.naturalWidth > 0) document.body.classList.add('has-bg-altar');
    };
    bgProbe.src = './assets/img/bg-altar.jpg';

    bindEvents();
    renderAll();
    stagePainter.resize();

    // 评论区接好运快照回流检测（按自然日严格去重，防止重复领功德）
    var snap = await Bridge.getLaunchSnapshot();
    var blessRes = Eng.claimCommentSnapshotBlessing(state, snap, Date.now());
    if (blessRes.ok) {
      showToast('收到来自「' + blessRes.title + '」的今日好运，获赠 +' + blessRes.merit + ' 结缘功德！');
      renderHud();
      scheduleSave(true);
    }

    // 排行榜不可用时自动隐藏入口（本地 localhost 调试保留以便查看本地纪录）
    Bridge.onRankAvailabilityChange(function (ok) {
      if (!ok && el.btnRank) el.btnRank.style.display = 'none';
    });
    var canRank = await Bridge.canUseLeaderboard();
    var isLocalPreview = global.location && (global.location.hostname === '127.0.0.1' || global.location.hostname === 'localhost');
    if (!canRank && !isLocalPreview && el.btnRank) {
      el.btnRank.style.display = 'none';
    }
  }

  boot();
}(window));
