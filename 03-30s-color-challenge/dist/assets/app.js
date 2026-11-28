(function (global) {
  'use strict';

  var CC = global.ColorChallenge = global.ColorChallenge || {};
  var Data = CC.Data;
  var CMath = CC.Math;
  var Bridge = CC.Bridge = global.RednoteBridge.create({
    storageKey: 'cc_profile_v1',
    defaultNoteTitle: '30秒口红色感大挑战'
  });
  var Render = CC.Render;
  var Audio = CC.Audio;

  // =========================================================
  // 1. Chrome 61 能力检测与视口高度同步
  // =========================================================
  function supportsFlexGap() {
    var flex = document.createElement('div');
    flex.style.position = 'absolute';
    flex.style.visibility = 'hidden';
    flex.style.display = 'flex';
    flex.style.flexDirection = 'column';
    flex.style.rowGap = '1px';
    flex.appendChild(document.createElement('div'));
    flex.appendChild(document.createElement('div'));
    document.body.appendChild(flex);
    var supported = flex.scrollHeight === 1;
    if (flex.parentNode) flex.parentNode.removeChild(flex);
    return supported;
  }

  function syncViewportHeight() {
    var h = (global.visualViewport && global.visualViewport.height) || global.innerHeight;
    if (h && h > 0) {
      document.documentElement.style.setProperty('--app-height', Math.round(h) + 'px');
    }
  }

  // 将内部感知色差值转换为玩家易懂的直觉难度文案（不向玩家暴露 ΔE 术语）
  function getMatrixDifficultyLabel(realDe) {
    if (realDe >= 20) return '入门辨色';
    if (realDe >= 13) return '进阶色差';
    if (realDe >= 8) return '高难姐妹色';
    if (realDe >= 5) return '地狱级微差';
    return '神级眼力考验';
  }

  function getMistakeSimilarityTag(realDe) {
    if (realDe < 8) return '极近姐妹色';
    if (realDe < 15) return '同色系盲区';
    return '色号误判';
  }

  // =========================================================
  // 2. DOM 引用与状态机
  // =========================================================
  var el = {
    viewHome: document.getElementById('view-home'),
    viewPlay: document.getElementById('view-play'),
    viewResult: document.getElementById('view-result'),

    homeKicker: document.getElementById('home-kicker'),
    dailyDateBadge: document.getElementById('daily-date-badge'),
    homeBestLabel: document.getElementById('home-best-label'),
    btnHomeRank: document.getElementById('btn-home-rank'),
    bootStatus: document.getElementById('boot-status'),
    heroStaticSwatch: document.getElementById('hero-static-swatch'),
    heroSwatchCanvas: document.getElementById('hero-swatch-canvas'),
    btnSoundHome: document.getElementById('btn-sound-home'),
    btnSoundPlay: document.getElementById('btn-sound-play'),
    familyPills: document.getElementById('family-pills'),
    familyModeHint: document.getElementById('family-mode-hint'),
    heroDots: document.getElementById('hero-dots'),
    heroShadeName: document.getElementById('hero-shade-name'),
    btnCollection: document.getElementById('btn-open-collection'),
    collectionModal: document.getElementById('collection-modal'),
    btnCollectionClose: document.getElementById('btn-collection-close'),
    collectionGrid: document.getElementById('collection-grid-scroll'),
    collectionPreview: document.getElementById('collection-preview-canvas'),
    collectionPreviewName: document.getElementById('collection-preview-name'),
    collectionPreviewTag: document.getElementById('collection-preview-tag'),
    collectionCount: document.getElementById('collection-count-label'),
    collectionSub: document.getElementById('collection-modal-sub'),
    collectionBar: document.getElementById('collection-bar-fill'),
    collectionStrip: document.getElementById('collection-mini-strip'),
    ladderDots: document.getElementById('ladder-dots'),
    ladderNext: document.getElementById('ladder-next-text'),
    ladderGames: document.getElementById('ladder-games-text'),
    rankAvailability: document.getElementById('rank-availability'),
    playCorrect: document.getElementById('play-correct-cnt'),
    playMaxCombo: document.getElementById('play-max-combo'),
    playStage: document.getElementById('play-stage-label'),
    juiceSparks: document.getElementById('juice-sparks'),
    scoreBurst: document.getElementById('score-burst'),
    unlockBadge: document.getElementById('unlock-badge'),
    countdownBig: document.getElementById('countdown-big'),

    pkBanner: document.getElementById('pk-banner'),
    pkBannerTarget: document.getElementById('pk-banner-target'),
    pkBannerMeta: document.getElementById('pk-banner-meta'),
    btnPkStart: document.getElementById('btn-pk-start'),

    btnStartEndless: document.getElementById('btn-start-endless'),
    btnStartDaily: document.getElementById('btn-start-daily'),
    btnOpenPkModal: document.getElementById('btn-open-pk-modal'),

    btnQuitPlay: document.getElementById('btn-quit-play'),
    hudModeTag: document.getElementById('hud-mode-tag'),
    hudScore: document.getElementById('hud-score'),
    timerFill: document.getElementById('timer-fill'),
    timerNum: document.getElementById('timer-num'),
    timeDelta: document.getElementById('time-delta'),
    hudQnum: document.getElementById('hud-qnum'),
    hudCombo: document.getElementById('hud-combo'),
    hudPkGap: document.getElementById('hud-pk-gap'),
    playCard: document.getElementById('play-card'),
    qTypeBadge: document.getElementById('q-type-badge'),
    qPrompt: document.getElementById('q-prompt'),

    stageLipstick: document.getElementById('stage-lipstick'),
    lipstickCanvas: document.getElementById('lipstick-canvas'),
    lipstickFinishPill: document.getElementById('lipstick-finish-pill'),
    lipstickOptions: document.getElementById('lipstick-options'),

    stageMatrix: document.getElementById('stage-matrix'),
    matrixGridLabel: document.getElementById('matrix-grid-label'),
    matrixDeLabel: document.getElementById('matrix-de-label'),
    matrixBoard: document.getElementById('matrix-board'),

    feedbackToast: document.getElementById('feedback-toast'),

    resultSwatchHead: document.getElementById('result-swatch-head'),
    resultKicker: document.getElementById('result-kicker'),
    resultSpecialBadge: document.getElementById('result-special-badge'),
    resultTierEn: document.getElementById('result-tier-en'),
    resultTierName: document.getElementById('result-tier-name'),
    resultPercentile: document.getElementById('result-percentile'),
    resultNextTier: document.getElementById('result-next-tier'),
    resultScoreBig: document.getElementById('result-score-big'),
    resultPkBox: document.getElementById('result-pk-box'),
    meterAVal: document.getElementById('meter-a-val'),
    meterAFill: document.getElementById('meter-a-fill'),
    meterBVal: document.getElementById('meter-b-val'),
    meterBFill: document.getElementById('meter-b-fill'),
    meterCVal: document.getElementById('meter-c-val'),
    meterCFill: document.getElementById('meter-c-fill'),
    resultSummaryLine: document.getElementById('result-summary-line'),
    resultQuote: document.getElementById('result-quote'),
    mistakeSection: document.getElementById('mistake-section'),
    mistakeList: document.getElementById('mistake-list'),
    resultPkCode: document.getElementById('result-pk-code'),
    resultActionToast: document.getElementById('result-action-toast'),
    btnSavePoster: document.getElementById('btn-save-poster'),
    btnShareCard: document.getElementById('btn-share-card'),
    btnPostNote: document.getElementById('btn-post-note'),
    btnRetry: document.getElementById('btn-retry'),
    btnResultRank: document.getElementById('btn-result-rank'),
    btnBackHome: document.getElementById('btn-back-home'),
    btnFollowGuide: document.getElementById('btn-follow-guide'),

    followOverlay: document.getElementById('follow-guide-overlay'),
    btnFollowOk: document.getElementById('btn-follow-ok'),
    btnFollowMute: document.getElementById('btn-follow-mute'),

    pkModal: document.getElementById('pk-modal'),
    pkCodeInput: document.getElementById('pk-code-input'),
    pkInputError: document.getElementById('pk-input-error'),
    btnPkCancel: document.getElementById('btn-pk-cancel'),
    btnPkConfirm: document.getElementById('btn-pk-confirm'),

    rankModal: document.getElementById('rank-modal'),
    btnRankClose: document.getElementById('btn-rank-close'),
    rankBoardTabs: document.getElementById('rank-board-tabs'),
    rankPeriodTabs: document.getElementById('rank-period-tabs'),
    rankMyVal: document.getElementById('rank-my-val'),
    rankStateBox: document.getElementById('rank-state-box'),
    rankList: document.getElementById('rank-list')
  };

  // 本地持久化档案（经容器 Storage 9.46+ 存取；不支持时仅保留内存态）
  var profile = {
    v: 1,
    bestScore: 0,
    bestCombo: 0,
    bestTierName: '',
    totalGames: 0,
    followGuideMuted: false,
    soundEnabled: true,
    unlockedShades: []
  };

  var selectedFamily = 'all';
  var selectedCollectionShade = null;
  var soundTouched = false;
  var profileWrites = Promise.resolve();
  var profileReady = Promise.resolve();

  function persistProfile() {
    // 串行写入快照，避免快速答题时较旧的存档最后落盘。
    profileWrites = profileWrites.then(function () {
      return profileReady.then(function () {
        return Bridge.saveProfile(JSON.parse(JSON.stringify(profile)));
      });
    });
  }

  var followGuideShownThisSession = false;
  var followGuideTimerId = 0;
  var resultToastTimerId = 0;
  var unlockBadgeTimerId = 0;
  var sparksTimerId = 0;
  var resultActionBusy = false;
  var lastResultReport = null;
  var lastNoteTemplateIdx = -1;

  // 发笔记随机文案模板库（占位符将替换为当前局真实战绩）
  var NOTE_TEMPLATES = [
    {
      title: '30秒口红色感挑战！我是{tier}',
      content: '30秒口红色号挑战我选对了{correct}个，拿下{score}分，段位鉴定为「{tier}」！最高连击{maxCombo}x，平均{avgReact}秒锁定一支💄{pkHint}\n\n烂番茄和赤茶橘你们真的分得清吗？点下方小工具测测你的段位👇\n#口红试色 #30秒口红色感大挑战 #色感测试'
    },
    {
      title: '测出「{tier}」！谁能赢我',
      content: '这也太上头了！刚在《30秒口红色感大挑战》答对{correct}题、拿到{score}分，喜提「{tier}」称号✨ 姐妹色微差真的太考验眼力了！{pkHint}\n\n敢不敢点开小工具和我比一比？评论区晒出你的段位👇\n#30秒口红色感大挑战 #口红色号 #姐妹色挑战'
    },
    {
      title: '30秒选对{correct}支口红什么水平？',
      content: '本来以为自己很懂口红，结果后面直接进入姐妹色地狱微差😂 最终战绩：选对{correct}个 / {score}分 / 最高{maxCombo}连击，定级「{tier}」！{pkHint}\n\n快叫闺蜜或对象点小工具来测，看看谁是直男审美天花板👇\n#口红试色 #色感挑战 #30秒口红色感大挑战'
    },
    {
      title: '色感报告：{tier} {score}分',
      content: '今日{modeLabel}打卡完成🎨 30秒内火速选对{correct}支口红，平均反应{avgReact}s，最终段位「{tier}」（{score}分）！{pkHint}\n\n点下方小工具直接开测，测测你是「人间潘通」还是「素颜色感萌新」👇\n#潘通色卡 #口红色感测试 #30秒口红色感大挑战'
    },
    {
      title: '{score}分！挑战全网鉴色高手',
      content: '谁说口红涂手上都长得一样？！我在30秒口红色感大挑战里选对了{correct}个，飙到{maxCombo}x连击，拿下「{tier}」🔥{pkHint}\n\n不服来战，点小工具立刻开一局，评论区交作业👇\n#口红试色挑战 #30秒口红色感大挑战 #美妆小游戏'
    }
  ];

  function fillTemplate(str, vars) {
    return String(str).replace(/\{(\w+)\}/g, function (_, key) {
      return vars[key] !== undefined ? String(vars[key]) : '';
    });
  }

  function buildRandomNoteDraft(report) {
    var idx = Math.floor(Math.random() * NOTE_TEMPLATES.length);
    if (NOTE_TEMPLATES.length > 1 && idx === lastNoteTemplateIdx) {
      idx = (idx + 1) % NOTE_TEMPLATES.length;
    }
    lastNoteTemplateIdx = idx;
    var tpl = NOTE_TEMPLATES[idx];
    var vars = {
      correct: report.correctCount,
      score: report.score,
      tier: report.tierName,
      maxCombo: report.maxCombo,
      avgReact: report.avgReact,
      modeLabel: report.modeLabel,
      pkHint: report.pkCode
        ? '（同题挑战码：' + report.pkCode + '，进游戏输入就能打同一套题！）'
        : '（本次挑战的是' + report.modeLabel + '）'
    };
    return {
      title: fillTemplate(tpl.title, vars).slice(0, 20),
      content: fillTemplate(tpl.content, vars).slice(0, 1000)
    };
  }

  function showResultActionToast(text, isOk) {
    if (!el.resultActionToast) return;
    if (resultToastTimerId) global.clearTimeout(resultToastTimerId);
    el.resultActionToast.textContent = text;
    el.resultActionToast.classList.remove('is-hidden', 'is-ok', 'is-err');
    el.resultActionToast.classList.add(isOk ? 'is-ok' : 'is-err');
    resultToastTimerId = global.setTimeout(function () {
      el.resultActionToast.classList.add('is-hidden');
    }, 3000);
  }

  function setResultActionButtonsDisabled(disabled) {
    resultActionBusy = !!disabled;
    [el.btnSavePoster, el.btnShareCard, el.btnPostNote].forEach(function (btn) {
      if (btn) btn.disabled = resultActionBusy;
    });
  }

  function generateCurrentPosterDataUrl() {
    if (!lastResultReport || typeof Render.renderResultPoster !== 'function') return '';
    return Render.renderResultPoster(lastResultReport);
  }

  async function handleSavePoster() {
    if (resultActionBusy || !lastResultReport) return;
    Audio.unlock();
    Audio.playTap();
    setResultActionButtonsDisabled(true);
    try {
      var dataUrl = generateCurrentPosterDataUrl();
      var res = await Bridge.saveImageToAlbum(dataUrl);
      showResultActionToast((res && res.message) || '操作完成', !!(res && res.ok));
    } finally {
      setResultActionButtonsDisabled(false);
    }
  }

  async function handleShareCard() {
    if (resultActionBusy) return;
    Audio.unlock();
    Audio.playTap();
    setResultActionButtonsDisabled(true);
    try {
      var res = await Bridge.shareMiniToolCard();
      if (res && res.message) {
        showResultActionToast(res.message, !!res.ok);
      }
    } finally {
      setResultActionButtonsDisabled(false);
    }
  }

  async function handlePostNote() {
    if (resultActionBusy || !lastResultReport) return;
    Audio.unlock();
    Audio.playTap();
    setResultActionButtonsDisabled(true);
    try {
      var dataUrl = generateCurrentPosterDataUrl();
      var draft = buildRandomNoteDraft(lastResultReport);
      var res = await Bridge.postResultNote({
        title: draft.title,
        content: draft.content,
        imageDataUrl: dataUrl
      });
      showResultActionToast((res && res.message) || '操作完成', !!(res && res.ok));
    } finally {
      setResultActionButtonsDisabled(false);
    }
  }

  var rankSupported = false;
  var rankUi = {
    board: 1,
    period: 'day',
    reqSeq: 0
  };

  var pendingPk = null;
  var state = {
    screen: 'HOME',       // HOME | PLAYING | FEEDBACK_BRIEF | RESULT
    family: 'all',
    runId: 0,
    countdownSecond: 0,
    mode: 'endless',      // endless | daily | pk
    seed: 1,
    pkTarget: null,
    scheduler: null,
    qNum: 0,
    currentQ: null,
    qStartMs: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    timeLeft: CMath.TIME_INIT,
    gainBudgetUsed: 0,
    locked: false,
    rafId: 0,
    lastTickMs: 0,
    nextTimerId: 0,
    deltaTimerId: 0,
    stats: null
  };

  function createEmptyStats() {
    return {
      totalCorrect: 0,
      totalWrong: 0,
      fastSnaps: 0,
      reactionSumSec: 0,
      aTotal: 0, aCorrect: 0,
      bTotal: 0, bCorrect: 0, minDe: null,
      mistakes: []
    };
  }

  function showView(name) {
    state.screen = name;
    el.viewHome.classList.toggle('is-hidden', name !== 'HOME');
    el.viewPlay.classList.toggle('is-hidden', name !== 'PLAYING' && name !== 'FEEDBACK_BRIEF');
    el.viewResult.classList.toggle('is-hidden', name !== 'RESULT');
  }

  function clearTimers() {
    Audio.stopFeedback();
    Bridge.setKeepScreenOn(false);
    el.scoreBurst.classList.add('is-hidden');
    el.countdownBig.classList.add('is-hidden');
    if (state.rafId) {
      global.cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }
    if (state.nextTimerId) {
      global.clearTimeout(state.nextTimerId);
      state.nextTimerId = 0;
    }
    if (state.deltaTimerId) {
      global.clearTimeout(state.deltaTimerId);
      state.deltaTimerId = 0;
    }
    if (followGuideTimerId) {
      global.clearTimeout(followGuideTimerId);
      followGuideTimerId = 0;
    }
    if (resultToastTimerId) {
      global.clearTimeout(resultToastTimerId);
      resultToastTimerId = 0;
    }
    if (unlockBadgeTimerId) {
      global.clearTimeout(unlockBadgeTimerId);
      unlockBadgeTimerId = 0;
    }
    if (sparksTimerId) {
      global.clearTimeout(sparksTimerId);
      sparksTimerId = 0;
    }
    if (el.unlockBadge) el.unlockBadge.classList.add('is-hidden');
    if (el.juiceSparks) el.juiceSparks.textContent = '';
    if (el.resultActionToast) {
      el.resultActionToast.classList.add('is-hidden');
    }
  }

  function setRankButtonsVisible(visible) {
    rankSupported = !!visible;
    el.btnHomeRank.classList.toggle('is-hidden', !rankSupported);
    el.btnResultRank.classList.toggle('is-hidden', !rankSupported);
    if (!rankSupported) {
      el.rankModal.classList.add('is-hidden');
    }
    el.rankAvailability.textContent = rankSupported ? '' : Bridge.getRankUnavailableReason();
  }

  function syncSoundButtons() {
    [el.btnSoundHome, el.btnSoundPlay].forEach(function (button) {
      button.textContent = Audio.isSoundEnabled() ? '音效开' : '音效关';
      button.classList.toggle('is-muted', !Audio.isSoundEnabled());
      button.setAttribute('aria-pressed', String(Audio.isSoundEnabled()));
    });
  }

  function toggleSound() {
    soundTouched = true;
    profile.soundEnabled = !Audio.isSoundEnabled();
    Audio.setSoundEnabled(profile.soundEnabled);
    Audio.unlock();
    Audio.playTap();
    syncSoundButtons();
    persistProfile();
  }

  function previewShade(shade) {
    Render.renderLipstickSwatch(el.heroSwatchCanvas, shade, Number(shade.id), 112);
    el.heroShadeName.textContent = shade.code + ' ' + shade.name + ' · ' + Data.FINISH_LABELS[shade.finish];
    el.heroStaticSwatch.classList.add('is-hidden');
    el.heroSwatchCanvas.classList.remove('is-hidden');
    var dots = el.heroDots.querySelectorAll('[data-shade-id]');
    for (var i = 0; i < dots.length; i += 1) {
      dots[i].classList.toggle('is-selected', dots[i].getAttribute('data-shade-id') === shade.id);
    }
  }

  function refreshCollection() {
    var total = Data.LIPSTICK_SHADES.length;
    var count = profile.unlockedShades.length;
    el.collectionCount.textContent = '已点亮 ' + count + ' / ' + total;
    el.collectionSub.textContent = '已点亮 ' + count + ' / ' + total + ' 支 · 点击已解锁色号实时试色';
    el.collectionBar.style.width = (total > 0 ? (count / total * 100) : 0) + '%';
    var chips = el.collectionStrip.querySelectorAll('.mini-chip');
    for (var c = 0; c < chips.length; c += 1) {
      var shade = Data.LIPSTICK_SHADES[Math.floor(c * total / chips.length)];
      chips[c].style.backgroundColor = shade.hex;
      chips[c].classList.toggle('is-locked', profile.unlockedShades.indexOf(shade.id) === -1);
    }
  }

  function renderCollection() {
    el.collectionGrid.textContent = '';
    Data.SHADE_FAMILIES.slice(1).forEach(function (family) {
      var familyShades = Data.getShadesByFamily(family.key);
      var unlockedInFamily = familyShades.filter(function (s) {
        return profile.unlockedShades.indexOf(s.id) !== -1;
      }).length;
      var group = document.createElement('div');
      group.className = 'col-family-group';
      var title = document.createElement('div');
      title.className = 'col-family-title';
      var labelSpan = document.createElement('span');
      labelSpan.textContent = family.label;
      var progSpan = document.createElement('span');
      progSpan.className = 'col-family-progress tabular-nums';
      progSpan.textContent = unlockedInFamily + ' / ' + familyShades.length;
      title.appendChild(labelSpan);
      title.appendChild(progSpan);
      group.appendChild(title);
      var grid = document.createElement('div');
      grid.className = 'col-grid';
      familyShades.forEach(function (shade) {
        var unlocked = profile.unlockedShades.indexOf(shade.id) !== -1;
        var wrap = document.createElement('div');
        wrap.className = 'col-item-wrap';
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'col-item' + (unlocked ? '' : ' is-locked');
        button.disabled = !unlocked;
        button.setAttribute('data-shade-id', shade.id);
        button.classList.toggle('is-selected', selectedCollectionShade === shade.id);
        var swatch = document.createElement('div');
        swatch.className = 'col-swatch';
        swatch.style.backgroundColor = shade.hex;
        var name = document.createElement('div');
        name.className = 'col-name';
        name.textContent = unlocked ? shade.name : '待点亮';
        button.appendChild(swatch);
        button.appendChild(name);
        wrap.appendChild(button);
        grid.appendChild(wrap);
      });
      group.appendChild(grid);
      el.collectionGrid.appendChild(group);
    });
    var selected = Data.LIPSTICK_SHADES.filter(function (shade) { return shade.id === selectedCollectionShade; })[0];
    document.getElementById('collection-preview-box').classList.toggle('is-hidden', !selected);
    if (selected) {
      Render.renderLipstickSwatch(el.collectionPreview, selected, Number(selected.id), 106);
      el.collectionPreviewName.textContent = selected.code + ' ' + selected.name;
      el.collectionPreviewTag.textContent = Data.FINISH_LABELS[selected.finish] + ' · ' + selected.tag;
    }
  }

  function openCollection() {
    selectedCollectionShade = profile.unlockedShades[0] || null;
    refreshCollection();
    el.collectionModal.classList.remove('is-hidden');
    renderCollection();
  }

  function animate(element, className) {
    element.classList.remove(className);
    void element.offsetWidth;
    element.classList.add(className);
  }

  function spawnJuiceSparks(isFever) {
    if (!el.juiceSparks) return;
    if (sparksTimerId) global.clearTimeout(sparksTimerId);
    el.juiceSparks.textContent = '';
    var count = isFever ? 12 : 7;
    var palette = isFever ? ['#C69B53', '#F0CF85', '#C93B43'] : ['#C69B53', '#E8C988'];
    var frag = document.createDocumentFragment();
    for (var i = 0; i < count; i += 1) {
      var dot = document.createElement('span');
      dot.className = 'juice-spark';
      var angle = (-Math.PI * 0.9) + (Math.PI * 0.8) * (i / Math.max(1, count - 1));
      var dist = (isFever ? 44 : 28) + (i % 3) * 10;
      dot.style.setProperty('--sx', Math.round(Math.cos(angle) * dist) + 'px');
      dot.style.setProperty('--sy', Math.round(Math.sin(angle) * dist) + 'px');
      dot.style.backgroundColor = palette[i % palette.length];
      frag.appendChild(dot);
    }
    el.juiceSparks.appendChild(frag);
    sparksTimerId = global.setTimeout(function () {
      el.juiceSparks.textContent = '';
    }, 520);
  }

  function showUnlockBadge(shade) {
    if (!el.unlockBadge || !shade) return;
    if (unlockBadgeTimerId) global.clearTimeout(unlockBadgeTimerId);
    el.unlockBadge.textContent = 'NEW · 已收录 ' + shade.name;
    el.unlockBadge.classList.remove('is-hidden');
    animate(el.unlockBadge, 'is-pop');
    unlockBadgeTimerId = global.setTimeout(function () {
      el.unlockBadge.classList.add('is-hidden');
    }, 1100);
  }

  // =========================================================
  // 3. 首页与 HUD 更新
  // =========================================================
  function refreshHomeStats() {
    var dateKey = CMath.getBeijingDateKey();
    el.dailyDateBadge.textContent = CMath.formatDateBadge(dateKey);
    el.homeKicker.textContent = 'PANTONE LAB · ' + dateKey.slice(0, 4) + '.' + dateKey.slice(4, 6) + '.' + dateKey.slice(6, 8);

    if (profile.bestScore > 0) {
      el.homeBestLabel.textContent = '历史最佳：' + profile.bestScore + ' 分（' + profile.bestTierName + '）';
    } else {
      el.homeBestLabel.textContent = '测测你是「人间潘通」还是「直男天花板」';
    }

    if (pendingPk) {
      el.pkBanner.classList.remove('is-hidden');
      el.pkBannerTarget.textContent = '目标 ' + pendingPk.challengerScore + ' 分 · 挑战码 ' + pendingPk.code;
      el.pkBannerMeta.textContent = '100% 相同口红色号与题序，30 秒正面交锋';
    } else {
      el.pkBanner.classList.add('is-hidden');
    }
    refreshCollection();
    var tier = Data.getRankTier(profile.bestScore);
    var next = Data.getNextRankTier(profile.bestScore);
    el.ladderNext.textContent = next ? '下一档：' + next.name + ' · 还差 ' + (next.minScore - profile.bestScore) + ' 分' : '已达最高段位';
    el.ladderGames.textContent = '已试炼 ' + profile.totalGames + ' 局';
    el.ladderDots.textContent = '';
    Data.RANK_TIERS.forEach(function (item) {
      var dot = document.createElement('span');
      dot.className = 'ladder-dot-item';
      dot.style.backgroundColor = item.hex;
      dot.classList.toggle('is-reached', item.level <= tier.level);
      dot.classList.toggle('is-current', item.level === tier.level);
      el.ladderDots.appendChild(dot);
    });
  }

  function updateHud() {
    el.hudScore.textContent = String(state.score);
    el.hudQnum.textContent = 'Q' + state.qNum;

    var t = Math.max(0, state.timeLeft);
    el.timerNum.textContent = t.toFixed(1) + 's';
    var pct = Math.max(0, Math.min(100, (t / CMath.TIME_INIT) * 100));
    el.timerFill.style.width = pct.toFixed(1) + '%';

    var isDanger = t <= 5.0;
    var isWarn = !isDanger && t <= 10.0;
    el.timerFill.classList.toggle('is-warn', isWarn);
    el.timerFill.classList.toggle('is-danger', isDanger);
    el.timerNum.classList.toggle('is-danger', isDanger);

    if (state.combo >= 2) {
      el.hudCombo.classList.remove('is-hidden');
      el.hudCombo.textContent = 'COMBO ×' + state.combo;
      el.hudCombo.classList.toggle('is-fever', state.combo >= 10);
    } else {
      el.hudCombo.classList.add('is-hidden');
    }

    el.playCard.classList.toggle('is-fever-ring', state.combo >= 10);
    el.playCorrect.textContent = state.stats.totalCorrect + ' 题';
    el.playMaxCombo.textContent = state.maxCombo + 'x';
    el.playStage.textContent = state.combo >= 10 ? 'FEVER' : (state.qNum <= 5 ? '热身期' : (state.qNum <= 10 ? '提速期' : '极限微差'));
    var second = Math.ceil(t);
    el.countdownBig.classList.toggle('is-hidden', second < 1 || second > 3);
    if (second >= 1 && second <= 3) {
      el.countdownBig.textContent = String(second);
      if (second !== state.countdownSecond && state.screen === 'PLAYING') {
        animate(el.countdownBig, 'is-pop');
        Audio.hapticCountdownTick();
      }
    }
    state.countdownSecond = second;
    Audio.updateHeartbeat(state.screen === 'PLAYING' && !document.hidden, t, state.combo);

    if (state.pkTarget) {
      el.hudPkGap.classList.remove('is-hidden');
      var diff = state.score - state.pkTarget.score;
      if (diff >= 0) {
        el.hudPkGap.textContent = '已反超 +' + diff + ' 分';
        el.hudPkGap.classList.add('is-ahead');
      } else {
        el.hudPkGap.textContent = '距对手还差 ' + (-diff) + ' 分';
        el.hudPkGap.classList.remove('is-ahead');
      }
    } else {
      el.hudPkGap.classList.add('is-hidden');
    }
  }

  function showTimeDelta(text, isGain) {
    if (state.deltaTimerId) global.clearTimeout(state.deltaTimerId);
    el.timeDelta.textContent = text;
    el.timeDelta.classList.remove('is-hidden', 'is-gain', 'is-loss');
    el.timeDelta.classList.add(isGain ? 'is-gain' : 'is-loss');
    state.deltaTimerId = global.setTimeout(function () {
      el.timeDelta.classList.add('is-hidden');
    }, 650);
  }

  function showFeedbackToast(text, isOk) {
    el.feedbackToast.textContent = text;
    el.feedbackToast.classList.remove('is-hidden', 'is-ok', 'is-err');
    el.feedbackToast.classList.add(isOk ? 'is-ok' : 'is-err');
  }

  function hideFeedbackToast() {
    el.feedbackToast.classList.add('is-hidden');
  }

  // =========================================================
  // 4. 双题型纯口红对比渲染（试色鉴色 + 口红微色差矩阵）
  // =========================================================
  function renderCurrentQuestion(q) {
    el.stageLipstick.classList.add('is-hidden');
    el.stageMatrix.classList.add('is-hidden');
    el.playCard.classList.remove('flash-ok', 'flash-err');
    hideFeedbackToast();

    if (q.type === 'A') {
      el.qTypeBadge.textContent = '口红试色鉴色';
      el.qPrompt.textContent = q.hideNames ? '隐去色名，纯凭肉眼锁定色号！' : '在肤色试色下，找出对应膏体色号';
      el.stageLipstick.classList.remove('is-hidden');
      el.lipstickFinishPill.textContent = Data.FINISH_LABELS[q.target.finish] || '高定试色';
      Render.renderLipstickSwatch(el.lipstickCanvas, q.target, q.seedVal, 148);

      var fragA = document.createDocumentFragment();
      for (var i = 0; i < q.options.length; i += 1) {
        var opt = q.options[i];
        var wrap = document.createElement('div');
        wrap.className = 'lipstick-opt-wrap';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lipstick-opt touchable';
        btn.setAttribute('data-idx', String(i));

        var chip = document.createElement('div');
        chip.className = 'lipstick-chip-color';
        chip.style.backgroundColor = opt.hex;

        var meta = document.createElement('div');
        meta.className = 'lipstick-chip-meta';

        var nm = document.createElement('span');
        nm.className = 'lipstick-chip-name';
        nm.textContent = q.hideNames ? opt.code : opt.name;

        var cd = document.createElement('span');
        cd.className = 'lipstick-chip-code';
        cd.textContent = q.hideNames ? '盲测色号' : opt.code;

        meta.appendChild(nm);
        meta.appendChild(cd);
        btn.appendChild(chip);
        btn.appendChild(meta);
        wrap.appendChild(btn);
        fragA.appendChild(wrap);
      }
      el.lipstickOptions.textContent = '';
      el.lipstickOptions.appendChild(fragA);
    } else {
      el.qTypeBadge.textContent = '姐妹色微差找不同';
      el.qPrompt.textContent = '找出这盘「' + q.shadeName + '」中唯一不同的一支';
      el.stageMatrix.classList.remove('is-hidden');
      el.matrixGridLabel.textContent = q.shadeCode + ' ' + q.shadeName + ' · ' + q.gridSize + '×' + q.gridSize;
      el.matrixDeLabel.textContent = getMatrixDifficultyLabel(q.realDe);

      var fragB = document.createDocumentFragment();
      var total = q.gridSize * q.gridSize;
      var pctW = (Math.floor(100000 / q.gridSize) / 1000) + '%';
      for (var m = 0; m < total; m += 1) {
        var cellWrap = document.createElement('div');
        cellWrap.className = 'matrix-cell-wrap';
        cellWrap.style.width = pctW;
        cellWrap.style.height = pctW;

        var cellBtn = document.createElement('button');
        cellBtn.type = 'button';
        cellBtn.className = 'matrix-cell touchable';
        cellBtn.setAttribute('data-idx', String(m));
        cellBtn.style.backgroundColor = (m === q.oddIndex) ? q.oddHex : q.baseHex;
        cellBtn.setAttribute('aria-label', '口红色块 ' + (m + 1));

        cellWrap.appendChild(cellBtn);
        fragB.appendChild(cellWrap);
      }
      el.matrixBoard.textContent = '';
      el.matrixBoard.appendChild(fragB);
    }
  }

  function advanceQuestion() {
    if (state.timeLeft <= 0) {
      finishGame();
      return;
    }
    state.qNum += 1;
    state.currentQ = state.scheduler.nextQuestion(state.qNum);
    state.qStartMs = performance.now();
    state.locked = false;
    state.screen = 'PLAYING';
    renderCurrentQuestion(state.currentQ);
    updateHud();
  }

  // =========================================================
  // 5. 答题判定与 0.45s 答错停表揭晓
  // =========================================================
  function handleAnswer(isCorrect, detail) {
    if (state.locked || state.screen !== 'PLAYING') return;
    state.locked = true;

    var q = state.currentQ;
    var reactionSec = Math.max(0.05, (performance.now() - state.qStartMs) / 1000);

    if (q.type === 'A') state.stats.aTotal += 1;
    else state.stats.bTotal += 1;

    if (isCorrect) {
      state.combo += 1;
      if (state.combo > state.maxCombo) state.maxCombo = state.combo;
      state.stats.totalCorrect += 1;
      state.stats.reactionSumSec += reactionSec;
      if (reactionSec <= 1.0) state.stats.fastSnaps += 1;

      if (q.type === 'A') {
        state.stats.aCorrect += 1;
      } else {
        state.stats.bCorrect += 1;
        if (state.stats.minDe === null || q.realDe < state.stats.minDe) {
          state.stats.minDe = q.realDe;
        }
      }

      var pts = CMath.computeQuestionScore(q.type, q.qNum, reactionSec, state.combo);
      state.score += pts;

      var tRes = CMath.applyCorrectTime(state.timeLeft, state.gainBudgetUsed, q.qNum, state.combo);
      state.timeLeft = tRes.timeLeft;
      state.gainBudgetUsed = tRes.gainBudgetUsed;

      el.playCard.classList.add('flash-ok');
      if (tRes.actualGain > 0.01) {
        var gainStr = '+' + tRes.actualGain.toFixed(1) + 's';
        if (tRes.milestoneBonus > 0) gainStr = 'FEVER ' + gainStr;
        showTimeDelta(gainStr, true);
      }
      showFeedbackToast('+' + pts + ' 分' + (reactionSec <= 1.0 ? ' · 一眼锁定！' : ''), true);
      Audio.playCorrect(state.combo);
      var feverMilestone = state.combo % 10 === 0;
      if (feverMilestone) Audio.playFeverChord();
      Audio.hapticCorrect(state.combo, reactionSec, feverMilestone);
      animate(el.hudCombo, 'is-pop');
      el.scoreBurst.textContent = '+' + pts;
      el.scoreBurst.classList.remove('is-hidden');
      el.scoreBurst.classList.toggle('is-fever', feverMilestone);
      animate(el.scoreBurst, 'is-anim');
      if (feverMilestone || reactionSec <= 1.0) {
        spawnJuiceSparks(feverMilestone);
      }
      if (q.type === 'A' && profile.unlockedShades.indexOf(q.target.id) === -1) {
        profile.unlockedShades.push(q.target.id);
        showUnlockBadge(q.target);
        persistProfile();
      }
      updateHud();

      state.nextTimerId = global.setTimeout(function () {
        advanceQuestion();
      }, 180);
    } else {
      state.combo = 0;
      state.stats.totalWrong += 1;
      state.screen = 'FEEDBACK_BRIEF';
      Audio.playWrong();
      Audio.hapticWrong();

      var wRes = CMath.applyWrongTime(state.timeLeft, q.qNum);
      state.timeLeft = wRes.timeLeft;

      el.playCard.classList.add('flash-err');
      showTimeDelta('-' + wRes.penalty.toFixed(1) + 's', false);

      if (state.stats.mistakes.length < 3) {
        if (q.type === 'A' && detail && detail.pickedOpt) {
          var realDeA = CMath.deltaE2000(CMath.hexToLab(q.target.hex), CMath.hexToLab(detail.pickedOpt.hex));
          state.stats.mistakes.push({
            label: '误选 ' + detail.pickedOpt.name + ' → 正解 ' + q.target.name,
            tagText: getMistakeSimilarityTag(realDeA),
            hexA: detail.pickedOpt.hex,
            hexB: q.target.hex
          });
        } else {
          state.stats.mistakes.push({
            label: '「' + q.shadeName + '」' + q.gridSize + '×' + q.gridSize + ' 姐妹色盘',
            tagText: getMistakeSimilarityTag(q.realDe),
            hexA: q.baseHex,
            hexB: q.oddHex
          });
        }
      }

      revealCorrectAnswer(q, detail);
      updateHud();

      state.nextTimerId = global.setTimeout(function () {
        if (state.timeLeft <= 0) {
          finishGame();
        } else {
          state.lastTickMs = performance.now();
          advanceQuestion();
        }
      }, 450);
    }
  }

  function revealCorrectAnswer(q, detail) {
    if (q.type === 'A') {
      var btnsA = el.lipstickOptions.querySelectorAll('.lipstick-opt');
      for (var i = 0; i < btnsA.length; i += 1) {
        var opt = q.options[i];
        if (opt && opt.isCorrect) btnsA[i].classList.add('is-reveal');
        else if (detail && detail.pickedIdx === i) btnsA[i].classList.add('is-wrong');
      }
      showFeedbackToast('正确答案：' + q.target.code + ' ' + q.target.name, false);
    } else {
      var btnsB = el.matrixBoard.querySelectorAll('.matrix-cell');
      if (btnsB[q.oddIndex]) btnsB[q.oddIndex].classList.add('is-reveal');
      if (detail && typeof detail.pickedIdx === 'number' && btnsB[detail.pickedIdx]) {
        btnsB[detail.pickedIdx].classList.add('is-wrong');
      }
      showFeedbackToast('真正不一样的那支已用金框标出', false);
    }
  }

  // =========================================================
  // 6. 主计时循环、结算与排行榜提交
  // =========================================================
  function tickLoop(nowMs) {
    if (state.screen === 'PLAYING' && !document.hidden) {
      var dt = Math.min(0.1, Math.max(0, (nowMs - state.lastTickMs) / 1000));
      state.timeLeft -= dt;
      if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        updateHud();
        finishGame();
        return;
      }
      updateHud();
    }
    state.lastTickMs = nowMs;
    state.rafId = global.requestAnimationFrame(tickLoop);
  }

  function startGame(mode, customSeed, pkTarget, family) {
    clearTimers();
    closeFollowGuide(false);
    Audio.unlock();
    Audio.playTap();
    Bridge.setKeepScreenOn(true);
    state.runId += 1;
    state.family = mode === 'endless' ? (family || selectedFamily) : 'all';
    state.countdownSecond = 0;
    state.mode = mode;
    state.seed = customSeed || CMath.randomSeed18();
    state.pkTarget = pkTarget || null;
    state.scheduler = CMath.createQuestionScheduler(state.seed, state.family);
    state.qNum = 0;
    state.currentQ = null;
    state.score = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.timeLeft = CMath.TIME_INIT;
    state.gainBudgetUsed = 0;
    state.locked = false;
    state.stats = createEmptyStats();

    if (mode === 'daily') {
      el.hudModeTag.textContent = '今日同题赛 · ' + CMath.formatDateBadge(CMath.getBeijingDateKey());
    } else if (mode === 'pk') {
      el.hudModeTag.textContent = '同题 PK · 码 ' + (pkTarget ? pkTarget.code : '');
    } else {
      el.hudModeTag.textContent = state.family === 'all' ? '无尽试炼' : Data.getFamilyMeta(state.family).shortLabel + '专场';
    }

    showView('PLAYING');
    advanceQuestion();
    state.lastTickMs = performance.now();
    state.rafId = global.requestAnimationFrame(tickLoop);
  }

  async function syncScoreToLeaderboard(mode, score) {
    if (!rankSupported || score <= 0) return;
    var runId = state.runId;
    // 无尽试炼入 board=1，今日同题赛入 board=2
    var board = (mode === 'daily') ? 2 : 1;
    var period = (mode === 'daily') ? 'day' : 'all';
    var submitRes = await Bridge.submitScore(board, score);
    if (!submitRes || !submitRes.ok) return;

    var my = await Bridge.fetchMyRankOnly(board, period);
    if (state.screen !== 'RESULT' || state.runId !== runId || !my) return;
    if (my.status === 'EXACT' && typeof my.rank === 'number') {
      var label = (board === 2) ? '今日同题榜第 ' + my.rank + ' 名' : '排行榜第 ' + my.rank + ' 名';
      el.resultPercentile.textContent = label + ' · 最高 ' + my.score + ' 分';
      if (lastResultReport) {
        lastResultReport.subline = el.resultPercentile.textContent;
      }
    }
  }

  function finishGame() {
    clearTimers();
    state.locked = true;
    showView('RESULT');

    var tier = Data.getRankTier(state.score);
    var pct = CMath.estimatePercentile(state.score);
    var isNewBest = state.family === 'all' && state.score > profile.bestScore;
    Audio.playFinishBell();
    Audio.hapticFinish(isNewBest || state.maxCombo >= 10);
    profile.totalGames += 1;
    if (isNewBest) {
      profile.bestScore = state.score;
      profile.bestTierName = tier.name;
    }
    if (state.maxCombo > profile.bestCombo) {
      profile.bestCombo = state.maxCombo;
    }
    persistProfile();

    el.resultSwatchHead.style.backgroundColor = tier.hex;
    el.resultTierEn.textContent = tier.en;
    el.resultTierName.textContent = tier.name;
    el.resultScoreBig.textContent = String(state.score);
    el.resultPercentile.textContent = '色感表现参考值 ' + pct.toFixed(1) + '%（非真实排名）';
    if (state.family !== 'all') el.resultPercentile.textContent = '色系专场练习 · 不计入全色系榜';
    if (el.resultNextTier) {
      var nextTier = Data.getNextRankTier(state.score);
      el.resultNextTier.textContent = nextTier
        ? '距下一档「' + nextTier.name + '」仅差 ' + (nextTier.minScore - state.score) + ' 分'
        : '已登顶最高段位 · 传说级四色视者';
    }
    el.resultQuote.textContent = tier.quote;

    if (state.mode === 'daily') {
      el.resultKicker.textContent = 'DAILY REPORT · ' + CMath.formatDateBadge(CMath.getBeijingDateKey());
    } else if (state.mode === 'pk') {
      el.resultKicker.textContent = 'VS 同题 PK 战报';
    } else {
      el.resultKicker.textContent = 'COLOR ACUITY REPORT';
    }

    if (isNewBest && state.score > 0) {
      el.resultSpecialBadge.textContent = 'NEW BEST';
      el.resultSpecialBadge.classList.remove('is-hidden');
    } else {
      el.resultSpecialBadge.classList.add('is-hidden');
    }

    if (state.pkTarget) {
      var diff = state.score - state.pkTarget.score;
      el.resultPkBox.classList.remove('is-hidden', 'is-win', 'is-lose');
      if (diff > 0) {
        el.resultPkBox.classList.add('is-win');
        el.resultPkBox.textContent = '同题 PK 胜出！反超对手 +' + diff + ' 分（对手 ' + state.pkTarget.score + ' 分）';
      } else if (diff === 0) {
        el.resultPkBox.classList.add('is-win');
        el.resultPkBox.textContent = '棋逢对手！与挑战者打成平手（' + state.score + ' 分）';
      } else {
        el.resultPkBox.classList.add('is-lose');
        el.resultPkBox.textContent = '惜败 ' + (-diff) + ' 分（对手 ' + state.pkTarget.score + ' 分），点下方再来一局继续冲分！';
      }
    } else {
      el.resultPkBox.classList.add('is-hidden');
    }

    // 三维度色感体检仪（完全去术语化）
    var st = state.stats;
    var accA = st.aTotal > 0 ? Math.round((st.aCorrect / st.aTotal) * 100) : null;
    el.meterAVal.textContent = accA !== null ? (accA + '%（' + st.aCorrect + '/' + st.aTotal + '）') : '未出题';
    el.meterAFill.style.width = (accA !== null ? accA : 0) + '%';

    var accB = st.bTotal > 0 ? Math.round((st.bCorrect / st.bTotal) * 100) : null;
    if (accB !== null) {
      var bTier = (st.minDe !== null && st.minDe < 8) ? '已破地狱微差 · ' : '';
      el.meterBVal.textContent = bTier + accB + '%（' + st.bCorrect + '/' + st.bTotal + '）';
      el.meterBFill.style.width = accB + '%';
    } else {
      el.meterBVal.textContent = '未出题';
      el.meterBFill.style.width = '0%';
    }

    var snapPct = st.totalCorrect > 0 ? Math.round((st.fastSnaps / st.totalCorrect) * 100) : 0;
    el.meterCVal.textContent = st.totalCorrect > 0 ? (snapPct + '%（' + st.fastSnaps + '/' + st.totalCorrect + '）') : '--';
    el.meterCFill.style.width = snapPct + '%';

    var avgReact = st.totalCorrect > 0 ? (st.reactionSumSec / st.totalCorrect).toFixed(2) : '0.00';
    el.resultSummaryLine.textContent = '最高连击 ' + state.maxCombo + 'x · 平均反应 ' + avgReact + 's · 答对 ' + st.totalCorrect + ' 题';

    if (st.mistakes.length > 0) {
      el.mistakeSection.classList.remove('is-hidden');
      var mFrag = document.createDocumentFragment();
      for (var k = 0; k < st.mistakes.length; k += 1) {
        var mk = st.mistakes[k];
        var row = document.createElement('div');
        row.className = 'mistake-row';

        var left = document.createElement('div');
        left.className = 'mistake-swatches';
        var dot1 = document.createElement('span');
        dot1.className = 'mistake-dot';
        dot1.style.backgroundColor = mk.hexA;
        var dot2 = document.createElement('span');
        dot2.className = 'mistake-dot';
        dot2.style.backgroundColor = mk.hexB;
        var txt = document.createElement('span');
        txt.textContent = mk.label;
        left.appendChild(dot1);
        left.appendChild(dot2);
        left.appendChild(txt);

        var right = document.createElement('span');
        right.style.color = '#73665E';
        right.textContent = mk.tagText;

        row.appendChild(left);
        row.appendChild(right);
        mFrag.appendChild(row);
      }
      el.mistakeList.textContent = '';
      el.mistakeList.appendChild(mFrag);
    } else {
      el.mistakeSection.classList.add('is-hidden');
    }

    var pkCode = CMath.encodePkCode(state.seed, state.score);
    el.resultPkCode.textContent = pkCode;
    // 六位挑战码只编码种子和分数，不能代表色系专场。
    el.resultPkCode.parentNode.classList.toggle('is-hidden', state.family !== 'all');

    var modeLabel = state.mode === 'daily'
      ? '今日同题赛'
      : (state.mode === 'pk'
        ? '同题PK'
        : (state.family === 'all' ? '无尽试炼' : Data.getFamilyMeta(state.family).shortLabel + '专场'));

    lastResultReport = {
      score: state.score,
      correctCount: st.totalCorrect,
      maxCombo: state.maxCombo,
      avgReact: avgReact,
      tierName: tier.name,
      tierEn: tier.en,
      tierHex: tier.hex,
      kicker: el.resultKicker.textContent,
      subline: el.resultPercentile.textContent,
      nextTierText: el.resultNextTier ? el.resultNextTier.textContent : '',
      summary: el.resultSummaryLine.textContent,
      quote: tier.quote,
      mistakes: st.mistakes.slice(0, 2),
      pkCode: state.family === 'all' ? pkCode : '',
      isNewBest: isNewBest && state.score > 0,
      modeLabel: modeLabel,
      meters: [
        { label: '口红试色鉴色准确度', valText: el.meterAVal.textContent, pct: accA !== null ? accA : 0 },
        { label: '姐妹色微差辨析', valText: el.meterBVal.textContent, pct: accB !== null ? accB : 0 },
        { label: '一眼锁定秒答率（≤1s）', valText: el.meterCVal.textContent, pct: snapPct }
      ]
    };

    // 自动静默提交至小红书原生排行榜（仅 9.51+ 已授权环境生效）
    if (state.mode !== 'pk' && state.family === 'all') {
      syncScoreToLeaderboard(state.mode, state.score);
    }

    // 结算情绪高点柔和弹出一次“指向右上角 ··· → 关注作者”的页内引导浮层（不打扰已静音用户）
    if (!profile.followGuideMuted && !followGuideShownThisSession && state.stats.totalCorrect > 0) {
      followGuideTimerId = global.setTimeout(function () {
        if (state.screen === 'RESULT' && el.rankModal.classList.contains('is-hidden')) {
          openFollowGuide();
        }
      }, 650);
    }
  }

  function openFollowGuide() {
    followGuideShownThisSession = true;
    el.followOverlay.classList.remove('is-hidden');
  }

  function closeFollowGuide(muteForever) {
    el.followOverlay.classList.add('is-hidden');
    if (muteForever) {
      profile.followGuideMuted = true;
      persistProfile();
    }
  }

  // =========================================================
  // 7. 排行榜弹窗交互（board 1/2 + 周期切换 + 4态/2002处理）
  // =========================================================
  function updateRankTabStyles() {
    var boardBtns = el.rankBoardTabs.querySelectorAll('.rank-tab');
    for (var i = 0; i < boardBtns.length; i += 1) {
      boardBtns[i].classList.toggle('is-active', Number(boardBtns[i].getAttribute('data-board')) === rankUi.board);
    }
    // 今日同题榜固定为 day 周期，隐藏多余周期切换
    el.rankPeriodTabs.classList.toggle('is-hidden', rankUi.board === 2);
    var periodBtns = el.rankPeriodTabs.querySelectorAll('.rank-pill');
    for (var j = 0; j < periodBtns.length; j += 1) {
      periodBtns[j].classList.toggle('is-active', periodBtns[j].getAttribute('data-period') === rankUi.period);
    }
  }

  function formatMyRankText(myRank) {
    if (!myRank || !myRank.status) return '暂未上榜';
    if (myRank.status === 'EXACT' && typeof myRank.rank === 'number') {
      return '第 ' + myRank.rank + ' 名 · ' + myRank.score + ' 分';
    }
    if (myRank.status === 'OVER_LIMIT') return '500+ 名（继续冲刺进前 500）';
    if (myRank.status === 'NO_SCORE') return '本期暂无成绩';
    return '完成 1 局即可登榜';
  }

  async function loadAndRenderRank(forceRefresh) {
    rankUi.reqSeq += 1;
    var seq = rankUi.reqSeq;
    updateRankTabStyles();

    el.rankMyVal.textContent = '读取中…';
    el.rankList.textContent = '';
    el.rankStateBox.textContent = '正在加载榜单…';
    el.rankStateBox.classList.remove('is-hidden');

    var period = rankUi.board === 2 ? 'day' : rankUi.period;
    var res = await Bridge.fetchLeaderboard(rankUi.board, period, !!forceRefresh);
    if (seq !== rankUi.reqSeq || !rankSupported || el.rankModal.classList.contains('is-hidden')) return;

    if (!res || !res.ok) {
      if (res && res.errCode === 2002) {
        el.rankStateBox.textContent = '榜单正在统计中，请稍后重新打开查看';
      } else if (res && res.errCode === 2009) {
        el.rankStateBox.textContent = '当前查看人数较多，请稍后再试';
      } else {
        el.rankStateBox.textContent = '榜单暂不可用，稍后再试';
      }
      el.rankMyVal.textContent = '--';
      return;
    }

    el.rankMyVal.textContent = formatMyRankText(res.myRank);

    if (!res.list || res.list.length === 0) {
      el.rankStateBox.textContent = '榜单虚位以待，快开一局拿下榜首！';
      el.rankStateBox.classList.remove('is-hidden');
      return;
    }

    el.rankStateBox.classList.add('is-hidden');
    var frag = document.createDocumentFragment();
    for (var i = 0; i < res.list.length; i += 1) {
      var item = res.list[i];
      var row = document.createElement('div');
      row.className = 'rank-row';

      var left = document.createElement('div');
      left.className = 'rank-row-left';

      var num = document.createElement('span');
      num.className = 'rank-num tabular-nums';
      if (item.rank === 1) num.classList.add('is-top1');
      else if (item.rank === 2) num.classList.add('is-top2');
      else if (item.rank === 3) num.classList.add('is-top3');
      num.textContent = String(item.rank);

      var name = document.createElement('span');
      name.className = 'rank-name';
      name.textContent = (item.nickname && String(item.nickname).trim()) ? String(item.nickname) : '神秘小红薯';

      var sc = document.createElement('span');
      sc.className = 'rank-score tabular-nums';
      sc.textContent = String(item.score) + ' 分';

      left.appendChild(num);
      left.appendChild(name);
      row.appendChild(left);
      row.appendChild(sc);
      frag.appendChild(row);
    }
    el.rankList.textContent = '';
    el.rankList.appendChild(frag);
  }

  function openRankModal(defaultBoard) {
    if (!rankSupported) return;
    rankUi.board = defaultBoard === 2 ? 2 : 1;
    rankUi.period = 'day';
    el.rankModal.classList.remove('is-hidden');
    loadAndRenderRank(false);
  }

  function closeRankModal() {
    rankUi.reqSeq += 1;
    el.rankModal.classList.add('is-hidden');
  }

  // =========================================================
  // 8. 事件绑定与页内 Modal
  // =========================================================
  function openPkModal() {
    el.pkCodeInput.value = '';
    el.pkInputError.classList.add('is-hidden');
    el.pkModal.classList.remove('is-hidden');
    el.pkCodeInput.focus();
  }

  function closePkModal() {
    el.pkModal.classList.add('is-hidden');
  }

  function bindEvents() {
    el.btnSoundHome.addEventListener('click', toggleSound);
    el.btnSoundPlay.addEventListener('click', toggleSound);
    el.heroDots.addEventListener('click', function (ev) {
      var id = ev.target.getAttribute('data-shade-id');
      var shade = Data.LIPSTICK_SHADES.filter(function (item) { return item.id === id; })[0];
      if (shade) { Audio.unlock(); Audio.playTap(); previewShade(shade); }
    });
    el.familyPills.addEventListener('click', function (ev) {
      var button = ev.target.closest('[data-family]');
      if (!button) return;
      selectedFamily = button.getAttribute('data-family');
      var buttons = el.familyPills.querySelectorAll('[data-family]');
      for (var i = 0; i < buttons.length; i += 1) {
        buttons[i].classList.toggle('is-active', buttons[i] === button);
      }
      el.familyModeHint.textContent = selectedFamily === 'all' ? '全色系综合 · 计入总榜' : '专场练习 · 不计入总榜';
      previewShade(Data.getShadesByFamily(selectedFamily)[0]);
      Audio.unlock(); Audio.playTap();
    });
    el.btnCollection.addEventListener('click', openCollection);
    el.btnCollection.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openCollection(); }
    });
    el.btnCollectionClose.addEventListener('click', function () { el.collectionModal.classList.add('is-hidden'); });
    el.collectionModal.addEventListener('click', function (ev) {
      if (ev.target === el.collectionModal) el.collectionModal.classList.add('is-hidden');
    });
    el.collectionGrid.addEventListener('click', function (ev) {
      var button = ev.target.closest('[data-shade-id]');
      if (!button || button.disabled) return;
      selectedCollectionShade = button.getAttribute('data-shade-id');
      renderCollection();
    });
    el.scoreBurst.addEventListener('animationend', function () { el.scoreBurst.classList.add('is-hidden'); });
    el.hudCombo.addEventListener('animationend', function () { el.hudCombo.classList.remove('is-pop'); });
    el.btnStartEndless.addEventListener('click', function () {
      startGame('endless', CMath.randomSeed18(), null);
    });

    el.btnStartDaily.addEventListener('click', function () {
      startGame('daily', CMath.getDailySeed(), null);
    });

    el.btnOpenPkModal.addEventListener('click', openPkModal);
    el.btnPkCancel.addEventListener('click', closePkModal);
    el.pkModal.addEventListener('click', function (ev) {
      if (ev.target === el.pkModal) closePkModal();
    });
    el.pkCodeInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') el.btnPkConfirm.click();
    });

    el.btnPkConfirm.addEventListener('click', function () {
      var decoded = CMath.decodePkCode(el.pkCodeInput.value);
      if (!decoded) {
        el.pkInputError.textContent = '挑战码无效或输入有误，请核对 6 位字母数字';
        el.pkInputError.classList.remove('is-hidden');
        return;
      }
      pendingPk = decoded;
      closePkModal();
      startGame('pk', decoded.seed, { score: decoded.challengerScore, code: decoded.code });
    });

    el.btnPkStart.addEventListener('click', function () {
      if (!pendingPk) return;
      startGame('pk', pendingPk.seed, { score: pendingPk.challengerScore, code: pendingPk.code });
    });

    // 排行榜弹窗事件
    el.btnHomeRank.addEventListener('click', function () {
      openRankModal(1);
    });
    el.btnResultRank.addEventListener('click', function () {
      openRankModal(state.mode === 'daily' ? 2 : 1);
    });
    el.btnRankClose.addEventListener('click', closeRankModal);
    el.rankModal.addEventListener('click', function (ev) {
      if (ev.target === el.rankModal) closeRankModal();
    });
    el.rankBoardTabs.addEventListener('click', function (ev) {
      var btn = ev.target;
      if (!btn || !btn.classList.contains('rank-tab')) return;
      var nextBoard = Number(btn.getAttribute('data-board'));
      if (nextBoard === rankUi.board) return;
      rankUi.board = nextBoard;
      loadAndRenderRank(false);
    });
    el.rankPeriodTabs.addEventListener('click', function (ev) {
      var btn = ev.target;
      if (!btn || !btn.classList.contains('rank-pill')) return;
      var nextPeriod = btn.getAttribute('data-period');
      if (!nextPeriod || nextPeriod === rankUi.period) return;
      rankUi.period = nextPeriod;
      loadAndRenderRank(false);
    });

    el.btnQuitPlay.addEventListener('click', function () {
      clearTimers();
      refreshHomeStats();
      showView('HOME');
    });

    el.lipstickOptions.addEventListener('click', function (ev) {
      var target = ev.target;
      while (target && target !== el.lipstickOptions && !target.classList.contains('lipstick-opt')) {
        target = target.parentNode;
      }
      if (!target || target === el.lipstickOptions || !state.currentQ || state.currentQ.type !== 'A') return;
      var idx = Number(target.getAttribute('data-idx'));
      var opt = state.currentQ.options[idx];
      if (!opt) return;
      if (opt.isCorrect) target.classList.add('is-correct');
      handleAnswer(opt.isCorrect, { pickedIdx: idx, pickedOpt: opt });
    });

    el.matrixBoard.addEventListener('click', function (ev) {
      var target = ev.target;
      if (!target || !target.classList.contains('matrix-cell') || !state.currentQ || state.currentQ.type !== 'B') return;
      var idx = Number(target.getAttribute('data-idx'));
      if (idx === state.currentQ.oddIndex) target.classList.add('is-correct');
      handleAnswer(idx === state.currentQ.oddIndex, { pickedIdx: idx });
    });

    el.btnSavePoster.addEventListener('click', handleSavePoster);
    el.btnShareCard.addEventListener('click', handleShareCard);
    el.btnPostNote.addEventListener('click', handlePostNote);

    el.btnRetry.addEventListener('click', function () {
      if (state.mode === 'daily') {
        startGame('daily', CMath.getDailySeed(), null);
      } else {
        startGame('endless', CMath.randomSeed18(), null, state.family);
      }
    });

    el.btnBackHome.addEventListener('click', function () {
      clearTimers();
      closeFollowGuide(false);
      refreshHomeStats();
      showView('HOME');
    });

    el.btnFollowGuide.addEventListener('click', function () {
      openFollowGuide();
    });
    el.btnFollowOk.addEventListener('click', function () {
      closeFollowGuide(false);
    });
    el.btnFollowMute.addEventListener('click', function () {
      closeFollowGuide(true);
    });
    el.followOverlay.addEventListener('click', function (ev) {
      if (ev.target === el.followOverlay) closeFollowGuide(false);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        Audio.stopFeedback();
        Bridge.setKeepScreenOn(false);
      }
      if (!document.hidden && state.screen === 'PLAYING') {
        state.lastTickMs = performance.now();
        Bridge.setKeepScreenOn(true);
        updateHud();
      }
    });

    global.addEventListener('resize', syncViewportHeight);
    if (global.visualViewport && typeof global.visualViewport.addEventListener === 'function') {
      global.visualViewport.addEventListener('resize', syncViewportHeight);
    }
  }

  // =========================================================
  // 9. 启动引导
  // =========================================================
  async function boot() {
    if (supportsFlexGap()) {
      document.documentElement.classList.add('supports-flex-gap');
    }
    syncViewportHeight();
    if (global.RednoteIcons && typeof global.RednoteIcons.hydrate === 'function') {
      global.RednoteIcons.hydrate(document);
    }

    if (Data.LIPSTICK_SHADES && Data.LIPSTICK_SHADES.length > 0) {
      Render.renderLipstickSwatch(el.heroSwatchCanvas, Data.LIPSTICK_SHADES[0], 101, 112);
      el.heroStaticSwatch.classList.add('is-hidden');
      el.heroSwatchCanvas.classList.remove('is-hidden');
    }

    bindEvents();
    syncSoundButtons();
    refreshHomeStats();
    el.bootStatus.textContent = '高定口红色库已就绪';

    Bridge.onRankAvailabilityChange(function (avail) {
      setRankButtonsVisible(avail);
    });

    Bridge.applyCapsuleSafeTop();

    profileReady = Bridge.loadProfile();
    var saved = await profileReady;
    if (saved && typeof saved.bestScore === 'number') {
      profile.bestScore = Math.max(profile.bestScore, saved.bestScore);
      profile.bestCombo = Math.max(profile.bestCombo, saved.bestCombo || 0);
      profile.bestTierName = saved.bestTierName || Data.getRankTier(profile.bestScore).name;
      profile.totalGames = Math.max(profile.totalGames, saved.totalGames || 0);
      profile.followGuideMuted = !!saved.followGuideMuted;
      if (Array.isArray(saved.unlockedShades)) {
        saved.unlockedShades.forEach(function (id) {
          if (Data.LIPSTICK_SHADES.some(function (shade) { return shade.id === id; }) && profile.unlockedShades.indexOf(id) === -1) profile.unlockedShades.push(id);
        });
      }
      if (!soundTouched && typeof saved.soundEnabled === 'boolean') {
        profile.soundEnabled = saved.soundEnabled;
        Audio.setSoundEnabled(profile.soundEnabled);
        syncSoundButtons();
      }
      refreshHomeStats();
    }

    var canRank = await Bridge.canUseLeaderboard();
    setRankButtonsVisible(canRank);
  }

  boot();
}(window));