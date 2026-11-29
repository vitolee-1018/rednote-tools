(function (global) {
  'use strict';

  var Catalog = global.SlackingCatalog;
  var Engine = global.SlackingEngine;
  var AudioFX = global.SlackingAudio;
  var Renderer = global.SlackingRenderer;

  var Bridge = global.RednoteBridge.create({
    storageKey: 'worker_slacking_sim_v3',
    defaultNoteTitle: '打工人摸鱼模拟器'
  });

  var el = {
    hudClock: document.getElementById('hud-clock'),
    hudWage: document.getElementById('hud-wage'),
    hudSanity: document.getElementById('hud-sanity'),
    btnMute: document.getElementById('btn-mute'),
    screenHome: document.getElementById('screen-home'),
    screenPlay: document.getElementById('screen-play'),
    screenResult: document.getElementById('screen-result'),
    homeStatsBar: document.getElementById('home-stats-bar'),
    pkBanner: document.getElementById('pk-banner'),
    pkBannerText: document.getElementById('pk-banner-text'),
    btnPkCancel: document.getElementById('btn-pk-cancel'),
    btnStartNormal: document.getElementById('btn-start-normal'),
    btnStartDaily: document.getElementById('btn-start-daily'),
    btnOpenPk: document.getElementById('btn-open-pk'),
    btnOpenDex: document.getElementById('btn-open-dex'),
    btnOpenAch: document.getElementById('btn-open-ach'),
    btnOpenRank: document.getElementById('btn-open-rank'),
    btnOpenCode: document.getElementById('btn-open-code'),
    badgeDexNew: document.getElementById('badge-dex-new'),
    badgeAchNew: document.getElementById('badge-ach-new'),
    playPhaseTag: document.getElementById('play-phase-tag'),
    playModTag: document.getElementById('play-mod-tag'),
    playPkLine: document.getElementById('play-pk-line'),
    playArena: document.getElementById('play-arena'),
    stageOverlay: document.getElementById('stage-overlay'),
    stageContent: document.getElementById('stage-content'),
    fuseFill: document.getElementById('fuse-fill'),
    fuseTime: document.getElementById('fuse-time'),
    resRarity: document.getElementById('res-rarity'),
    resModeTag: document.getElementById('res-mode-tag'),
    resSpriteSlot: document.getElementById('res-sprite-slot'),
    resDiagName: document.getElementById('res-diag-name'),
    resWage: document.getElementById('res-wage'),
    resTierInfo: document.getElementById('res-tier-info'),
    resTagsGrid: document.getElementById('res-tags-grid'),
    resPrescription: document.getElementById('res-prescription'),
    resPkCode: document.getElementById('res-pk-code'),
    resToast: document.getElementById('res-toast'),
    btnSavePoster: document.getElementById('btn-save-poster'),
    btnShareCard: document.getElementById('btn-share-card'),
    btnPostNote: document.getElementById('btn-post-note'),
    btnReplay: document.getElementById('btn-replay'),
    btnResHome: document.getElementById('btn-res-home'),
    btnFollowGuide: document.getElementById('btn-follow-guide'),
    btnRewardAuthor: document.getElementById('btn-reward-author'),
    modalBackdrop: document.getElementById('modal-backdrop'),
    modalTitle: document.getElementById('modal-title'),
    modalBody: document.getElementById('modal-body'),
    modalClose: document.getElementById('modal-close'),
    followOverlay: document.getElementById('follow-overlay'),
    btnFollowOk: document.getElementById('btn-follow-ok'),
    btnFollowMute: document.getElementById('btn-follow-mute'),
    resumeGuard: document.getElementById('resume-guard'),
    resumeSec: document.getElementById('resume-sec')
  };

  var profile = {
    compendium: { unlockedIds: [], newIds: [] },
    achievements: {
      counters: {
        totalRuns: 0, totalClears: 0, totalMeltdowns: 0,
        totalWage: 0, perfectClearCount: 0, maxStages: 0,
        baseDexCount: 0, rebelMeltCount: 0
      },
      claimedIds: []
    },
    ranking: { bestScore: 0, bestTierIndex: 0, dailyBestDate: '', dailyBestScore: 0, dailyStreak: 0 },
    growth: { followGuideMuted: false, redeemedCodes: [], pkWins: 0, notesPostedCount: 0 }
  };

  var saveChain = Promise.resolve();
  function persistProfile() {
    var snapshot = JSON.parse(JSON.stringify(profile));
    saveChain = saveChain.then(function () {
      return Bridge.saveProfile(snapshot);
    }).catch(function () {});
  }

  var rankSupported = false;
  var rankReqSeq = 0;
  var followShownThisSession = false;
  var pendingPk = null;
  var lastReport = null;
  var actionBusy = false;

  var run = {
    active: false,
    paused: false,
    pauseStartMs: 0,
    resumeTimerId: 0,
    mode: 'normal', // normal | daily | pk
    seed: 1,
    stageIndex: 1,
    sanity: 3,
    wage: 0,
    streak: 0,
    cleared15: false,
    enteredEndless: false,
    prevSceneId: '',
    curDesc: null,
    timerId: 0,
    rafId: 0,
    stageStartMs: 0,
    stagePausedAccum: 0,
    stageTotalMs: 4500,
    stageEnded: false,
    cleanupStage: null,
    metrics: {
      slackTotal: 0, slackPass: 0, perfectSlack: 0,
      calmTotal: 0, calmPass: 0,
      speedTotal: 0, speedPass: 0,
      hitResistTrap: false, earlyInterrupt: 0,
      cpsList: [], maxPhaseIdx: 0, perfectTimingCount: 0
    }
  };

  function clearAllTimers() {
    if (run.timerId) { global.clearTimeout(run.timerId); run.timerId = 0; }
    if (run.rafId) { global.cancelAnimationFrame(run.rafId); run.rafId = 0; }
    if (run.resumeTimerId) { global.clearInterval(run.resumeTimerId); run.resumeTimerId = 0; }
    el.resumeGuard.classList.add('is-hidden');
    if (typeof run.cleanupStage === 'function') {
      try { run.cleanupStage(); } catch (e) {}
      run.cleanupStage = null;
    }
  }

  function showScreen(name) {
    el.screenHome.classList.toggle('is-hidden', name !== 'HOME');
    el.screenPlay.classList.toggle('is-hidden', name !== 'PLAY');
    el.screenResult.classList.toggle('is-hidden', name !== 'RESULT');
  }

  function updateHud() {
    if (run.active) {
      el.hudClock.textContent = (run.curDesc ? run.curDesc.clockText : '09:00') + ' · 第' + run.stageIndex + '关';
      el.hudWage.textContent = '¥' + run.wage;
      var hearts = '';
      for (var i = 0; i < 3; i += 1) hearts += (i < run.sanity ? '❤️' : '🖤');
      el.hudSanity.textContent = hearts;
    } else {
      el.hudClock.textContent = '09:00 · 待打卡';
      el.hudWage.textContent = '最高 ¥' + profile.ranking.bestScore;
      el.hudSanity.textContent = '❤️❤️❤️';
    }
  }

  function refreshHomeStats() {
    var tierInfo = Engine.resolveTier(profile.ranking.bestScore);
    var dexCount = profile.compendium.unlockedIds.length;
    el.homeStatsBar.textContent = '最高段位：' + tierInfo.tier.name + ' · 病历 ' + dexCount + '/14';
    el.badgeDexNew.classList.toggle('is-hidden', profile.compendium.newIds.length === 0);

    var achs = Engine.evaluateAchievements(profile.achievements.counters, profile.achievements.claimedIds);
    var hasClaimable = achs.some(function (x) { return x.completed && !x.claimed; });
    el.badgeAchNew.classList.toggle('is-hidden', !hasClaimable);

    if (pendingPk) {
      el.pkBanner.classList.remove('is-hidden');
      el.pkBannerText.textContent = '⚔️ 接战中：目标 ¥' + pendingPk.challengerScore + '（码 ' + pendingPk.code + '）';
    } else {
      el.pkBanner.classList.add('is-hidden');
    }
    updateHud();
  }

  // =========================================================
  // 游戏主循环 & 关卡调度
  // =========================================================
  function startRun(mode, seedOverride) {
    AudioFX.unlock();
    AudioFX.playPunchIn();
    clearAllTimers();

    var dateKey = Engine.getBeijingDateKey();
    var seed = seedOverride || (mode === 'daily' ? Engine.getDailySeed(dateKey) : ((Date.now() ^ Math.floor(Math.random() * 999999)) & 0x3FFFF) || 1);

    run.active = true;
    run.paused = false;
    run.mode = mode || 'normal';
    run.seed = seed;
    run.stageIndex = 1;
    run.sanity = 3;
    run.wage = 0;
    run.streak = 0;
    run.cleared15 = false;
    run.enteredEndless = false;
    run.prevSceneId = '';
    run.metrics = {
      slackTotal: 0, slackPass: 0, perfectSlack: 0,
      calmTotal: 0, calmPass: 0,
      speedTotal: 0, speedPass: 0,
      hitResistTrap: false, earlyInterrupt: 0,
      cpsList: [], maxPhaseIdx: 0, perfectTimingCount: 0
    };

    showScreen('PLAY');
    nextStage();
  }

  function nextStage() {
    clearAllTimers();
    var desc = Engine.buildStageDescriptor(run.stageIndex, run.seed, run.prevSceneId);
    run.curDesc = desc;
    if (desc.scene) run.prevSceneId = desc.scene.id;
    run.metrics.maxPhaseIdx = Math.max(run.metrics.maxPhaseIdx, desc.phase.tierIdx);

    updateHud();
    el.playPhaseTag.textContent = desc.phase.label + ' ' + desc.phase.speed.toFixed(2) + 'x' + (desc.isBoss ? ' · BOSS' : ' · Lv.' + desc.variant);
    if (desc.modifier) {
      el.playModTag.textContent = '⚡ ' + desc.modifier.name;
      el.playModTag.classList.remove('is-hidden');
    } else {
      el.playModTag.classList.add('is-hidden');
    }
    el.playArena.classList.toggle('mod-privacy', !!(desc.modifier && desc.modifier.id === 'MOD_PRIVACY'));

    if (run.mode === 'pk' && pendingPk) {
      el.playPkLine.classList.remove('is-hidden');
      el.playPkLine.textContent = run.wage >= pendingPk.challengerScore
        ? '已反超对手！'
        : '距对手差 ¥' + (pendingPk.challengerScore - run.wage);
    } else {
      el.playPkLine.classList.add('is-hidden');
    }

    // STAGE_INTRO 砸屏口令
    el.stageContent.innerHTML = '';
    el.stageOverlay.className = 'stage-overlay';
    var cmdText = desc.isBoss ? desc.boss.cmd : desc.scene.cmd;
    var subText = desc.isBoss ? desc.boss.name : desc.scene.flavor;
    el.stageOverlay.innerHTML = '<div class="overlay-cmd">' + cmdText + '</div><div class="overlay-sub">' + subText + '</div>';
    el.fuseFill.style.width = '100%';
    el.fuseFill.classList.remove('is-danger');
    el.fuseTime.textContent = desc.timing.realTime.toFixed(1) + 's';

    run.timerId = global.setTimeout(function () {
      el.stageOverlay.classList.add('is-hidden');
      beginStagePlay(desc);
    }, 680);
  }

  function beginStagePlay(desc) {
    run.stageEnded = false;
    run.stageTotalMs = Math.round(desc.timing.realTime * 1000);
    run.stageStartMs = performance.now();
    run.stagePausedAccum = 0;

    if (desc.scene) {
      if (desc.scene.tagGroup === 'slack') run.metrics.slackTotal += 1;
      else if (desc.scene.tagGroup === 'calm') run.metrics.calmTotal += 1;
      else run.metrics.speedTotal += 1;
    }

    var state = buildPlayUI(desc);

    // 通用词条：消息弹窗遮挡
    if (desc.modifier && desc.modifier.id === 'MOD_POPUP') {
      var pop = document.createElement('div');
      pop.className = 'fake-popup-toast';
      pop.textContent = '💬 老板：在吗？发我一下那个表';
      el.stageContent.appendChild(pop);
      global.setTimeout(function () { if (pop.parentNode) pop.parentNode.removeChild(pop); }, 950);
    }

    function tick(now) {
      if (!run.active || run.stageEnded) return;
      if (run.paused) {
        run.rafId = global.requestAnimationFrame(tick);
        return;
      }
      var elapsed = now - run.stageStartMs - run.stagePausedAccum;
      var remain = Math.max(0, run.stageTotalMs - elapsed);
      var ratio = remain / run.stageTotalMs;
      el.fuseFill.style.width = (ratio * 100).toFixed(1) + '%';
      el.fuseFill.classList.toggle('is-danger', ratio < 0.30);
      el.fuseTime.textContent = (remain / 1000).toFixed(1) + 's';

      if (typeof state.onTick === 'function') {
        state.onTick(elapsed, remain);
      }

      if (remain <= 0) {
        if (typeof state.onTimeout === 'function') state.onTimeout();
        else finishStage(false, false);
        return;
      }
      run.rafId = global.requestAnimationFrame(tick);
    }
    run.rafId = global.requestAnimationFrame(tick);
  }

  function finishStage(passed, isPerfect) {
    if (run.stageEnded) return;
    run.stageEnded = true;
    clearAllTimers();

    var desc = run.curDesc;
    if (passed) {
      var gained = Engine.calcStageWage(desc, isPerfect, run.streak);
      run.wage += gained;
      run.streak += 1;
      if (desc.scene) {
        if (desc.scene.tagGroup === 'slack') { run.metrics.slackPass += 1; if (isPerfect) run.metrics.perfectSlack += 1; }
        else if (desc.scene.tagGroup === 'calm') run.metrics.calmPass += 1;
        else run.metrics.speedPass += 1;
        if (desc.scene.skeleton === 'timing' && isPerfect) run.metrics.perfectTimingCount += 1;
      }
      AudioFX.playPass(isPerfect);
      updateHud();

      el.stageOverlay.className = 'stage-overlay';
      el.stageOverlay.innerHTML = '<div class="overlay-cmd" style="background:#00D67D;">摸鱼成功 +¥' + gained + '</div>' +
        (isPerfect ? '<div class="overlay-sub">✨ 极限 PERFECT！</div>' : '');

      // 第 15 关准点下班抉择
      if (run.stageIndex === 15 && !run.cleared15) {
        run.cleared15 = true;
        run.wage += Engine.calcClearBonus(run.sanity);
        updateHud();
        run.timerId = global.setTimeout(openShiftClearModal, 750);
        return;
      }

      run.timerId = global.setTimeout(function () {
        run.stageIndex += 1;
        nextStage();
      }, 650);
    } else {
      run.sanity = Math.max(0, run.sanity - 1);
      run.streak = 0;
      updateHud();

      if (run.sanity > 0) {
        AudioFX.playFail();
        el.stageOverlay.className = 'stage-overlay';
        el.stageOverlay.innerHTML = '<div class="overlay-cmd" style="background:#FF3B5C;color:#FFF;">理智 -1！</div>' +
          '<div class="overlay-sub">深呼吸…还剩 ' + run.sanity + ' 点理智</div>';
        run.timerId = global.setTimeout(function () {
          run.stageIndex += 1;
          nextStage();
        }, 780);
      } else {
        // 1.8s 发疯掀桌演出
        AudioFX.playMeltdown();
        var meltLine = desc.isBoss ? desc.boss.meltLine : desc.scene.meltLine;
        el.stageOverlay.className = 'stage-overlay is-meltdown';
        el.stageOverlay.innerHTML = '';
        el.stageOverlay.appendChild(Renderer.createSpriteElement('worker_meltdown', 120));
        var t1 = document.createElement('div');
        t1.className = 'overlay-cmd';
        t1.style.marginTop = '12px';
        t1.textContent = '当场发疯掀桌！';
        var t2 = document.createElement('div');
        t2.className = 'overlay-sub';
        t2.textContent = meltLine;
        el.stageOverlay.appendChild(t1);
        el.stageOverlay.appendChild(t2);

        run.timerId = global.setTimeout(function () {
          endRun(desc);
        }, 1750);
      }
    }
  }

  function openShiftClearModal() {
    openModal('⏰ 18:00 准点下班啦！', function (body) {
      var p = document.createElement('p');
      p.style.fontWeight = '800';
      p.textContent = '恭喜熬过全天 15 关！当前窝囊费已达 ¥' + run.wage + '，你要立刻光速跑路，还是冲刺 3 倍无尽加班费？';
      body.appendChild(p);

      var b1 = document.createElement('button');
      b1.type = 'button';
      b1.className = 'punch-cta';
      b1.style.background = '#00D67D';
      b1.style.color = '#18181B';
      b1.style.marginBottom = '10px';
      b1.textContent = '🏃 光速打卡下班（出诊断书）';
      b1.addEventListener('click', function () {
        closeModal();
        endRun(run.curDesc);
      });

      var b2 = document.createElement('button');
      b2.type = 'button';
      b2.className = 'sub-cta is-yellow';
      b2.style.width = '100%';
      b2.textContent = '🦉 冲刺无尽加班费（冲榜模式）';
      b2.addEventListener('click', function () {
        closeModal();
        run.enteredEndless = true;
        run.stageIndex += 1;
        nextStage();
      });

      body.appendChild(b1);
      body.appendChild(b2);
    }, { closable: false });
  }

  // =========================================================
  // 12 交互骨架 + 3 Boss 玩法实例化
  // =========================================================
  function buildPlayUI(desc) {
    el.stageContent.innerHTML = '';
    var shakeCls = (desc.modifier && desc.modifier.id === 'MOD_SHAKE') ? ' is-shake' : '';
    var stageRng = Engine.createMulberry32(desc.stageSeed);

    if (desc.isBoss) {
      return buildBossUI(desc, shakeCls, stageRng);
    }

    var s = desc.scene;
    var v = desc.variant;
    var head = document.createElement('div');
    head.className = 'mg-header';
    head.innerHTML = '<span>' + s.flavor + '</span><span>Lv.' + v + '</span>';
    el.stageContent.appendChild(head);

    var body = document.createElement('div');
    body.className = 'mg-body';
    el.stageContent.appendChild(body);

    // 1. 单点秒切（按总时长比例缩放巡视窗 + 防挂机 + Lv.3 假弹窗拦截）
    if (s.skeleton === 'switch') {
      var isExcel = false;
      var bossComing = false;
      var excelHoldMs = 0;
      var lastTickMs = 0;
      var popupBlocked = (v >= 3);
      var roleBox = Renderer.createSpriteElement(s.roleKey, 84);
      var statusTxt = document.createElement('div');
      statusTxt.style.fontWeight = '900';
      statusTxt.style.margin = '8px 0';
      statusTxt.textContent = s.realScreen;

      var swBtn = document.createElement('button');
      swBtn.type = 'button';
      swBtn.className = 'mg-btn is-green' + shakeCls;
      swBtn.textContent = popupBlocked ? '❌ 先关掉「砍一刀」弹窗！' : '切换成正经工作表';
      swBtn.addEventListener('click', function () {
        AudioFX.playTap();
        if (popupBlocked) {
          popupBlocked = false;
          swBtn.textContent = '切换成正经工作表';
          return;
        }
        isExcel = !isExcel;
        statusTxt.textContent = isExcel ? s.fakeScreen : s.realScreen;
        swBtn.textContent = isExcel ? '切回摸鱼！' : '切换成正经工作表';
      });
      body.appendChild(roleBox);
      body.appendChild(statusTxt);
      body.appendChild(swBtn);

      return {
        onTick: function (elapsed) {
          var dt = lastTickMs ? (elapsed - lastTickMs) : 16;
          lastTickMs = elapsed;
          if (isExcel) excelHoldMs += dt;

          var p = elapsed / run.stageTotalMs;
          var danger1 = p > 0.22 && p < 0.46;
          var danger2 = v >= 2 && p > 0.62 && p < 0.86;
          var danger = danger1 || danger2;
          if (danger && !bossComing) {
            bossComing = true;
            AudioFX.playAlert();
            statusTxt.style.color = '#FF3B5C';
            statusTxt.textContent = (danger2 ? '⚠️ 回马枪来了！' : '⚠️ 查岗来了！') + (isExcel ? s.fakeScreen : s.realScreen);
          } else if (!danger && bossComing) {
            bossComing = false;
            statusTxt.style.color = '#18181B';
            statusTxt.textContent = isExcel ? s.fakeScreen : s.realScreen;
          }
          if ((p > 0.34 && p < 0.46 && !isExcel) || (v >= 2 && p > 0.74 && p < 0.86 && !isExcel)) {
            finishStage(false, false);
          }
        },
        onTimeout: function () {
          // 防开局直接一直挂机 Excel 躺赢（超 75% 全程空表发呆）
          var campedTooLong = excelHoldMs > run.stageTotalMs * 0.78;
          finishStage(!campedTooLong, !campedTooLong && excelHoldMs < run.stageTotalMs * 0.58);
        }
      };
    }

    // 2. 精准卡点
    if (s.skeleton === 'timing') {
      var clockEl = document.createElement('div');
      clockEl.style.fontSize = '30px';
      clockEl.style.fontWeight = '900';
      clockEl.style.marginBottom = '16px';
      var targetMs = Math.round(run.stageTotalMs * 0.62);
      var winMs = desc.timing.timingWindowMs;

      var tapBtn = document.createElement('button');
      tapBtn.type = 'button';
      tapBtn.className = 'mg-btn is-red' + shakeCls;
      tapBtn.textContent = '👇 准点按下（' + s.targetLabel + '）';
      tapBtn.addEventListener('click', function () {
        var nowElapsed = performance.now() - run.stageStartMs - run.stagePausedAccum;
        var diff = Math.abs(nowElapsed - targetMs);
        if (diff <= winMs + 60) {
          finishStage(true, diff <= 140);
        } else {
          finishStage(false, false);
        }
      });
      body.appendChild(clockEl);
      body.appendChild(tapBtn);

      return {
        onTick: function (elapsed) {
          var diffSec = (elapsed - targetMs) / 1000;
          if (v >= 2 && Math.abs(diffSec) < 0.6 && diffSec < -0.15) {
            clockEl.textContent = '⚠️ 系统补丁遮挡中…';
          } else {
            clockEl.textContent = s.targetLabel + (diffSec >= 0 ? ' +' : ' ') + diffSec.toFixed(2) + 's';
          }
        },
        onTimeout: function () { finishStage(false, false); }
      };
    }

    // 3. 克制+抢答
    if (s.skeleton === 'voiceWait') {
      var doneMs = Math.round(run.stageTotalMs * 0.60);
      var isDone = false;
      var wave = document.createElement('div');
      wave.style.fontSize = '18px';
      wave.style.fontWeight = '900';
      wave.style.marginBottom = '16px';
      wave.textContent = '🎙️ 对方语音播放中…';

      var replyBtn = document.createElement('button');
      replyBtn.type = 'button';
      replyBtn.className = 'mg-btn is-green' + shakeCls;
      replyBtn.textContent = s.actionBtn;
      replyBtn.addEventListener('click', function () {
        if (!isDone) {
          run.metrics.earlyInterrupt += 1;
          finishStage(false, false);
        } else {
          var reaction = (performance.now() - run.stageStartMs - run.stagePausedAccum) - doneMs;
          finishStage(true, reaction <= 420);
        }
      });
      body.appendChild(Renderer.createSpriteElement(s.roleKey, 76));
      body.appendChild(wave);
      body.appendChild(replyBtn);

      return {
        onTick: function (elapsed) {
          if (elapsed >= doneMs) {
            isDone = true;
            wave.textContent = '✅ 语音结束！快回复！';
            wave.style.color = '#00D67D';
          } else if (v >= 2 && elapsed > doneMs * 0.65 && elapsed < doneMs * 0.85) {
            wave.textContent = '…（停顿 0.4s 诈胡！）';
          } else if (elapsed >= doneMs * 0.85) {
            wave.textContent = '💥 ' + s.midBait;
            wave.style.color = '#FF3B5C';
          }
        },
        onTimeout: function () { finishStage(false, false); }
      };
    }

    // 4. 克制忍耐
    if (s.skeleton === 'resist') {
      var trapBtn = document.createElement('button');
      trapBtn.type = 'button';
      trapBtn.className = 'mg-btn is-red' + shakeCls;
      trapBtn.textContent = s.trapText;
      trapBtn.addEventListener('click', function () {
        run.metrics.hitResistTrap = true;
        finishStage(false, false);
      });
      body.appendChild(Renderer.createSpriteElement(s.roleKey, 74));
      body.appendChild(trapBtn);

      if (v >= 3) {
        var calmBtn = document.createElement('button');
        calmBtn.type = 'button';
        calmBtn.className = 'mg-btn is-green';
        calmBtn.style.marginTop = '12px';
        calmBtn.textContent = s.calmText + '（必须点我！）';
        calmBtn.addEventListener('click', function () { finishStage(true, true); });
        body.appendChild(calmBtn);
      }

      return {
        onTick: function (elapsed) {
          if (v >= 2 && elapsed > run.stageTotalMs * 0.42) {
            trapBtn.textContent = s.baitText;
            var dx = Math.sin(elapsed / 180) * 45;
            trapBtn.style.transform = 'translateX(' + dx.toFixed(0) + 'px)';
          }
        },
        onTimeout: function () { finishStage(v < 3, v < 3); }
      };
    }

    // 5. 疯狂连点
    if (s.skeleton === 'mash') {
      var taps = 0;
      var target = desc.timing.tapTarget;
      var lastTapAt = 0;
      var wordEl = document.createElement('div');
      wordEl.style.fontWeight = '900';
      wordEl.style.fontSize = '20px';
      wordEl.style.minHeight = '28px';
      var progEl = document.createElement('div');
      progEl.style.fontWeight = '800';
      progEl.textContent = '0 / ' + target;

      var mashBtn = document.createElement('button');
      mashBtn.type = 'button';
      mashBtn.className = 'mg-btn is-blue' + shakeCls;
      mashBtn.textContent = '👆 狂点！';
      mashBtn.addEventListener('click', function () {
        var now = performance.now();
        if (now - lastTapAt < 45) return;
        lastTapAt = now;
        taps += 1;
        AudioFX.playTap();
        wordEl.textContent = s.buzzwords[taps % s.buzzwords.length] + '！';
        progEl.textContent = taps + ' / ' + target;
        if (taps >= target) {
          var elapsedSec = Math.max(0.5, (now - run.stageStartMs - run.stagePausedAccum) / 1000);
          run.metrics.cpsList.push(taps / elapsedSec);
          finishStage(true, true);
        }
      });
      body.appendChild(Renderer.createSpriteElement(s.propKey, 72));
      body.appendChild(wordEl);
      body.appendChild(progEl);
      body.appendChild(mashBtn);
      return { onTimeout: function () { finishStage(false, false); } };
    }

    // 6. 左右滑躲避（使用确定性 stageRng，保证每日/PK 一致）
    if (s.skeleton === 'dodge') {
      var lane = 1;
      var hazardLane = Math.floor(stageRng() * 3);
      var curved = false;
      var hint = document.createElement('div');
      hint.style.fontWeight = '900';
      hint.style.marginBottom = '10px';
      hint.textContent = '⚠️ ' + s.hazardText + ' 正在砸向第 ' + (hazardLane + 1) + ' 泳道！';

      var row = document.createElement('div');
      row.style.display = 'flex';
      row.style.width = '100%';
      row.style.justifyContent = 'space-around';

      var lanes = [0, 1, 2].map(function (idx) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mg-btn';
        btn.style.padding = '16px 14px';
        btn.textContent = idx === lane ? '🪑 我' : '空位';
        btn.addEventListener('click', function () {
          AudioFX.playTap();
          lane = idx;
          lanes.forEach(function (b, j) { b.textContent = j === lane ? '🪑 我' : '空位'; });
        });
        row.appendChild(btn);
        return btn;
      });
      body.appendChild(Renderer.createSpriteElement(s.propKey, 70));
      body.appendChild(hint);
      body.appendChild(row);

      return {
        onTick: function (elapsed) {
          if (v >= 2 && !curved && elapsed > run.stageTotalMs * 0.45) {
            curved = true;
            hazardLane = (hazardLane + (stageRng() < 0.5 ? 1 : 2)) % 3;
            AudioFX.playAlert();
            hint.textContent = '🌀 拐弯追杀！快躲第 ' + (hazardLane + 1) + ' 泳道！';
          }
        },
        onTimeout: function () {
          finishStage(lane !== hazardLane, lane !== hazardLane);
        }
      };
    }

    // 7. 长按稳控（避免 Pointer/Touch 双触发，注册 window 释放防粘连）
    if (s.skeleton === 'holdBalance') {
      var holding = false;
      var holdMs = 0;
      var needMs = Math.round(desc.timing.holdRequired * 1000);
      var meter = document.createElement('div');
      meter.style.fontSize = '18px';
      meter.style.fontWeight = '900';
      meter.style.marginBottom = '12px';
      meter.textContent = '稳住进度：0%';

      var holdBtn = document.createElement('button');
      holdBtn.type = 'button';
      holdBtn.className = 'mg-btn is-green' + shakeCls;
      holdBtn.textContent = s.btnLabel;
      var startH = function (e) { e.preventDefault(); holding = true; };
      var stopH = function () { holding = false; };
      if (global.PointerEvent) {
        holdBtn.addEventListener('pointerdown', startH);
        holdBtn.addEventListener('pointerleave', stopH);
        global.addEventListener('pointerup', stopH);
        global.addEventListener('pointercancel', stopH);
        run.cleanupStage = function () {
          global.removeEventListener('pointerup', stopH);
          global.removeEventListener('pointercancel', stopH);
        };
      } else {
        holdBtn.addEventListener('touchstart', startH, { passive: false });
        global.addEventListener('touchend', stopH);
        global.addEventListener('touchcancel', stopH);
        run.cleanupStage = function () {
          global.removeEventListener('touchend', stopH);
          global.removeEventListener('touchcancel', stopH);
        };
      }

      body.appendChild(Renderer.createSpriteElement(s.propKey, 76));
      body.appendChild(meter);
      body.appendChild(holdBtn);

      var lastT = 0;
      return {
        onTick: function (elapsed) {
          var dt = lastT ? (elapsed - lastT) : 16;
          lastT = elapsed;
          if (holding) holdMs += dt;
          else holdMs = Math.max(0, holdMs - dt * (v >= 2 ? 0.5 : 0.2));
          var pct = Math.min(100, Math.round((holdMs / needMs) * 100));
          meter.textContent = '稳住进度：' + pct + '%';
          if (pct >= 100) finishStage(true, true);
        },
        onTimeout: function () { finishStage(holdMs >= needMs * 0.85, false); }
      };
    }

    // 8. 迷宫走位 / 10. 滑块拒接
    if (s.skeleton === 'maze' || s.skeleton === 'swipeReject') {
      var isSwipe = s.skeleton === 'swipeReject';
      var steps = 0;
      var needSteps = isSwipe ? (v >= 2 ? 4 : 3) : (v >= 2 ? 5 : 4);
      var card = document.createElement('div');
      card.style.padding = '14px';
      card.style.border = '2.5px solid #18181B';
      card.style.borderRadius = '14px';
      card.style.background = '#FFE033';
      card.style.fontWeight = '900';
      card.style.marginBottom = '12px';
      card.textContent = isSwipe ? s.cardTitle : ('避开「' + s.hazardLabel + '」冲向安全区');

      var actBtn = document.createElement('button');
      actBtn.type = 'button';
      actBtn.className = 'mg-btn is-blue' + shakeCls;
      actBtn.textContent = (isSwipe ? '⬅️ 划走丢进垃圾桶' : '🏃 绕行一步') + ' (0/' + needSteps + ')';
      actBtn.addEventListener('click', function () {
        AudioFX.playTap();
        steps += 1;
        actBtn.textContent = (isSwipe ? '⬅️ 划走丢进垃圾桶' : '🏃 绕行一步') + ' (' + steps + '/' + needSteps + ')';
        if (steps >= needSteps) finishStage(true, true);
      });
      body.appendChild(Renderer.createSpriteElement(s.roleKey, 72));
      body.appendChild(card);
      body.appendChild(actBtn);
      return { onTimeout: function () { finishStage(false, false); } };
    }

    // 9. 涂抹擦除（必须按下拖动或点击才生效，防鼠标悬停误过）
    if (s.skeleton === 'erase') {
      var rubs = 0;
      var rubbing = false;
      var targetRubs = v >= 2 ? 7 : 5;
      var box = document.createElement('div');
      box.className = 'mg-btn is-red';
      box.textContent = '🧽 按住涂抹：' + s.eraseLabel + ' (0%)';
      var onRubDown = function () { rubbing = true; };
      var onRubUp = function () { rubbing = false; };
      box.addEventListener('pointerdown', onRubDown);
      global.addEventListener('pointerup', onRubUp);
      run.cleanupStage = function () {
        global.removeEventListener('pointerup', onRubUp);
      };
      box.addEventListener('pointermove', function () {
        if (!rubbing) return;
        rubs += 1;
        box.textContent = '🧽 已擦除 ' + Math.min(100, Math.round((rubs / (targetRubs * 3)) * 100)) + '%';
        if (rubs >= targetRubs * 3) finishStage(true, true);
      });
      box.addEventListener('click', function () {
        rubs += 3;
        AudioFX.playTap();
        box.textContent = '🧽 已擦除 ' + Math.min(100, Math.round((rubs / (targetRubs * 3)) * 100)) + '%';
        if (rubs >= targetRubs * 3) finishStage(true, true);
      });
      body.appendChild(Renderer.createSpriteElement(s.roleKey, 76));
      body.appendChild(box);
      return { onTimeout: function () { finishStage(false, false); } };
    }

    // 11. 装死静止（P0 修复：用 run.cleanupStage 确保早死也能移除监听，绝不泄漏到下一关！）
    if (s.skeleton === 'freeze') {
      var msg = document.createElement('div');
      msg.style.fontSize = '18px';
      msg.style.fontWeight = '900';
      msg.style.marginTop = '12px';
      msg.textContent = '🤫 ' + s.alertText + '（别碰屏幕！）';
      var onTouch = function () { finishStage(false, false); };
      el.stageContent.addEventListener('pointerdown', onTouch);
      run.cleanupStage = function () {
        el.stageContent.removeEventListener('pointerdown', onTouch);
      };
      body.appendChild(Renderer.createSpriteElement(s.roleKey, 86));
      body.appendChild(msg);
      return {
        onTimeout: function () {
          finishStage(true, true);
        }
      };
    }

    // 12. spotReal 真假辨识（确定性 Fisher-Yates 洗牌 + Chrome 61 兼容布局）
    var opts = s.options.map(function (label, idx) {
      return { label: label, isCorrect: idx === s.correctIndex };
    });
    for (var fi = opts.length - 1; fi > 0; fi -= 1) {
      var fj = Math.floor(stageRng() * (fi + 1));
      var tmp = opts[fi];
      opts[fi] = opts[fj];
      opts[fj] = tmp;
    }
    var grid = document.createElement('div');
    grid.className = 'spot-grid';
    opts.forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'mg-btn';
      b.textContent = o.label;
      b.addEventListener('click', function () {
        finishStage(o.isCorrect, o.isCorrect);
      });
      grid.appendChild(b);
    });
    body.appendChild(Renderer.createSpriteElement(s.roleKey, 70));
    body.appendChild(grid);
    return { onTimeout: function () { finishStage(false, false); } };
  }

  // 3 个差异化多段 Boss 战
  function buildBossUI(desc, shakeCls, stageRng) {
    var boss = desc.boss;
    var head = document.createElement('div');
    head.className = 'mg-header';
    head.style.background = '#FFE4E6';
    head.innerHTML = '<span>🔥 ' + boss.name + '</span><span>BOSS 战</span>';
    el.stageContent.appendChild(head);

    var body = document.createElement('div');
    body.className = 'mg-body';
    el.stageContent.appendChild(body);

    var titleEl = document.createElement('div');
    titleEl.style.fontSize = '16px';
    titleEl.style.fontWeight = '900';
    titleEl.style.margin = '8px 0';
    titleEl.style.textAlign = 'center';

    var area = document.createElement('div');
    area.style.width = '100%';
    area.style.display = 'flex';
    area.style.flexDirection = 'column';
    area.style.alignItems = 'center';

    body.appendChild(Renderer.createSpriteElement(boss.roleKey, 76));
    body.appendChild(titleEl);
    body.appendChild(area);

    // BOSS01: 午休保卫战（阶段1 挑出并甩飞3张奇葩红单、别删绿加餐单 → 阶段2 狂点6下干饭）
    if (boss.id === 'BOSS01') {
      var badCleared = 0;
      var eatTaps = 0;
      function renderB1P1() {
        titleEl.textContent = '阶段 1/2：点掉奇葩红单 (' + badCleared + '/3)，别碰绿色加餐单！';
        area.innerHTML = '';
        var row = document.createElement('div');
        row.className = 'spot-grid';
        var badLabels = ['五彩斑斓的黑', '今晚全量上线', '顺便做元宇宙'];
        var items = [
          { txt: '❌ ' + badLabels[badCleared % 3], isBad: true },
          { txt: '✅ 老板请加餐', isBad: false }
        ];
        if (stageRng() < 0.5) items.reverse();
        items.forEach(function (it) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'mg-btn ' + (it.isBad ? 'is-red' : 'is-green');
          btn.textContent = it.txt;
          btn.addEventListener('click', function () {
            if (!it.isBad) { finishStage(false, false); return; }
            AudioFX.playTap();
            badCleared += 1;
            if (badCleared >= 3) renderB1P2();
            else renderB1P1();
          });
          row.appendChild(btn);
        });
        area.appendChild(row);
      }
      function renderB1P2() {
        AudioFX.playAlert();
        titleEl.textContent = '阶段 2/2：外卖要凉了！狂点炫完猪脚饭！';
        area.innerHTML = '';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mg-btn is-green' + shakeCls;
        btn.textContent = '🍱 炫饭！(0/6)';
        btn.addEventListener('click', function () {
          AudioFX.playTap();
          eatTaps += 1;
          btn.textContent = '🍱 炫饭！(' + eatTaps + '/6)';
          if (eatTaps >= 6) finishStage(true, true);
        });
        area.appendChild(btn);
      }
      renderB1P1();
      return { onTimeout: function () { finishStage(false, false); } };
    }

    // BOSS02: HR 团建破冰（阶段1 拒接3个尴尬游戏 → 阶段2 按住敷衍鼓掌1.3s溜走）
    if (boss.id === 'BOSS02') {
      var rejected = 0;
      var clapHolding = false;
      var clapMs = 0;
      var inPhase2 = false;
      var clapBtn = null;
      function renderB2P1() {
        titleEl.textContent = '阶段 1/2：拒接 HR 尴尬破冰游戏！';
        area.innerHTML = '';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mg-btn is-red' + shakeCls;
        btn.textContent = '🙅 拒绝尴尬才艺 (' + rejected + '/3)';
        btn.addEventListener('click', function () {
          AudioFX.playTap();
          rejected += 1;
          if (rejected >= 3) renderB2P2();
          else btn.textContent = '🙅 拒绝尴尬才艺 (' + rejected + '/3)';
        });
        area.appendChild(btn);
      }
      function renderB2P2() {
        inPhase2 = true;
        AudioFX.playAlert();
        titleEl.textContent = '阶段 2/2：长按敷衍鼓掌，趁机溜出会议室！';
        area.innerHTML = '';
        clapBtn = document.createElement('button');
        clapBtn.type = 'button';
        clapBtn.className = 'mg-btn is-green';
        clapBtn.textContent = '👏 按住鼓掌 (0%)';
        var onDown = function (e) { e.preventDefault(); clapHolding = true; };
        var onUp = function () { clapHolding = false; };
        clapBtn.addEventListener('pointerdown', onDown);
        global.addEventListener('pointerup', onUp);
        run.cleanupStage = function () { global.removeEventListener('pointerup', onUp); };
        area.appendChild(clapBtn);
      }
      renderB2P1();
      var lastB2 = 0;
      return {
        onTick: function (elapsed) {
          var dt = lastB2 ? (elapsed - lastB2) : 16;
          lastB2 = elapsed;
          if (inPhase2 && clapHolding) {
            clapMs += dt;
            var pct = Math.min(100, Math.round((clapMs / 1300) * 100));
            if (clapBtn) clapBtn.textContent = '👏 按住鼓掌 (' + pct + '%)';
            if (pct >= 100) finishStage(true, true);
          }
        },
        onTimeout: function () { finishStage(false, false); }
      };
    }

    // BOSS03: 17:59 突然拉会（阶段1 找出真拒接键 → 阶段2 死按强关电脑1.2s → 阶段3 冲刺3步过闸机）
    var b3Phase = 1;
    var powerHold = false;
    var powerMs = 0;
    var powerBtn = null;
    var dashSteps = 0;
    function renderB3P1() {
      titleEl.textContent = '危机 1/3：从弹窗阵中点出唯一真拒接键！';
      area.innerHTML = '';
      var g = document.createElement('div');
      g.className = 'spot-grid';
      var list = [
        { txt: '已在地铁无信号', ok: true },
        { txt: '马上参加会议', ok: false },
        { txt: '志愿通宵加班', ok: false },
        { txt: '热爱公司文化', ok: false }
      ];
      for (var i = list.length - 1; i > 0; i -= 1) {
        var j = Math.floor(stageRng() * (i + 1));
        var t = list[i]; list[i] = list[j]; list[j] = t;
      }
      list.forEach(function (it) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'mg-btn';
        b.textContent = it.txt;
        b.addEventListener('click', function () {
          if (!it.ok) { finishStage(false, false); return; }
          AudioFX.playTap();
          renderB3P2();
        });
        g.appendChild(b);
      });
      area.appendChild(g);
    }
    function renderB3P2() {
      b3Phase = 2;
      AudioFX.playAlert();
      titleEl.textContent = '危机 2/3：别管未保存表格！死按关机键！';
      area.innerHTML = '';
      powerBtn = document.createElement('button');
      powerBtn.type = 'button';
      powerBtn.className = 'mg-btn is-red';
      powerBtn.textContent = '⏻ 按住强行关机 (0%)';
      var onDown = function (e) { e.preventDefault(); powerHold = true; };
      var onUp = function () { powerHold = false; powerMs = 0; if (powerBtn) powerBtn.textContent = '⏻ 松手重来！(0%)'; };
      powerBtn.addEventListener('pointerdown', onDown);
      global.addEventListener('pointerup', onUp);
      run.cleanupStage = function () { global.removeEventListener('pointerup', onUp); };
      area.appendChild(powerBtn);
    }
    function renderB3P3() {
      b3Phase = 3;
      AudioFX.playAlert();
      titleEl.textContent = '危机 3/3：冲出 18:00:00 闸机门！';
      area.innerHTML = '';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mg-btn is-green' + shakeCls;
      btn.textContent = '🏃 冲过闸机！(0/3)';
      btn.addEventListener('click', function () {
        AudioFX.playTap();
        dashSteps += 1;
        btn.textContent = '🏃 冲过闸机！(' + dashSteps + '/3)';
        if (dashSteps >= 3) finishStage(true, true);
      });
      area.appendChild(btn);
    }
    renderB3P1();
    var lastB3 = 0;
    return {
      onTick: function (elapsed) {
        var dt = lastB3 ? (elapsed - lastB3) : 16;
        lastB3 = elapsed;
        if (b3Phase === 2 && powerHold) {
          powerMs += dt;
          var pct = Math.min(100, Math.round((powerMs / 1200) * 100));
          if (powerBtn) powerBtn.textContent = '⏻ 强行关机中 (' + pct + '%)';
          if (pct >= 100) renderB3P3();
        }
      },
      onTimeout: function () { finishStage(false, false); }
    };
  }

  // =========================================================
  // 结算、出片、02/03/06 通用系统弹窗
  // =========================================================
  function endRun(lastDesc) {
    clearAllTimers();
    run.active = false;
    var stagesCleared = run.sanity > 0 ? run.stageIndex : Math.max(0, run.stageIndex - 1);
    var tagInput = {
      slackTotal: run.metrics.slackTotal,
      slackPass: run.metrics.slackPass,
      perfectSlack: run.metrics.perfectSlack,
      calmTotal: run.metrics.calmTotal,
      calmPass: run.metrics.calmPass,
      speedTotal: run.metrics.speedTotal,
      speedPass: run.metrics.speedPass,
      hitResistTrap: run.metrics.hitResistTrap,
      earlyInterrupt: run.metrics.earlyInterrupt,
      cpsList: run.metrics.cpsList,
      maxPhaseIdx: run.metrics.maxPhaseIdx,
      sanityLeft: run.sanity,
      enteredEndless: run.enteredEndless
    };
    var tags = Engine.computeBehaviorTags(tagInput);
    var diag = Engine.resolveDiagnosis({
      cleared15: run.cleared15,
      sanityLeft: run.sanity,
      stagesCleared: stagesCleared,
      fatalStageIndex: run.stageIndex,
      fatalSkeleton: lastDesc && lastDesc.scene ? lastDesc.scene.skeleton : '',
      fatalIsBoss: !!(lastDesc && lastDesc.isBoss),
      tags: tags,
      perfectTimingCount: run.metrics.perfectTimingCount
    });

    var tierInfo = Engine.resolveTier(run.wage);
    var pkCode = Engine.encodeChallengeCode(run.seed, run.wage);
    var modeLabel = run.mode === 'daily' ? '今日同款班次' : (run.mode === 'pk' ? '同工位 PK 局' : '今日摸鱼班次');

    lastReport = {
      wage: run.wage,
      stagesCleared: stagesCleared,
      diagnosis: diag,
      tags: tags,
      tierName: tierInfo.tier.name,
      nextTierDiff: tierInfo.nextDiff,
      rankText: '估算超越 ' + tierInfo.percentile + '% 打工人',
      pkCode: pkCode,
      modeLabel: modeLabel
    };

    // 更新存档统计
    profile.achievements.counters.totalRuns += 1;
    if (run.cleared15 && run.sanity > 0) {
      profile.achievements.counters.totalClears += 1;
      if (run.sanity >= 3) profile.achievements.counters.perfectClearCount += 1;
    } else {
      profile.achievements.counters.totalMeltdowns += 1;
      if (lastDesc && lastDesc.scene && lastDesc.scene.skeleton === 'resist' && tags.RB >= 60) {
        profile.achievements.counters.rebelMeltCount += 1;
      }
    }
    profile.achievements.counters.totalWage += run.wage;
    profile.achievements.counters.maxStages = Math.max(profile.achievements.counters.maxStages, stagesCleared);

    if (profile.compendium.unlockedIds.indexOf(diag.id) === -1) {
      profile.compendium.unlockedIds.push(diag.id);
      profile.compendium.newIds.push(diag.id);
    }
    profile.achievements.counters.baseDexCount = profile.compendium.unlockedIds.filter(function (id) {
      return id.indexOf('E') !== 0;
    }).length;

    if (run.wage > profile.ranking.bestScore) {
      profile.ranking.bestScore = run.wage;
      profile.ranking.bestTierIndex = tierInfo.index;
    }

    var dateKey = Engine.getBeijingDateKey();
    if (run.mode === 'daily') {
      if (profile.ranking.dailyBestDate !== dateKey) {
        var isConsecutive = Engine.isYesterdayBeijing(profile.ranking.dailyBestDate, dateKey);
        profile.ranking.dailyBestDate = dateKey;
        profile.ranking.dailyBestScore = run.wage;
        profile.ranking.dailyStreak = isConsecutive ? (profile.ranking.dailyStreak + 1) : 1;
      } else {
        profile.ranking.dailyBestScore = Math.max(profile.ranking.dailyBestScore, run.wage);
      }
    }

    if (run.mode === 'pk' && pendingPk && run.wage > pendingPk.challengerScore) {
      profile.growth.pkWins += 1;
    }

    persistProfile();

    // 提交榜单
    if (rankSupported && run.wage > 0) {
      var clamped = Engine.clampRankScore(run.wage);
      Bridge.submitScore(run.mode === 'daily' ? 2 : 1, clamped);
    }

    renderResultScreen(lastReport, tierInfo);
    showScreen('RESULT');

    // 03 情绪峰值胶囊关注浮层（每会话最多 1 次，且在通关或解锁稀有诊断书时）
    if (!profile.growth.followGuideMuted && !followShownThisSession && (run.cleared15 || diag.rarity === 'SSR')) {
      followShownThisSession = true;
      global.setTimeout(function () {
        el.followOverlay.classList.remove('is-hidden');
      }, 600);
    }
  }

  function renderResultScreen(rep, tierInfo) {
    el.resRarity.textContent = rep.diagnosis.rarity + ' 诊断';
    el.resRarity.style.background = rep.diagnosis.color;
    el.resModeTag.textContent = rep.modeLabel;
    el.resSpriteSlot.innerHTML = '';
    el.resSpriteSlot.appendChild(Renderer.createSpriteElement(rep.diagnosis.branch === 'meltdown' ? 'worker_meltdown' : 'worker_victory', 76));
    el.resDiagName.textContent = rep.diagnosis.name;
    el.resWage.textContent = '窝囊费 ¥' + rep.wage + '（闯过 ' + rep.stagesCleared + ' 关）';
    el.resTierInfo.textContent = '段位：' + tierInfo.tier.name + (tierInfo.nextTier ? ' · 距下档差 ¥' + tierInfo.nextDiff : ' · 已登顶！');

    el.resTagsGrid.innerHTML =
      '<div class="tag-mini"><span>摸鱼力</span><span>' + rep.tags.SL + '</span></div>' +
      '<div class="tag-mini"><span>忍耐力</span><span>' + rep.tags.PA + '</span></div>' +
      '<div class="tag-mini"><span>反骨值</span><span>' + rep.tags.RB + '</span></div>' +
      '<div class="tag-mini"><span>手速值</span><span>' + rep.tags.SP + '</span></div>';

    el.resPrescription.textContent = '📋 医嘱：' + rep.diagnosis.prescription;
    el.resPkCode.textContent = rep.pkCode;
    el.resToast.classList.add('is-hidden');
  }

  function showResultToast(msg) {
    el.resToast.textContent = msg;
    el.resToast.classList.remove('is-hidden');
  }

  function setShareButtonsDisabled(disabled) {
    actionBusy = disabled;
    el.btnSavePoster.disabled = disabled;
    el.btnShareCard.disabled = disabled;
    el.btnPostNote.disabled = disabled;
  }

  function buildNoteDraft(rep) {
    var tpl = Catalog.NOTE_TEMPLATES[Math.floor(Math.random() * Catalog.NOTE_TEMPLATES.length)];
    var dexCount = profile.compendium.unlockedIds.length;
    var fill = function (str) {
      return str.replace(/\{diagName\}/g, rep.diagnosis.name)
        .replace(/\{wage\}/g, String(rep.wage))
        .replace(/\{stages\}/g, String(rep.stagesCleared))
        .replace(/\{dex\}/g, String(dexCount));
    };
    return { title: fill(tpl.title).slice(0, 20), content: fill(tpl.content).slice(0, 1000) };
  }

  // Modal 控制（支持 closable: false 防 Stage 15 抉择软锁）
  function openModal(title, builder, opts) {
    var closable = !(opts && opts.closable === false);
    el.modalTitle.textContent = title;
    el.modalClose.classList.toggle('is-hidden', !closable);
    el.modalBody.innerHTML = '';
    builder(el.modalBody);
    el.modalBackdrop.classList.remove('is-hidden');
  }
  function closeModal() {
    el.modalBackdrop.classList.add('is-hidden');
    el.modalClose.classList.remove('is-hidden');
    refreshHomeStats();
  }

  function openDexModal(filterBranch) {
    var activeFilter = filterBranch || 'all';
    profile.compendium.newIds = [];
    persistProfile();
    openModal('📋 职场精神状态病历墙 (' + profile.compendium.unlockedIds.length + '/14)', function (body) {
      var tabs = document.createElement('div');
      tabs.className = 'dex-tabs';
      var tabDefs = [
        { key: 'all', label: '全部' },
        { key: 'clear', label: '准点下班' },
        { key: 'meltdown', label: '当场发疯' },
        { key: 'secret', label: '暗号彩蛋' }
      ];
      tabDefs.forEach(function (td) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'dex-tab-btn' + (activeFilter === td.key ? ' is-active' : '');
        b.textContent = td.label;
        b.addEventListener('click', function () { openDexModal(td.key); });
        tabs.appendChild(b);
      });
      body.appendChild(tabs);

      Catalog.DIAGNOSES.forEach(function (d) {
        if (activeFilter !== 'all' && d.branch !== activeFilter) return;
        var unlocked = profile.compendium.unlockedIds.indexOf(d.id) !== -1;
        var card = document.createElement('div');
        card.style.cssText = 'border:2px solid #18181B;border-radius:10px;padding:8px 10px;margin-bottom:8px;background:' + (unlocked ? '#FFF' : '#F1F5F9') + ';';
        var h = document.createElement('div');
        h.style.fontWeight = '900';
        h.textContent = unlocked ? '[' + d.rarity + '] ' + d.name : '🔒 ???（未解锁）';
        var desc = document.createElement('div');
        desc.style.cssText = 'font-size:12px;color:#475569;margin-top:4px;';
        desc.textContent = unlocked ? d.prescription : '线索：' + d.clue;
        card.appendChild(h);
        card.appendChild(desc);
        body.appendChild(card);
      });
      var teaser = document.createElement('div');
      teaser.style.cssText = 'padding:8px;background:#FEF9C3;border:2px dashed #18181B;border-radius:10px;font-size:12px;font-weight:700;';
      teaser.textContent = '📢 下期连载预告：期末周学生版 & 春节防催婚关卡开发中！点右上角「··· → 关注」第一时间体验~';
      body.appendChild(teaser);
    });
  }

  function openAchModal() {
    openModal('🏅 职场成就（渐进解锁）', function (body) {
      var list = Engine.evaluateAchievements(profile.achievements.counters, profile.achievements.claimedIds);
      list.forEach(function (item) {
        var row = document.createElement('div');
        row.style.cssText = 'border:2px solid #18181B;border-radius:10px;padding:8px 10px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;background:#FFF;';
        var left = document.createElement('div');
        var t = document.createElement('div');
        t.style.fontWeight = '900';
        t.textContent = item.ach.badge + ' ' + (item.hiddenMasked ? '隐藏成就 ???' : item.ach.title);
        var d = document.createElement('div');
        d.style.cssText = 'font-size:12px;color:#475569;';
        d.textContent = item.hiddenMasked ? '达成神秘条件后自动揭晓' : item.ach.desc + ' (' + item.currentVal + '/' + item.ach.targetVal + ')';
        left.appendChild(t);
        left.appendChild(d);
        row.appendChild(left);
        if (item.completed && !item.claimed) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'mg-btn is-yellow';
          btn.style.cssText = 'padding:6px 10px;font-size:12px;';
          btn.textContent = '领取';
          btn.addEventListener('click', function () {
            profile.achievements.claimedIds.push(item.ach.id);
            persistProfile();
            openAchModal();
          });
          row.appendChild(btn);
        } else if (item.claimed) {
          var tag = document.createElement('span');
          tag.style.cssText = 'font-size:12px;font-weight:800;color:#00D67D;';
          tag.textContent = '已达成 ✓';
          row.appendChild(tag);
        }
        body.appendChild(row);
      });
    });
  }

  function openSecretCodeModal() {
    openModal('🎁 工位神秘暗号', function (body) {
      var tip = document.createElement('p');
      tip.textContent = '前往作者小红书主页「置顶笔记」寻找今日暗号，可解锁 2 张隐藏 SSR 诊断书！';
      var inp = document.createElement('input');
      inp.type = 'text';
      inp.placeholder = '输入暗号（如 MOYU666）';
      inp.style.cssText = 'width:100%;height:40px;border:2px solid #18181B;border-radius:10px;padding:0 10px;font-size:15px;font-weight:800;margin-bottom:10px;';
      var msg = document.createElement('div');
      msg.style.cssText = 'font-size:12px;font-weight:800;margin-bottom:8px;';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'punch-cta';
      btn.style.height = '44px';
      btn.style.fontSize = '15px';
      btn.textContent = '立即兑换';
      btn.addEventListener('click', function () {
        var res = Engine.redeemSecretCode(inp.value, profile.compendium.unlockedIds, profile.growth.redeemedCodes);
        msg.textContent = res.message;
        msg.style.color = res.ok ? '#00D67D' : '#FF3B5C';
        if (res.ok) {
          profile.compendium.unlockedIds = res.unlockedDiagIds;
          profile.growth.redeemedCodes = res.redeemedCodes;
          if (profile.compendium.newIds.indexOf(res.diagId) === -1) profile.compendium.newIds.push(res.diagId);
          persistProfile();
        }
      });
      body.appendChild(tip);
      body.appendChild(inp);
      body.appendChild(msg);
      body.appendChild(btn);
    });
  }

  function openPkCodeModal() {
    openModal('⚔️ 输入工位挑战码 PK', function (body) {
      var inp = document.createElement('input');
      inp.type = 'text';
      inp.maxLength = 6;
      inp.placeholder = '输入 6 位挑战码';
      inp.style.cssText = 'width:100%;height:42px;border:2px solid #18181B;border-radius:10px;padding:0 10px;font-size:16px;font-weight:900;text-transform:uppercase;margin-bottom:10px;';
      var err = document.createElement('div');
      err.style.cssText = 'color:#FF3B5C;font-size:12px;font-weight:800;margin-bottom:8px;';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'punch-cta';
      btn.style.height = '44px';
      btn.style.fontSize = '15px';
      btn.textContent = '接受同工位挑战！';
      btn.addEventListener('click', function () {
        var decoded = Engine.decodeChallengeCode(inp.value);
        if (!decoded) {
          err.textContent = '挑战码无效，请核对 6 位字母数字~';
          return;
        }
        pendingPk = decoded;
        closeModal();
        startRun('pk', decoded.seed);
      });
      body.appendChild(inp);
      body.appendChild(err);
      body.appendChild(btn);
    });
  }

  function openRankModal(board) {
    var b = board || 1;
    var seq = ++rankReqSeq;
    openModal(b === 2 ? '🏆 今日同款班次榜' : '🏆 窝囊费富豪榜', function (body) {
      var tabs = document.createElement('div');
      tabs.style.cssText = 'display:flex;margin-bottom:10px;';
      var t1 = document.createElement('button');
      t1.className = 'sub-cta' + (b === 1 ? ' is-yellow' : '');
      t1.textContent = '总窝囊费榜';
      t1.addEventListener('click', function () { openRankModal(1); });
      var t2 = document.createElement('button');
      t2.className = 'sub-cta' + (b === 2 ? ' is-yellow' : '');
      t2.style.marginLeft = '8px';
      t2.textContent = '今日同班次';
      t2.addEventListener('click', function () { openRankModal(2); });
      tabs.appendChild(t1);
      tabs.appendChild(t2);
      body.appendChild(tabs);

      var listBox = document.createElement('div');
      listBox.textContent = '加载中…';
      body.appendChild(listBox);

      Bridge.fetchLeaderboard(b, b === 2 ? 'day' : 'all').then(function (res) {
        if (seq !== rankReqSeq) return;
        if (!res.ok || !res.list || res.list.length === 0) {
          listBox.textContent = '暂无上榜数据，快去冲一局吧！';
          return;
        }
        listBox.innerHTML = '';
        res.list.slice(0, 20).forEach(function (row, idx) {
          var item = document.createElement('div');
          item.style.cssText = 'display:flex;justify-content:space-between;padding:6px 4px;border-bottom:1px solid #E2E8F0;font-weight:700;';
          var leftSpan = document.createElement('span');
          leftSpan.textContent = '#' + (idx + 1) + ' ' + String(row.nickname || '匿名打工人');
          var rightSpan = document.createElement('span');
          rightSpan.textContent = '¥' + String(row.score || 0);
          item.appendChild(leftSpan);
          item.appendChild(rightSpan);
          listBox.appendChild(item);
        });
      });
    });
  }

  // =========================================================
  // 生命周期与事件绑定（P0 修复：精确累计切后台耗时 + 清理防重叠）
  // =========================================================
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      AudioFX.suspendForBackground();
      if (run.resumeTimerId) {
        global.clearInterval(run.resumeTimerId);
        run.resumeTimerId = 0;
        el.resumeGuard.classList.add('is-hidden');
      }
      if (run.active && !run.stageEnded && !run.paused) {
        run.paused = true;
        run.pauseStartMs = performance.now();
      }
    } else if (run.active && run.paused) {
      if (run.resumeTimerId) {
        global.clearInterval(run.resumeTimerId);
        run.resumeTimerId = 0;
      }
      el.resumeGuard.classList.remove('is-hidden');
      var t = 0.8;
      el.resumeSec.textContent = t.toFixed(1);
      run.resumeTimerId = global.setInterval(function () {
        t -= 0.2;
        if (t <= 0) {
          global.clearInterval(run.resumeTimerId);
          run.resumeTimerId = 0;
          el.resumeGuard.classList.add('is-hidden');
          if (run.pauseStartMs > 0) {
            run.stagePausedAccum += (performance.now() - run.pauseStartMs);
            run.pauseStartMs = 0;
          }
          run.paused = false;
        } else {
          el.resumeSec.textContent = t.toFixed(1);
        }
      }, 200);
    }
  });

  function syncViewportHeight() {
    var h = (global.visualViewport && global.visualViewport.height) || global.innerHeight;
    if (h && h > 0) {
      document.documentElement.style.setProperty('--app-height', Math.round(h) + 'px');
    }
  }

  function bindEvents() {
    if (global.visualViewport) {
      global.visualViewport.addEventListener('resize', syncViewportHeight);
    }
    global.addEventListener('resize', syncViewportHeight);

    el.btnMute.addEventListener('click', function () {
      AudioFX.setMuted(!AudioFX.isMuted());
      el.btnMute.textContent = AudioFX.isMuted() ? '🔇' : '🔊';
    });
    el.btnStartNormal.addEventListener('click', function () { startRun('normal'); });
    el.btnStartDaily.addEventListener('click', function () { startRun('daily'); });
    el.btnOpenPk.addEventListener('click', openPkCodeModal);
    el.btnPkCancel.addEventListener('click', function () { pendingPk = null; refreshHomeStats(); });
    el.btnOpenDex.addEventListener('click', function () { openDexModal('all'); });
    el.btnOpenAch.addEventListener('click', openAchModal);
    el.btnOpenCode.addEventListener('click', openSecretCodeModal);
    el.btnOpenRank.addEventListener('click', function () { openRankModal(1); });
    el.modalClose.addEventListener('click', closeModal);

    el.btnSavePoster.addEventListener('click', async function () {
      if (!lastReport || actionBusy) return;
      setShareButtonsDisabled(true);
      try {
        var r = await Bridge.saveImageToAlbum(Renderer.generatePosterDataUrl(lastReport));
        showResultToast(r.message);
      } finally {
        setShareButtonsDisabled(false);
      }
    });
    el.btnShareCard.addEventListener('click', async function () {
      if (actionBusy) return;
      setShareButtonsDisabled(true);
      try {
        var r = await Bridge.shareMiniToolCard();
        showResultToast(r.message);
      } finally {
        setShareButtonsDisabled(false);
      }
    });
    el.btnPostNote.addEventListener('click', async function () {
      if (!lastReport || actionBusy) return;
      setShareButtonsDisabled(true);
      try {
        var draft = buildNoteDraft(lastReport);
        var r = await Bridge.postResultNote({
          title: draft.title,
          content: draft.content,
          imageDataUrl: Renderer.generatePosterDataUrl(lastReport)
        });
        if (r.ok) {
          profile.growth.notesPostedCount += 1;
          persistProfile();
        }
        showResultToast(r.message);
      } finally {
        setShareButtonsDisabled(false);
      }
    });

    el.btnReplay.addEventListener('click', function () { startRun(run.mode, run.mode === 'pk' && pendingPk ? pendingPk.seed : null); });
    el.btnResHome.addEventListener('click', function () { showScreen('HOME'); refreshHomeStats(); });
    el.btnFollowGuide.addEventListener('click', function () { el.followOverlay.classList.remove('is-hidden'); });
    el.btnFollowOk.addEventListener('click', function () { el.followOverlay.classList.add('is-hidden'); });
    el.btnFollowMute.addEventListener('click', function () {
      profile.growth.followGuideMuted = true;
      persistProfile();
      el.followOverlay.classList.add('is-hidden');
    });
  }

  async function boot() {
    syncViewportHeight();
    AudioFX.init(Bridge);
    Renderer.preloadSprites();
    if (global.RednoteIcons) global.RednoteIcons.hydrate(document);
    Bridge.applyCapsuleSafeTop();

    var saved = await Bridge.loadProfile();
    if (saved) {
      if (saved.compendium) profile.compendium = saved.compendium;
      if (saved.achievements) profile.achievements = saved.achievements;
      if (saved.ranking) profile.ranking = saved.ranking;
      if (saved.growth) profile.growth = saved.growth;
    }

    rankSupported = await Bridge.canUseLeaderboard();
    el.btnOpenRank.classList.toggle('is-hidden', !rankSupported);

    bindEvents();
    refreshHomeStats();
  }

  boot();
}(window));
