(function (global) {
  'use strict';

  function cat() {
    return global.CyberMuyuCatalog;
  }

  // AIGC 素材图集统一加载器（图片就绪即无缝替换占位图）
  var sheets = {
    muyu: { src: './assets/img/muyu-skins.png', cols: 3, rows: 2, img: null, ready: false },
    mallets: { src: './assets/img/mallets.png', cols: 2, rows: 2, img: null, ready: false },
    shrine: { src: './assets/img/shrine-items.png', cols: 3, rows: 2, img: null, ready: false },
    fx: { src: './assets/img/board-fx.png', cols: 2, rows: 2, img: null, ready: false },
    icons: { src: './assets/img/ui-icons.png', cols: 4, rows: 3, img: null, ready: false }
  };

  var onSheetReadyCb = null;

  function preloadAigcSheets(onReady) {
    onSheetReadyCb = onReady || null;
    var keys = Object.keys(sheets);
    for (var i = 0; i < keys.length; i += 1) {
      (function (k) {
        var entry = sheets[k];
        var img = new global.Image();
        img.onload = function () {
          if (img.naturalWidth > 0) {
            entry.img = img;
            entry.ready = true;
            if (onSheetReadyCb) onSheetReadyCb(k);
          }
        };
        img.onerror = function () {
          entry.ready = false;
        };
        img.src = entry.src;
      }(keys[i]));
    }
  }

  function drawSheetCell(ctx, sheetKey, col, row, dx, dy, dw, dh) {
    var entry = sheets[sheetKey];
    if (!entry || !entry.ready || !entry.img) return false;
    var cw = entry.img.naturalWidth / entry.cols;
    var ch = entry.img.naturalHeight / entry.rows;
    ctx.drawImage(entry.img, col * cw, row * ch, cw, ch, dx, dy, dw, dh);
    return true;
  }

  // =========================================================
  // 木鱼交互舞台 Canvas（AIGC 贴图优先 + 弹性形变 + 对象池粒子 + 静止休眠）
  // =========================================================
  function createStagePainter(canvas) {
    var ctx = canvas ? canvas.getContext('2d') : null;
    var rafId = 0;
    var lastFrameTs = 0;
    var idleSince = 0;
    var skinId = 'rosewood';
    var malletId = 'default';
    var flowUntil = 0;
    var focusMode = false;
    var shrineLvs = [0, 0, 0, 0, 0];

    var hitAnim = 0;     // 0..1 木鱼受击形变衰减
    var malletAnim = 0;  // 0..1 木槌敲下回弹

    // 预分配对象池（零 GC）
    var ripples = [];
    for (var i = 0; i < 6; i += 1) ripples.push({ alive: false, r: 0, alpha: 0, crit: false });

    var floats = [];
    for (var j = 0; j < 24; j += 1) floats.push({ alive: false, x: 0, y: 0, vy: 0, text: '', alpha: 0, crit: false, age: 0 });

    var foils = [];
    for (var k = 0; k < 40; k += 1) foils.push({ alive: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, size: 5, color: '#F2C96B', age: 0 });

    var kois = [];
    for (var m = 0; m < 4; m += 1) kois.push({ alive: false, x: 0, y: 0, vx: 0, phase: 0, size: 42 });

    var width = 320;
    var height = 160;
    var dpr = Math.min(global.devicePixelRatio || 1, 2);

    function resize() {
      if (!canvas) return;
      var rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      width = Math.round(rect.width);
      height = Math.round(rect.height);
      dpr = Math.min(global.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      drawOnce();
    }

    function wake() {
      idleSince = 0;
      if (!rafId && canvas) {
        lastFrameTs = global.performance ? global.performance.now() : Date.now();
        rafId = global.requestAnimationFrame(loop);
      }
    }

    function stop() {
      if (rafId) {
        global.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function setVisualState(opts) {
      if (opts.skinId) skinId = opts.skinId;
      if (opts.malletId) malletId = opts.malletId;
      if (typeof opts.flowUntil === 'number') flowUntil = opts.flowUntil;
      if (typeof opts.focusMode === 'boolean') focusMode = opts.focusMode;
      if (Array.isArray(opts.shrine)) shrineLvs = opts.shrine.slice();
      drawOnce();
    }

    function triggerTap(floatText, isCrit) {
      hitAnim = 1;
      malletAnim = 1;

      for (var i = 0; i < ripples.length; i += 1) {
        if (!ripples[i].alive) {
          ripples[i].alive = true;
          ripples[i].r = 28;
          ripples[i].alpha = isCrit ? 0.9 : 0.65;
          ripples[i].crit = !!isCrit;
          break;
        }
      }

      if (floatText) {
        for (var j = 0; j < floats.length; j += 1) {
          if (!floats[j].alive) {
            floats[j].alive = true;
            floats[j].x = width * 0.5 + (Math.random() * 68 - 34);
            floats[j].y = height * 0.34;
            floats[j].vy = isCrit ? -1.45 : -1.1;
            floats[j].text = floatText;
            floats[j].alpha = 1;
            floats[j].crit = !!isCrit;
            floats[j].age = 0;
            break;
          }
        }
      }

      var burst = isCrit ? 12 : 4;
      var spawned = 0;
      for (var k = 0; k < foils.length && spawned < burst; k += 1) {
        if (!foils[k].alive) {
          var ang = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
          var spd = 1.4 + Math.random() * 2.4;
          foils[k].alive = true;
          foils[k].x = width * 0.5;
          foils[k].y = height * 0.56;
          foils[k].vx = Math.cos(ang) * spd;
          foils[k].vy = Math.sin(ang) * spd;
          foils[k].rot = Math.random() * 6.28;
          foils[k].vr = (Math.random() - 0.5) * 0.25;
          foils[k].size = isCrit ? 6 : 4;
          foils[k].color = isCrit ? '#FFE48A' : '#E5B962';
          foils[k].age = 0;
          spawned += 1;
        }
      }

      wake();
    }

    function triggerKoiRain() {
      for (var i = 0; i < kois.length; i += 1) {
        kois[i].alive = true;
        kois[i].x = -40 - i * 55;
        kois[i].y = height * (0.25 + i * 0.16);
        kois[i].vx = 2.0 + i * 0.35;
        kois[i].phase = i * 1.4;
        kois[i].size = 44;
      }
      wake();
    }

    function drawFallbackMuyu(cx, cy, r, skin) {
      var grad = ctx.createRadialGradient(cx - r * 0.2, cy - r * 0.2, r * 0.15, cx, cy, r * 1.15);
      grad.addColorStop(0, skin.bodyColor);
      grad.addColorStop(1, skin.bodyDark);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 1.05, r * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = skin.accent;
      ctx.stroke();

      // 鱼口槽
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(cx - r * 0.55, cy + r * 0.08, r * 1.1, r * 0.16, 6)
        : ctx.rect(cx - r * 0.55, cy + r * 0.08, r * 1.1, r * 0.16);
      ctx.fill();

      // 居中提示字
      ctx.fillStyle = skin.accent;
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(skin.name, cx, cy - r * 0.18);
    }

    function drawOnce() {
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      var skin = cat().getSkinById(skinId);
      var cx = width * 0.5;
      var cy = height * (focusMode ? 0.54 : 0.60);
      var baseSize = Math.min(width * 0.42, height * (focusMode ? 0.64 : 0.72));

      // 心流呼吸光晕（按时间戳自动熄灭，零空转耗电）
      var isFlowActive = Date.now() < flowUntil;
      if (isFlowActive) {
        var glow = ctx.createRadialGradient(cx, cy, baseSize * 0.2, cx, cy, baseSize * 0.95);
        glow.addColorStop(0, 'rgba(245, 196, 81, 0.36)');
        glow.addColorStop(1, 'rgba(245, 196, 81, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy, baseSize * 0.95, 0, Math.PI * 2);
        ctx.fill();
      }

      // 两侧完整展示全部 5 件已点亮祈福龛摆件 (AIGC 贴图优先)
      if (!focusMode) {
        var ornSize = Math.min(42, height * 0.26);
        var slots = [
          { idx: 0, x: width * 0.10, y: cy - 8 },
          { idx: 1, x: width * 0.20, y: cy + 20 },
          { idx: 3, x: width * 0.14, y: cy - 38 },
          { idx: 2, x: width * 0.80, y: cy + 20 },
          { idx: 4, x: width * 0.90, y: cy - 8 }
        ];
        for (var s = 0; s < slots.length; s += 1) {
          var sl = slots[s];
          var lv = shrineLvs[sl.idx] || 0;
          if (lv <= 0) continue;
          var item = cat().SHRINE_ITEMS[sl.idx];
          var drawn = drawSheetCell(ctx, 'shrine', item.grid[0], item.grid[1], sl.x - ornSize * 0.5, sl.y - ornSize * 0.5, ornSize, ornSize);
          if (!drawn) {
            ctx.fillStyle = 'rgba(229, 185, 98, 0.18)';
            ctx.beginPath();
            ctx.arc(sl.x, sl.y, ornSize * 0.42, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = lv >= 3 ? '#FFE49E' : '#E5B962';
            ctx.lineWidth = lv >= 3 ? 2 : 1.2;
            ctx.stroke();
            ctx.fillStyle = '#FFE9A3';
            ctx.font = 'bold 10px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(item.name.slice(2, 4), sl.x, sl.y);
          }
        }
      }

      // 扩散波纹
      for (var i = 0; i < ripples.length; i += 1) {
        var rp = ripples[i];
        if (!rp.alive) continue;
        ctx.strokeStyle = rp.crit ? 'rgba(255, 228, 138,' + rp.alpha.toFixed(2) + ')' : 'rgba(229, 185, 98,' + rp.alpha.toFixed(2) + ')';
        ctx.lineWidth = rp.crit ? 2.5 : 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, rp.r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 木鱼本体 (弹性形变)
      var sx = 1 + hitAnim * 0.08;
      var sy = 1 - hitAnim * 0.09;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sx, sy);
      var muyuDrawn = drawSheetCell(ctx, 'muyu', skin.grid[0], skin.grid[1], -baseSize * 0.62, -baseSize * 0.55, baseSize * 1.24, baseSize * 1.1);
      if (!muyuDrawn) {
        drawFallbackMuyu(0, 0, baseSize * 0.52, skin);
      }
      ctx.restore();

      // 木槌敲击动画（默认 AIGC 木鱼自带配套槌，仅在装备 4 款专属木槌或未加载贴图时额外叠画）
      var malDef = cat().getMalletById(malletId);
      if (malDef || !muyuDrawn) {
        var mAngle = -0.35 + malletAnim * 0.48;
        ctx.save();
        ctx.translate(cx + baseSize * 0.56, cy - baseSize * 0.24);
        ctx.rotate(mAngle);
        var mDrawn = malDef ? drawSheetCell(ctx, 'mallets', malDef.grid[0], malDef.grid[1], -44, -22, 62, 62) : false;
        if (!mDrawn) {
          ctx.strokeStyle = '#D6A45B';
          ctx.lineWidth = 5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(14, 16);
          ctx.lineTo(-22, -10);
          ctx.stroke();
          ctx.fillStyle = '#F2C97D';
          ctx.beginPath();
          ctx.arc(-24, -12, 8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 金箔粒子
      for (var k = 0; k < foils.length; k += 1) {
        var f = foils[k];
        if (!f.alive) continue;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        ctx.globalAlpha = Math.max(0, 1 - f.age / 40);
        ctx.fillStyle = f.color;
        ctx.fillRect(-f.size * 0.5, -f.size * 0.5, f.size, f.size * 0.7);
        ctx.restore();
      }

      // 金色锦鲤游动（优先 AIGC board-fx.png 格 [1,1]）
      for (var q = 0; q < kois.length; q += 1) {
        var koi = kois[q];
        if (!koi.alive) continue;
        var ky = koi.y + Math.sin(koi.phase) * 10;
        var koiDrawn = drawSheetCell(ctx, 'fx', 1, 1, koi.x - koi.size * 0.6, ky - koi.size * 0.4, koi.size * 1.2, koi.size * 0.8);
        if (!koiDrawn) {
          ctx.fillStyle = '#F5C451';
          ctx.beginPath();
          ctx.ellipse(koi.x, ky, 16, 7, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 飘字
      for (var j = 0; j < floats.length; j += 1) {
        var fl = floats[j];
        if (!fl.alive) continue;
        ctx.save();
        ctx.globalAlpha = Math.max(0, fl.alpha);
        ctx.font = fl.crit ? 'bold 17px sans-serif' : 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = fl.crit ? '#FFE78A' : '#FBF4E4';
        ctx.fillText(fl.text, fl.x, fl.y);
        ctx.restore();
      }

      ctx.restore();
    }

    function loop(now) {
      var dt = Math.min(50, Math.max(8, now - lastFrameTs)) / 16.67;
      lastFrameTs = now;
      var active = Date.now() < flowUntil;

      if (hitAnim > 0.01) { hitAnim *= Math.pow(0.78, dt); active = true; } else { hitAnim = 0; }
      if (malletAnim > 0.01) { malletAnim *= Math.pow(0.80, dt); active = true; } else { malletAnim = 0; }

      for (var i = 0; i < ripples.length; i += 1) {
        var rp = ripples[i];
        if (!rp.alive) continue;
        rp.r += 2.6 * dt;
        rp.alpha -= 0.032 * dt;
        if (rp.alpha <= 0) rp.alive = false;
        else active = true;
      }

      for (var j = 0; j < floats.length; j += 1) {
        var fl = floats[j];
        if (!fl.alive) continue;
        fl.y += fl.vy * dt;
        fl.age += dt;
        if (fl.age > 22) fl.alpha -= 0.05 * dt;
        if (fl.alpha <= 0) fl.alive = false;
        else active = true;
      }

      for (var k = 0; k < foils.length; k += 1) {
        var f = foils[k];
        if (!f.alive) continue;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.vy += 0.08 * dt;
        f.rot += f.vr * dt;
        f.age += dt;
        if (f.age >= 40) f.alive = false;
        else active = true;
      }

      for (var q = 0; q < kois.length; q += 1) {
        var koi = kois[q];
        if (!koi.alive) continue;
        koi.x += koi.vx * dt;
        koi.phase += 0.16 * dt;
        if (koi.x > width + 60) koi.alive = false;
        else active = true;
      }

      drawOnce();

      if (!active) {
        if (!idleSince) idleSince = now;
        if (now - idleSince > 600) {
          rafId = 0;
          return;
        }
      } else {
        idleSince = 0;
      }

      rafId = global.requestAnimationFrame(loop);
    }

    return {
      resize: resize,
      setVisualState: setVisualState,
      triggerTap: triggerTap,
      triggerKoiRain: triggerKoiRain,
      drawOnce: drawOnce,
      stop: stop
    };
  }

  // =========================================================
  // 3:4 国潮烫金今日运势签海报生成器 (900 × 1200)
  // =========================================================
  function renderFortunePoster(opts) {
    var W = 900;
    var H = 1200;
    var c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    var ctx = c.getContext('2d');

    var meta = opts.meta || cat().RARITY_META.COMMON;
    var fortune = opts.fortune || cat().FORTUNES.COMMON[0];
    var record = opts.record || { d: '2026-11-29', lv: 1, merit: 0, st: 1, term: '' };

    // 背景渐变
    var bgGrad = ctx.createLinearGradient(0, 0, W, H);
    if (meta.code === 'KOI_SSR') {
      bgGrad.addColorStop(0, '#1D1418');
      bgGrad.addColorStop(0.55, '#3E151B');
      bgGrad.addColorStop(1, '#1A1115');
    } else if (meta.code === 'SUPER') {
      bgGrad.addColorStop(0, '#B5242B');
      bgGrad.addColorStop(1, '#7E161C');
    } else {
      bgGrad.addColorStop(0, meta.bg);
      bgGrad.addColorStop(1, '#F3E8D4');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // 祈福龛满阶或常规双层烫金边框
    var goldFrame = !!opts.hasGoldFrame;
    ctx.strokeStyle = goldFrame ? '#FFE48A' : meta.accent;
    ctx.lineWidth = goldFrame ? 6 : 3;
    ctx.strokeRect(36, 36, W - 72, H - 72);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(50, 50, W - 100, H - 100);

    // 顶栏：日期 + 修行称号 + 连续打卡
    ctx.fillStyle = meta.fg;
    ctx.font = '600 26px "Songti SC", "STSong", serif';
    ctx.textAlign = 'left';
    ctx.fillText(record.d.replace(/-/g, ' · ') + (record.term ? ' · ' + record.term : ''), 82, 112);

    ctx.textAlign = 'right';
    ctx.fillText('连续禅敲第 ' + (record.st || 1) + ' 天', W - 82, 112);

    ctx.fillStyle = meta.accent;
    ctx.font = '600 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('修行境界 · ' + (opts.titleName || '初入赛博门'), W / 2, 162);

    // 稀有度绸带 + 粉丝角标 / 同题赛角标
    ctx.fillStyle = meta.accent;
    ctx.fillRect(W / 2 - 190, 198, 380, 56);
    ctx.fillStyle = meta.code === 'KOI_SSR' || meta.code === 'SUPER' ? '#2A120A' : '#FFFDF8';
    ctx.font = 'bold 28px "Songti SC", "STSong", serif';
    ctx.fillText(meta.name + ' · ' + meta.sub, W / 2, 236);

    if (opts.hasFanBadge) {
      ctx.strokeStyle = '#FFE48A';
      ctx.lineWidth = 2;
      ctx.strokeRect(W - 235, 198, 152, 42);
      ctx.fillStyle = '#FFE48A';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('头号有缘人', W - 159, 226);
    }

    // 锦鲤暗纹 (优先使用 AIGC board-fx.png 格 [1,1])
    ctx.save();
    ctx.globalAlpha = meta.code === 'KOI_SSR' ? 0.22 : 0.12;
    drawSheetCell(ctx, 'fx', 1, 1, W / 2 - 180, 290, 360, 240);
    ctx.restore();

    // 主签题大字
    ctx.fillStyle = meta.fg;
    ctx.font = 'bold 92px "Songti SC", "STSong", "SimSun", serif';
    ctx.textAlign = 'center';
    ctx.fillText(fortune.title, W / 2, 468);

    // 朱砂方印
    ctx.fillStyle = '#B8292F';
    ctx.fillRect(W / 2 + 235, 382, 62, 118);
    ctx.fillStyle = '#FFF7E0';
    ctx.font = 'bold 24px "Songti SC", serif';
    ctx.fillText('诸', W / 2 + 266, 412);
    ctx.fillText('事', W / 2 + 266, 440);
    ctx.fillText('顺', W / 2 + 266, 468);
    ctx.fillText('遂', W / 2 + 266, 492);

    // 分隔虚线
    ctx.strokeStyle = meta.accent;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(96, 560);
    ctx.lineTo(W - 96, 560);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // 今日宜 / 今日忌
    ctx.textAlign = 'left';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillStyle = meta.accent;
    ctx.fillText('【今日宜】', 96, 632);
    ctx.fillStyle = meta.fg;
    ctx.font = '500 28px sans-serif';
    ctx.fillText(fortune.yi, 250, 632);

    ctx.font = 'bold 28px sans-serif';
    ctx.fillStyle = meta.accent;
    ctx.fillText('【今日忌】', 96, 692);
    ctx.fillStyle = meta.fg;
    ctx.font = '500 28px sans-serif';
    ctx.fillText(fortune.ji, 250, 692);

    // 治愈签文自动换行
    ctx.fillStyle = meta.fg;
    ctx.font = '500 32px "Songti SC", "STSong", serif';
    ctx.textAlign = 'center';
    var lines = wrapChinese(ctx, '“' + fortune.text + '”', W - 180);
    for (var l = 0; l < lines.length; l += 1) {
      ctx.fillText(lines[l], W / 2, 795 + l * 50);
    }

    // 底部战绩印记框 (锚定底部防裁切)
    var boxY = H - 236;
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(88, boxY, W - 176, 110);
    ctx.strokeStyle = meta.accent;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(88, boxY, W - 176, 110);

    var maxTileName = cat().getTileByLv(record.lv || 1).name;
    ctx.fillStyle = meta.fg;
    ctx.font = '600 26px sans-serif';
    ctx.fillText('今日功德 ' + (record.merit || 0) + ' · 最高合成「' + maxTileName + '」', W / 2, boxY + 44);

    var subInfo = '祈福龛 ' + (opts.shrineSum || 0) + '/15 阶';
    if (opts.dailyScore > 0) subInfo += ' · 今日同题赛 ' + opts.dailyScore + ' 分';
    ctx.fillStyle = meta.accent;
    ctx.font = '500 22px sans-serif';
    ctx.fillText(subInfo, W / 2, boxY + 84);

    // 每日同题赛限定印章 (SOP 06)
    if (opts.dailySealed) {
      ctx.save();
      ctx.translate(W - 156, boxY - 46);
      ctx.rotate(-0.18);
      ctx.fillStyle = 'rgba(181, 31, 41, 0.92)';
      ctx.strokeStyle = '#FFE48A';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 228, 138, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 48, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#FFE9A3';
      ctx.textAlign = 'center';
      ctx.font = '700 18px "Songti SC", "STSong", serif';
      ctx.fillText((record.d || '').slice(5).replace('-', '.'), 0, -10);
      ctx.font = '700 19px "Songti SC", "STSong", serif';
      ctx.fillText('同题金印', 0, 16);
      if (opts.dailyStreak > 1) {
        ctx.font = '600 13px sans-serif';
        ctx.fillText('连打' + opts.dailyStreak + '天', 0, 34);
      }
      ctx.restore();
    }

    // 底部品牌水印
    ctx.fillStyle = meta.fg;
    ctx.globalAlpha = 0.72;
    ctx.font = '500 22px sans-serif';
    ctx.fillText('赛博木鱼·好运合成签 · 每天敲走焦虑接好运', W / 2, H - 72);
    ctx.globalAlpha = 1;

    return c.toDataURL('image/jpeg', 0.90);
  }

  function wrapChinese(ctx, text, maxW) {
    var lines = [];
    var cur = '';
    for (var i = 0; i < text.length; i += 1) {
      var ch = text.charAt(i);
      if (ctx.measureText(cur + ch).width > maxW && cur.length > 0) {
        lines.push(cur);
        cur = ch;
      } else {
        cur += ch;
      }
    }
    if (cur) lines.push(cur);
    return lines.slice(0, 4);
  }

  global.CyberMuyuPainter = {
    preloadAigcSheets: preloadAigcSheets,
    createStagePainter: createStagePainter,
    renderFortunePoster: renderFortunePoster,
    isSheetReady: function (k) { return !!(sheets[k] && sheets[k].ready); }
  };
}(window));
