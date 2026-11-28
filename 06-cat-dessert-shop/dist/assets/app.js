(function (global) {
  'use strict';

  var Catalog = global.CatBakeryCatalog;
  var Engine = global.CatBakeryEngine;
  var Painter = global.CatBakeryPainter;
  var AudioFX = global.CatBakeryAudio;

  var Bridge = global.RednoteBridge.create({
    storageKey: 'cbm_save_v1',
    defaultNoteTitle: '我的猫猫甜品屋营业啦'
  });

  var state = Engine.createInitialState(Date.now());
  var visitSnapshot = null;
  var saveChain = Promise.resolve();
  var rafId = null;
  var tickTimer = null;
  var barkTimer = null;
  var toastTimer = null;
  var lastActionAt = Date.now();
  var lastShopDrawAt = 0;
  var boardMetrics = null;
  var catHitTargets = [];
  var canRank = false;
  var canComment = false;
  var photoModeOpen = false;
  var photoDragTarget = null;
  var boardDirty = true;
  var tutStepIndex = -1;
  var tutHighlightEl = null;

  var TUTORIAL_STEPS = [
    {
      title: '欢迎来到猫猫甜品屋！',
      desc: '玩法很简单：把棋盘上两个一样的甜品拖到一起，就能合成更美味的甜品！在蛛网旁边合成，还能直接扫开蛛网收获里面的甜品哦~',
      targetId: 'board-wrap',
      pos: 'top'
    },
    {
      title: '点烤箱和咖啡机拿食材',
      desc: '轻点复古烤箱或奶油咖啡机就能弹出新食材。连续合成还能攒满顶部进度条，开启 15 秒“猫猫踩奶时间”，期间点机器完全不耗体力！',
      targetId: 'board-wrap',
      pos: 'top'
    },
    {
      title: '交付订单赚星星和体力',
      desc: '做好顾客点的甜品后，点绿色的「交付」就能获得星星和体力！不知道怎么合？点一下订单，底部会直接告诉你合成步骤并标出对应机器~',
      targetId: 'order-bar',
      pos: 'bottom'
    },
    {
      title: '翻新小店，收留 6 只猫猫',
      desc: '攒够 25 颗星星后点底部「装修」，旧店会一步步变成梦幻法式猫咖，还会迎来新的流浪猫店员！点橱窗里的猫猫摸摸也能补充体力哦~',
      targetId: 'shop-stage',
      pos: 'bottom'
    },
    {
      title: '定时领体力 & 一键晒小店',
      desc: '体力不够记得点「补给」领每日三餐免费体力，点「成就」升级店长头衔；点橱窗右上角「晒小店」可以自由摆拍猫猫和甜品，直接保存、分享好友或发小红书笔记！',
      targetId: 'streak-bar',
      pos: 'bottom'
    }
  ];

  var ui = {
    selectedIdx: -1,
    highlightGenId: null,
    hintPair: null,
    cellAnims: {},
    particles: [],
    drag: null
  };

  function markBoardDirty() {
    boardDirty = true;
  }

  function $(id) {
    return document.getElementById(id);
  }

  function showToast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = String(msg || '');
    el.classList.add('show');
    if (toastTimer) global.clearTimeout(toastTimer);
    toastTimer = global.setTimeout(function () {
      el.classList.remove('show');
    }, 2200);
  }

  function showShopBark(msg) {
    var el = $('shop-bark');
    if (!el) return;
    el.textContent = String(msg || '');
    el.classList.add('show');
    if (barkTimer) global.clearTimeout(barkTimer);
    barkTimer = global.setTimeout(function () {
      el.classList.remove('show');
    }, 2800);
  }

  function persistState() {
    var payload = Engine.serializeState(state);
    saveChain = saveChain.then(function () {
      return Bridge.saveProfile(payload);
    }).catch(function () {
      return false;
    });
    return saveChain;
  }

  function spawnParticles(idx, color, count) {
    if (!boardMetrics) return;
    var rc = Engine.rcOf(idx);
    var cx = boardMetrics.offsetX + (rc.c + 0.5) * boardMetrics.cellSize;
    var cy = boardMetrics.offsetY + (rc.r + 0.5) * boardMetrics.cellSize;
    var n = Math.min(count || 8, 12);
    var now = Date.now();
    for (var i = 0; i < n; i += 1) {
      if (ui.particles.length >= 36) ui.particles.shift();
      var ang = (Math.PI * 2 * i) / n + Math.random() * 0.4;
      var spd = 28 + Math.random() * 34;
      ui.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 14,
        r: 4 + Math.random() * 3,
        color: color || '#FFD55C',
        born: now,
        life: 480
      });
    }
  }

  function triggerCellPop(idx, dur) {
    ui.cellAnims[idx] = { until: Date.now() + (dur || 260), dur: dur || 260 };
  }

  function updateAppHeight() {
    var vw = global.innerWidth || 390;
    var vh = (global.visualViewport && global.visualViewport.height) || global.innerHeight || 667;
    // 桌面宽屏预览时按真实手机 9:19.5 比例约束最大高度，真机小屏则 100% 铺满
    var targetH = vw >= 500 ? Math.min(Math.round(vh - 24), 844) : Math.round(vh);
    document.documentElement.style.setProperty('--app-height', targetH + 'px');
    var shell = $('app-shell');
    var boardWrap = $('board-wrap');
    if (shell && boardWrap) {
      var shellW = shell.clientWidth || Math.min(vw, 430);
      var innerW = Math.max(200, shellW - 40); // 左右各留 20px 安全边距
      var idealCell = Math.floor((innerW - 12) / Catalog.BOARD_COLS);
      // 预留顶栏(48) + 橱窗最小高度(132) + 连单条(28) + 订单栏(68) + 底栏(60) + 安全区(48) = ~384px
      var maxBoardH = Math.max(220, targetH - 384);
      var maxCellByH = Math.floor((maxBoardH - 12) / Catalog.BOARD_ROWS);
      var finalCell = Math.max(30, Math.min(idealCell, maxCellByH));
      var exactBoardH = finalCell * Catalog.BOARD_ROWS + 20;
      boardWrap.style.height = exactBoardH + 'px';
    }
    markBoardDirty();
  }

  function renderHud() {
    var now = Date.now();
    var feverOn = Engine.isFeverActive(state, now);
    var enEl = $('hud-energy');
    var enVal = $('hud-energy-val');
    if (enEl && enVal) {
      if (feverOn) {
        var sec = Math.max(1, Math.ceil((state.feverUntil - now) / 1000));
        enVal.textContent = '踩奶 ' + sec + 's';
        enEl.classList.add('fever-active');
      } else {
        enVal.textContent = state.en + '/' + Engine.MAX_ENERGY;
        enEl.classList.remove('fever-active');
      }
    }
    var starVal = $('hud-star-val');
    if (starVal) starVal.textContent = String(state.star);
    var coinVal = $('hud-coin-val');
    if (coinVal) coinVal.textContent = String(state.coin || 0);
    var catVal = $('hud-cats-val');
    if (catVal) catVal.textContent = state.cats.unlocked.length + '/6';

    var fill = $('fever-fill');
    if (fill) {
      var pct = feverOn ? Math.max(0, Math.min(100, ((state.feverUntil - now) / Engine.FEVER_DURATION_MS) * 100)) : (state.feverMeter || 0);
      fill.style.width = Math.round(pct) + '%';
    }

    var teaBtn = $('btn-cat-tea');
    if (teaBtn) {
      if (Engine.canClaimCatTea(state, now)) teaBtn.classList.add('show');
      else teaBtn.classList.remove('show');
    }

    var canRenovate = false;
    for (var i = 0; i < Catalog.AREAS.length; i += 1) {
      var lv = state.areas[i] || 0;
      if (lv < 2) {
        var cost = lv === 0 ? Catalog.AREAS[i].lv1.cost : Catalog.AREAS[i].lv2.cost;
        if (state.star >= cost) { canRenovate = true; break; }
      }
    }
    var dRen = $('dot-renovate');
    if (dRen) dRen.classList.toggle('show', canRenovate);

    var frSub = $('nav-fridge-sub');
    if (frSub) frSub.textContent = state.fridge.length + '/' + Engine.getFridgeCapacity(state);
    var renSub = $('nav-renovate-sub');
    if (renSub) renSub.textContent = Engine.getTotalAreaProgress(state) + '/10';
    var catSub = $('nav-cats-sub');
    if (catSub) catSub.textContent = state.cats.unlocked.length + '/6';
    var dexSub = $('nav-dex-sub');
    if (dexSub) dexSub.textContent = state.dex.length + '/20';

    var rankNav = $('nav-rank');
    if (rankNav) rankNav.style.display = canRank ? 'flex' : 'none';

    var streakVal = $('streak-val');
    if (streakVal) streakVal.textContent = '连单礼盒 ' + (state.orderStreak || 0) + '/5';

    var dots = Engine.getRedDotSummary(state, now);
    var dSup = $('dot-supply');
    if (dSup) dSup.classList.toggle('show', dots.supply > 0);
    var dAch = $('dot-ach');
    if (dAch) dAch.classList.toggle('show', dots.ach > 0);
    var dDex = $('dot-dex');
    if (dDex) dDex.classList.toggle('show', dots.dex > 0);

    renderVipBanner(now);
  }

  function renderVipBanner(nowMs) {
    var el = $('vip-banner');
    if (!el) return;
    var vip = state.vipOrder;
    if (!vip || nowMs >= vip.expiresAt) {
      el.classList.remove('show');
      el.textContent = '';
      return;
    }
    el.classList.add('show');
    el.textContent = '';
    var def = Catalog.ITEMS[vip.req];
    var sec = Math.max(1, Math.ceil((vip.expiresAt - nowMs) / 1000));
    var ready = !!Engine.findBoardIndicesForReq(state.board, [vip.req]);

    var left = document.createElement('span');
    left.textContent = '🐻 ' + vip.customer + ' 要「' + (def ? def.name : vip.req) + '」★' + vip.star + ' (' + sec + 's)';
    el.appendChild(left);

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mini-btn' + (ready ? ' primary' : '');
    btn.style.padding = '3px 9px';
    btn.style.fontSize = '11px';
    btn.textContent = ready ? '双倍交付' : '看路线';
    btn.addEventListener('click', function () {
      AudioFX.unlock();
      if (!ready) {
        showChainGuideForItem(vip.req);
        return;
      }
      var r = Engine.deliverVipOrder(state, Date.now());
      if (r.ok) {
        AudioFX.playUnlock();
        showShopBark('🐻 VIP 盛赞！双倍获得 ★' + r.star + ' 和 +' + r.coin + ' 币！');
        Bridge.submitScore(1, state.starSum);
        persistState();
        refreshAllUI();
      }
    });
    el.appendChild(btn);
  }

  function renderOrderBar() {
    var bar = $('order-bar');
    if (!bar) return;
    bar.textContent = '';

    for (var i = 0; i < state.orders.length; i += 1) {
      (function (order) {
        var matched = Engine.findBoardIndicesForReq(state.board, order.req);
        var card = document.createElement('div');
        card.className = 'order-card' + (matched ? ' ready' : '');

        var head = document.createElement('div');
        head.className = 'order-head';
        var headName = document.createElement('span');
        headName.textContent = order.customer;
        head.appendChild(headName);
        if (order.slot === 2) {
          var rfBtn = document.createElement('button');
          rfBtn.type = 'button';
          rfBtn.className = 'order-refresh-btn';
          rfBtn.textContent = '↻';
          rfBtn.setAttribute('aria-label', '免费换单');
          rfBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            AudioFX.unlock();
            var rf = Engine.refreshSlot3Order(state, Date.now());
            if (rf.ok) {
              AudioFX.playSpawn();
              showToast('已免费换了一张新招牌单~');
              persistState();
              refreshAllUI();
            } else {
              AudioFX.playSoftError();
              showToast('换单冷却中（' + (rf.waitSec || 10) + '秒后可换）');
            }
          });
          head.appendChild(rfBtn);
        }
        card.appendChild(head);

        var reqs = document.createElement('div');
        reqs.className = 'order-reqs';
        for (var j = 0; j < order.req.length; j += 1) {
          var id = order.req[j];
          var def = Catalog.ITEMS[id];
          var tag = document.createElement('span');
          var hasOne = !!Engine.findBoardIndicesForReq(state.board, [id]);
          tag.className = 'order-req-tag' + (hasOne ? ' met' : '');
          var thumbUrl = Painter.getItemThumbUrl(id);
          if (thumbUrl) {
            var img = document.createElement('img');
            img.src = thumbUrl;
            img.alt = def ? def.name : id;
            img.className = 'order-req-thumb';
            tag.appendChild(img);
          }
          var lbl = document.createElement('span');
          var shortMap = { C3: '草莓雪媚娘', C4: '草莓塔', C5: '马卡龙', C6: '草莓巴菲', B5: '抹茶拿铁', B6: '下午茶', A4: '苹果派', A6: '焦糖千层', A7: '猫耳蛋糕' };
          var displayName = def ? (shortMap[id] || def.name) : id;
          var shortName = order.req.length > 1 ? displayName.slice(0, 3) : displayName;
          lbl.textContent = shortName;
          tag.appendChild(lbl);
          reqs.appendChild(tag);
        }
        card.appendChild(reqs);

        var rew = document.createElement('div');
        rew.className = 'order-reward';
        var rewLeft = document.createElement('span');
        rewLeft.style.display = 'inline-flex';
        rewLeft.style.alignItems = 'center';
        var sIco = document.createElement('span');
        sIco.className = 'ui-ico sm ico-star';
        var sNum = document.createElement('span');
        sNum.textContent = String(order.star);
        sNum.style.marginRight = matched ? '2px' : '4px';
        rewLeft.appendChild(sIco);
        rewLeft.appendChild(sNum);
        if (!matched) {
          var eIco = document.createElement('span');
          eIco.className = 'ui-ico sm ico-energy';
          var eNum = document.createElement('span');
          eNum.textContent = '+' + order.en;
          rewLeft.appendChild(eIco);
          rewLeft.appendChild(eNum);
        }
        rew.appendChild(rewLeft);
        if (matched) {
          var badge = document.createElement('span');
          badge.className = 'deliver-badge';
          badge.textContent = '交付';
          rew.appendChild(badge);
        }
        card.appendChild(rew);

        card.addEventListener('click', function () {
          AudioFX.unlock();
          if (Engine.findBoardIndicesForReq(state.board, order.req)) {
            var res = Engine.deliverOrder(state, order.id, Date.now());
            if (res.ok) {
              AudioFX.playOrderComplete();
              showShopBark('获得 ★' + res.star + ' 和 +' + res.energy + ' 体力！');
              if (res.streakChest) {
                AudioFX.playUnlock();
                showToast('🎁 连续完成 5 单！送你鲜奶壶、银星罐和金币！');
              } else if (res.droppedMilkIdx !== -1) {
                triggerCellPop(res.droppedMilkIdx);
                showToast('完成 3 笔订单！送你 1 瓶小猫奶瓶');
              }
              if (res.spawnedVip) {
                showToast('🐻 神秘探店博主来啦！2 分钟内完成给双倍星星！');
              }
              Bridge.submitScore(1, state.starSum);
              persistState();
              refreshAllUI();
            }
          } else {
            showChainGuideForItem(order.req[0]);
          }
        });
        bar.appendChild(card);
      }(state.orders[i]));
    }

    // 右侧：今日限定同题品鉴单入口（纯安全 DOM）
    var dailyCard = document.createElement('div');
    dailyCard.className = 'order-card daily-card';
    var doneCnt = (state.daily.delivered[0] ? 1 : 0) + (state.daily.delivered[1] ? 1 : 0) + (state.daily.delivered[2] ? 1 : 0);
    var dTop = document.createElement('div');
    dTop.style.fontSize = '11px';
    dTop.style.fontWeight = '800';
    dTop.style.color = '#C46C1E';
    dTop.style.display = 'flex';
    dTop.style.alignItems = 'center';
    dTop.style.justifyContent = 'center';
    var dIco = document.createElement('span');
    dIco.className = 'ui-ico ico-calendar';
    dTop.appendChild(dIco);
    var dTxt = document.createElement('span');
    dTxt.textContent = '今日品鉴';
    dTop.appendChild(dTxt);
    var dSub = document.createElement('div');
    dSub.style.fontSize = '10px';
    dSub.style.color = '#9C7A65';
    dSub.style.marginTop = '3px';
    dSub.textContent = state.daily.done ? '已获印章★' : (doneCnt + '/3 挑战');
    dailyCard.appendChild(dTop);
    dailyCard.appendChild(dSub);
    dailyCard.addEventListener('click', function () {
      AudioFX.unlock();
      openDailyModal();
    });
    bar.appendChild(dailyCard);
  }

  function showChainGuideForItem(itemId) {
    var def = Catalog.ITEMS[itemId];
    if (!def) return;
    var chainList = Catalog.getChainList(itemId);
    var names = chainList.slice(0, Math.min(chainList.length, def.level + 1)).map(function (id) {
      var n = Catalog.ITEMS[id].name;
      return id === itemId ? ('[' + n + ']') : n;
    });
    var meta = Catalog.CHAIN_META[def.chain];
    ui.highlightGenId = meta ? meta.genId : null;
    markBoardDirty();
    var strip = $('item-strip');
    var nav = $('nav-row');
    if (strip && nav) {
      nav.classList.add('hide');
      strip.classList.add('show');
      $('strip-title').textContent = def.name + ' · 由「' + (meta ? meta.genName : '母体') + '」合成';
      $('strip-hint').textContent = names.join(' → ');
      var actions = $('strip-actions');
      actions.textContent = '';
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'mini-btn';
      closeBtn.textContent = '知道了';
      closeBtn.addEventListener('click', function () {
        ui.highlightGenId = null;
        ui.selectedIdx = -1;
        renderBottomBar();
      });
      actions.appendChild(closeBtn);
    }
    showToast('已高亮对应机器，点它出原料合成吧~');
  }

  function renderBottomBar() {
    markBoardDirty();
    var nav = $('nav-row');
    var strip = $('item-strip');
    if (!nav || !strip) return;

    // 如果有 3 秒撤销可用且未选中其他格，显示撤销条
    if (ui.selectedIdx === -1 && state.lastUndo && Date.now() < state.lastUndo.expiresAt) {
      nav.classList.add('hide');
      strip.classList.add('show');
      var uDef = Catalog.ITEMS[state.lastUndo.id];
      $('strip-title').textContent = '已出售「' + (uDef ? uDef.name : '') + '」';
      $('strip-hint').textContent = '3 秒内可免费撤回';
      var act0 = $('strip-actions');
      act0.textContent = '';
      var undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'mini-btn primary';
      undoBtn.textContent = '撤销出售';
      undoBtn.addEventListener('click', function () {
        var r = Engine.undoSell(state, Date.now());
        if (r.ok) {
          triggerCellPop(r.idx);
          persistState();
          refreshAllUI();
        }
      });
      act0.appendChild(undoBtn);
      return;
    }

    if (ui.selectedIdx === -1 || !state.board[ui.selectedIdx]) {
      nav.classList.remove('hide');
      strip.classList.remove('show');
      ui.highlightGenId = null;
      return;
    }

    var cell = state.board[ui.selectedIdx];
    var def = Catalog.ITEMS[cell.id];
    nav.classList.add('hide');
    strip.classList.add('show');

    var actions = $('strip-actions');
    actions.textContent = '';

    function appendCloseStripBtn() {
      var xBtn = document.createElement('button');
      xBtn.type = 'button';
      xBtn.className = 'mini-btn';
      xBtn.textContent = '×';
      xBtn.setAttribute('aria-label', '返回底栏');
      xBtn.addEventListener('click', function () {
        ui.selectedIdx = -1;
        ui.highlightGenId = null;
        renderBottomBar();
      });
      actions.appendChild(xBtn);
    }

    if (cell.bubbleUntil && cell.bubbleUntil > Date.now()) {
      var bSec = Math.max(1, Math.ceil((cell.bubbleUntil - Date.now()) / 1000));
      $('strip-title').textContent = '🫧 幸运泡泡：' + def.name + '（' + bSec + 's）';
      $('strip-hint').textContent = '花金币戳破直接多拿一份，时间到了会变成铜星糖';
      var popBtn = document.createElement('button');
      popBtn.type = 'button';
      popBtn.className = 'mini-btn primary';
      popBtn.textContent = '🪙' + (cell.bubbleCoin || 10) + ' 戳破';
      popBtn.addEventListener('click', function () {
        var r = Engine.popBubbleWithCoin(state, ui.selectedIdx, Date.now());
        if (r.ok) {
          AudioFX.playUnlock();
          triggerCellPop(ui.selectedIdx, 300);
          spawnParticles(ui.selectedIdx, '#F07C8C', 10);
          showToast('🫧 戳破泡泡！获得「' + def.name + '」');
          persistState();
          refreshAllUI();
        } else {
          AudioFX.playSoftError();
          showToast('金币不足（需 ' + (r.cost || 10) + ' 币），可等它自动变铜星糖');
        }
      });
      actions.appendChild(popBtn);
      appendCloseStripBtn();
      return;
    }

    if (cell.lock > 0) {
      $('strip-title').textContent = (cell.lock === 2 ? '🔒 锁链礼盒：' : '🕸 薄尘蛛网：') + def.name;
      $('strip-hint').textContent = cell.lock === 2 ? '在旁边合成 2 次或翻新区域即可打开' : '在旁边合成 1 次即可扫开蛛网拿走甜品';
      appendCloseStripBtn();
      return;
    }

    if (def.isGenerator) {
      var gState = state.gen[def.id];
      var gCfg = Catalog.GENERATORS[def.id].levels[Math.max(0, Math.min(2, gState.lv - 1))];
      $('strip-title').textContent = def.name + ' Lv.' + gState.lv + '（剩余 ' + gState.chg + '/' + gCfg.cap + ' 次）';
      $('strip-hint').textContent = '轻点弹出新食材（每次 1 体力，踩奶时间免费）';
      var tapBtn = document.createElement('button');
      tapBtn.type = 'button';
      tapBtn.className = 'mini-btn primary';
      tapBtn.textContent = '出料';
      tapBtn.addEventListener('click', function () { handleGeneratorTap(ui.selectedIdx); });
      actions.appendChild(tapBtn);
      appendCloseStripBtn();
      return;
    }

    if (def.isConsumable) {
      $('strip-title').textContent = def.name + '（Lv.' + def.level + '/3）';
      $('strip-hint').textContent = def.consumeType === 'energy' ? ('使用回复 +' + def.value + '⚡，合到 3 级更划算') : ('使用获得 +' + def.value + '★');
      var useBtn = document.createElement('button');
      useBtn.type = 'button';
      useBtn.className = 'mini-btn primary';
      useBtn.textContent = '使用';
      useBtn.addEventListener('click', function () {
        var r = Engine.consumeItem(state, ui.selectedIdx, Date.now());
        if (r.ok) {
          AudioFX.playOrderComplete();
          showToast(r.type === 'energy' ? ('已回复 +' + r.gained + '⚡') : ('已获得 +' + r.gained + '★'));
          ui.selectedIdx = -1;
          persistState();
          refreshAllUI();
        }
      });
      actions.appendChild(useBtn);
      appendCloseStripBtn();
      return;
    }

    var meta = Catalog.CHAIN_META[def.chain];
    var nextName = def.next ? Catalog.ITEMS[def.next].name : '已满级';
    $('strip-title').textContent = def.name + ' · ' + (meta ? meta.badge : '') + ' Lv.' + def.level + '/' + def.maxLevel;
    $('strip-hint').textContent = def.next ? ('两个拖一起 → 「' + nextName + '」') : '顶级招牌甜品！可交付或拍照摆盘';

    var frBtn = document.createElement('button');
    frBtn.type = 'button';
    frBtn.className = 'mini-btn';
    frBtn.textContent = '存冰箱';
    frBtn.addEventListener('click', function () {
      var r = Engine.storeInFridge(state, ui.selectedIdx);
      if (r.ok) {
        AudioFX.playSpawn();
        ui.selectedIdx = -1;
        persistState();
        refreshAllUI();
      } else {
        AudioFX.playSoftError();
        showToast(r.message || '冰箱已满');
      }
    });
    actions.appendChild(frBtn);

    var sellBtn = document.createElement('button');
    sellBtn.type = 'button';
    sellBtn.className = 'mini-btn danger';
    sellBtn.textContent = '+' + def.sellCoin + '币';
    sellBtn.addEventListener('click', function () {
      if (def.level >= 4) {
        openConfirmSellModal(ui.selectedIdx, def);
      } else {
        performSell(ui.selectedIdx);
      }
    });
    actions.appendChild(sellBtn);
    appendCloseStripBtn();
  }

  function performSell(idx) {
    var r = Engine.sellItem(state, idx, Date.now());
    if (r.ok) {
      AudioFX.playSoftError();
      ui.selectedIdx = -1;
      showToast('已出售 +' + r.coin + ' 币' + (r.bonusEnergy ? '，每卖 4 件返还 +1 体力' : ''));
      persistState();
      refreshAllUI();
    }
  }

  function handleGeneratorTap(idx) {
    AudioFX.unlock();
    lastActionAt = Date.now();
    ui.hintPair = null;
    var res = Engine.tapGenerator(state, idx, Date.now());
    if (!res.ok) {
      AudioFX.playSoftError();
      showToast(res.message || '暂时无法出料');
      return;
    }
    AudioFX.playSpawn();
    triggerCellPop(idx, 180);
    triggerCellPop(res.toIdx, 280);
    spawnParticles(res.toIdx, res.feverFree ? '#FFD55C' : '#F3C77C', 6);
    if (res.newDex) {
      showToast('✨ 解锁新甜品：' + Catalog.ITEMS[res.itemId].name);
    }
    persistState();
    refreshAllUI();
  }

  // =========================================================
  // 棋盘拖拽与点击交互（Pointer + Touch 兼容）
  // =========================================================
  function getCellFromPoint(clientX, clientY) {
    var canvas = $('board-canvas');
    if (!canvas || !boardMetrics) return -1;
    var rect = canvas.getBoundingClientRect();
    var x = clientX - rect.left;
    var y = clientY - rect.top;
    var c = Math.floor((x - boardMetrics.offsetX) / boardMetrics.cellSize);
    var r = Math.floor((y - boardMetrics.offsetY) / boardMetrics.cellSize);
    if (c < 0 || c >= Catalog.BOARD_COLS || r < 0 || r >= Catalog.BOARD_ROWS) return -1;
    return Engine.idxOf(r, c);
  }

  function bindBoardEvents() {
    var canvas = $('board-canvas');
    if (!canvas) return;

    function onStart(clientX, clientY) {
      AudioFX.unlock();
      lastActionAt = Date.now();
      ui.hintPair = null;
      var idx = getCellFromPoint(clientX, clientY);
      if (idx === -1) {
        ui.selectedIdx = -1;
        renderBottomBar();
        return;
      }
      var cell = state.board[idx];
      if (!cell) {
        ui.selectedIdx = -1;
        renderBottomBar();
        return;
      }
      var rect = canvas.getBoundingClientRect();
      ui.drag = {
        fromIdx: idx,
        startX: clientX - rect.left,
        startY: clientY - rect.top,
        x: clientX - rect.left,
        y: clientY - rect.top,
        active: false,
        canDrag: cell.lock === 0
      };
    }

    function onMove(clientX, clientY) {
      if (!ui.drag || !ui.drag.canDrag) return;
      var rect = canvas.getBoundingClientRect();
      var x = clientX - rect.left;
      var y = clientY - rect.top;
      if (!ui.drag.active && Math.hypot(x - ui.drag.startX, y - ui.drag.startY) > 8) {
        ui.drag.active = true;
      }
      if (ui.drag.active) {
        ui.drag.x = x;
        ui.drag.y = y;
      }
    }

    function onEnd(clientX, clientY) {
      if (!ui.drag) return;
      var d = ui.drag;
      ui.drag = null;

      if (!d.active) {
        // 单击行为
        var cell = state.board[d.fromIdx];
        if (!cell) return;
        var def = Catalog.ITEMS[cell.id];
        if (cell.lock === 0 && def && def.isGenerator) {
          // 点击母体直接出料，不劫持底栏导航
          ui.selectedIdx = -1;
          handleGeneratorTap(d.fromIdx);
          return;
        }
        if (cell.lock === 0 && def && def.isConsumable && ui.selectedIdx === d.fromIdx) {
          var cr = Engine.consumeItem(state, d.fromIdx, Date.now());
          if (cr.ok) {
            AudioFX.playOrderComplete();
            showToast(cr.type === 'energy' ? ('已回复 +' + cr.gained + '⚡') : ('已获得 +' + cr.gained + '★'));
            ui.selectedIdx = -1;
            persistState();
            refreshAllUI();
            return;
          }
        }
        ui.selectedIdx = d.fromIdx;
        renderBottomBar();
        return;
      }

      // 拖拽落点处理
      var toIdx = getCellFromPoint(clientX, clientY);
      if (toIdx === -1 || toIdx === d.fromIdx) {
        ui.selectedIdx = d.fromIdx;
        renderBottomBar();
        return;
      }

      var res = Engine.moveOrMerge(state, d.fromIdx, toIdx, Date.now());
      if (!res.ok) {
        AudioFX.playSoftError();
        return;
      }
      if (res.action === 'merge') {
        AudioFX.playMerge(res.resultLevel, res.combo);
        triggerCellPop(toIdx, 300);
        spawnParticles(toIdx, '#FFD55C', res.combo >= 2 ? 12 : 8);
        if (res.broken && res.broken.length) {
          AudioFX.playWebBreak();
          for (var bi = 0; bi < res.broken.length; bi += 1) {
            triggerCellPop(res.broken[bi].idx, 320);
            spawnParticles(res.broken[bi].idx, '#FFFBF4', 6);
          }
          showShopBark('咔嚓！扫开蛛网收获新甜品啦~');
        }
        if (res.newDex) {
          AudioFX.playUnlock();
          showToast('✨ 解锁新甜品：' + Catalog.ITEMS[res.resultId].name);
        }
        if (res.bubbleIdx !== undefined && res.bubbleIdx !== -1) {
          triggerCellPop(res.bubbleIdx, 320);
          showToast('🫧 冒出幸运泡泡！花金币戳破可多拿一份');
        }
        if (res.feverTriggered) {
          AudioFX.playUnlock();
          showShopBark('🎉 猫猫踩奶时间！15 秒点机器不耗体力！');
          showToast('★ 15 秒猫猫踩奶时间开启！点机器免费！');
        }
        ui.selectedIdx = toIdx;
      } else {
        ui.selectedIdx = toIdx;
      }
      persistState();
      refreshAllUI();
    }

    if (global.PointerEvent) {
      canvas.addEventListener('pointerdown', function (e) {
        if (e.button && e.button !== 0) return;
        onStart(e.clientX, e.clientY);
      });
      global.addEventListener('pointermove', function (e) {
        if (ui.drag) onMove(e.clientX, e.clientY);
      });
      global.addEventListener('pointerup', function (e) {
        if (ui.drag) onEnd(e.clientX, e.clientY);
      });
      global.addEventListener('pointercancel', function () {
        ui.drag = null;
      });
    } else {
      canvas.addEventListener('touchstart', function (e) {
        if (!e.touches.length) return;
        e.preventDefault();
        onStart(e.touches[0].clientX, e.touches[0].clientY);
      }, { passive: false });
      canvas.addEventListener('touchmove', function (e) {
        if (!ui.drag || !e.touches.length) return;
        e.preventDefault();
        onMove(e.touches[0].clientX, e.touches[0].clientY);
      }, { passive: false });
      canvas.addEventListener('touchend', function (e) {
        if (!ui.drag) return;
        var t = e.changedTouches[0];
        onEnd(t ? t.clientX : 0, t ? t.clientY : 0);
      });
      canvas.addEventListener('touchcancel', function () {
        ui.drag = null;
      });
    }
  }

  // 点击上方橱窗摸猫
  function bindShopEvents() {
    var shopCanvas = $('shop-canvas');
    if (!shopCanvas) return;
    shopCanvas.addEventListener('click', function (e) {
      AudioFX.unlock();
      var rect = shopCanvas.getBoundingClientRect();
      var x = e.clientX - rect.left;
      var y = e.clientY - rect.top;
      for (var i = 0; i < catHitTargets.length; i += 1) {
        var t = catHitTargets[i];
        if (Math.hypot(x - t.x, y - t.y) <= t.r) {
          var r = Engine.petCat(state, t.id, Date.now());
          if (r.ok) {
            AudioFX.playCatPet();
            var cName = Catalog.CATS[t.id - 1].name;
            if (r.energyGain > 0) {
              showShopBark('🐱 ' + cName + '：' + r.bark + '（+' + r.energyGain + '⚡）');
              if (r.feverTriggered) {
                AudioFX.playUnlock();
                showToast('★ 摸猫触发 15 秒猫猫踩奶 Fever！');
              }
              persistState();
              renderHud();
            } else {
              var mins = Math.ceil(r.cooldownRemainMs / 60000);
              showShopBark('🐱 ' + cName + '：' + r.bark + '（' + mins + '分钟后可再回体）');
            }
            return;
          }
        }
      }
    });
  }

  // =========================================================
  // 弹窗面板系统（装修 / 猫咪 / 图鉴 / 冰箱 / 今日品鉴 / 榜单）
  // =========================================================
  function openModal(title, renderFn) {
    $('modal-title').textContent = title;
    var body = $('modal-body');
    body.textContent = '';
    renderFn(body);
    $('modal-mask').classList.add('open');
  }

  function closeModal() {
    $('modal-mask').classList.remove('open');
  }

  function openConfirmSellModal(idx, def) {
    openModal('确认出售高阶甜品', function (body) {
      var p = document.createElement('p');
      p.style.fontSize = '13px';
      p.textContent = '「' + def.name + '」（Lv.' + def.level + '）是高阶甜品，确认以 ' + def.sellCoin + ' 币出售吗？';
      body.appendChild(p);
      var row = document.createElement('div');
      row.style.display = 'flex';
      row.style.justifyContent = 'flex-end';
      var cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'mini-btn';
      cancel.textContent = '留着吧';
      cancel.addEventListener('click', closeModal);
      var ok = document.createElement('button');
      ok.type = 'button';
      ok.className = 'mini-btn danger';
      ok.textContent = '确认出售';
      ok.addEventListener('click', function () {
        closeModal();
        performSell(idx);
      });
      row.appendChild(cancel);
      row.appendChild(ok);
      body.appendChild(row);
    });
  }

  function openRenovateModal() {
    openModal('法式甜品店翻新（当前 ★' + state.star + '）', function (body) {
      for (var i = 0; i < Catalog.AREAS.length; i += 1) {
        (function (area) {
          var curLv = state.areas[area.index] || 0;
          var card = document.createElement('div');
          card.className = 'list-card';
          var info = document.createElement('div');
          info.className = 'list-card-info';
          var tier = curLv === 0 ? area.lv1 : (curLv === 1 ? area.lv2 : null);
          var tEl = document.createElement('div');
          tEl.className = 'list-card-title';
          tEl.textContent = area.name + '（Lv.' + curLv + '/2）';
          var dEl = document.createElement('div');
          dEl.className = 'list-card-desc';
          dEl.textContent = tier ? (tier.title + '：' + tier.desc) : '✨ 已完成法式精致终态装修';
          info.appendChild(tEl);
          info.appendChild(dEl);
          card.appendChild(info);

          var btn = document.createElement('button');
          btn.type = 'button';
          if (!tier) {
            btn.className = 'mini-btn';
            btn.textContent = '已满级';
            btn.disabled = true;
          } else {
            btn.className = 'mini-btn' + (state.star >= tier.cost ? ' primary' : '');
            btn.textContent = '★ ' + tier.cost;
            btn.addEventListener('click', function () {
              var r = Engine.renovateArea(state, area.index, Date.now());
              if (!r.ok) {
                AudioFX.playSoftError();
                showToast('还需要 ' + (tier.cost - state.star) + ' ★ 才能翻新哦');
                return;
              }
              AudioFX.playRenovate();
              Bridge.submitScore(1, state.starSum);
              Bridge.setCloseRetentionEnabled(true);
              persistState();
              refreshAllUI();
              if (r.unlockedCat) {
                openCatStoryModal(r.unlockedCat);
              } else {
                showToast('✨ ' + area.name + ' 翻新完成！');
                openRenovateModal();
              }
            });
          }
          card.appendChild(btn);
          body.appendChild(card);
        }(Catalog.AREAS[i]));
      }
      if (Engine.getTotalAreaProgress(state) >= 10) {
        var gradBox = document.createElement('div');
        gradBox.className = 'list-card';
        gradBox.style.background = '#FFF4DC';
        var gInfo = document.createElement('div');
        gInfo.className = 'list-card-info';
        var gT = document.createElement('div');
        gT.className = 'list-card-title';
        gT.textContent = '✨ 全店 10/10 星空盛典已开业！';
        var gD = document.createElement('div');
        gD.className = 'list-card-desc';
        gD.textContent = '把焕然一新的法式猫猫甜品屋晒给好友看看吧';
        gInfo.appendChild(gT);
        gInfo.appendChild(gD);
        gradBox.appendChild(gInfo);
        var gBtn = document.createElement('button');
        gBtn.type = 'button';
        gBtn.className = 'mini-btn primary';
        gBtn.textContent = '晒晒新店';
        gBtn.addEventListener('click', function () {
          closeModal();
          openPhotoMode();
        });
        gradBox.appendChild(gBtn);
        body.appendChild(gradBox);
      }
      var teaser = document.createElement('div');
      teaser.className = 'teaser-box';
      teaser.textContent = '下期连载预告：布偶猫新店员「棉花糖」+ 秋季栗子蒙布朗合成链研发中，点右上角「··· → 关注」第一时间收上新通知~';
      body.appendChild(teaser);
    });
  }

  function openCatStoryModal(catDef) {
    openModal('🐱 新猫猫入店：' + catDef.name, function (body) {
      var sub = document.createElement('div');
      sub.style.fontSize = '12px';
      sub.style.color = '#9C7A65';
      sub.style.marginBottom = '10px';
      sub.textContent = catDef.breed;
      body.appendChild(sub);

      for (var i = 0; i < catDef.story.length; i += 1) {
        var p = document.createElement('p');
        p.style.fontSize = '13px';
        p.style.lineHeight = '1.6';
        p.style.margin = '0 0 8px';
        p.textContent = catDef.story[i];
        body.appendChild(p);
      }

      var btnRow = document.createElement('div');
      btnRow.style.display = 'flex';
      btnRow.style.marginTop = '10px';
      var shareBtn = document.createElement('button');
      shareBtn.type = 'button';
      shareBtn.className = 'mini-btn';
      shareBtn.style.flex = '1';
      shareBtn.style.marginLeft = '0';
      shareBtn.style.marginRight = '8px';
      shareBtn.textContent = '晒晒新猫';
      shareBtn.addEventListener('click', function () {
        closeModal();
        openPhotoMode();
      });
      var ok = document.createElement('button');
      ok.type = 'button';
      ok.className = 'mini-btn primary';
      ok.style.flex = '1.4';
      ok.style.marginLeft = '0';
      ok.textContent = '欢迎入店！去摸摸它';
      ok.addEventListener('click', function () {
        closeModal();
        showShopBark('🐱 ' + catDef.name + ' 正式加入小店！');
      });
      btnRow.appendChild(shareBtn);
      btnRow.appendChild(ok);
      body.appendChild(btnRow);
    });
  }

  function openCatsModal() {
    openModal('流浪猫店员（' + state.cats.unlocked.length + '/6）', function (body) {
      var now = Date.now();
      for (var i = 0; i < Catalog.CATS.length; i += 1) {
        (function (c) {
          var unlocked = state.cats.unlocked.indexOf(c.id) !== -1;
          var card = document.createElement('div');
          card.className = 'list-card';

          var thumb = document.createElement('img');
          thumb.className = 'list-thumb';
          thumb.src = Painter.getCatThumbUrl(c.id);
          thumb.alt = unlocked ? c.name : '未解锁猫咪';
          if (!unlocked) thumb.style.filter = 'brightness(0.25) opacity(0.35)';
          card.appendChild(thumb);

          var info = document.createElement('div');
          info.className = 'list-card-info';
          var tEl = document.createElement('div');
          tEl.className = 'list-card-title';
          tEl.textContent = unlocked ? c.name : '未知流浪猫';
          var dEl = document.createElement('div');
          dEl.className = 'list-card-desc';
          dEl.textContent = unlocked ? c.breed : ('翻新区域 ' + (c.id - 1) + ' Lv.1 解锁');
          info.appendChild(tEl);
          info.appendChild(dEl);
          card.appendChild(info);

          if (unlocked) {
            var ready = now >= (state.cats.petCd[String(c.id)] || 0);
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'mini-btn' + (ready ? ' primary' : '');
            btn.textContent = ready ? '摸摸 +5⚡' : '呼噜中';
            btn.addEventListener('click', function () {
              var r = Engine.petCat(state, c.id, Date.now());
              AudioFX.playCatPet();
              var tip = r.energyGain > 0 ? (c.name + '：' + r.bark + '（+5⚡）') : (c.name + '：' + r.bark);
              showShopBark('🐱 ' + tip);
              showToast('🐱 ' + tip);
              persistState();
              renderHud();
              openCatsModal();
            });
            card.appendChild(btn);
          }
          body.appendChild(card);
        }(Catalog.CATS[i]));
      }
    });
  }

  function openDexModal() {
    openModal('甜品图鉴（' + state.dex.length + '/20）', function (body) {
      var groups = [
        { key: 'A', title: '🥐 烘焙烤箱线（7 款）', ids: Catalog.CHAINS.A },
        { key: 'B', title: '☕ 精品咖啡线（6 款）', ids: Catalog.CHAINS.B },
        { key: 'C', title: '🍓 草莓莓果线（6 款）', ids: Catalog.CHAINS.C },
        { key: 'S', title: '🎂 盛典纪念（1 款）', ids: ['S1'] }
      ];
      for (var g = 0; g < groups.length; g += 1) {
        var secTitle = document.createElement('div');
        secTitle.className = 'dex-section-title';
        secTitle.textContent = groups[g].title;
        body.appendChild(secTitle);

        var grid = document.createElement('div');
        grid.className = 'dex-grid';
        for (var i = 0; i < groups[g].ids.length; i += 1) {
          var id = groups[g].ids[i];
          var def = Catalog.ITEMS[id];
          var unlocked = state.dex.indexOf(id) !== -1;
          var cell = document.createElement('div');
          cell.className = 'dex-cell' + (unlocked ? '' : ' locked');

          var img = document.createElement('img');
          img.className = 'dex-thumb';
          img.src = Painter.getItemThumbUrl(id);
          img.alt = unlocked ? def.name : '未解锁';
          cell.appendChild(img);

          var nameEl = document.createElement('div');
          nameEl.style.fontWeight = '800';
          nameEl.style.marginBottom = '2px';
          nameEl.textContent = unlocked ? def.name : '???';
          cell.appendChild(nameEl);

          var lvEl = document.createElement('div');
          lvEl.style.fontSize = '10px';
          lvEl.style.color = '#9C7A65';
          lvEl.textContent = def.commemorative ? '全满级赠' : ('Lv.' + def.level);
          cell.appendChild(lvEl);

          if (unlocked && (state.dexClaimed || []).indexOf(id) === -1) {
            (function (claimId, claimDef) {
              var cBtn = document.createElement('button');
              cBtn.type = 'button';
              cBtn.className = 'dex-claim-btn';
              cBtn.textContent = '领发现奖';
              cBtn.addEventListener('click', function () {
                var r = Engine.claimDexReward(state, claimId);
                if (r.ok) {
                  AudioFX.playOrderComplete();
                  showToast('📖 ' + claimDef.name + ' 发现奖：★' + r.reward.star + (r.reward.energy ? (' +' + r.reward.energy + '⚡') : '') + ' +' + r.reward.coin + '币');
                  persistState();
                  refreshAllUI();
                  openDexModal();
                }
              });
              cell.appendChild(cBtn);
            }(id, def));
          }

          grid.appendChild(cell);
        }
        body.appendChild(grid);
      }
    });
  }

  function openFridgeModal() {
    var cap = Engine.getFridgeCapacity(state);
    openModal('备餐冰箱（' + state.fridge.length + '/' + cap + '）· 金币 ' + state.coin, function (body) {
      var buyCard = document.createElement('div');
      buyCard.className = 'list-card';
      var milkThumb = document.createElement('img');
      milkThumb.className = 'list-thumb';
      milkThumb.src = Painter.getItemThumbUrl('E1');
      milkThumb.alt = '小猫奶瓶';
      buyCard.appendChild(milkThumb);

      var price = Engine.getMilkPrice(state);
      var buyInfo = document.createElement('div');
      buyInfo.className = 'list-card-info';
      var bTitle = document.createElement('div');
      bTitle.className = 'list-card-title';
      bTitle.textContent = '小猫奶瓶 (+10⚡)';
      var bDesc = document.createElement('div');
      bDesc.className = 'list-card-desc';
      bDesc.textContent = '今日已购 ' + (state.milkBuysToday || 0) + '/5 次 · 攒到 3 级可回 +60⚡';
      buyInfo.appendChild(bTitle);
      buyInfo.appendChild(bDesc);
      buyCard.appendChild(buyInfo);

      var buyBtn = document.createElement('button');
      buyBtn.type = 'button';
      buyBtn.className = 'mini-btn primary';
      buyBtn.textContent = price + ' 币';
      buyBtn.addEventListener('click', function () {
        var r = Engine.buyMilkWithCoin(state, Date.now());
        if (r.ok) {
          AudioFX.playSpawn();
          triggerCellPop(r.idx);
          persistState();
          refreshAllUI();
          openFridgeModal();
          showToast('已购买小猫奶瓶并放到棋盘空格！');
        } else {
          AudioFX.playSoftError();
          showToast(r.reason === 'no_coin' ? '金币不足，出售多余甜品可获金币' : (r.reason === 'daily_limit' ? '今日已达 5 次上限' : '棋盘没有空位啦'));
        }
      });
      buyCard.appendChild(buyBtn);
      body.appendChild(buyCard);

      if (!state.fridge.length) {
        var empty = document.createElement('p');
        empty.style.fontSize = '12px';
        empty.style.color = '#9C7A65';
        empty.textContent = '冰箱空空如也~ 选中棋盘上的甜品后点击底栏「存冰箱」即可临时腾出格位。';
        body.appendChild(empty);
        return;
      }

      for (var i = 0; i < state.fridge.length; i += 1) {
        (function (idx, id) {
          var def = Catalog.ITEMS[id];
          var card = document.createElement('div');
          card.className = 'list-card';

          var thumb = document.createElement('img');
          thumb.className = 'list-thumb';
          thumb.src = Painter.getItemThumbUrl(id);
          thumb.alt = def.name;
          card.appendChild(thumb);

          var info = document.createElement('div');
          info.className = 'list-card-info';
          var tEl = document.createElement('div');
          tEl.className = 'list-card-title';
          tEl.textContent = def.name;
          var dEl = document.createElement('div');
          dEl.className = 'list-card-desc';
          dEl.textContent = 'Lv.' + def.level + ' · 点击取回棋盘空位';
          info.appendChild(tEl);
          info.appendChild(dEl);
          card.appendChild(info);

          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'mini-btn';
          btn.textContent = '取出';
          btn.addEventListener('click', function () {
            var r = Engine.takeFromFridge(state, idx);
            if (r.ok) {
              AudioFX.playSpawn();
              triggerCellPop(r.toIdx);
              persistState();
              refreshAllUI();
              openFridgeModal();
            } else {
              showToast(r.message || '棋盘满啦');
            }
          });
          card.appendChild(btn);
          body.appendChild(card);
        }(i, state.fridge[i]));
      }
    });
  }

  // =========================================================
  // 新手教程系统（5 步聚光引导：下一步 / 跳过）
  // =========================================================
  function clearTutorialHighlight() {
    if (tutHighlightEl) {
      tutHighlightEl.classList.remove('tut-highlight');
      tutHighlightEl = null;
    }
  }

  function renderTutorialStep() {
    var overlay = $('tut-overlay');
    if (!overlay) return;
    if (tutStepIndex < 0 || tutStepIndex >= TUTORIAL_STEPS.length) {
      closeTutorial(true);
      return;
    }
    var step = TUTORIAL_STEPS[tutStepIndex];
    clearTutorialHighlight();

    var target = step.targetId ? $(step.targetId) : null;
    if (target) {
      target.classList.add('tut-highlight');
      tutHighlightEl = target;
    }

    overlay.classList.remove('pos-top', 'pos-bottom');
    if (step.pos === 'top') overlay.classList.add('pos-top');
    else if (step.pos === 'bottom') overlay.classList.add('pos-bottom');
    overlay.classList.add('open');

    var av = $('tut-avatar');
    if (av) av.src = Painter.getCatThumbUrl(1);
    $('tut-step-badge').textContent = '新手引导 ' + (tutStepIndex + 1) + '/' + TUTORIAL_STEPS.length;
    $('tut-title').textContent = step.title;
    $('tut-desc').textContent = step.desc;

    var dots = $('tut-dots');
    dots.textContent = '';
    for (var i = 0; i < TUTORIAL_STEPS.length; i += 1) {
      var dot = document.createElement('span');
      dot.className = 'tut-dot' + (i === tutStepIndex ? ' active' : '');
      dots.appendChild(dot);
    }

    var nextBtn = $('btn-tut-next');
    if (nextBtn) {
      nextBtn.textContent = (tutStepIndex === TUTORIAL_STEPS.length - 1) ? '开始营业！' : '下一步';
    }
  }

  function startTutorial() {
    tutStepIndex = 0;
    renderTutorialStep();
  }

  function closeTutorial(markSeen) {
    tutStepIndex = -1;
    clearTutorialHighlight();
    var overlay = $('tut-overlay');
    if (overlay) overlay.classList.remove('open', 'pos-top', 'pos-bottom');
    if (markSeen) {
      state.guideSeen = true;
      persistState();
    }
  }

  function openSupplyModal() {
    var now = Date.now();
    openModal('⏰ 定时体力补给站', function (body) {
      // 1. 每 30 分钟循环补给盒
      var boxCard = document.createElement('div');
      boxCard.className = 'list-card';
      var bInfo = document.createElement('div');
      bInfo.className = 'list-card-info';
      var remainMs = Math.max(0, (state.supplyNextAt || 0) - now);
      var bTitle = document.createElement('div');
      bTitle.className = 'list-card-title';
      bTitle.textContent = '🎁 30 分钟免费补给盒（+15⚡）';
      var bDesc = document.createElement('div');
      bDesc.className = 'list-card-desc';
      bDesc.textContent = remainMs > 0 ? ('冷却中：还剩 ' + Math.ceil(remainMs / 60000) + ' 分钟可再领') : '已就绪，点击立即领取！';
      bInfo.appendChild(bTitle);
      bInfo.appendChild(bDesc);
      boxCard.appendChild(bInfo);

      var bBtn = document.createElement('button');
      bBtn.type = 'button';
      bBtn.className = 'mini-btn' + (remainMs === 0 ? ' primary' : '');
      bBtn.textContent = remainMs === 0 ? '领取 +15⚡' : '冷却中';
      bBtn.disabled = remainMs > 0;
      bBtn.addEventListener('click', function () {
        var r = Engine.claimTimedSupply(state, Date.now());
        if (r.ok) {
          AudioFX.playOrderComplete();
          showToast('🎁 领取补给盒 +' + r.energy + '⚡！');
          persistState();
          refreshAllUI();
          openSupplyModal();
        }
      });
      boxCard.appendChild(bBtn);
      body.appendChild(boxCard);

      // 2. 每日三餐定时投喂（北京时间）
      var meals = Engine.getMealStatus(state, now);
      for (var i = 0; i < meals.length; i += 1) {
        (function (m) {
          var card = document.createElement('div');
          card.className = 'list-card';
          var info = document.createElement('div');
          info.className = 'list-card-info';
          var tEl = document.createElement('div');
          tEl.className = 'list-card-title';
          tEl.textContent = '☕ ' + m.name;
          var dEl = document.createElement('div');
          dEl.className = 'list-card-desc';
          dEl.textContent = m.desc;
          info.appendChild(tEl);
          info.appendChild(dEl);
          card.appendChild(info);

          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'mini-btn' + (m.canClaim ? ' primary' : '');
          btn.textContent = m.claimed ? '已领取' : (m.active ? '领取 +30⚡' : '未到时段');
          btn.disabled = !m.canClaim;
          btn.addEventListener('click', function () {
            var r = Engine.claimMealSupply(state, m.id, Date.now());
            if (r.ok) {
              AudioFX.playUnlock();
              if (r.dropIdx !== -1) triggerCellPop(r.dropIdx);
              showToast('☕ ' + m.name + '已到账：+' + r.energy + '⚡ & 小猫奶瓶！');
              persistState();
              refreshAllUI();
              openSupplyModal();
            }
          });
          card.appendChild(btn);
          body.appendChild(card);
        }(meals[i]));
      }
    });
  }

  function openAchievementsModal() {
    var title = Engine.getCurrentShopTitle(state);
    var list = Engine.getAchievementsProgress(state);
    var claimedCnt = (state.achClaimed || []).length;
    openModal('🏅 成就与店长头衔（' + claimedCnt + '/' + list.length + '）', function (body) {
      var headBox = document.createElement('div');
      headBox.className = 'list-card';
      headBox.style.background = '#FFF4DC';
      var hInfo = document.createElement('div');
      hInfo.className = 'list-card-info';
      var hT = document.createElement('div');
      hT.className = 'list-card-title';
      hT.textContent = '当前店长头衔：' + title;
      var hD = document.createElement('div');
      hD.className = 'list-card-desc';
      hD.textContent = '达成更多成就可晋升头衔，并自动印在 3:4 探店打卡图上！';
      hInfo.appendChild(hT);
      hInfo.appendChild(hD);
      headBox.appendChild(hInfo);
      body.appendChild(headBox);

      // 优先展示可领取的成就
      list.sort(function (a, b) {
        if (a.ready !== b.ready) return a.ready ? -1 : 1;
        if (a.claimed !== b.claimed) return a.claimed ? 1 : -1;
        return 0;
      });

      for (var i = 0; i < list.length; i += 1) {
        (function (a) {
          var card = document.createElement('div');
          card.className = 'list-card';
          var info = document.createElement('div');
          info.className = 'list-card-info';
          var tEl = document.createElement('div');
          tEl.className = 'list-card-title';
          tEl.textContent = a.title + '（' + a.current + '/' + a.target + '）';
          var dEl = document.createElement('div');
          dEl.className = 'list-card-desc';
          dEl.textContent = a.desc + ' · 奖 ★' + a.star + ' +' + a.energy + '⚡ +' + a.coin + '币';
          info.appendChild(tEl);
          info.appendChild(dEl);
          card.appendChild(info);

          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'mini-btn' + (a.ready ? ' primary' : '');
          btn.textContent = a.claimed ? '已领取' : (a.ready ? '领奖' : '进行中');
          btn.disabled = !a.ready;
          btn.addEventListener('click', function () {
            var r = Engine.claimAchievement(state, a.id);
            if (r.ok) {
              AudioFX.playUnlock();
              showToast('🏅 成就达成！★' + r.star + ' +' + r.energy + '⚡ +' + r.coin + '币');
              Bridge.submitScore(1, state.starSum);
              persistState();
              refreshAllUI();
              openAchievementsModal();
            }
          });
          card.appendChild(btn);
          body.appendChild(card);
        }(list[i]));
      }

      var replayBtn = document.createElement('button');
      replayBtn.type = 'button';
      replayBtn.className = 'mini-btn';
      replayBtn.style.width = '100%';
      replayBtn.style.marginLeft = '0';
      replayBtn.style.marginTop = '8px';
      replayBtn.textContent = '📖 重看新手玩法引导';
      replayBtn.addEventListener('click', function () {
        closeModal();
        startTutorial();
      });
      body.appendChild(replayBtn);
    });
  }

  function openDailyModal() {
    var menu = Catalog.getDailySpecialMenu(state.daily.dateKey);
    openModal('📅 今日品鉴 · ' + menu.theme, function (body) {
      var intro = document.createElement('p');
      intro.style.fontSize = '12px';
      intro.style.color = '#9C7A65';
      intro.style.margin = '0 0 10px';
      intro.textContent = '全小红书今日同题挑战！集齐 3 道招牌甜品可获 ★' + menu.rewardStar + ' +' + menu.rewardEnergy + '⚡ 并解锁「' + menu.stampLabel + '」印章。当前步数：' + state.daily.steps;
      body.appendChild(intro);

      for (var i = 0; i < menu.reqs.length; i += 1) {
        (function (dishIdx, id) {
          var def = Catalog.ITEMS[id];
          var done = !!state.daily.delivered[dishIdx];
          var hasOnBoard = !!Engine.findBoardIndicesForReq(state.board, [id]);
          var card = document.createElement('div');
          card.className = 'list-card';

          var thumb = document.createElement('img');
          thumb.className = 'list-thumb';
          thumb.src = Painter.getItemThumbUrl(id);
          thumb.alt = def.name;
          card.appendChild(thumb);

          var info = document.createElement('div');
          info.className = 'list-card-info';
          var tEl = document.createElement('div');
          tEl.className = 'list-card-title';
          tEl.textContent = (dishIdx + 1) + '. ' + def.name + '（Lv.' + def.level + '）';
          var dEl = document.createElement('div');
          dEl.className = 'list-card-desc';
          dEl.textContent = done ? '✅ 已出品' : (hasOnBoard ? '棋盘已备齐，点击交付！' : '去棋盘合成这道招牌甜品吧');
          info.appendChild(tEl);
          info.appendChild(dEl);
          card.appendChild(info);

          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'mini-btn' + (!done && hasOnBoard ? ' primary' : '');
          btn.textContent = done ? '已完成' : (hasOnBoard ? '交付' : '看路线');
          btn.disabled = done;
          btn.addEventListener('click', function () {
            if (!hasOnBoard) {
              closeModal();
              showChainGuideForItem(id);
              return;
            }
            var r = Engine.deliverDailyDish(state, dishIdx, Date.now());
            if (r.ok) {
              AudioFX.playOrderComplete();
              if (r.allDone) {
                AudioFX.playUnlock();
                Bridge.submitScore(2, r.dailyScore);
                Bridge.submitScore(1, state.starSum);
                showToast('🎉 今日品鉴通关！解锁专属印章');
              }
              persistState();
              refreshAllUI();
              openDailyModal();
            }
          });
          card.appendChild(btn);
          body.appendChild(card);
        }(i, menu.reqs[i]));
      }

      if (state.daily && state.daily.done) {
        var doneBox = document.createElement('div');
        doneBox.className = 'list-card';
        doneBox.style.background = '#FFF4DC';
        doneBox.style.marginTop = '8px';
        var doneInfo = document.createElement('div');
        doneInfo.className = 'list-card-info';
        var dt = document.createElement('div');
        dt.className = 'list-card-title';
        dt.textContent = '🏆 今日品鉴已通关（' + state.daily.steps + ' 步）';
        var dd = document.createElement('div');
        dd.className = 'list-card-desc';
        dd.textContent = '已解锁「' + menu.stampLabel + '」印章，去和大家比比步数吧~';
        doneInfo.appendChild(dt);
        doneInfo.appendChild(dd);
        doneBox.appendChild(doneInfo);
        var dShare = document.createElement('button');
        dShare.type = 'button';
        dShare.className = 'mini-btn primary';
        dShare.textContent = '晒今日战绩';
        dShare.addEventListener('click', function () {
          closeModal();
          openPhotoMode();
        });
        doneBox.appendChild(dShare);
        body.appendChild(doneBox);
      }
    });
  }

  async function openRankModal() {
    openModal('🏆 猫猫甜品屋排行榜', function (body) {
      var loading = document.createElement('p');
      loading.style.fontSize = '12px';
      loading.style.color = '#9C7A65';
      loading.textContent = '正在加载最新榜单…';
      body.appendChild(loading);
    });
    var res = await Bridge.fetchLeaderboard(1, 'week', false);
    var body = $('modal-body');
    if (!body) return;
    body.textContent = '';
    if (!res.ok) {
      var errP = document.createElement('p');
      errP.style.fontSize = '13px';
      errP.style.color = '#9C7A65';
      errP.textContent = Bridge.getRankUnavailableReason();
      body.appendChild(errP);
      return;
    }
    var myText = '暂未上榜，交付一笔订单即可上榜';
    if (res.myRank && res.myRank.status === 'EXACT') {
      myText = '我的周榜名次：第 ' + res.myRank.rank + ' 名（★ ' + res.myRank.score + '）';
    } else if (res.myRank && res.myRank.status === 'OVER_LIMIT') {
      myText = '我的周榜名次：500+';
    }
    var myBox = document.createElement('div');
    myBox.className = 'list-card';
    var myTitle = document.createElement('div');
    myTitle.className = 'list-card-title';
    myTitle.textContent = myText;
    myBox.appendChild(myTitle);
    body.appendChild(myBox);

    if (!res.list.length) {
      var empty = document.createElement('p');
      empty.style.fontSize = '12px';
      empty.style.color = '#9C7A65';
      empty.textContent = '本周还没有店长上榜，快去交付订单抢占榜一吧！';
      body.appendChild(empty);
      return;
    }

    for (var i = 0; i < Math.min(20, res.list.length); i += 1) {
      var row = res.list[i];
      var item = document.createElement('div');
      item.className = 'list-card';
      var nameEl = document.createElement('div');
      nameEl.className = 'list-card-title';
      nameEl.textContent = '#' + row.rank + ' ' + (row.nickname || '暖心猫店主');
      var scoreEl = document.createElement('div');
      scoreEl.style.fontWeight = '700';
      scoreEl.style.color = '#C77624';
      scoreEl.textContent = '★ ' + row.score;
      item.appendChild(nameEl);
      item.appendChild(scoreEl);
      body.appendChild(item);
    }
  }

  // =========================================================
  // 3:4 拍照模式与评论区云串门
  // =========================================================
  function getPhotoSceneData() {
    if (visitSnapshot) {
      return {
        shopName: visitSnapshot.shopName,
        dayCount: visitSnapshot.dayCount,
        filter: visitSnapshot.filter,
        areas: visitSnapshot.areas,
        dex: state.dex,
        dexCount: visitSnapshot.dexCount,
        starSum: visitSnapshot.starSum,
        catCount: visitSnapshot.cats.length || 1,
        dailyStamp: visitSnapshot.dailyStamp ? Catalog.getDailySpecialMenu(visitSnapshot.dailyStamp).stampLabel : '',
        cats: visitSnapshot.cats,
        desserts: visitSnapshot.desserts,
        stickers: visitSnapshot.stickers
      };
    }
    var menu = Catalog.getDailySpecialMenu(state.daily.dateKey);
    return {
      shopName: state.shopName,
      shopTitle: Engine.getCurrentShopTitle(state),
      dayCount: state.dayCount,
      filter: (state.photo && state.photo.filter) || 0,
      areas: state.areas,
      dex: state.dex,
      dexCount: state.dex.length,
      starSum: state.starSum,
      catCount: state.cats.unlocked.length,
      dailyStamp: state.daily.done ? menu.stampLabel : '',
      cats: state.photo.cats,
      desserts: state.photo.desserts,
      stickers: state.photo.stickers
    };
  }

  function buildDefaultPhotoDesserts() {
    var slots = [[0.46, 0.56], [0.56, 0.56], [0.66, 0.56], [0.56, 0.65]];
    var pool = state.dex.filter(function (id) { return id !== 'A1' && id !== 'B1' && id !== 'C1'; });
    if (!pool.length) pool = state.dex.slice(0, 1);
    return pool.slice(-4).map(function (id, idx) {
      return { id: id, x: slots[idx][0], y: slots[idx][1] };
    });
  }

  function autoArrangePhoto() {
    var cats = [];
    // 猫猫落在地板与猫爬架等合理支撑面，不与甜品柜重叠
    var catSlots = [[0.23, 0.78], [0.78, 0.78], [0.46, 0.84], [0.82, 0.42], [0.32, 0.85], [0.65, 0.85]];
    for (var i = 0; i < state.cats.unlocked.length; i += 1) {
      var cid = state.cats.unlocked[i];
      var pos = catSlots[i % catSlots.length];
      cats.push({ id: cid, x: pos[0], y: pos[1], pose: i % 4, scale: 1, flip: i % 2 });
    }
    state.photo.cats = cats;
    state.photo.desserts = buildDefaultPhotoDesserts();
    renderPhotoPreview();
    persistState();
    showToast('✨ 已自动摆好打卡构图（可拖拽微调）');
  }

  function renderPhotoPreview() {
    var c = $('photo-canvas');
    if (!c) return;
    Painter.renderPolaroidCard(c, getPhotoSceneData(), Date.now() / 1000);
  }

  function exportHighResPolaroid() {
    var off = document.createElement('canvas');
    off.width = 1080;
    off.height = 1440;
    Painter.renderPolaroidCard(off, getPhotoSceneData(), Date.now() / 1000);
    return off.toDataURL('image/png');
  }

  function openPhotoMode(isRefresh) {
    photoModeOpen = true;
    if (!isRefresh && !visitSnapshot && (!state.photo.desserts || !state.photo.desserts.length)) {
      state.photo.desserts = buildDefaultPhotoDesserts();
    }
    $('photo-overlay').classList.add('open');

    var fRow = $('photo-filter-row');
    fRow.textContent = '';
    for (var i = 0; i < Catalog.PHOTO_FILTERS.length; i += 1) {
      (function (f) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'mini-btn' + (state.photo.filter === f.id ? ' primary' : '');
        b.textContent = f.name;
        b.addEventListener('click', function () {
          state.photo.filter = f.id;
          persistState();
          openPhotoMode();
        });
        fRow.appendChild(b);
      }(Catalog.PHOTO_FILTERS[i]));
    }

    var dRow = $('photo-dessert-row');
    if (dRow) {
      dRow.textContent = '';
      var unlockedList = state.dex || [];
      for (var di = 0; di < unlockedList.length; di += 1) {
        (function (did) {
          var def = Catalog.ITEMS[did];
          if (!def) return;
          var placed = (state.photo.desserts || []).some(function (d) { return d.id === did; });
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'mini-btn' + (placed ? ' primary' : '');
          b.textContent = (placed ? '✓ ' : '+ ') + def.name;
          b.addEventListener('click', function () {
            var idx = -1;
            for (var m = 0; m < state.photo.desserts.length; m += 1) {
              if (state.photo.desserts[m].id === did) { idx = m; break; }
            }
            if (idx !== -1) state.photo.desserts.splice(idx, 1);
            else if (state.photo.desserts.length < 8) {
              var slotX = 0.46 + (state.photo.desserts.length % 3) * 0.095;
              var slotY = state.photo.desserts.length < 3 ? 0.56 : 0.65;
              state.photo.desserts.push({ id: did, x: slotX, y: slotY });
            } else {
              showToast('最多陈列 8 件招牌甜品哦');
              return;
            }
            persistState();
            openPhotoMode(true);
          });
          dRow.appendChild(b);
        }(unlockedList[di]));
      }
    }

    var sRow = $('photo-sticker-row');
    sRow.textContent = '';
    for (var j = 0; j < Catalog.PHOTO_STICKERS.length; j += 1) {
      (function (stk) {
        var exists = state.photo.stickers.some(function (k) { return k.id === stk.id; });
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'mini-btn' + (exists ? ' primary' : '');
        b.textContent = stk.text;
        b.addEventListener('click', function () {
          var idx = -1;
          for (var m = 0; m < state.photo.stickers.length; m += 1) {
            if (state.photo.stickers[m].id === stk.id) { idx = m; break; }
          }
          if (idx !== -1) state.photo.stickers.splice(idx, 1);
          else if (state.photo.stickers.length < 6) {
            state.photo.stickers.push({ id: stk.id, x: 0.25 + (stk.id % 3) * 0.24, y: 0.16 + Math.floor(stk.id / 3) * 0.12, rot: (stk.id % 2 === 0 ? -5 : 6) });
          }
          persistState();
          openPhotoMode();
        });
        sRow.appendChild(b);
      }(Catalog.PHOTO_STICKERS[j]));
    }

    renderPhotoPreview();
  }

  function bindPhotoCanvasDrag() {
    var c = $('photo-canvas');
    if (!c) return;

    function toFrameNorm(clientX, clientY) {
      var rect = c.getBoundingClientRect();
      var padX = 44 / 1080;
      var padY = 44 / 1440;
      var frameW = (1080 - 88) / 1080;
      var frameH = 1040 / 1440;
      var rx = (clientX - rect.left) / rect.width;
      var ry = (clientY - rect.top) / rect.height;
      return {
        x: (rx - padX) / frameW,
        y: (ry - padY) / frameH
      };
    }

    function pickTarget(nx, ny) {
      // 按绘制逆序命中：贴纸 -> 猫猫 -> 甜品
      var stickers = state.photo.stickers || [];
      for (var ki = stickers.length - 1; ki >= 0; ki -= 1) {
        if (Math.abs(nx - stickers[ki].x) < 0.14 && Math.abs(ny - stickers[ki].y) < 0.06) {
          return { type: 'sticker', obj: stickers[ki] };
        }
      }
      var cats = state.photo.cats || [];
      for (var ci = cats.length - 1; ci >= 0; ci -= 1) {
        if (Math.hypot(nx - cats[ci].x, ny - cats[ci].y) < 0.12) {
          return { type: 'cat', obj: cats[ci] };
        }
      }
      var desserts = state.photo.desserts || [];
      for (var di = desserts.length - 1; di >= 0; di -= 1) {
        if (Math.hypot(nx - desserts[di].x, ny - desserts[di].y) < 0.09) {
          return { type: 'dessert', obj: desserts[di] };
        }
      }
      return null;
    }

    function onStart(clientX, clientY) {
      if (visitSnapshot) return;
      var p = toFrameNorm(clientX, clientY);
      var hit = pickTarget(p.x, p.y);
      if (!hit) return;
      photoDragTarget = {
        type: hit.type,
        obj: hit.obj,
        startX: clientX,
        startY: clientY,
        moved: false
      };
    }

    function onMove(clientX, clientY) {
      if (!photoDragTarget) return;
      if (!photoDragTarget.moved && Math.hypot(clientX - photoDragTarget.startX, clientY - photoDragTarget.startY) > 6) {
        photoDragTarget.moved = true;
      }
      if (!photoDragTarget.moved) return;
      var p = toFrameNorm(clientX, clientY);
      photoDragTarget.obj.x = Math.max(0.08, Math.min(0.92, p.x));
      photoDragTarget.obj.y = Math.max(0.10, Math.min(0.90, p.y));
      renderPhotoPreview();
    }

    function onEnd() {
      if (!photoDragTarget) return;
      var t = photoDragTarget;
      photoDragTarget = null;
      if (!t.moved && t.type === 'cat') {
        t.obj.pose = ((t.obj.pose || 0) + 1) % 4;
        AudioFX.playCatPet();
        showToast('切换猫咪姿态：' + Catalog.CAT_POSES[t.obj.pose]);
        renderPhotoPreview();
      }
      persistState();
    }

    if (global.PointerEvent) {
      c.addEventListener('pointerdown', function (e) {
        if (e.button && e.button !== 0) return;
        onStart(e.clientX, e.clientY);
      });
      global.addEventListener('pointermove', function (e) {
        if (photoDragTarget) onMove(e.clientX, e.clientY);
      });
      global.addEventListener('pointerup', function () {
        if (photoDragTarget) onEnd();
      });
      global.addEventListener('pointercancel', function () {
        photoDragTarget = null;
      });
    } else {
      c.addEventListener('touchstart', function (e) {
        if (!e.touches.length) return;
        e.preventDefault();
        onStart(e.touches[0].clientX, e.touches[0].clientY);
      }, { passive: false });
      c.addEventListener('touchmove', function (e) {
        if (!photoDragTarget || !e.touches.length) return;
        e.preventDefault();
        onMove(e.touches[0].clientX, e.touches[0].clientY);
      }, { passive: false });
      c.addEventListener('touchend', function () {
        if (photoDragTarget) onEnd();
      });
      c.addEventListener('touchcancel', function () {
        photoDragTarget = null;
      });
    }
  }

  function openRenameModal() {
    openModal('修改甜品屋店名（限 12 字）', function (body) {
      var input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 12;
      input.className = 'rename-input';
      input.value = state.shopName;
      body.appendChild(input);
      var saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'mini-btn primary';
      saveBtn.style.width = '100%';
      saveBtn.style.marginLeft = '0';
      saveBtn.textContent = '保存店名';
      saveBtn.addEventListener('click', function () {
        var val = input.value.trim().slice(0, 12);
        if (val) {
          state.shopName = val;
          persistState();
          renderPhotoPreview();
        }
        closeModal();
      });
      body.appendChild(saveBtn);
    });
  }

  function buildRandomNotePayload() {
    var tpl = Catalog.NOTE_TEMPLATES[Math.floor(Math.random() * Catalog.NOTE_TEMPLATES.length)];
    var sigId = state.dex[state.dex.length - 1] || 'A3';
    var sigName = Catalog.ITEMS[sigId] ? Catalog.ITEMS[sigId].name : '焦糖蛋挞';
    function fill(str) {
      return str
        .replace(/\{shopName\}/g, state.shopName)
        .replace(/\{cats\}/g, String(state.cats.unlocked.length))
        .replace(/\{dex\}/g, String(state.dex.length))
        .replace(/\{stars\}/g, String(state.starSum))
        .replace(/\{signature\}/g, sigName);
    }
    return {
      title: fill(tpl.title).slice(0, 20),
      content: fill(tpl.content)
    };
  }

  async function doSavePolaroid() {
    AudioFX.playShutter();
    var dataUrl = exportHighResPolaroid();
    var r = await Bridge.saveImageToAlbum(dataUrl);
    Bridge.setCloseRetentionEnabled(true);
    showToast(r.message);
  }

  async function doShareCard() {
    var r = await Bridge.shareMiniToolCard();
    showToast(r.message);
  }

  async function doPostNote() {
    AudioFX.playShutter();
    var dataUrl = exportHighResPolaroid();
    var payload = buildRandomNotePayload();
    var r = await Bridge.postResultNote({
      title: payload.title,
      content: payload.content,
      imageDataUrl: dataUrl
    });
    showToast(r.message);
  }

  function refreshAllUI() {
    markBoardDirty();
    renderHud();
    renderOrderBar();
    renderBottomBar();
  }

  function hasActiveBoardMotion(nowMs) {
    if (ui.drag || ui.hintPair || ui.particles.length > 0) return true;
    var animKeys = Object.keys(ui.cellAnims);
    for (var i = 0; i < animKeys.length; i += 1) {
      if (ui.cellAnims[animKeys[i]].until > nowMs) return true;
      delete ui.cellAnims[animKeys[i]];
    }
    for (var j = 0; j < state.board.length; j += 1) {
      if (state.board[j] && state.board[j].bubbleUntil) return true;
    }
    return false;
  }

  // 主渲染循环（静止态橱窗 15 FPS、棋盘 0 FPS 节能；交互/动效时流畅重绘）
  function frameLoop() {
    var now = Date.now();
    var timeSec = now / 1000;

    // 5 秒无操作自动提示一对可合并项
    if (!ui.drag && !ui.hintPair && now - lastActionAt > 5000) {
      ui.hintPair = Engine.findMergeHint(state.board);
      if (ui.hintPair) markBoardDirty();
    }

    if (!photoModeOpen) {
      if (now - lastShopDrawAt >= 66) {
        lastShopDrawAt = now;
        var shopCanvas = $('shop-canvas');
        if (shopCanvas) {
          Painter.renderShopCanvas(shopCanvas, state, timeSec, now, catHitTargets);
        }
      }
      var boardCanvas = $('board-canvas');
      if (boardCanvas && (boardDirty || hasActiveBoardMotion(now))) {
        boardDirty = false;
        boardMetrics = Painter.renderBoardCanvas(boardCanvas, state, ui, timeSec, now);
      }
    }

    rafId = global.requestAnimationFrame(frameLoop);
  }

  function stopLoops() {
    if (rafId) {
      global.cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (tickTimer) {
      global.clearInterval(tickTimer);
      tickTimer = null;
    }
  }

  function startLoops() {
    stopLoops();
    rafId = global.requestAnimationFrame(frameLoop);
    tickTimer = global.setInterval(function () {
      Engine.tickTime(state, Date.now());
      renderHud();
      if (ui.selectedIdx === -1 && state.lastUndo && Date.now() >= state.lastUndo.expiresAt) {
        state.lastUndo = null;
        renderBottomBar();
      }
    }, 1000);
  }

  function bindGlobalUI() {
    $('btn-mute').addEventListener('click', function () {
      AudioFX.unlock();
      state.muted = !state.muted;
      AudioFX.setMuted(state.muted);
      var slot = $('mute-icon-slot');
      if (slot) {
        slot.className = 'ui-ico md ' + (state.muted ? 'ico-mute' : 'ico-sound');
      }
      persistState();
    });

    $('btn-cat-tea').addEventListener('click', function () {
      AudioFX.unlock();
      var r = Engine.claimCatTea(state, Date.now());
      if (r.ok) {
        AudioFX.playOrderComplete();
        showToast('☕ 蹭到一杯猫猫茶，回复 +' + r.gained + '⚡！');
        persistState();
        renderHud();
      }
    });

    $('btn-tut-skip').addEventListener('click', function () {
      AudioFX.unlock();
      closeTutorial(true);
      showShopBark('拖动两团「麦香面团」合在一起试试看~');
    });

    $('btn-tut-next').addEventListener('click', function () {
      AudioFX.unlock();
      AudioFX.playSpawn();
      if (tutStepIndex >= TUTORIAL_STEPS.length - 1) {
        closeTutorial(true);
        showShopBark('拖动两团「麦香面团」合在一起试试看~');
      } else {
        tutStepIndex += 1;
        renderTutorialStep();
      }
    });

    $('btn-open-supply').addEventListener('click', function () { AudioFX.unlock(); openSupplyModal(); });
    $('btn-open-ach').addEventListener('click', function () { AudioFX.unlock(); openAchievementsModal(); });
    $('nav-renovate').addEventListener('click', function () { AudioFX.unlock(); openRenovateModal(); });
    $('nav-cats').addEventListener('click', function () { AudioFX.unlock(); openCatsModal(); });
    $('nav-dex').addEventListener('click', function () { AudioFX.unlock(); openDexModal(); });
    $('nav-fridge').addEventListener('click', function () { AudioFX.unlock(); openFridgeModal(); });
    $('nav-rank').addEventListener('click', function () { AudioFX.unlock(); openRankModal(); });

    $('btn-top-photo').addEventListener('click', function () {
      AudioFX.unlock();
      AudioFX.playShutter();
      openPhotoMode();
    });

    $('btn-modal-close').addEventListener('click', closeModal);
    $('modal-mask').addEventListener('click', function (e) {
      if (e.target === $('modal-mask')) closeModal();
    });

    $('btn-photo-back').addEventListener('click', function () {
      photoModeOpen = false;
      $('photo-overlay').classList.remove('open');
    });
    $('btn-photo-auto').addEventListener('click', autoArrangePhoto);
    $('btn-photo-rename').addEventListener('click', openRenameModal);

    $('btn-photo-save').addEventListener('click', doSavePolaroid);
    $('btn-photo-share').addEventListener('click', doShareCard);
    $('btn-photo-note').addEventListener('click', doPostNote);

    $('btn-exit-visit').addEventListener('click', function () {
      visitSnapshot = null;
      $('visit-banner').classList.remove('show');
      photoModeOpen = false;
      $('photo-overlay').classList.remove('open');
      showToast('欢迎回到你自己的猫猫甜品屋！');
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopLoops();
        AudioFX.suspend();
        Bridge.setKeepScreenOn(false);
        persistState();
      } else {
        Engine.tickTime(state, Date.now());
        Bridge.setKeepScreenOn(true);
        refreshAllUI();
        startLoops();
      }
    });

    global.addEventListener('resize', updateAppHeight);
    if (global.visualViewport) {
      global.visualViewport.addEventListener('resize', updateAppHeight);
    }
  }

  async function boot() {
    updateAppHeight();
    AudioFX.setBridge(Bridge);
    Painter.ensureAtlas();
    Painter.loadArtAssets(function () {
      refreshAllUI();
      if (photoModeOpen) renderPhotoPreview();
      if (tutStepIndex >= 0) {
        var av = $('tut-avatar');
        if (av) av.src = Painter.getCatThumbUrl(1);
      }
    });
    if (global.RednoteIcons) global.RednoteIcons.hydrate(document);

    await Bridge.applyCapsuleSafeTop();
    canRank = await Bridge.canUseLeaderboard();
    canComment = await Bridge.canUseCommentInteraction();
    Bridge.onRankAvailabilityChange(function (ok) {
      canRank = !!ok;
      renderHud();
    });

    var saved = await Bridge.loadProfile();
    if (saved) {
      state = Engine.deserializeState(saved, Date.now());
    }
    AudioFX.setMuted(!!state.muted);
    if (state.muted) {
      var slot = $('mute-icon-slot');
      if (slot) {
        slot.className = 'ui-ico md ico-mute';
      }
    }

    bindGlobalUI();
    bindBoardEvents();
    bindShopEvents();
    bindPhotoCanvasDrag();
    refreshAllUI();
    Bridge.setKeepScreenOn(true);
    startLoops();

    // 检查是否从评论区串门快照进入
    var snap = await Bridge.getLaunchSnapshot();
    var parsedSnap = Engine.parseVisitSnapshot(snap);
    if (parsedSnap) {
      visitSnapshot = parsedSnap;
      $('visit-banner-text').textContent = '🐾 正在串门参观「' + parsedSnap.shopName + '」';
      $('visit-banner').classList.add('show');
      openPhotoMode();
    } else if (!state.guideSeen) {
      startTutorial();
    } else if (!state.tutorialDone) {
      showShopBark('拖动两团「麦香面团」合在一起试试看~');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}(window));
