(function (global) {
  'use strict';

  // AIGC 资源映射表（后续用户放入对应切图 PNG 后自动替换占位符）
  var SPRITE_META = {
    // roles
    worker_deadfish:  { path: './assets/img/roles/worker_deadfish.png',  emoji: '😐', label: '打工人·死鱼眼', bg: '#FFFDF4' },
    worker_sneaky:    { path: './assets/img/roles/worker_sneaky.png',    emoji: '😏', label: '偷感摸鱼',     bg: '#E0F2FE' },
    worker_sweat:     { path: './assets/img/roles/worker_sweat.png',     emoji: '😰', label: '汗流浃背',     bg: '#FEF3C7' },
    worker_forced:    { path: './assets/img/roles/worker_forced.png',    emoji: '😬', label: '微笑忍耐',     bg: '#FCE7F3' },
    worker_typing:    { path: './assets/img/roles/worker_typing.png',    emoji: '⌨️', label: '狂敲键盘',     bg: '#EDE9FE' },
    worker_victory:   { path: './assets/img/roles/worker_victory.png',   emoji: '🥳', label: '准点起飞',     bg: '#DCFCE7' },
    worker_meltdown:  { path: './assets/img/roles/worker_meltdown.png',  emoji: '🤯', label: '当场掀桌',     bg: '#FEE2E2' },
    boss_serious:     { path: './assets/img/roles/boss_serious.png',     emoji: '🧐', label: '地中海老板',   bg: '#F1F5F9' },
    boss_sneaky:      { path: './assets/img/roles/boss_sneaky.png',      emoji: '😈', label: '老板回马枪',   bg: '#FFE4E6' },
    hr_smile:         { path: './assets/img/roles/hr_smile.png',         emoji: '🙂', label: '笑面虎HR',     bg: '#FCE7F3' },
    colleague_toxic:  { path: './assets/img/roles/colleague_toxic.png',  emoji: '🫠', label: '甩锅同事',     bg: '#FEF9C3' },
    colleague_gossip: { path: './assets/img/roles/colleague_gossip.png', emoji: '👀', label: '八卦同事',     bg: '#DBEAFE' },
    pm_pie:           { path: './assets/img/roles/pm_pie.png',           emoji: '📊', label: '画饼PM',       bg: '#F3E8FF' },
    client:           { path: './assets/img/roles/client.png',           emoji: '📢', label: '夺命甲方',     bg: '#FFEDD5' },
    guard:            { path: './assets/img/roles/guard.png',            emoji: '🔦', label: '行政门卫',     bg: '#E2E8F0' },
    // props
    desk:             { path: './assets/img/props/desk.png',             emoji: '🪑', label: '办公桌',       bg: '#FEF3C7' },
    laptop:           { path: './assets/img/props/laptop.png',           emoji: '💻', label: '笔记本',       bg: '#E2E8F0' },
    keyboard:         { path: './assets/img/props/keyboard.png',         emoji: '⌨️', label: '机械键盘',     bg: '#F1F5F9' },
    punch_machine:    { path: './assets/img/props/punch_machine.png',    emoji: '⏱️', label: '打卡机',       bg: '#DCFCE7' },
    coffee:           { path: './assets/img/props/coffee.png',           emoji: '🧋', label: '冰美式',       bg: '#DBEAFE' },
    bento:            { path: './assets/img/props/bento.png',            emoji: '🍱', label: '猪脚饭',       bg: '#FFEDD5' },
    pie_normal:       { path: './assets/img/props/pie_normal.png',       emoji: '🫓', label: '老板大饼',     bg: '#FEF9C3' },
    pie_gold:         { path: './assets/img/props/pie_gold.png',         emoji: '🌟', label: '金色大饼',     bg: '#FEF08A' },
    toilet_paper:     { path: './assets/img/props/toilet_paper.png',     emoji: '🧻', label: '卷纸',         bg: '#F8FAFC' },
    phone:            { path: './assets/img/props/phone.png',            emoji: '📱', label: '手机',         bg: '#E0E7FF' },
    microwave:        { path: './assets/img/props/microwave.png',        emoji: '🍲', label: '微波炉',       bg: '#FFEDD5' },
    folder:           { path: './assets/img/props/folder.png',           emoji: '📁', label: '急件',         bg: '#FEE2E2' },
    ticket:           { path: './assets/img/props/ticket.png',           emoji: '🚄', label: '高铁票',       bg: '#DBEAFE' },
    headphone:        { path: './assets/img/props/headphone.png',        emoji: '🎧', label: '降噪耳机',     bg: '#EDE9FE' },
    // badges
    stamp_pass:       { path: './assets/img/badges/stamp_pass.png',       emoji: '✅', label: '摸鱼成功',     bg: '#DCFCE7' },
    stamp_melt:       { path: './assets/img/badges/stamp_melt.png',       emoji: '💥', label: '当场掀桌',     bg: '#FEE2E2' },
    ssr_seal:         { path: './assets/img/badges/ssr_seal.png',         emoji: '🏆', label: 'SSR印章',      bg: '#FEF08A' }
  };

  var loadedImages = {};

  function preloadSprites() {
    var keys = Object.keys(SPRITE_META);
    keys.forEach(function (k) {
      var img = new Image();
      img.onload = function () {
        loadedImages[k] = { ok: true, img: img };
      };
      img.onerror = function () {
        loadedImages[k] = { ok: false, img: null };
      };
      img.src = SPRITE_META[k].path;
    });
  }

  // 生成 DOM 可用的贴纸节点（优先真实 PNG，缺失时使用波普占位卡片）
  function createSpriteElement(key, sizePx, extraClass) {
    var meta = SPRITE_META[key] || { emoji: '📎', label: key, bg: '#FFFDF4' };
    var wrap = document.createElement('div');
    wrap.className = 'sprite-box' + (extraClass ? ' ' + extraClass : '');
    if (sizePx) {
      wrap.style.width = sizePx + 'px';
      wrap.style.height = sizePx + 'px';
    }
    var state = loadedImages[key];
    if (state && state.ok && state.img) {
      var img = document.createElement('img');
      img.src = meta.path;
      img.alt = meta.label;
      img.className = 'sprite-img';
      wrap.appendChild(img);
    } else {
      wrap.classList.add('is-placeholder');
      wrap.style.backgroundColor = meta.bg;
      var em = document.createElement('span');
      em.className = 'sprite-emoji';
      em.textContent = meta.emoji;
      var lb = document.createElement('span');
      lb.className = 'sprite-label';
      lb.textContent = meta.label;
      wrap.appendChild(em);
      wrap.appendChild(lb);
    }
    return wrap;
  }

  // 在 Canvas 上绘制贴纸（用于 3:4 诊断书海报导出）
  function drawSpriteOnCanvas(ctx, key, cx, cy, size) {
    var state = loadedImages[key];
    var meta = SPRITE_META[key] || { emoji: '📎', label: key, bg: '#FFFDF4' };
    var half = size / 2;
    if (state && state.ok && state.img) {
      ctx.drawImage(state.img, cx - half, cy - half, size, size);
      return;
    }
    ctx.save();
    ctx.fillStyle = '#18181B';
    roundRect(ctx, cx - half + 6, cy - half + 6, size, size, 22);
    ctx.fill();

    ctx.fillStyle = meta.bg;
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 4;
    roundRect(ctx, cx - half, cy - half, size, size, 22);
    ctx.fill();
    ctx.stroke();

    ctx.font = Math.round(size * 0.44) + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.emoji, cx, cy - size * 0.08);

    ctx.fillStyle = '#18181B';
    ctx.font = 'bold ' + Math.max(18, Math.round(size * 0.14)) + 'px sans-serif';
    ctx.fillText(meta.label, cx, cy + size * 0.30);
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function wrapText(ctx, text, x, y, maxW, lineH) {
    var chars = String(text || '').split('');
    var line = '';
    var curY = y;
    for (var i = 0; i < chars.length; i += 1) {
      var testLine = line + chars[i];
      if (ctx.measureText(testLine).width > maxW && line.length > 0) {
        ctx.fillText(line, x, curY);
        line = chars[i];
        curY += lineH;
      } else {
        line = testLine;
      }
    }
    if (line) ctx.fillText(line, x, curY);
  }

  // 生成 3:4（1080×1440）职场精神状态诊断书海报
  function generatePosterDataUrl(report) {
    var W = 1080;
    var H = 1440;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');

    // 1. 便签网格底色
    ctx.fillStyle = '#FFFDF4';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#EAE5D3';
    ctx.lineWidth = 2;
    for (var gx = 0; gx < W; gx += 48) {
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
    }
    for (var gy = 0; gy < H; gy += 48) {
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
    }

    // 外框
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 8;
    ctx.strokeRect(36, 36, W - 72, H - 72);

    // 2. 刊头
    ctx.fillStyle = '#FFE033';
    ctx.fillRect(40, 40, W - 80, 118);
    ctx.fillStyle = '#18181B';
    ctx.fillRect(40, 156, W - 80, 6);
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('打工人精神状态诊断单', 72, 112);
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(report.modeLabel || '今日工位班次', W - 72, 110);

    // 3. 主视觉卡 + 诊断人设
    var diag = report.diagnosis;
    var isMelt = diag.branch === 'meltdown';
    ctx.fillStyle = '#18181B';
    roundRect(ctx, 76, 200, W - 140, 420, 24);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 5;
    roundRect(ctx, 64, 188, W - 140, 420, 24);
    ctx.fill();
    ctx.stroke();

    drawSpriteOnCanvas(ctx, isMelt ? 'worker_meltdown' : 'worker_victory', 235, 398, 240);

    // 稀有度徽章
    ctx.fillStyle = diag.color || '#FF3B5C';
    roundRect(ctx, 395, 224, 150, 52, 12);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(diag.rarity + ' 认证', 470, 259);

    ctx.fillStyle = '#18181B';
    ctx.textAlign = 'left';
    ctx.font = 'bold 62px sans-serif';
    ctx.fillText(diag.name, 395, 352);

    ctx.font = 'bold 34px sans-serif';
    ctx.fillStyle = '#FF3B5C';
    ctx.fillText('累计窝囊费：¥' + report.wage, 395, 426);

    ctx.fillStyle = '#475569';
    ctx.font = '28px sans-serif';
    ctx.fillText('闯过第 ' + report.stagesCleared + ' 关 · 段位：' + (report.tierName || '打工人'), 395, 482);
    if (report.rankText) {
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(report.rankText, 395, 536);
    }

    // 4. 四维属性条
    var tags = report.tags || { SL: 50, PA: 50, RB: 50, SP: 50 };
    var bars = [
      { label: '摸鱼力', val: tags.SL, color: '#2B7FFF' },
      { label: '忍耐力', val: tags.PA, color: '#00D67D' },
      { label: '反骨值', val: tags.RB, color: '#FF3B5C' },
      { label: '手速值', val: tags.SP, color: '#9B51E0' }
    ];
    ctx.textAlign = 'left';
    bars.forEach(function (b, idx) {
      var by = 665 + idx * 72;
      ctx.fillStyle = '#18181B';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(b.label, 76, by + 30);

      ctx.fillStyle = '#E2E8F0';
      roundRect(ctx, 210, by, 670, 38, 12);
      ctx.fill();
      ctx.strokeStyle = '#18181B';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = b.color;
      var fillW = Math.max(24, Math.round(670 * (b.val / 100)));
      roundRect(ctx, 210, by, fillW, 38, 12);
      ctx.fill();

      ctx.fillStyle = '#18181B';
      ctx.textAlign = 'right';
      ctx.fillText(String(b.val), 995, by + 30);
      ctx.textAlign = 'left';
    });

    // 5. 毒舌医嘱框
    ctx.fillStyle = '#FEF9C3';
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 4;
    roundRect(ctx, 68, 975, W - 136, 220, 20);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#18181B';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('📋 主任医师诊断医嘱：', 100, 1028);
    ctx.font = '32px sans-serif';
    wrapText(ctx, diag.prescription, 100, 1084, W - 200, 48);

    // 6. 底部挑战码 & 口令
    ctx.fillStyle = '#18181B';
    ctx.fillRect(68, 1236, W - 136, 4);
    ctx.font = 'bold 32px sans-serif';
    ctx.fillText('同工位挑战码：' + (report.pkCode || '------'), 72, 1300);
    ctx.font = '26px sans-serif';
    ctx.fillStyle = '#475569';
    ctx.fillText('小红书搜「打工人摸鱼模拟器」，测测你今天几级发疯', 72, 1356);

    return canvas.toDataURL('image/jpeg', 0.90);
  }

  global.SlackingRenderer = {
    SPRITE_META: SPRITE_META,
    preloadSprites: preloadSprites,
    createSpriteElement: createSpriteElement,
    generatePosterDataUrl: generatePosterDataUrl
  };
}(window));
