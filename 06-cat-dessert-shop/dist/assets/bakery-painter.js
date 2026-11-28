(function (global) {
  'use strict';

  var OUTLINE = '#5B3E31';
  var SPRITE_SIZE = 128;
  var atlasCanvas = null;
  var atlasMap = {};
  var atlasReady = false;

  // 高精水彩原画图集与背景资源（纯离线本地打包）
  var WATERCOLOR_ORDER = [
    'G1', 'G2', 'A1', 'A2', 'A3', 'A4', 'A5',
    'A6', 'A7', 'B1', 'B2', 'B3', 'B4', 'B5',
    'B6', 'E1', 'E2', 'E3', 'C1', 'C2', 'C3',
    'C4', 'C5', 'C6', 'S1', 'T1', 'T2', 'T3'
  ];
  var WATERCOLOR_SLOT = {};
  for (var wi = 0; wi < WATERCOLOR_ORDER.length; wi += 1) {
    WATERCOLOR_SLOT[WATERCOLOR_ORDER[wi]] = { col: wi % 7, row: Math.floor(wi / 7) };
  }

  var artImages = { bgOld: null, bgNew: null, sprites: null, cats: null, locks: null };
  var artLoaded = { bgOld: false, bgNew: false, sprites: false, cats: false, locks: false };
  var artLoadStarted = false;

  function loadArtAssets(onUpdate) {
    if (artLoadStarted || typeof Image === 'undefined') return;
    artLoadStarted = true;
    var map = {
      bgOld: './assets/img/bg-old.jpg',
      bgNew: './assets/img/bg-new.jpg',
      sprites: './assets/img/sprites.png',
      cats: './assets/img/cats.png',
      locks: './assets/img/locks.png'
    };
    var keys = Object.keys(map);
    for (var i = 0; i < keys.length; i += 1) {
      (function (k, url) {
        var img = new Image();
        img.onload = function () {
          artImages[k] = img;
          artLoaded[k] = true;
          if (k === 'sprites') itemThumbCache = {};
          if (k === 'cats') catThumbCache = {};
          if (typeof onUpdate === 'function') onUpdate(k);
        };
        img.src = url;
      }(keys[i], map[keys[i]]));
    }
  }

  function drawImageCover(ctx, img, w, h) {
    var iw = img.naturalWidth || img.width || 960;
    var ih = img.naturalHeight || img.height || 540;
    var scale = Math.max(w / iw, h / ih);
    var dw = iw * scale;
    var dh = ih * scale;
    var dx = (w - dw) / 2;
    var dy = (h - dh) / 2;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  function getCatalog() {
    return global.CatBakeryCatalog;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawGloss(ctx, x, y, r) {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + r * 1.45, y + r * 0.9, r * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSoftShadow(ctx, cx, cy, rx, ry) {
    ctx.save();
    ctx.fillStyle = 'rgba(156, 114, 82, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawStarShape(ctx, cx, cy, spikes, outerR, innerR, fill, stroke) {
    ctx.beginPath();
    var rot = (Math.PI / 2) * 3;
    var step = Math.PI / spikes;
    ctx.moveTo(cx, cy - outerR);
    for (var i = 0; i < spikes; i += 1) {
      ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
      rot += step;
      ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
      rot += step;
    }
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  // 绘制单个甜品 / 母体 / 道具的绘本级精灵（128×128 局部坐标）
  function drawItemArtwork(ctx, id) {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 4.2;

    drawSoftShadow(ctx, 64, 104, 38, 12);

    if (id === 'G1') {
      // 复古法式奶油烤箱
      roundRectPath(ctx, 18, 28, 92, 76, 16);
      ctx.fillStyle = '#E89B4C';
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, 28, 48, 72, 44, 10);
      ctx.fillStyle = '#FFF0D1';
      ctx.fill();
      ctx.stroke();
      // 烤箱内暖光与小面包
      ctx.fillStyle = '#F7C97E';
      ctx.beginPath();
      ctx.ellipse(64, 76, 22, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 顶旋钮
      ctx.fillStyle = '#FFFBF4';
      ctx.beginPath();
      ctx.arc(38, 38, 5, 0, Math.PI * 2);
      ctx.arc(54, 38, 5, 0, Math.PI * 2);
      ctx.arc(88, 38, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawGloss(ctx, 36, 56, 4.5);
    } else if (id === 'G2') {
      // 奶油薄荷意式咖啡机
      roundRectPath(ctx, 22, 24, 84, 30, 12);
      ctx.fillStyle = '#7CB798';
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, 30, 52, 68, 42, 8);
      ctx.fillStyle = '#EBF6EF';
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, 18, 90, 92, 14, 7);
      ctx.fillStyle = '#5F9E7E';
      ctx.fill();
      ctx.stroke();
      // 咖啡杯与蒸汽
      roundRectPath(ctx, 48, 66, 32, 24, 8);
      ctx.fillStyle = '#FFFBF4';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#8C5332';
      ctx.fillRect(61, 52, 6, 14);
      ctx.fillStyle = '#FFFBF4';
      ctx.beginPath();
      ctx.arc(64, 39, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawGloss(ctx, 34, 34, 4);
    } else if (id === 'A1') {
      // 麦香面团
      ctx.fillStyle = '#F6DCAA';
      ctx.beginPath();
      ctx.ellipse(64, 72, 38, 28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#C99658';
      ctx.beginPath();
      ctx.moveTo(48, 62);
      ctx.quadraticCurveTo(64, 54, 80, 62);
      ctx.moveTo(56, 50);
      ctx.quadraticCurveTo(64, 64, 72, 74);
      ctx.stroke();
      drawGloss(ctx, 46, 58, 5);
    } else if (id === 'A2') {
      // 羊角可颂
      ctx.fillStyle = '#E69B46';
      ctx.beginPath();
      ctx.moveTo(22, 82);
      ctx.quadraticCurveTo(32, 36, 64, 36);
      ctx.quadraticCurveTo(96, 36, 106, 82);
      ctx.quadraticCurveTo(84, 92, 64, 80);
      ctx.quadraticCurveTo(44, 92, 22, 82);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(46, 44);
      ctx.quadraticCurveTo(44, 66, 50, 82);
      ctx.moveTo(82, 44);
      ctx.quadraticCurveTo(84, 66, 78, 82);
      ctx.stroke();
      drawGloss(ctx, 52, 50, 5);
    } else if (id === 'A3') {
      // 焦糖蛋挞
      ctx.fillStyle = '#DFA157';
      ctx.beginPath();
      ctx.moveTo(28, 58);
      ctx.lineTo(38, 96);
      ctx.quadraticCurveTo(64, 104, 90, 96);
      ctx.lineTo(100, 58);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F7CA57';
      ctx.beginPath();
      ctx.ellipse(64, 58, 36, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#9E4D22';
      ctx.beginPath();
      ctx.ellipse(56, 56, 9, 4.5, -0.2, 0, Math.PI * 2);
      ctx.ellipse(74, 60, 6, 3.5, 0.2, 0, Math.PI * 2);
      ctx.fill();
      drawGloss(ctx, 46, 53, 4);
    } else if (id === 'A4') {
      // 肉桂苹果派
      ctx.fillStyle = '#E09242';
      ctx.beginPath();
      ctx.ellipse(64, 72, 42, 28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#C95D3A';
      ctx.beginPath();
      ctx.ellipse(64, 68, 32, 19, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#F4C57A';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(42, 60); ctx.lineTo(86, 60);
      ctx.moveTo(38, 72); ctx.lineTo(90, 72);
      ctx.moveTo(52, 50); ctx.lineTo(52, 84);
      ctx.moveTo(76, 50); ctx.lineTo(76, 84);
      ctx.stroke();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(64, 68, 32, 19, 0, 0, Math.PI * 2);
      ctx.stroke();
      drawGloss(ctx, 48, 54, 4.5);
    } else if (id === 'A5') {
      // 提拉米苏杯
      roundRectPath(ctx, 34, 38, 60, 60, 12);
      ctx.fillStyle = '#FFF7EA';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#8C583F';
      ctx.fillRect(36, 40, 56, 12);
      ctx.fillStyle = '#D9A773';
      ctx.fillRect(36, 64, 56, 12);
      ctx.fillStyle = '#8C583F';
      ctx.fillRect(36, 84, 56, 12);
      roundRectPath(ctx, 34, 38, 60, 60, 12);
      ctx.stroke();
      // 小银勺
      ctx.beginPath();
      ctx.moveTo(78, 38);
      ctx.lineTo(92, 18);
      ctx.stroke();
      drawGloss(ctx, 44, 56, 4);
    } else if (id === 'A6') {
      // 焦糖布蕾千层切角
      ctx.fillStyle = '#FFF2D6';
      ctx.beginPath();
      ctx.moveTo(26, 86);
      ctx.lineTo(96, 86);
      ctx.lineTo(96, 46);
      ctx.lineTo(26, 62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#DF9E53';
      ctx.lineWidth = 3;
      for (var ly = 58; ly <= 80; ly += 7) {
        ctx.beginPath();
        ctx.moveTo(28, ly + 4);
        ctx.lineTo(94, ly);
        ctx.stroke();
      }
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 4;
      ctx.fillStyle = '#B85A28';
      ctx.beginPath();
      ctx.moveTo(26, 62);
      ctx.lineTo(96, 46);
      ctx.lineTo(76, 30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      drawGloss(ctx, 64, 42, 4.5);
    } else if (id === 'A7' || id === 'S1') {
      // 皇冠猫耳大蛋糕 / 庆典三层蛋糕
      roundRectPath(ctx, 24, 66, 80, 34, 10);
      ctx.fillStyle = '#FFF7EC';
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, 36, 40, 56, 28, 10);
      ctx.fillStyle = id === 'S1' ? '#FFE1E8' : '#FFFBF5';
      ctx.fill();
      ctx.stroke();
      // 巧克力猫耳
      ctx.fillStyle = '#6E4634';
      ctx.beginPath();
      ctx.moveTo(42, 40); ctx.lineTo(36, 22); ctx.lineTo(54, 36); ctx.closePath();
      ctx.moveTo(86, 40); ctx.lineTo(92, 22); ctx.lineTo(74, 36); ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 金色迷你皇冠
      ctx.fillStyle = '#F5C147';
      ctx.beginPath();
      ctx.moveTo(52, 36); ctx.lineTo(54, 20); ctx.lineTo(64, 28); ctx.lineTo(74, 20); ctx.lineTo(76, 36); ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 草莓点缀
      ctx.fillStyle = '#F07C8C';
      ctx.beginPath();
      ctx.arc(44, 66, 6, 0, Math.PI * 2);
      ctx.arc(64, 66, 6, 0, Math.PI * 2);
      ctx.arc(84, 66, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawStarShape(ctx, 102, 26, 4, 10, 4, '#FFD55C', OUTLINE);
    } else if (id === 'B1') {
      // 烘焙咖啡豆（3 颗）
      var beans = [[48, 72, -0.4], [76, 74, 0.3], [62, 52, 0.1]];
      for (var bi = 0; bi < beans.length; bi += 1) {
        ctx.save();
        ctx.translate(beans[bi][0], beans[bi][1]);
        ctx.rotate(beans[bi][2]);
        ctx.fillStyle = '#7A4A33';
        ctx.beginPath();
        ctx.ellipse(0, 0, 16, 22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = '#D5A783';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(0, -15);
        ctx.quadraticCurveTo(5, 0, 0, 15);
        ctx.stroke();
        ctx.restore();
      }
      drawGloss(ctx, 56, 44, 3.5);
    } else if (id === 'B2') {
      // 意式浓缩杯
      ctx.beginPath();
      ctx.arc(92, 68, 12, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      roundRectPath(ctx, 32, 48, 58, 48, 16);
      ctx.fillStyle = '#FFFBF4';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7A472C';
      ctx.beginPath();
      ctx.ellipse(61, 52, 26, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawGloss(ctx, 46, 64, 4);
    } else if (id === 'B3') {
      // 丝绒拉花拿铁
      ctx.beginPath();
      ctx.arc(96, 68, 13, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      roundRectPath(ctx, 28, 44, 66, 54, 20);
      ctx.fillStyle = '#F7E7D4';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#B87F54';
      ctx.beginPath();
      ctx.ellipse(61, 48, 30, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 奶泡爱心
      ctx.fillStyle = '#FFFDF9';
      ctx.beginPath();
      ctx.arc(56, 46, 5, 0, Math.PI * 2);
      ctx.arc(66, 46, 5, 0, Math.PI * 2);
      ctx.lineTo(61, 54);
      ctx.closePath();
      ctx.fill();
      drawGloss(ctx, 42, 66, 4.5);
    } else if (id === 'B4') {
      // 焦糖玛奇朵分层杯
      roundRectPath(ctx, 36, 30, 56, 70, 12);
      ctx.fillStyle = '#FFF7EA';
      ctx.fill();
      ctx.fillStyle = '#B57B4C';
      ctx.fillRect(38, 56, 52, 22);
      ctx.fillStyle = '#E89B4C';
      ctx.fillRect(38, 44, 52, 12);
      roundRectPath(ctx, 36, 30, 56, 70, 12);
      ctx.stroke();
      // 顶奶油
      ctx.fillStyle = '#FFFDF9';
      ctx.beginPath();
      ctx.arc(64, 32, 22, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
      drawGloss(ctx, 50, 26, 4);
    } else if (id === 'B5') {
      // 宇治抹茶猫爪拿铁
      roundRectPath(ctx, 34, 38, 60, 62, 14);
      ctx.fillStyle = '#84C196';
      ctx.fill();
      ctx.fillStyle = '#FFF9F0';
      ctx.fillRect(36, 74, 56, 24);
      roundRectPath(ctx, 34, 38, 60, 62, 14);
      ctx.stroke();
      // 3D 猫爪奶泡
      ctx.fillStyle = '#FFFDF9';
      ctx.beginPath();
      ctx.ellipse(64, 38, 20, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F497A6';
      ctx.beginPath();
      ctx.arc(64, 40, 5.5, 0, Math.PI * 2);
      ctx.arc(54, 33, 3.2, 0, Math.PI * 2);
      ctx.arc(64, 30, 3.2, 0, Math.PI * 2);
      ctx.arc(74, 33, 3.2, 0, Math.PI * 2);
      ctx.fill();
      drawGloss(ctx, 44, 56, 4);
    } else if (id === 'B6') {
      // 云朵拉花下午茶套组
      ctx.fillStyle = '#F5E5D0';
      ctx.beginPath();
      ctx.ellipse(64, 92, 46, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 茶壶
      ctx.fillStyle = '#8CC4A8';
      ctx.beginPath();
      ctx.arc(48, 66, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 拉花杯
      roundRectPath(ctx, 68, 64, 30, 26, 8);
      ctx.fillStyle = '#FFFBF4';
      ctx.fill();
      ctx.stroke();
      drawStarShape(ctx, 96, 30, 4, 10, 4, '#FFD55C', OUTLINE);
      drawGloss(ctx, 40, 56, 4.5);
    } else if (id === 'C1') {
      // 新鲜红草莓
      ctx.fillStyle = '#EB5E74';
      ctx.beginPath();
      ctx.moveTo(64, 98);
      ctx.bezierCurveTo(28, 80, 28, 38, 64, 42);
      ctx.bezierCurveTo(100, 38, 100, 80, 64, 98);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 绿叶萼
      ctx.fillStyle = '#7CB798';
      ctx.beginPath();
      ctx.moveTo(64, 42); ctx.lineTo(44, 30); ctx.lineTo(58, 36);
      ctx.lineTo(64, 24); ctx.lineTo(70, 36); ctx.lineTo(84, 30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFE4A0';
      var seeds = [[52, 62], [64, 58], [76, 62], [58, 76], [70, 76], [64, 86]];
      for (var si = 0; si < seeds.length; si += 1) {
        ctx.beginPath();
        ctx.arc(seeds[si][0], seeds[si][1], 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      drawGloss(ctx, 48, 52, 4.5);
    } else if (id === 'C2') {
      // 草莓果酱罐
      roundRectPath(ctx, 34, 44, 60, 56, 16);
      ctx.fillStyle = '#E86278';
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, 44, 60, 40, 24, 6);
      ctx.fillStyle = '#FFF8EE';
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, 30, 30, 68, 18, 8);
      ctx.fillStyle = '#FFD3DF';
      ctx.fill();
      ctx.stroke();
      drawGloss(ctx, 44, 52, 4);
    } else if (id === 'C3') {
      // 草莓奶油大福
      ctx.fillStyle = '#FFF9FA';
      ctx.beginPath();
      ctx.ellipse(64, 74, 40, 28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#EB5E74';
      ctx.beginPath();
      ctx.arc(64, 72, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawGloss(ctx, 44, 62, 5);
    } else if (id === 'C4') {
      // 法式草莓水果塔
      ctx.fillStyle = '#E5A152';
      ctx.beginPath();
      ctx.moveTo(26, 66); ctx.lineTo(36, 98); ctx.lineTo(92, 98); ctx.lineTo(102, 66); ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFF5DD';
      ctx.beginPath();
      ctx.ellipse(64, 66, 38, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      var bPos = [[46, 56], [64, 48], [82, 56]];
      for (var bj = 0; bj < bPos.length; bj += 1) {
        ctx.fillStyle = '#EB5E74';
        ctx.beginPath();
        ctx.arc(bPos[bj][0], bPos[bj][1], 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      drawGloss(ctx, 58, 44, 4);
    } else if (id === 'C5') {
      // 粉红马卡龙礼盒
      var macs = [
        { x: 46, y: 74, c: '#F59BB0' },
        { x: 82, y: 74, c: '#9DD1B2' },
        { x: 64, y: 48, c: '#FFE09E' }
      ];
      for (var mi = 0; mi < macs.length; mi += 1) {
        var m = macs[mi];
        ctx.fillStyle = m.c;
        ctx.beginPath();
        ctx.ellipse(m.x, m.y - 6, 22, 11, 0, 0, Math.PI * 2);
        ctx.ellipse(m.x, m.y + 6, 22, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFDF9';
        ctx.fillRect(m.x - 19, m.y - 3, 38, 6);
      }
      drawGloss(ctx, 56, 40, 4);
    } else if (id === 'C6') {
      // 梦幻草莓巴菲塔
      ctx.fillStyle = '#FFF4F7';
      ctx.beginPath();
      ctx.moveTo(36, 46); ctx.lineTo(54, 88); ctx.lineTo(74, 88); ctx.lineTo(92, 46); ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F5B5C5';
      ctx.beginPath();
      ctx.arc(64, 44, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#EB5E74';
      ctx.beginPath();
      ctx.arc(64, 26, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(46, 98); ctx.lineTo(82, 98);
      ctx.moveTo(64, 88); ctx.lineTo(64, 98);
      ctx.stroke();
      drawStarShape(ctx, 98, 28, 4, 10, 4, '#FFD55C', OUTLINE);
    } else if (id === 'E1' || id === 'E2' || id === 'E3') {
      // 奶瓶 / 鲜奶壶 / 满格奶桶
      var w = id === 'E1' ? 38 : (id === 'E2' ? 50 : 62);
      var x0 = 64 - w / 2;
      roundRectPath(ctx, x0, 44, w, 54, 14);
      ctx.fillStyle = '#FFFDF8';
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, x0 + 6, 62, w - 12, 24, 6);
      ctx.fillStyle = id === 'E3' ? '#58A8DD' : '#8CC5E8';
      ctx.fill();
      roundRectPath(ctx, 50, 26, 28, 18, 7);
      ctx.fillStyle = '#FFD1DC';
      ctx.fill();
      ctx.stroke();
      drawGloss(ctx, x0 + 12, 54, 4);
    } else if (id === 'T1' || id === 'T2' || id === 'T3') {
      // 铜星糖 / 银星罐 / 金星礼罐
      var rOut = id === 'T1' ? 28 : (id === 'T2' ? 34 : 40);
      var starFill = id === 'T1' ? '#F4C361' : (id === 'T2' ? '#F7B93E' : '#FFA62B');
      drawStarShape(ctx, 64, 64, 5, rOut, rOut * 0.5, starFill, OUTLINE);
      drawGloss(ctx, 54, 52, 4.5);
    }

    ctx.restore();
  }

  function ensureAtlas() {
    if (atlasReady || typeof document === 'undefined') return;
    var cat = getCatalog();
    var allIds = Object.keys(cat.ITEMS);
    var cols = 8;
    var rows = Math.ceil(allIds.length / cols);
    atlasCanvas = document.createElement('canvas');
    atlasCanvas.width = cols * SPRITE_SIZE;
    atlasCanvas.height = rows * SPRITE_SIZE;
    var ctx = atlasCanvas.getContext('2d');
    if (!ctx) return;

    for (var i = 0; i < allIds.length; i += 1) {
      var id = allIds[i];
      var col = i % cols;
      var row = Math.floor(i / cols);
      var ox = col * SPRITE_SIZE;
      var oy = row * SPRITE_SIZE;
      atlasMap[id] = { x: ox, y: oy };
      ctx.save();
      ctx.translate(ox, oy);
      drawItemArtwork(ctx, id);
      ctx.restore();
    }
    atlasReady = true;
  }

  var itemThumbCache = {};
  var catThumbCache = {};

  function getItemThumbUrl(id) {
    if (itemThumbCache[id]) return itemThumbCache[id];
    if (typeof document === 'undefined') return '';
    ensureAtlas();
    var c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    var ctx = c.getContext('2d');
    if (!ctx) return '';
    drawItemSprite(ctx, id, 0, 0, 64);
    itemThumbCache[id] = c.toDataURL('image/png');
    return itemThumbCache[id];
  }

  function getCatThumbUrl(catId) {
    if (catThumbCache[catId]) return catThumbCache[catId];
    if (typeof document === 'undefined') return '';
    var def = getCatalog().CATS[catId - 1];
    if (!def) return '';
    var c = document.createElement('canvas');
    c.width = 72;
    c.height = 72;
    var ctx = c.getContext('2d');
    if (!ctx) return '';
    drawCat(ctx, def, 36, 44, 1.15, 3, false, 0.4, false, false);
    catThumbCache[catId] = c.toDataURL('image/png');
    return catThumbCache[catId];
  }

  function drawItemSprite(ctx, id, x, y, size) {
    if (artLoaded.sprites && artImages.sprites && WATERCOLOR_SLOT[id]) {
      var ws = WATERCOLOR_SLOT[id];
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(artImages.sprites, ws.col * 128, ws.row * 128, 128, 128, x, y, size, size);
      ctx.restore();
      return;
    }
    ensureAtlas();
    if (atlasReady && atlasMap[id]) {
      var slot = atlasMap[id];
      ctx.drawImage(atlasCanvas, slot.x, slot.y, SPRITE_SIZE, SPRITE_SIZE, x, y, size, size);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / SPRITE_SIZE, size / SPRITE_SIZE);
    drawItemArtwork(ctx, id);
    ctx.restore();
  }

  // 参数化骨骼猫 / 高精水彩猫绘制（支持 4 种姿态 + 呼吸/踩奶/Fever 欢呼）
  function drawCat(ctx, catDef, x, y, scale, pose, flip, timeSec, feverOn, showHeartBubble) {
    if (artLoaded.cats && artImages.cats) {
      var s0 = scale || 1;
      var cid0 = Math.max(0, Math.min(5, (catDef.id || 1) - 1));
      var cCol = cid0 % 3;
      var cRow = Math.floor(cid0 / 3);
      var breath0 = Math.sin(timeSec * (feverOn ? 7 : 2.8) + catDef.id) * 0.032;
      var sway0 = (pose === 1 || feverOn) ? Math.sin(timeSec * 8 + catDef.id) * 0.065 : (pose === 2 ? -0.07 : 0);
      var bounce0 = feverOn ? -Math.abs(Math.sin(timeSec * 8 + catDef.id)) * 9 : 0;
      var drawSz = 78 * s0;

      ctx.save();
      ctx.translate(x, y + bounce0);
      // 柔和地面暖阴影
      ctx.fillStyle = 'rgba(118, 82, 54, 0.22)';
      ctx.beginPath();
      ctx.ellipse(0, drawSz * 0.30, drawSz * 0.34, drawSz * 0.10, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(sway0);
      ctx.scale((flip ? -1 : 1) * (1 + breath0), 1 - breath0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(artImages.cats, cCol * 256, cRow * 256, 256, 256, -drawSz / 2, -drawSz * 0.62, drawSz, drawSz);
      ctx.restore();

      // 打盹 zzz 小标识
      if (pose === 0 && !feverOn) {
        var zb = Math.sin(timeSec * 2.4 + catDef.id) * 3;
        ctx.save();
        ctx.fillStyle = '#8A6B58';
        ctx.font = 'bold ' + Math.round(11 * s0) + 'px sans-serif';
        ctx.fillText('zZ', x + 18 * s0, y - 26 * s0 + zb);
        ctx.restore();
      }

      if (showHeartBubble) {
        var bob0 = Math.sin(timeSec * 4 + catDef.id) * 3;
        ctx.save();
        ctx.translate(x + 22 * s0, y - 34 * s0 + bob0);
        ctx.fillStyle = '#FFFDF9';
        ctx.strokeStyle = '#F07C8C';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#F07C8C';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('♥', 0, 1);
        ctx.restore();
      }
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    var s = scale || 1;
    ctx.scale(flip ? -s : s, s);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.6;

    var breath = Math.sin(timeSec * (feverOn ? 7 : 2.6) + catDef.id) * 1.6;
    var tailWag = Math.sin(timeSec * (feverOn ? 8 : 3.2) + catDef.id * 1.3) * 0.25;
    var bounceY = feverOn ? -Math.abs(Math.sin(timeSec * 8 + catDef.id)) * 7 : 0;

    ctx.translate(0, bounceY);

    // 地面投影
    ctx.fillStyle = 'rgba(130, 92, 62, 0.2)';
    ctx.beginPath();
    ctx.ellipse(0, 18, 22, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // 尾巴
    ctx.save();
    ctx.translate(16, 8);
    ctx.rotate(tailWag + (pose === 2 ? -0.5 : 0));
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(14, -6, 12, -18);
    ctx.stroke();
    ctx.strokeStyle = catDef.bodyColor;
    ctx.lineWidth = 3.6;
    ctx.stroke();
    ctx.restore();

    // 身体
    var bodyRx = pose === 2 ? 22 : 18;
    var bodyRy = pose === 0 ? 13 : 15 + breath * 0.3;
    ctx.fillStyle = catDef.bodyColor;
    ctx.beginPath();
    ctx.ellipse(0, 6 - breath * 0.2, bodyRx, bodyRy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 肚皮
    ctx.fillStyle = catDef.bellyColor;
    ctx.beginPath();
    ctx.ellipse(-2, 9, bodyRx * 0.55, bodyRy * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();

    // 三花斑块
    if (catDef.patchColor) {
      ctx.fillStyle = catDef.patchColor;
      ctx.beginPath();
      ctx.arc(8, 2, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    // 双爪（踩奶态或 Fever 态上下交替揉动）
    var kneadL = (pose === 1 || feverOn) ? Math.sin(timeSec * 9 + catDef.id) * 3 : 0;
    var kneadR = (pose === 1 || feverOn) ? -kneadL : 0;
    ctx.fillStyle = catDef.bellyColor;
    ctx.beginPath();
    ctx.ellipse(-9, 16 + kneadL, 5.5, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(5, 16 + kneadR, 5.5, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 头部
    var headY = -12 + breath * 0.5 + (pose === 0 ? 5 : 0);
    ctx.fillStyle = catDef.bodyColor;
    // 耳朵
    ctx.beginPath();
    ctx.moveTo(-14, headY - 8); ctx.lineTo(-17, headY - 22); ctx.lineTo(-4, headY - 14); ctx.closePath();
    ctx.moveTo(14, headY - 8); ctx.lineTo(17, headY - 22); ctx.lineTo(4, headY - 14); ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(0, headY, 17, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 额头虎斑纹
    ctx.strokeStyle = catDef.stripeColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-4, headY - 11); ctx.lineTo(-3, headY - 6);
    ctx.moveTo(0, headY - 12); ctx.lineTo(0, headY - 6);
    ctx.moveTo(4, headY - 11); ctx.lineTo(3, headY - 6);
    ctx.stroke();

    // 腮红
    ctx.fillStyle = 'rgba(240, 124, 140, 0.42)';
    ctx.beginPath();
    ctx.ellipse(-10, headY + 3, 3.8, 2.2, 0, 0, Math.PI * 2);
    ctx.ellipse(10, headY + 3, 3.8, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // 眼睛（打盹闭眼，其它周期眨眼）
    var blink = (pose === 0) || (Math.sin(timeSec * 0.9 + catDef.id * 2.7) > 0.96);
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.1;
    if (blink) {
      ctx.beginPath();
      ctx.arc(-6, headY, 3, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(6, headY, 3, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
    } else {
      ctx.fillStyle = catDef.eyeColor;
      ctx.beginPath();
      ctx.arc(-6, headY, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = catDef.eyeColorRight || catDef.eyeColor;
      ctx.beginPath();
      ctx.arc(6, headY, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-6.8, headY - 0.9, 1, 0, Math.PI * 2);
      ctx.arc(5.2, headY - 0.9, 1, 0, Math.PI * 2);
      ctx.fill();
    }

    // 粉鼻与 w 嘴
    ctx.fillStyle = '#F07C8C';
    ctx.beginPath();
    ctx.arc(0, headY + 3, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-3, headY + 5.5);
    ctx.quadraticCurveTo(-1.5, headY + 7.5, 0, headY + 5);
    ctx.quadraticCurveTo(1.5, headY + 7.5, 3, headY + 5.5);
    ctx.stroke();

    // 专属配饰
    if (catDef.accessory === 'chef_hat') {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, headY - 21, 9, 0, Math.PI * 2);
      ctx.arc(-6, headY - 19, 6, 0, Math.PI * 2);
      ctx.arc(6, headY - 19, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (catDef.accessory === 'mint_bow' || catDef.accessory === 'pink_ribbon') {
      ctx.fillStyle = catDef.accessory === 'mint_bow' ? '#7CB798' : '#F497A6';
      ctx.beginPath();
      ctx.moveTo(0, headY + 13); ctx.lineTo(-7, headY + 9); ctx.lineTo(-7, headY + 17); ctx.closePath();
      ctx.moveTo(0, headY + 13); ctx.lineTo(7, headY + 9); ctx.lineTo(7, headY + 17); ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (catDef.accessory === 'berry_clip') {
      ctx.fillStyle = '#EB5E74';
      ctx.beginPath();
      ctx.arc(10, headY - 13, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (catDef.accessory === 'berry_cape') {
      ctx.fillStyle = '#F07C8C';
      ctx.beginPath();
      ctx.arc(0, headY + 16, 13, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();

    // 摸猫回体爱心气泡（不受 flip 镜像影响）
    if (showHeartBubble) {
      var bob = Math.sin(timeSec * 4 + catDef.id) * 3;
      ctx.save();
      ctx.translate(x + 18 * s, y - 34 * s + bob);
      ctx.fillStyle = '#FFFDF9';
      ctx.strokeStyle = '#F07C8C';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F07C8C';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('♥', 0, 1);
      ctx.restore();
    }
  }

  // 绘制法式甜品店 5 大区域 × 3 阶实景（优先使用高精水彩原画分区域渐进翻新）
  function drawShopScene(ctx, w, h, areas, unlockedDex, timeSec, filterIdx, feverOn) {
    if (artLoaded.bgOld && artImages.bgOld) {
      ctx.save();
      drawImageCover(ctx, artImages.bgOld, w, h);

      // 5 大区域分块渐进融合精装水彩原画（Lv.1 半精装过渡 / Lv.2 满级奢华法式）
      if (artLoaded.bgNew && artImages.bgNew) {
        var regions = [
          { idx: 0, x: 0, y: 0, rw: 0.30, rh: 1.0 },       // 区域 1：落地拱窗 + 遮阳棚 + 格纹垫
          { idx: 1, x: 0.25, y: 0.45, rw: 0.48, rh: 0.52 }, // 区域 2：中央法式甜品柜
          { idx: 2, x: 0.70, y: 0.16, rw: 0.30, rh: 0.76 }, // 区域 3：右侧原木猫爬架
          { idx: 3, x: 0.30, y: 0.22, rw: 0.42, rh: 0.26 }, // 区域 4：复古黄铜咖啡吧架
          { idx: 4, x: 0, y: 0, rw: 1.0, rh: 0.24 }         // 区域 5：顶部星空灯海与百褶吊灯
        ];
        var totalProg = 0;
        for (var p = 0; p < 5; p += 1) totalProg += (areas[p] || 0);
        if (totalProg >= 10) {
          drawImageCover(ctx, artImages.bgNew, w, h);
        } else {
          for (var ri = 0; ri < regions.length; ri += 1) {
            var reg = regions[ri];
            var lv = areas[reg.idx] || 0;
            if (lv <= 0) continue;
            ctx.save();
            ctx.globalAlpha = lv >= 2 ? 1.0 : 0.76;
            roundRectPath(ctx, reg.x * w, reg.y * h, reg.rw * w, reg.rh * h, 14);
            ctx.clip();
            drawImageCover(ctx, artImages.bgNew, w, h);
            ctx.restore();
          }
        }
      }

      // 区域 5 灯海动态微闪光晕
      if ((areas[4] || 0) >= 1) {
        for (var bi0 = 1; bi0 <= 7; bi0 += 1) {
          var t0 = bi0 / 8;
          var gl = 0.35 + 0.35 * Math.sin(timeSec * 3.5 + bi0);
          ctx.fillStyle = 'rgba(255, 232, 150, ' + gl.toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(w * t0, h * (0.10 + Math.sin(t0 * Math.PI) * 0.05), 8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Fever 黄金星尘
      if (feverOn) {
        for (var fi0 = 0; fi0 < 10; fi0 += 1) {
          var fx0 = ((fi0 * 97 + timeSec * 42) % w);
          var fy0 = ((fi0 * 53 + timeSec * 28) % (h * 0.85));
          drawStarShape(ctx, fx0, fy0, 4, 6, 2.5, 'rgba(255, 220, 110, 0.9)', null);
        }
      }

      // 拍照滤镜叠层
      var flt0 = getCatalog().PHOTO_FILTERS[filterIdx || 0];
      if (flt0 && filterIdx > 0) {
        ctx.fillStyle = flt0.tint;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.restore();
      return;
    }
    ctx.save();
    // 奶油墙面渐变
    var wallGrad = ctx.createLinearGradient(0, 0, 0, h);
    if (filterIdx === 3) {
      wallGrad.addColorStop(0, '#4E5875');
      wallGrad.addColorStop(1, '#7D6A68');
    } else {
      wallGrad.addColorStop(0, areas[0] >= 1 ? '#FFF4E0' : '#EFE5D5');
      wallGrad.addColorStop(1, areas[0] >= 1 ? '#FBE7C6' : '#E3D5C1');
    }
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, w, h);

    // 木地板
    ctx.fillStyle = areas[0] >= 1 ? '#E5C39C' : '#CBB69D';
    ctx.fillRect(0, h * 0.72, w, h * 0.28);
    ctx.strokeStyle = 'rgba(91, 62, 49, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.72);
    ctx.lineTo(w, h * 0.72);
    ctx.stroke();

    // 区域 1：落地橱窗与门面（左中拱窗）
    var winX = w * 0.08;
    var winY = h * 0.12;
    var winW = w * 0.34;
    var winH = h * 0.56;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(winX, winY + winH);
    ctx.lineTo(winX, winY + winW * 0.38);
    ctx.arc(winX + winW / 2, winY + winW * 0.38, winW / 2, Math.PI, 0);
    ctx.lineTo(winX + winW, winY + winH);
    ctx.closePath();
    ctx.fillStyle = filterIdx === 3 ? '#3A4A6B' : (areas[0] >= 1 ? '#D8F0FF' : '#D9E0E3');
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 3;
    ctx.stroke();

    // 窗格木棂（先描完拱窗外框再画内木棂，避免覆盖外框路径）
    ctx.strokeStyle = areas[0] >= 1 ? '#B8895C' : '#9E8B7A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(winX + winW / 2, winY + 4);
    ctx.lineTo(winX + winW / 2, winY + winH);
    ctx.moveTo(winX + 2, winY + winH * 0.56);
    ctx.lineTo(winX + winW - 2, winY + winH * 0.56);
    ctx.stroke();

    // 橘猫专属烘焙小软垫（精准垫在猫脚下）
    ctx.fillStyle = '#F7DFC2';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(w * 0.24, h * 0.72 + 15, 28, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 阳光斜射光束
    if (areas[0] >= 1 && filterIdx !== 3) {
      ctx.fillStyle = 'rgba(255, 245, 210, 0.26)';
      ctx.beginPath();
      ctx.moveTo(winX + 8, winY + 20);
      ctx.lineTo(winX + winW - 8, winY + 20);
      ctx.lineTo(winX + winW + 40, h * 0.85);
      ctx.lineTo(winX + 20, h * 0.85);
      ctx.closePath();
      ctx.fill();
    }
    // Lv.2 焦糖条纹遮阳棚
    if (areas[0] >= 2) {
      var stripes = 6;
      var sw = (winW + 16) / stripes;
      for (var si = 0; si < stripes; si += 1) {
        ctx.fillStyle = si % 2 === 0 ? '#E89B4C' : '#FFFBF4';
        roundRectPath(ctx, winX - 8 + si * sw, winY - 4, sw, 18, 5);
        ctx.fill();
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
    ctx.restore();

    // 区域 3：露天花园猫爬架（右侧）
    var treeX = w * 0.74;
    if (areas[2] === 0) {
      ctx.fillStyle = '#C9B7A4';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2;
      roundRectPath(ctx, treeX, h * 0.62, w * 0.18, h * 0.14, 6);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = '#D5A26B';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.4;
      ctx.fillRect(treeX + w * 0.07, h * 0.34, 10, h * 0.44);
      ctx.strokeRect(treeX + w * 0.07, h * 0.34, 10, h * 0.44);
      roundRectPath(ctx, treeX, h * 0.34, w * 0.17, 12, 6);
      ctx.fillStyle = '#F7DFC2';
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, treeX + 6, h * 0.54, w * 0.15, 12, 6);
      ctx.fill();
      ctx.stroke();
      if (areas[2] >= 2) {
        // 奶油小花盆与草莓花
        ctx.fillStyle = '#7CB798';
        ctx.beginPath();
        ctx.arc(treeX + w * 0.18, h * 0.70, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#F07C8C';
        ctx.beginPath();
        ctx.arc(treeX + w * 0.17, h * 0.68, 3.5, 0, Math.PI * 2);
        ctx.arc(treeX + w * 0.20, h * 0.71, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 区域 4：复古烘焙手冲角（左后吧台）
    if (areas[3] >= 1) {
      ctx.fillStyle = '#FFF5E4';
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.2;
      roundRectPath(ctx, w * 0.04, h * 0.62, w * 0.24, h * 0.16, 8);
      ctx.fill();
      ctx.stroke();
      if (areas[3] >= 2) {
        // 旋转黑胶留声机
        ctx.fillStyle = '#5B3E31';
        ctx.beginPath();
        ctx.arc(w * 0.12, h * 0.59, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#E89B4C';
        ctx.beginPath();
        ctx.arc(w * 0.12, h * 0.59, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 区域 2：中央法式甜品柜
    var cabX = w * 0.36;
    var cabY = h * 0.44;
    var cabW = w * 0.34;
    var cabH = h * 0.34;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.5;
    if (areas[1] === 0) {
      ctx.fillStyle = '#D5B594';
      roundRectPath(ctx, cabX, cabY + cabH * 0.45, cabW, cabH * 0.55, 8);
      ctx.fill();
      ctx.stroke();
      // 旧木桌上的两个小陶瓷空盘
      ctx.fillStyle = '#FFFBF4';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(cabX + cabW * 0.30, cabY + cabH * 0.45, 14, 4.5, 0, 0, Math.PI * 2);
      ctx.ellipse(cabX + cabW * 0.70, cabY + cabH * 0.45, 14, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = areas[1] >= 2 ? '#FFF3D4' : '#FFF9F0';
      roundRectPath(ctx, cabX, cabY, cabW, cabH, 12);
      ctx.fill();
      ctx.stroke();
      // 玻璃柜门高光
      ctx.fillStyle = 'rgba(216, 240, 255, 0.42)';
      roundRectPath(ctx, cabX + 6, cabY + 6, cabW - 12, cabH * 0.56, 8);
      ctx.fill();
      ctx.stroke();
      // 自动陈列已解锁最高阶甜品（最多 3 件）
      var showcase = (unlockedDex || []).filter(function (id) { return id !== 'A1' && id !== 'B1' && id !== 'C1'; }).slice(-3);
      for (var di = 0; di < showcase.length; di += 1) {
        var iconSz = Math.min(34, cabW * 0.28);
        drawItemSprite(ctx, showcase[di], cabX + 10 + di * (cabW - 20) / 3, cabY + cabH * 0.12, iconSz);
      }
    }

    // 区域 5：阁楼猫窝与星空暖灯海
    if (areas[4] >= 1) {
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.10);
      ctx.quadraticCurveTo(w * 0.5, h * 0.22, w, h * 0.08);
      ctx.stroke();
      var bulbCount = areas[4] >= 2 ? 9 : 5;
      for (var bi = 1; bi <= bulbCount; bi += 1) {
        var t = bi / (bulbCount + 1);
        var bx = w * t;
        var by = h * (0.09 + Math.sin(t * Math.PI) * 0.08);
        var glow = 0.65 + 0.35 * Math.sin(timeSec * 3.5 + bi);
        ctx.fillStyle = 'rgba(255, 220, 122, ' + glow.toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(bx, by + 4, areas[4] >= 2 ? 7 : 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFF8D6';
        ctx.beginPath();
        ctx.arc(bx, by + 4, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Fever 黄金星尘
    if (feverOn) {
      for (var fi = 0; fi < 10; fi += 1) {
        var fx = ((fi * 97 + timeSec * 42) % w);
        var fy = ((fi * 53 + timeSec * 28) % (h * 0.85));
        drawStarShape(ctx, fx, fy, 4, 6, 2.5, 'rgba(255, 213, 92, 0.85)', null);
      }
    }

    // 滤镜叠加
    var filter = getCatalog().PHOTO_FILTERS[filterIdx || 0];
    if (filter && filterIdx > 0) {
      ctx.fillStyle = filter.tint;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }

  // 绘制顶部店铺实景橱窗（含猫咪互动与摸猫气泡）
  function renderShopCanvas(canvas, state, timeSec, nowMs, catHitTargets) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var w = canvas.clientWidth || 360;
    var h = canvas.clientHeight || 160;
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.save();
    ctx.scale(dpr, dpr);

    var feverOn = global.CatBakeryEngine.isFeverActive(state, nowMs);
    drawShopScene(ctx, w, h, state.areas, state.dex, timeSec, 0, feverOn);

    var catDefs = getCatalog().CATS;
    if (catHitTargets) catHitTargets.length = 0;
    for (var i = 0; i < state.cats.unlocked.length; i += 1) {
      var cid = state.cats.unlocked[i];
      var def = catDefs[cid - 1];
      if (!def) continue;
      var cx = def.homePos.x * w;
      var cy = def.homePos.y * h;
      var canPet = nowMs >= (state.cats.petCd[String(cid)] || 0);
      var pose = feverOn ? 1 : (canPet ? 3 : (cid % 2 === 0 ? 0 : 1));
      drawCat(ctx, def, cx, cy, 0.88, pose, cid % 2 === 0, timeSec, feverOn, canPet);
      if (catHitTargets) {
        catHitTargets.push({ id: cid, x: cx, y: cy, r: 28 });
      }
    }

    ctx.restore();
  }

  // 绘制 6×7 奶油方格棋盘
  function renderBoardCanvas(canvas, state, ui, timeSec, nowMs) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    var cat = getCatalog();
    var w = canvas.clientWidth || 340;
    var h = canvas.clientHeight || 396;
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    var pad = 6;
    var cellSize = Math.floor(Math.min((w - pad * 2) / cat.BOARD_COLS, (h - pad * 2) / cat.BOARD_ROWS));
    var boardW = cellSize * cat.BOARD_COLS;
    var boardH = cellSize * cat.BOARD_ROWS;
    var offsetX = Math.floor((w - boardW) / 2);
    // 顶部紧贴订单栏（最多轻微居中 16px），避免超长屏出现大段中间空白
    var offsetY = Math.min(16, Math.max(6, Math.floor((h - boardH) / 2)));

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // 棋盘奶油木框
    roundRectPath(ctx, offsetX - 5, offsetY - 5, boardW + 10, boardH + 10, 16);
    ctx.fillStyle = '#E8D5BD';
    ctx.fill();
    ctx.strokeStyle = '#C9AE92';
    ctx.lineWidth = 2;
    ctx.stroke();

    var feverOn = global.CatBakeryEngine.isFeverActive(state, nowMs);
    var dragId = (ui.drag && state.board[ui.drag.fromIdx]) ? state.board[ui.drag.fromIdx].id : null;
    var dragDef = dragId ? cat.ITEMS[dragId] : null;
    var canMergeDrag = !!(dragDef && dragDef.next);

    for (var i = 0; i < cat.BOARD_SIZE; i += 1) {
      var rc = global.CatBakeryEngine.rcOf(i);
      var cx = offsetX + rc.c * cellSize;
      var cy = offsetY + rc.r * cellSize;

      // 棋盘格底色
      roundRectPath(ctx, cx + 2, cy + 2, cellSize - 4, cellSize - 4, 10);
      ctx.fillStyle = ((rc.r + rc.c) % 2 === 0) ? '#FFFBF4' : '#F3E6D3';
      ctx.fill();

      // 选中框 / 引导高亮 / 可合并目标脉冲
      var cell = state.board[i];
      var isSelected = ui.selectedIdx === i;
      var isHint = ui.hintPair && (ui.hintPair[0] === i || ui.hintPair[1] === i);
      var isDragMatch = canMergeDrag && ui.drag && ui.drag.fromIdx !== i && cell && cell.lock === 0 && cell.id === dragId;
      var isGuideGen = ui.highlightGenId && cell && cell.id === ui.highlightGenId;

      if (isDragMatch || isGuideGen) {
        ctx.strokeStyle = '#E89B4C';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = 'rgba(232, 155, 76, 0.16)';
        ctx.fill();
      } else if (isSelected) {
        ctx.strokeStyle = '#F07C8C';
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }

      if (!cell) continue;
      if (ui.drag && ui.drag.active && ui.drag.fromIdx === i) continue;

      // 弹性缩放动效
      var popScale = 1;
      var anim = ui.cellAnims[i];
      if (anim && nowMs < anim.until) {
        var p = 1 - (anim.until - nowMs) / anim.dur;
        popScale = 1 + Math.sin(p * Math.PI) * 0.22;
      } else if (isHint) {
        popScale = 1 + Math.sin(timeSec * 5.5) * 0.06;
      }

      var spriteSize = (cellSize - 8) * popScale;
      var sx = cx + (cellSize - spriteSize) / 2;
      var sy = cy + (cellSize - spriteSize) / 2;

      ctx.save();
      if (cell.lock > 0) ctx.globalAlpha = 0.72;
      drawItemSprite(ctx, cell.id, sx, sy, spriteSize);
      ctx.restore();

      // 薄尘蛛网（lock = 1）与精致金色爱心挂锁（lock = 2，优先使用水彩原画 locks.png）
      if (cell.lock >= 1) {
        ctx.save();
        roundRectPath(ctx, cx + 3, cy + 3, cellSize - 6, cellSize - 6, 9);
        ctx.fillStyle = cell.lock === 2 ? 'rgba(218, 198, 174, 0.44)' : 'rgba(238, 230, 218, 0.36)';
        ctx.fill();

        if (artLoaded.locks && artImages.locks) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          // 先画水彩薄尘蛛网
          ctx.drawImage(artImages.locks, 0, 0, 128, 128, cx + 1, cy + 1, cellSize - 2, cellSize - 2);
          // lock = 2 叠加水彩金色蝴蝶结爱心锁
          if (cell.lock === 2) {
            var lockSz = cellSize * 0.56;
            ctx.drawImage(artImages.locks, 128, 0, 128, 128, cx + (cellSize - lockSz) / 2, cy + (cellSize - lockSz) / 2, lockSz, lockSz);
          }
        } else {
          var mx = cx + cellSize / 2;
          var my = cy + cellSize / 2;
          ctx.strokeStyle = 'rgba(138, 114, 96, 0.46)';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(cx + 6, cy + 6); ctx.lineTo(cx + cellSize - 6, cy + cellSize - 6);
          ctx.moveTo(cx + cellSize - 6, cy + 6); ctx.lineTo(cx + 6, cy + cellSize - 6);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 母体闪电角标 & 充能指示
      if (cell.id === 'G1' || cell.id === 'G2') {
        var gState = state.gen[cell.id];
        ctx.save();
        ctx.fillStyle = feverOn ? '#FFD55C' : (gState.chg > 0 ? '#E89B4C' : '#B5A89E');
        ctx.strokeStyle = '#FFFBF4';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(cx + cellSize - 11, cy + 11, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#5B3E31';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(feverOn ? '★' : '⚡', cx + cellSize - 11, cy + 11.5);
        ctx.restore();
      }

      // 奶油幸运泡泡（可花金币戳破获副本，倒计时结束变铜星糖）
      if (cell.bubbleUntil && cell.bubbleUntil > nowMs) {
        var bSec = Math.max(1, Math.ceil((cell.bubbleUntil - nowMs) / 1000));
        ctx.save();
        var bx = cx + cellSize / 2;
        var by = cy + cellSize / 2;
        var br = cellSize * 0.44;
        ctx.fillStyle = 'rgba(255, 224, 236, 0.34)';
        ctx.strokeStyle = '#F07C8C';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        drawGloss(ctx, bx - br * 0.42, by - br * 0.42, 3);
        ctx.fillStyle = '#E89B4C';
        roundRectPath(ctx, cx + 4, cy + cellSize - 16, cellSize - 8, 13, 6);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🪙' + (cell.bubbleCoin || 10) + ' ' + bSec + 's', bx, cy + cellSize - 9.5);
        ctx.restore();
      }

      // 满级小星芒标记
      var cDef = cat.ITEMS[cell.id];
      if (cell.lock === 0 && cDef && !cDef.next && !cDef.isGenerator && cDef.level >= 6) {
        drawStarShape(ctx, cx + cellSize - 10, cy + 10, 4, 6, 2.5, '#FFD55C', OUTLINE);
      }
    }

    // 首次开局虚线弧引导（R3C2 -> R3C3）
    if (!state.tutorialDone && state.board[20] && state.board[21] && state.board[20].id === 'A1' && state.board[21].id === 'A1') {
      var x1 = offsetX + 2.5 * cellSize;
      var y1 = offsetY + 3.5 * cellSize;
      var x2 = offsetX + 3.5 * cellSize;
      ctx.save();
      ctx.strokeStyle = '#E89B4C';
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(x1, y1 - 8);
      ctx.quadraticCurveTo((x1 + x2) / 2, y1 - 30, x2, y1 - 8);
      ctx.stroke();
      ctx.restore();
    }

    // 粒子特效
    if (ui.particles && ui.particles.length) {
      for (var pi = ui.particles.length - 1; pi >= 0; pi -= 1) {
        var pt = ui.particles[pi];
        var age = (nowMs - pt.born) / pt.life;
        if (age >= 1) {
          ui.particles.splice(pi, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = 1 - age;
        var px = pt.x + pt.vx * age;
        var py = pt.y + pt.vy * age + 18 * age * age;
        drawStarShape(ctx, px, py, 4, pt.r, pt.r * 0.45, pt.color, null);
        ctx.restore();
      }
    }

    // 拖拽浮影
    if (ui.drag && ui.drag.active && dragId) {
      var gSize = cellSize * 1.12;
      drawItemSprite(ctx, dragId, ui.drag.x - gSize / 2, ui.drag.y - gSize / 2 - 8, gSize);
    }

    ctx.restore();
    return { offsetX: offsetX, offsetY: offsetY, cellSize: cellSize, boardW: boardW, boardH: boardH };
  }

  // 渲染 3:4 拍立得探店打卡图（预览 & 1080×1440 导出复用）
  function renderPolaroidCard(canvas, sceneData, timeSec) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var W = canvas.width;
    var H = canvas.height;
    var scale = W / 1080;

    ctx.save();
    // 暖羊皮奶油拍立得底纸
    ctx.fillStyle = '#FDF6EC';
    ctx.fillRect(0, 0, W, H);

    var pad = Math.round(44 * scale);
    var frameW = W - pad * 2;
    var frameH = Math.round(1040 * scale);

    // 实景取景框（圆角裁剪）
    ctx.save();
    roundRectPath(ctx, pad, pad, frameW, frameH, Math.round(28 * scale));
    ctx.clip();
    ctx.translate(pad, pad);
    drawShopScene(ctx, frameW, frameH, sceneData.areas, sceneData.dex || [], timeSec || 0, sceneData.filter || 0, false);

    // 摆拍招牌甜品
    var desserts = sceneData.desserts || [];
    for (var di = 0; di < desserts.length; di += 1) {
      var d = desserts[di];
      var dsz = Math.round(118 * scale);
      drawItemSprite(ctx, d.id, d.x * frameW - dsz / 2, d.y * frameH - dsz / 2, dsz);
    }

    // 摆拍猫咪
    var catDefs = getCatalog().CATS;
    var pCats = sceneData.cats || [];
    for (var ci = 0; ci < pCats.length; ci += 1) {
      var c = pCats[ci];
      var cDef = catDefs[c.id - 1];
      if (!cDef) continue;
      drawCat(ctx, cDef, c.x * frameW, c.y * frameH, (c.scale || 1) * 2.5 * scale, c.pose || 0, !!c.flip, timeSec || 0, false, false);
    }

    // 贴纸
    var stkDefs = getCatalog().PHOTO_STICKERS;
    var stickers = sceneData.stickers || [];
    for (var ki = 0; ki < stickers.length; ki += 1) {
      var k = stickers[ki];
      var kDef = stkDefs[k.id];
      if (!kDef) continue;
      ctx.save();
      ctx.translate(k.x * frameW, k.y * frameH);
      ctx.rotate(((k.rot || 0) * Math.PI) / 180);
      var sw = Math.round(220 * scale);
      var sh = Math.round(58 * scale);
      roundRectPath(ctx, -sw / 2, -sh / 2, sw, sh, Math.round(28 * scale));
      ctx.fillStyle = kDef.bg;
      ctx.fill();
      ctx.strokeStyle = kDef.border;
      ctx.lineWidth = Math.max(2, 4 * scale);
      ctx.stroke();
      ctx.fillStyle = kDef.fg;
      ctx.font = 'bold ' + Math.round(28 * scale) + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(kDef.text, 0, 1);
      ctx.restore();
    }

    // 今日品鉴限定印章（若今日已完成）
    if (sceneData.dailyStamp) {
      ctx.save();
      ctx.translate(frameW - Math.round(145 * scale), Math.round(92 * scale));
      ctx.rotate(0.12);
      roundRectPath(ctx, -Math.round(120 * scale), -Math.round(32 * scale), Math.round(240 * scale), Math.round(64 * scale), Math.round(14 * scale));
      ctx.fillStyle = 'rgba(255, 248, 232, 0.94)';
      ctx.fill();
      ctx.strokeStyle = '#E89B4C';
      ctx.lineWidth = Math.max(2, 4 * scale);
      ctx.stroke();
      ctx.fillStyle = '#C96F24';
      ctx.font = 'bold ' + Math.round(24 * scale) + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★ ' + sceneData.dailyStamp, 0, 1);
      ctx.restore();
    }

    ctx.restore();

    // 拍立得相框描边
    roundRectPath(ctx, pad, pad, frameW, frameH, Math.round(28 * scale));
    ctx.strokeStyle = '#E5D3BC';
    ctx.lineWidth = Math.max(2, 4 * scale);
    ctx.stroke();

    // 底部信息区（严格控制底部留白 >= 36px 防裁切）
    var infoTop = pad + frameH + Math.round(52 * scale);
    ctx.fillStyle = '#5B3E31';
    ctx.font = 'bold ' + Math.round(44 * scale) + 'px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('「' + (sceneData.shopName || '我的猫猫甜品屋') + '」', pad, infoTop);

    ctx.fillStyle = '#E89B4C';
    ctx.font = 'bold ' + Math.round(32 * scale) + 'px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('累计 ★' + (sceneData.starSum || 0) + ' · 🐱' + (sceneData.catCount || 1) + '/6', W - pad, infoTop + Math.round(6 * scale));

    ctx.fillStyle = '#9C7A65';
    ctx.font = Math.round(27 * scale) + 'px sans-serif';
    ctx.textAlign = 'left';
    var titlePrefix = sceneData.shopTitle ? ('🏅 ' + sceneData.shopTitle + ' · ') : '';
    ctx.fillText(titlePrefix + '开业第 ' + (sceneData.dayCount || 1) + ' 天 · 图鉴 ' + (sceneData.dexCount || 1) + '/20', pad, infoTop + Math.round(66 * scale));

    // 底部分割线与自然搜索口令（严格锚定在 H - 56*scale）
    var footY = H - Math.round(64 * scale);
    ctx.strokeStyle = '#E8D8C5';
    ctx.lineWidth = Math.max(1.5, 2 * scale);
    ctx.beginPath();
    ctx.moveTo(pad, footY - Math.round(22 * scale));
    ctx.lineTo(W - pad, footY - Math.round(22 * scale));
    ctx.stroke();

    ctx.fillStyle = '#8C6B57';
    ctx.font = 'bold ' + Math.round(26 * scale) + 'px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('小红书搜「猫猫甜品屋」来串门撸猫 🐾', pad, footY);

    ctx.restore();
  }

  global.CatBakeryPainter = {
    loadArtAssets: loadArtAssets,
    ensureAtlas: ensureAtlas,
    getItemThumbUrl: getItemThumbUrl,
    getCatThumbUrl: getCatThumbUrl,
    drawItemSprite: drawItemSprite,
    drawCat: drawCat,
    renderShopCanvas: renderShopCanvas,
    renderBoardCanvas: renderBoardCanvas,
    renderPolaroidCard: renderPolaroidCard
  };
}(window));
