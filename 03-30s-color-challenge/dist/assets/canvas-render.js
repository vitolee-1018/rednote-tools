(function (global) {
  'use strict';

  var CC = global.ColorChallenge = global.ColorChallenge || {};

  // 缓存一次生成的 64x64 细微肌肤纹理（零外部图片）
  var cachedGrainCanvas = null;

  function getGrainPattern(ctx, alpha, w, h) {
    if (!cachedGrainCanvas) {
      var gc = document.createElement('canvas');
      gc.width = 64;
      gc.height = 64;
      var gctx = gc.getContext('2d');
      var img = gctx.createImageData(64, 64);
      var data = img.data;
      var rng = CC.Math.createMulberry32(95271);
      for (var i = 0; i < data.length; i += 4) {
        var v = rng() > 0.5 ? 255 : 120;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = Math.floor(rng() * 18);
      }
      gctx.putImageData(img, 0, 0);
      cachedGrainCanvas = gc;
    }
    var pat = ctx.createPattern(cachedGrainCanvas, 'repeat');
    ctx.save();
    ctx.globalAlpha = typeof alpha === 'number' ? alpha : 0.4;
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  function setupHiDpiCanvas(canvas, logicalW, logicalH) {
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var targetW = Math.round(logicalW * dpr);
    var targetH = Math.round(logicalH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function adjustRgb(hex, delta) {
    var rgb = CC.Math.hexToRgb(hex);
    return CC.Math.rgbToHex(rgb.r + delta, rgb.g + delta, rgb.b + delta);
  }

  function hexToRgba(hex, alpha) {
    var rgb = CC.Math.hexToRgb(hex);
    return 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + alpha + ')';
  }

  // Canvas 2D 唇釉试色笔触渲染（4 种高定质地：镜面水光/柔雾唇泥/丝绒哑光/缎光绸缎）
  function buildSwatchPath(ctx, left, top, w, h) {
    ctx.beginPath();
    ctx.moveTo(left + 20, top + 6);
    ctx.bezierCurveTo(left + w * 0.32, top - 2, left + w * 0.68, top + 3, left + w - 12, top + 10);
    ctx.bezierCurveTo(left + w + 5, top + h * 0.38, left + w - 2, top + h * 0.72, left + w - 16, top + h - 8);
    ctx.bezierCurveTo(left + w * 0.65, top + h + 3, left + w * 0.28, top + h - 1, left + 18, top + h - 6);
    ctx.bezierCurveTo(left - 2, top + h * 0.76, left - 2, top + h * 0.24, left + 20, top + 6);
    ctx.closePath();
  }

  function renderLipstickSwatch(canvas, shade, seedVal, logicalH) {
    var W = 320;
    var H = logicalH || 148;
    var ctx = setupHiDpiCanvas(canvas, W, H);
    var rng = CC.Math.createMulberry32((seedVal || 101) >>> 0);

    // 1. 柔暖肤色手臂试色卡底衬
    var skinGrad = ctx.createLinearGradient(0, 0, W, H);
    skinGrad.addColorStop(0, '#F8E8DA');
    skinGrad.addColorStop(0.55, '#F3DCCB');
    skinGrad.addColorStop(1, '#ECD0BC');
    ctx.fillStyle = skinGrad;
    ctx.fillRect(0, 0, W, H);

    var armGlow = ctx.createLinearGradient(0, 0, 0, H);
    armGlow.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
    armGlow.addColorStop(0.45, 'rgba(255, 255, 255, 0.0)');
    armGlow.addColorStop(1, 'rgba(130, 82, 58, 0.08)');
    ctx.fillStyle = armGlow;
    ctx.fillRect(0, 0, W, H);
    getGrainPattern(ctx, 0.35, W, H);

    var swLeft = 74;
    var swW = 204;
    var swH = Math.round(H * 0.44);
    var swTop = Math.round((H - swH) / 2);

    // 2. 右侧干刷尾迹细丝
    ctx.save();
    for (var b = 0; b < 9; b += 1) {
      var by = swTop + 7 + (b / 8) * (swH - 14) + (rng() - 0.5) * 3;
      var blen = 14 + rng() * 22;
      var bw = 1.6 + rng() * 2.1;
      var bGrad = ctx.createLinearGradient(swLeft + swW - 22, by, swLeft + swW - 10 + blen, by);
      bGrad.addColorStop(0, hexToRgba(shade.hex, 0.78));
      bGrad.addColorStop(1, hexToRgba(shade.hex, 0.02));
      ctx.strokeStyle = bGrad;
      ctx.lineWidth = bw;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(swLeft + swW - 22, by);
      ctx.lineTo(swLeft + swW - 10 + blen, by + (rng() - 0.5) * 2.5);
      ctx.stroke();
    }
    ctx.restore();

    // 3. 按质地分层的笔触主体
    if (shade.finish === 'velvet') {
      ctx.save();
      ctx.translate(-2, 0);
      buildSwatchPath(ctx, swLeft - 3, swTop - 3, swW + 6, swH + 6);
      ctx.fillStyle = hexToRgba(shade.hex, 0.22);
      ctx.fill();
      buildSwatchPath(ctx, swLeft - 1, swTop - 1, swW + 2, swH + 2);
      ctx.fillStyle = hexToRgba(shade.hex, 0.42);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    buildSwatchPath(ctx, swLeft, swTop, swW, swH);
    ctx.clip();

    var bodyGrad = ctx.createLinearGradient(swLeft, swTop, swLeft + swW, swTop + swH);
    bodyGrad.addColorStop(0, adjustRgb(shade.hex, -8));
    bodyGrad.addColorStop(0.2, shade.hex);
    bodyGrad.addColorStop(0.82, shade.hex);
    bodyGrad.addColorStop(1, hexToRgba(shade.hex, 0.78));
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(swLeft - 6, swTop - 6, swW + 12, swH + 12);

    if (shade.finish === 'gloss') {
      var rimGrad = ctx.createLinearGradient(0, swTop + swH - 14, 0, swTop + swH);
      rimGrad.addColorStop(0, 'rgba(0,0,0,0)');
      rimGrad.addColorStop(1, 'rgba(20,0,5,0.22)');
      ctx.fillStyle = rimGrad;
      ctx.fillRect(swLeft, swTop + swH - 14, swW, 16);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.46)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(swLeft + 22, swTop + 13);
      ctx.quadraticCurveTo(swLeft + swW * 0.45, swTop + 7, swLeft + swW * 0.74, swTop + 14);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(swLeft + 32, swTop + 11);
      ctx.quadraticCurveTo(swLeft + swW * 0.46, swTop + 6, swLeft + swW * 0.62, swTop + 11);
      ctx.stroke();
    } else if (shade.finish === 'velvet') {
      ctx.fillStyle = 'rgba(255, 248, 244, 0.08)';
      for (var p = 0; p < 160; p += 1) {
        var px = swLeft + rng() * swW;
        var py = swTop + rng() * swH;
        ctx.fillRect(px, py, 1.5, 1.5);
      }
    } else if (shade.finish === 'matte') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      for (var mx = swLeft - 20; mx < swLeft + swW + 20; mx += 7) {
        ctx.beginPath();
        ctx.moveTo(mx, swTop + swH);
        ctx.lineTo(mx + 14, swTop);
        ctx.stroke();
      }
    } else if (shade.finish === 'satin') {
      var satinGrad = ctx.createLinearGradient(0, swTop + 4, 0, swTop + swH - 4);
      satinGrad.addColorStop(0, 'rgba(255,245,238,0)');
      satinGrad.addColorStop(0.38, 'rgba(255,245,238,0.22)');
      satinGrad.addColorStop(0.62, 'rgba(255,245,238,0.06)');
      satinGrad.addColorStop(1, 'rgba(0,0,0,0.08)');
      ctx.fillStyle = satinGrad;
      ctx.fillRect(swLeft, swTop, swW, swH);
    }
    ctx.restore();

    // 4. 左侧极简黑金唇釉植绒刷头剪影
    ctx.save();
    ctx.translate(46, Math.round(H * 0.5));
    ctx.rotate(-0.24);
    ctx.fillStyle = '#1D1917';
    ctx.fillRect(-52, -4, 34, 8);
    ctx.fillStyle = '#C69B53';
    ctx.fillRect(-20, -4.5, 6, 9);
    ctx.fillStyle = '#E8DFD5';
    ctx.fillRect(-14, -2, 16, 4);
    ctx.beginPath();
    ctx.moveTo(1, -5);
    ctx.quadraticCurveTo(18, -7, 22, 0);
    ctx.quadraticCurveTo(18, 7, 1, 5);
    ctx.closePath();
    ctx.fillStyle = shade.hex;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(5, -2.5);
    ctx.quadraticCurveTo(13, -3.5, 17, -1);
    ctx.stroke();
    ctx.restore();
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    var str = String(text || '');
    var lines = [];
    var cur = '';
    for (var i = 0; i < str.length; i += 1) {
      var ch = str.charAt(i);
      var next = cur + ch;
      if (ctx.measureText(next).width > maxWidth && cur.length > 0) {
        lines.push(cur);
        cur = ch;
        if (maxLines && lines.length >= maxLines) break;
      } else {
        cur = next;
      }
    }
    if (cur && (!maxLines || lines.length < maxLines)) {
      lines.push(cur);
    }
    return lines;
  }

  // 生成 3:4（900×1200）高定杂志风战绩海报，供保存相册与发笔记配图
  function renderResultPoster(payload) {
    var W = 900;
    var H = 1200;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');
    if (!ctx) return '';

    var p = payload || {};
    var tierHex = p.tierHex || '#B8332A';
    var tierName = p.tierName || '美妆区课代表';
    var tierEn = p.tierEn || 'BEAUTY EDITOR';
    var score = typeof p.score === 'number' ? p.score : 0;
    var kicker = p.kicker || 'COLOR ACUITY REPORT';
    var subline = p.subline || '30秒口红色感大挑战';
    var nextTierText = p.nextTierText || '';
    var summary = p.summary || '';
    var quote = p.quote || '';
    var pkCode = p.pkCode || '';
    var mistakes = Array.isArray(p.mistakes) ? p.mistakes.slice(0, 2) : [];
    var meters = Array.isArray(p.meters) ? p.meters : [];

    // 1. 柔和象牙白杂志底纸（严格 900×1200 3:4 比例）
    var bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#FAF6F1');
    bgGrad.addColorStop(1, '#F2E9DF');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);
    getGrainPattern(ctx, 0.25, W, H);

    // 2. 顶部杂志刊头（紧凑排布，把更多纵向空间留给主卡片）
    ctx.fillStyle = '#73665E';
    ctx.font = 'bold 18px Georgia, "Times New Roman", serif';
    ctx.fillText('PANTONE LAB · REDNOTE MINI TOOL', 56, 58);

    ctx.fillStyle = '#1D1917';
    ctx.font = 'bold 36px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('30秒口红色感大挑战', 56, 104);

    ctx.strokeStyle = '#DFD3C6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(56, 124);
    ctx.lineTo(W - 56, 124);
    ctx.stroke();

    // 3. 主潘通纯白战绩卡（y: 146 -> 1118，高 972px，所有模块留足呼吸空间绝不裁切）
    var cardX = 56;
    var cardY = 146;
    var cardW = W - 112;
    var cardH = 972;
    ctx.save();
    ctx.shadowColor = 'rgba(29, 25, 23, 0.08)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 30);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 30);
    ctx.clip();

    // 3.1 顶部段位色卡头图
    var headH = 164;
    ctx.fillStyle = tierHex;
    ctx.fillRect(cardX, cardY, cardW, headH);
    var headShine = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + headH);
    headShine.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    headShine.addColorStop(0.6, 'rgba(255, 255, 255, 0)');
    headShine.addColorStop(1, 'rgba(0, 0, 0, 0.16)');
    ctx.fillStyle = headShine;
    ctx.fillRect(cardX, cardY, cardW, headH);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.font = 'bold 18px Georgia, "Times New Roman", serif';
    ctx.fillText(kicker, cardX + 40, cardY + 48);

    if (p.isNewBest) {
      drawRoundedRect(ctx, cardX + cardW - 172, cardY + 24, 132, 34, 17);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 16px Georgia, "Times New Roman", serif';
      ctx.fillText('NEW BEST', cardX + cardW - 150, cardY + 47);
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.font = 'bold 26px Georgia, "Times New Roman", serif';
    ctx.fillText(tierEn, cardX + 40, cardY + 132);

    // 3.2 称号、大号得分与升段提示
    var bodyX = cardX + 40;
    var bodyW = cardW - 80;
    var curY = cardY + headH + 58;

    ctx.fillStyle = '#1D1917';
    ctx.font = 'bold 46px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(tierName, bodyX, curY);

    ctx.fillStyle = '#C93B43';
    ctx.font = 'bold 58px Georgia, "Times New Roman", serif';
    var scoreStr = String(score);
    var scoreW = ctx.measureText(scoreStr).width;
    ctx.fillText(scoreStr, cardX + cardW - 40 - scoreW, curY + 4);

    curY += 32;
    ctx.fillStyle = '#73665E';
    ctx.font = '21px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(subline, bodyX, curY);

    if (nextTierText) {
      curY += 28;
      ctx.fillStyle = '#9C7228';
      ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(nextTierText, bodyX, curY);
    }

    // 分隔线
    curY += 24;
    ctx.strokeStyle = '#F0E8E0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bodyX, curY);
    ctx.lineTo(bodyX + bodyW, curY);
    ctx.stroke();

    // 3.3 三维度色感体检仪
    curY += 34;
    for (var i = 0; i < meters.length && i < 3; i += 1) {
      var m = meters[i];
      ctx.fillStyle = '#544A44';
      ctx.font = '21px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(m.label || '', bodyX, curY);

      var valText = m.valText || '--';
      var valW = ctx.measureText(valText).width;
      ctx.fillStyle = '#1D1917';
      ctx.font = 'bold 21px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(valText, bodyX + bodyW - valW, curY);

      curY += 13;
      drawRoundedRect(ctx, bodyX, curY, bodyW, 12, 6);
      ctx.fillStyle = '#F0E8E0';
      ctx.fill();

      var pct = Math.max(0, Math.min(100, Number(m.pct) || 0));
      if (pct > 0) {
        drawRoundedRect(ctx, bodyX, curY, Math.max(12, Math.round(bodyW * pct / 100)), 12, 6);
        ctx.fillStyle = '#C93B43';
        ctx.fill();
      }
      curY += 42;
    }

    // 3.4 汇总指标行
    if (summary) {
      ctx.fillStyle = '#73665E';
      ctx.font = '21px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(summary, bodyX, curY + 4);
      curY += 28;
    }

    // 3.5 金句卡片
    if (quote) {
      var quoteH = 92;
      drawRoundedRect(ctx, bodyX, curY, bodyW, quoteH, 14);
      ctx.fillStyle = '#FAF7F4';
      ctx.fill();
      ctx.fillStyle = '#C69B53';
      ctx.fillRect(bodyX, curY, 7, quoteH);

      ctx.fillStyle = '#3A322E';
      ctx.font = '21px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      var qLines = wrapLines(ctx, quote, bodyW - 40, 2);
      var qStartY = qLines.length === 1 ? (curY + 54) : (curY + 38);
      for (var ql = 0; ql < qLines.length; ql += 1) {
        ctx.fillText(qLines[ql], bodyX + 24, qStartY + ql * 30);
      }
      curY += quoteH + 22;
    }

    // 3.6 本局失误复盘（最多 2 条，展示双色圆点对比）
    if (mistakes.length > 0) {
      ctx.fillStyle = '#1D1917';
      ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText('本局失误复盘', bodyX, curY + 14);
      curY += 26;

      for (var mkIdx = 0; mkIdx < mistakes.length; mkIdx += 1) {
        var mk = mistakes[mkIdx];
        var rowH = 44;
        drawRoundedRect(ctx, bodyX, curY, bodyW, rowH, 10);
        ctx.fillStyle = '#FAF7F4';
        ctx.fill();

        // 双色对比圆点
        ctx.beginPath();
        ctx.arc(bodyX + 22, curY + 22, 10, 0, Math.PI * 2);
        ctx.fillStyle = mk.hexA || '#B8332A';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(bodyX + 48, curY + 22, 10, 0, Math.PI * 2);
        ctx.fillStyle = mk.hexB || '#C94A32';
        ctx.fill();

        ctx.fillStyle = '#1D1917';
        ctx.font = '19px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText(mk.label || '', bodyX + 70, curY + 29);

        var tagTxt = mk.tagText || '';
        var tagW = ctx.measureText(tagTxt).width;
        ctx.fillStyle = '#73665E';
        ctx.fillText(tagTxt, bodyX + bodyW - 14 - tagW, curY + 29);

        curY += rowH + 10;
      }
      curY += 8;
    }

    // 3.7 同题挑战码区域（锚定在卡片底部安全区上方，绝不溢出裁切）
    if (pkCode) {
      var pkBoxH = 98;
      var pkBoxY = Math.max(curY, cardY + cardH - pkBoxH - 28);
      if (pkBoxY + pkBoxH > cardY + cardH - 18) {
        pkBoxY = cardY + cardH - pkBoxH - 18;
      }
      drawRoundedRect(ctx, bodyX, pkBoxY, bodyW, pkBoxH, 16);
      ctx.fillStyle = '#FAF7F4';
      ctx.fill();
      ctx.strokeStyle = '#D6C7B8';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#73665E';
      ctx.font = '19px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      var pkHint = '打开《30秒口红色感大挑战》输入同题挑战码 PK';
      var pkHintW = ctx.measureText(pkHint).width;
      ctx.fillText(pkHint, bodyX + (bodyW - pkHintW) / 2, pkBoxY + 34);

      ctx.fillStyle = '#1D1917';
      ctx.font = 'bold 38px Georgia, "Times New Roman", serif';
      var codeW = ctx.measureText(pkCode).width;
      ctx.fillText(pkCode, bodyX + (bodyW - codeW) / 2, pkBoxY + 78);
    }

    ctx.restore();

    // 4. 海报页脚引导
    ctx.fillStyle = '#73665E';
    ctx.font = '21px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    var footText = '你是「人间潘通」还是「直男审美天花板」？点击小工具立刻开测';
    var footW = ctx.measureText(footText).width;
    ctx.fillText(footText, (W - footW) / 2, H - 36);

    return canvas.toDataURL('image/png');
  }

  CC.Render = {
    renderLipstickSwatch: renderLipstickSwatch,
    renderResultPoster: renderResultPoster
  };
}(window));