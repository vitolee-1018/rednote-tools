(function (global) {
  'use strict';

  var Catalog = global.StudyCatalog || (typeof require === 'function' ? require('./catalog.js') : null);
  var Meta = global.MetaSystems || (typeof require === 'function' ? require('./meta-systems.js') : null);

  var atlasImages = {};
  var atlasLoaded = {};
  var roomBgImage = null;
  var roomBgLoaded = false;

  // 8 位角色的治愈绘本色板（AIGC 图集未落盘前的高颜值矢量兜底）
  var AVATAR_PALETTES = [
    { hair: '#4A3528', outfit: '#F4A261', skin: '#FFE4CE', blush: '#F4A6A6' },
    { hair: '#5C4332', outfit: '#E6CCB2', skin: '#FFE5D4', blush: '#F2A7A7' },
    { hair: '#2E3440', outfit: '#89B0AE', skin: '#FDE2CC', blush: '#EFA9A9' },
    { hair: '#6A4131', outfit: '#E5989B', skin: '#FFE6D4', blush: '#F29EA6' },
    { hair: '#3B322C', outfit: '#6D8B74', skin: '#FFE3CD', blush: '#F0A4A4' },
    { hair: '#7F4F24', outfit: '#D4A373', skin: '#FFE5D0', blush: '#F3A8A8' },
    { hair: '#4E445A', outfit: '#B8C0FF', skin: '#FFE7D8', blush: '#F5ACB6' },
    { hair: '#3D2B1F', outfit: '#9B4D42', skin: '#FFE3CE', blush: '#EFA3A3' }
  ];

  var PET_PALETTES = {
    PT01: { body: '#F2A65A', ear: '#D9822B', accent: '#FFF4E6', label: '橘猫' },
    PT02: { body: '#F3EEE8', ear: '#8E7F74', accent: '#7AB4D9', label: '布偶' },
    PT03: { body: '#E5A158', ear: '#C97B36', accent: '#FFF7ED', label: '柯基' },
    PT04: { body: '#E8B87D', ear: '#C68D52', accent: '#FFF3E2', label: '仓鼠' }
  };

  function preloadAtlases(onReady) {
    if (typeof Image === 'undefined' || !Catalog) return;
    var meta = Catalog.ATLAS_META || {};
    var keys = Object.keys(meta);
    var pending = keys.length + 1;
    var doneOne = function () {
      pending -= 1;
      if (pending <= 0 && typeof onReady === 'function') onReady();
    };

    var bg = new Image();
    bg.onload = function () { roomBgImage = bg; roomBgLoaded = true; doneOne(); };
    bg.onerror = function () { roomBgLoaded = false; doneOne(); };
    bg.src = './assets/img/room-bg.jpg';

    for (var i = 0; i < keys.length; i += 1) {
      (function (k) {
        var img = new Image();
        img.onload = function () { atlasImages[k] = img; atlasLoaded[k] = true; doneOne(); };
        img.onerror = function () { atlasLoaded[k] = false; doneOne(); };
        img.src = meta[k].src;
      }(keys[i]));
    }
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    var rad = Math.min(r || 0, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawAtlasCell(ctx, atlasKey, index, dx, dy, dw, dh) {
    if (!atlasLoaded[atlasKey] || !atlasImages[atlasKey] || !Catalog) return false;
    var meta = Catalog.ATLAS_META[atlasKey];
    if (!meta) return false;
    var col = index % meta.cols;
    var row = Math.floor(index / meta.cols);
    try {
      ctx.drawImage(
        atlasImages[atlasKey],
        col * meta.cell,
        row * meta.cell,
        meta.cell,
        meta.cell,
        dx,
        dy,
        dw,
        dh
      );
      return true;
    } catch (err) {
      return false;
    }
  }

  function drawFallbackChibi(ctx, avatarId, accId, x, y, size) {
    var pal = AVATAR_PALETTES[avatarId % AVATAR_PALETTES.length];
    var cx = x + size * 0.5;
    var headY = y + size * 0.42;
    var headR = size * 0.24;

    ctx.save();
    // 身体与衣领
    ctx.fillStyle = pal.outfit;
    drawRoundedRect(ctx, cx - size * 0.23, headY + headR * 0.72, size * 0.46, size * 0.30, size * 0.12);
    ctx.fill();
    ctx.strokeStyle = '#5B3E2B';
    ctx.lineWidth = Math.max(1.5, size * 0.022);
    ctx.stroke();

    // 头发后层
    ctx.fillStyle = pal.hair;
    ctx.beginPath();
    ctx.arc(cx, headY - headR * 0.06, headR * 1.12, 0, Math.PI * 2);
    ctx.fill();
    if (avatarId === 0) {
      // 丸子头
      ctx.beginPath();
      ctx.arc(cx, headY - headR * 1.18, headR * 0.42, 0, Math.PI * 2);
      ctx.fill();
    } else if (avatarId === 3) {
      // 双马尾
      ctx.beginPath();
      ctx.arc(cx - headR * 1.05, headY + headR * 0.15, headR * 0.36, 0, Math.PI * 2);
      ctx.arc(cx + headR * 1.05, headY + headR * 0.15, headR * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }

    // 脸蛋
    ctx.fillStyle = pal.skin;
    ctx.beginPath();
    ctx.arc(cx, headY + headR * 0.05, headR * 0.94, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 刘海
    ctx.fillStyle = pal.hair;
    ctx.beginPath();
    ctx.arc(cx, headY - headR * 0.16, headR * 0.96, Math.PI, Math.PI * 2);
    ctx.fill();

    // 专注低头小眼睛 + 腮红
    ctx.fillStyle = '#3F2A1D';
    ctx.beginPath();
    ctx.arc(cx - headR * 0.34, headY + headR * 0.14, Math.max(1.6, size * 0.025), 0, Math.PI * 2);
    ctx.arc(cx + headR * 0.34, headY + headR * 0.14, Math.max(1.6, size * 0.025), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.blush;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.ellipse(cx - headR * 0.54, headY + headR * 0.30, headR * 0.18, headR * 0.10, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + headR * 0.54, headY + headR * 0.30, headR * 0.18, headR * 0.10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // 迷你饰品（头顶发夹/发带/猫耳耳机）
    if (accId === 0 || accId === 1) {
      ctx.fillStyle = accId === 0 ? '#FFF3D6' : '#FFD166';
      ctx.beginPath();
      ctx.arc(cx + headR * 0.52, headY - headR * 0.52, headR * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (accId === 3) {
      ctx.fillStyle = '#E06D6D';
      ctx.beginPath();
      ctx.ellipse(cx - headR * 0.25, headY - headR * 0.92, headR * 0.26, headR * 0.16, -0.25, 0, Math.PI * 2);
      ctx.ellipse(cx + headR * 0.25, headY - headR * 0.92, headR * 0.26, headR * 0.16, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (accId === 4) {
      ctx.strokeStyle = '#5B3E2B';
      ctx.lineWidth = Math.max(1.3, size * 0.018);
      ctx.beginPath();
      ctx.arc(cx - headR * 0.34, headY + headR * 0.14, headR * 0.24, 0, Math.PI * 2);
      ctx.arc(cx + headR * 0.34, headY + headR * 0.14, headR * 0.24, 0, Math.PI * 2);
      ctx.stroke();
    } else if (accId === 6) {
      ctx.fillStyle = '#F7C6CE';
      ctx.beginPath();
      ctx.moveTo(cx - headR * 0.72, headY - headR * 0.72);
      ctx.lineTo(cx - headR * 0.48, headY - headR * 1.18);
      ctx.lineTo(cx - headR * 0.20, headY - headR * 0.84);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + headR * 0.72, headY - headR * 0.72);
      ctx.lineTo(cx + headR * 0.48, headY - headR * 1.18);
      ctx.lineTo(cx + headR * 0.20, headY - headR * 0.84);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFallbackPet(ctx, petId, cx, cy, r, cheer) {
    var pal = PET_PALETTES[petId] || PET_PALETTES.PT01;
    ctx.save();
    ctx.strokeStyle = '#5B3E2B';
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    // 耳朵
    ctx.fillStyle = pal.ear;
    ctx.beginPath();
    ctx.arc(cx - r * 0.62, cy - r * 0.68, r * 0.34, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.62, cy - r * 0.68, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 身体圆球
    ctx.fillStyle = pal.body;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.84, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 肚皮/脸斑
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.24, r * 0.56, r * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
    // 眼睛
    ctx.fillStyle = '#3F2A1D';
    if (cheer) {
      ctx.beginPath();
      ctx.arc(cx - r * 0.34, cy - r * 0.08, r * 0.14, Math.PI, Math.PI * 2);
      ctx.arc(cx + r * 0.34, cy - r * 0.08, r * 0.14, Math.PI, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx - r * 0.34, cy - r * 0.08, r * 0.10, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.34, cy - r * 0.08, r * 0.10, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawFallbackDeskProp(ctx, itemId, cx, cy, size, lampOn) {
    var item = Catalog ? Catalog.getItemById(itemId) : null;
    ctx.save();
    ctx.strokeStyle = '#5B3E2B';
    ctx.lineWidth = Math.max(1.8, size * 0.04);

    if (!item || item.slot === 'lamp') {
      if (lampOn) {
        var glow = ctx.createRadialGradient(cx, cy - size * 0.1, size * 0.08, cx, cy + size * 0.1, size * 1.15);
        glow.addColorStop(0, 'rgba(255, 224, 145, 0.55)');
        glow.addColorStop(1, 'rgba(255, 214, 130, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy, size * 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = itemId === 'DP07' ? '#4C8B6A' : (itemId === 'DP12' ? '#F29A76' : '#FFF3DC');
      ctx.beginPath();
      ctx.moveTo(cx - size * 0.36, cy - size * 0.08);
      ctx.lineTo(cx + size * 0.36, cy - size * 0.08);
      ctx.lineTo(cx + size * 0.22, cy - size * 0.44);
      ctx.lineTo(cx - size * 0.22, cy - size * 0.44);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - size * 0.08);
      ctx.lineTo(cx, cy + size * 0.36);
      ctx.stroke();
      ctx.fillStyle = '#C9A27A';
      drawRoundedRect(ctx, cx - size * 0.26, cy + size * 0.32, size * 0.52, size * 0.12, 6);
      ctx.fill();
      ctx.stroke();
    } else if (item.slot === 'drink') {
      ctx.fillStyle = itemId === 'DP08' ? '#9EC48C' : (itemId === 'DP11' ? '#F6B8C3' : '#F4E5D3');
      drawRoundedRect(ctx, cx - size * 0.22, cy - size * 0.18, size * 0.44, size * 0.46, 8);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + size * 0.24, cy + size * 0.04, size * 0.12, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();
      // 热气
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy - size * 0.25);
      ctx.quadraticCurveTo(cx - 10, cy - size * 0.36, cx - 4, cy - size * 0.44);
      ctx.moveTo(cx + 6, cy - size * 0.25);
      ctx.quadraticCurveTo(cx + 2, cy - size * 0.36, cx + 8, cy - size * 0.44);
      ctx.stroke();
    } else if (item.slot === 'leftProp') {
      ctx.fillStyle = itemId === 'DP15' ? '#F7EFE5' : (itemId === 'DP14' ? '#DCE8F2' : '#D9A773');
      drawRoundedRect(ctx, cx - size * 0.34, cy - size * 0.14, size * 0.68, size * 0.34, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7A5B47';
      ctx.fillRect(cx - size * 0.24, cy - size * 0.04, size * 0.48, size * 0.06);
      ctx.fillRect(cx - size * 0.24, cy + size * 0.07, size * 0.32, size * 0.06);
    } else {
      ctx.fillStyle = itemId === 'DP16' ? '#7DA2C9' : (itemId === 'DP13' ? '#E9B98A' : '#FCE694');
      drawRoundedRect(ctx, cx - size * 0.24, cy - size * 0.22, size * 0.48, size * 0.44, 9);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSucculentPlant(ctx, cx, cy, size, stage) {
    var st = Math.max(0, Math.min(3, Number(stage) || 0));
    ctx.save();
    ctx.strokeStyle = '#5B3E2B';
    ctx.lineWidth = 2;
    // 陶土花盆
    ctx.fillStyle = '#D98A6C';
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.30, cy);
    ctx.lineTo(cx + size * 0.30, cy);
    ctx.lineTo(cx + size * 0.22, cy + size * 0.34);
    ctx.lineTo(cx - size * 0.22, cy + size * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 多肉叶片按阶段长高
    var leafCount = 3 + st * 2;
    ctx.fillStyle = '#7FB069';
    for (var i = 0; i < leafCount; i += 1) {
      var angle = -Math.PI + ((i + 0.5) / leafCount) * Math.PI;
      var lx = cx + Math.cos(angle) * size * (0.16 + st * 0.04);
      var ly = cy - size * 0.06 + Math.sin(angle) * size * (0.18 + st * 0.05);
      ctx.beginPath();
      ctx.ellipse(lx, ly, size * 0.13, size * 0.08, angle, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // 阶段 3 开出治愈小花
    if (st >= 3) {
      ctx.fillStyle = '#FFD166';
      ctx.beginPath();
      ctx.arc(cx, cy - size * 0.34, size * 0.10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function renderDeskAvatar(ctx, seatData, box, options) {
    var x = box.x;
    var y = box.y;
    var w = box.w;
    var h = box.h;
    var opts = options || {};
    var isBuddy = !!(seatData && seatData.isInvitedBuddy);

    ctx.save();
    // 双人共振光晕（0 号专属同桌位）
    if (isBuddy && opts.coStudyActive) {
      var halo = ctx.createRadialGradient(x + w * 0.5, y + h * 0.5, w * 0.15, x + w * 0.5, y + h * 0.5, w * 0.72);
      halo.addColorStop(0, 'rgba(255, 214, 120, 0.38)');
      halo.addColorStop(1, 'rgba(255, 214, 120, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x + w * 0.5, y + h * 0.5, w * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }

    // 卡片底板与小书桌
    ctx.fillStyle = 'rgba(255, 249, 240, 0.90)';
    ctx.strokeStyle = isBuddy ? '#E69F45' : '#D9C2A6';
    ctx.lineWidth = isBuddy ? 2.4 : 1.5;
    drawRoundedRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.stroke();

    // 角色层
    var avSize = Math.min(w * 0.72, h * 0.64);
    var avX = x + (w - avSize) * 0.5;
    var avY = y + h * 0.08;
    var drewAtlas = drawAtlasCell(ctx, 'avatars', seatData.avatarId || 0, avX, avY, avSize, avSize);
    if (!drewAtlas) {
      drawFallbackChibi(ctx, seatData.avatarId || 0, seatData.accId || 0, avX, avY, avSize);
    } else if (Catalog) {
      // 分槽饰品叠加
      var accItem = Catalog.ITEMS[8 + (seatData.accId || 0)];
      if (accItem) {
        var anchor = Catalog.AVATAR_HEAD_ANCHORS[seatData.avatarId || 0] || { x: 0.5, y: 0.16 };
        var accSz = avSize * (accItem.scale || 0.42);
        var ax = accItem.slot === 'head'
          ? (avX + avSize * anchor.x + avSize * (accItem.ox || 0) - accSz * 0.5)
          : (x + w * (accItem.ox || 0.78) - accSz * 0.5);
        var ay = accItem.slot === 'head'
          ? (avY + avSize * anchor.y + avSize * (accItem.oy || 0) - accSz * 0.5)
          : (y + h * (accItem.oy || 0.74) - accSz * 0.5);
        drawAtlasCell(ctx, 'avatars', accItem.atlasIndex, ax, ay, accSz, accSz);
      }
    }

    // 迷你书桌面条
    ctx.fillStyle = '#DFC3A1';
    drawRoundedRect(ctx, x + 6, y + h * 0.66, w - 12, h * 0.14, 6);
    ctx.fill();

    // 桌宠贴纸（优先精确还原 seatData.petId，无 petId 时按 petFlag===1 回退 PT01）
    var seatPetId = seatData.petId || (seatData.petFlag ? 'PT01' : null);
    if (seatPetId) {
      var petObj = Catalog ? Catalog.getItemById(seatPetId) : null;
      var petDrawn = petObj && drawAtlasCell(ctx, 'petsPlants', petObj.atlasIndex, x + w - 28, y + h * 0.48, 24, 24);
      if (!petDrawn) {
        drawFallbackPet(ctx, seatPetId, x + w - 16, y + h * 0.60, 9, false);
      }
    }

    // 状态小气泡（右上角）
    var stText = seatData.statusId === 1 ? '冲刺' : (seatData.statusId === 2 ? '喝水' : '专注');
    var stColor = seatData.statusId === 1 ? '#D96B52' : (seatData.statusId === 2 ? '#5E93A6' : '#6A9B68');
    ctx.fillStyle = stColor;
    drawRoundedRect(ctx, x + w - 34, y + 5, 29, 15, 7);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 9px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stText, x + w - 19.5, y + 12.5);

    // 底部昵称小木牌（真人与人机 100% 同样式）
    ctx.fillStyle = '#6A4D38';
    ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    var nick = String(seatData.nickname || '同桌').slice(0, 7);
    ctx.fillText(nick, x + w * 0.5, y + h * 0.89);

    ctx.restore();
  }

  function renderWindowSky(ctx, x, y, w, h, weather, isMidnight) {
    var wObj = null;
    if (Catalog && Catalog.WEATHERS) {
      for (var i = 0; i < Catalog.WEATHERS.length; i += 1) {
        if (Catalog.WEATHERS[i].id === weather) { wObj = Catalog.WEATHERS[i]; break; }
      }
    }
    if (isMidnight) {
      wObj = { skyTop: '#161E38', skyMid: '#243054', skyBot: '#3A466B', accent: '#FFE08A' };
    }
    if (!wObj) wObj = { skyTop: '#F9D8A7', skyMid: '#FCEBD2', skyBot: '#FFF8EE', accent: '#F2A65A' };

    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, 14);
    ctx.clip();
    var grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, wObj.skyTop);
    grad.addColorStop(0.6, wObj.skyMid);
    grad.addColorStop(1, wObj.skyBot);
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    if (isMidnight || weather === 'night') {
      // 星空与流星雨
      ctx.fillStyle = '#FFF3C4';
      var stars = [[0.14, 0.22], [0.28, 0.18], [0.45, 0.30], [0.68, 0.16], [0.82, 0.26], [0.58, 0.42], [0.22, 0.46]];
      for (var s = 0; s < stars.length; s += 1) {
        ctx.beginPath();
        ctx.arc(x + w * stars[s][0], y + h * stars[s][1], s % 2 === 0 ? 2.1 : 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
      if (isMidnight) {
        ctx.strokeStyle = 'rgba(255, 240, 190, 0.78)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + w * 0.74, y + h * 0.16);
        ctx.lineTo(x + w * 0.56, y + h * 0.34);
        ctx.stroke();
      }
      // 城市万家灯火剪影
      ctx.fillStyle = 'rgba(20, 25, 44, 0.55)';
      ctx.fillRect(x, y + h * 0.68, w, h * 0.32);
      ctx.fillStyle = '#FBD980';
      for (var b = 0; b < 8; b += 1) {
        ctx.fillRect(x + 14 + b * (w / 8.5), y + h * 0.76 + (b % 2) * 8, 6, 8);
      }
    } else if (weather === 'rain') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.3;
      for (var r = 0; r < 14; r += 1) {
        var rx = x + ((r * 37) % Math.max(10, Math.floor(w - 10))) + 5;
        var ry = y + ((r * 23) % Math.max(10, Math.floor(h - 20))) + 6;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 4, ry + 12);
        ctx.stroke();
      }
    } else {
      // 太阳与柔和云朵
      ctx.fillStyle = weather === 'sunset' ? '#FF9F68' : '#FFF1B8';
      ctx.beginPath();
      ctx.arc(x + w * 0.78, y + h * 0.30, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.ellipse(x + w * 0.30, y + h * 0.34, 24, 10, 0, 0, Math.PI * 2);
      ctx.ellipse(x + w * 0.58, y + h * 0.52, 20, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 窗棂木框
    ctx.strokeStyle = '#B78C63';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.5, y);
    ctx.lineTo(x + w * 0.5, y + h);
    ctx.moveTo(x, y + h * 0.55);
    ctx.lineTo(x + w, y + h * 0.55);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = '#9C734C';
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, x, y, w, h, 14);
    ctx.stroke();
    ctx.restore();
  }

  function renderForegroundDesk(ctx, deskBox, state) {
    var x = deskBox.x;
    var y = deskBox.y;
    var w = deskBox.w;
    var h = deskBox.h;
    var profile = state.profile || {};
    var desk = profile.desk || {};
    var slots = desk.slots || {};
    var theme = Catalog ? Catalog.getThemeById(desk.themeId) : { deskTop: '#DFC3A1', deskEdge: '#C7A27A', matColor: '#F6EADB', pattern: 'wood' };
    var hitZones = [];

    ctx.save();
    // 书桌台面
    ctx.fillStyle = theme.deskTop;
    drawRoundedRect(ctx, x, y, w, h, 18);
    ctx.fill();
    ctx.fillStyle = theme.deskEdge;
    ctx.fillRect(x, y + h - 10, w, 10);

    // 氛围桌垫
    var matX = x + w * 0.08;
    var matY = y + h * 0.14;
    var matW = w * 0.84;
    var matH = h * 0.74;
    ctx.fillStyle = theme.matColor;
    drawRoundedRect(ctx, matX, matY, matW, matH, 12);
    ctx.fill();
    if (theme.pattern === 'plaid') {
      ctx.strokeStyle = 'rgba(210, 170, 125, 0.25)';
      ctx.lineWidth = 1;
      for (var gx = matX + 18; gx < matX + matW; gx += 18) {
        ctx.beginPath(); ctx.moveTo(gx, matY); ctx.lineTo(gx, matY + matH); ctx.stroke();
      }
      for (var gy = matY + 18; gy < matY + matH; gy += 18) {
        ctx.beginPath(); ctx.moveTo(matX, gy); ctx.lineTo(matX + matW, gy); ctx.stroke();
      }
    } else if (theme.pattern === 'stars') {
      ctx.fillStyle = 'rgba(255, 226, 148, 0.55)';
      for (var st = 0; st < 12; st += 1) {
        ctx.beginPath();
        ctx.arc(matX + ((st * 47) % Math.floor(matW - 12)) + 6, matY + ((st * 29) % Math.floor(matH - 12)) + 6, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 1. 台灯槽位 (左上方)
    var lampId = slots.lamp || 'DP01';
    var lampBox = { id: 'lamp', propId: lampId, x: x + w * 0.05, y: y + h * 0.06, w: 64, h: 64 };
    var lampItem = Catalog ? Catalog.getItemById(lampId) : null;
    if (!lampItem || !drawAtlasCell(ctx, 'deskProps', lampItem.atlasIndex, lampBox.x, lampBox.y, lampBox.w, lampBox.h)) {
      drawFallbackDeskProp(ctx, lampId, lampBox.x + 32, lampBox.y + 32, 54, !!desk.lampOn);
    }
    hitZones.push(lampBox);

    // 2. 左摆件槽位
    if (slots.leftProp) {
      var lpBox = { id: 'leftProp', propId: slots.leftProp, x: x + w * 0.22, y: y + h * 0.44, w: 58, h: 48 };
      var lpItem = Catalog ? Catalog.getItemById(slots.leftProp) : null;
      if (!lpItem || !drawAtlasCell(ctx, 'deskProps', lpItem.atlasIndex, lpBox.x, lpBox.y, lpBox.w, lpBox.h)) {
        drawFallbackDeskProp(ctx, slots.leftProp, lpBox.x + 29, lpBox.y + 24, 48, false);
      }
      hitZones.push(lpBox);
    }

    // 3. 多肉绿植（随每 5 分钟专注成长 0~3 阶）
    var plantBox = { id: 'plant', x: x + w * 0.42, y: y + h * 0.14, w: 52, h: 52 };
    var pStage = Math.max(0, Math.min(3, Number(state.plantStage) || 0));
    if (!drawAtlasCell(ctx, 'petsPlants', 8 + pStage, plantBox.x, plantBox.y, plantBox.w, plantBox.h)) {
      drawSucculentPlant(ctx, plantBox.x + 26, plantBox.y + 28, 42, pStage);
    }
    hitZones.push(plantBox);

    // 4. 桌宠槽位（无个人桌宠时默认绘制「自习室值班橘猫」，首日即可摸踩奶）
    var petId = (profile.avatar && profile.avatar.petId) || null;
    var displayPetId = petId || 'PT01';
    var petBox = { id: 'pet', propId: displayPetId, isDutyCat: !petId, x: x + w * 0.57, y: y + h * 0.26, w: 58, h: 58 };
    var petObj = Catalog ? Catalog.getItemById(displayPetId) : null;
    var petIdx = petObj ? (state.petCheering ? petObj.cheerAtlasIndex : petObj.atlasIndex) : 0;
    if (!petObj || !drawAtlasCell(ctx, 'petsPlants', petIdx, petBox.x, petBox.y, petBox.w, petBox.h)) {
      drawFallbackPet(ctx, displayPetId, petBox.x + 29, petBox.y + 32, 22, !!state.petCheering);
    }
    hitZones.push(petBox);

    // 4.5 桌面饰品第 5 锚点（AC03 闹钟 / AC06 达摩 / AC08 小风扇）
    var accIdx = (profile.avatar && typeof profile.avatar.accId === 'number') ? profile.avatar.accId : 0;
    var accItem = Catalog && Catalog.ITEMS ? Catalog.ITEMS[8 + accIdx] : null;
    if (accItem && accItem.slot === 'desk') {
      var accBox = { id: 'deskAcc', propId: accItem.id, x: x + w * 0.14, y: y + h * 0.54, w: 42, h: 42 };
      if (!drawAtlasCell(ctx, 'avatars', accItem.atlasIndex, accBox.x, accBox.y, accBox.w, accBox.h)) {
        ctx.fillStyle = '#FFE8C8';
        ctx.strokeStyle = '#5B3E2B';
        ctx.lineWidth = 1.6;
        drawRoundedRect(ctx, accBox.x + 4, accBox.y + 4, 34, 34, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#5B3E2B';
        ctx.font = 'bold 10px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(accItem.name.slice(0, 2), accBox.x + 21, accBox.y + 21);
      }
      hitZones.push(accBox);
    }

    // 5. 饮品槽位
    var drinkId = slots.drink || 'DP02';
    var drinkBox = { id: 'drink', propId: drinkId, x: x + w * 0.76, y: y + h * 0.14, w: 54, h: 54 };
    var drItem = Catalog ? Catalog.getItemById(drinkId) : null;
    if (!drItem || !drawAtlasCell(ctx, 'deskProps', drItem.atlasIndex, drinkBox.x, drinkBox.y, drinkBox.w, drinkBox.h)) {
      drawFallbackDeskProp(ctx, drinkId, drinkBox.x + 27, drinkBox.y + 28, 46, false);
    }
    hitZones.push(drinkBox);

    // 6. 右摆件槽位
    if (slots.rightProp) {
      var rpBox = { id: 'rightProp', propId: slots.rightProp, x: x + w * 0.78, y: y + h * 0.50, w: 52, h: 46 };
      var rpItem = Catalog ? Catalog.getItemById(slots.rightProp) : null;
      if (!rpItem || !drawAtlasCell(ctx, 'deskProps', rpItem.atlasIndex, rpBox.x, rpBox.y, rpBox.w, rpBox.h)) {
        drawFallbackDeskProp(ctx, slots.rightProp, rpBox.x + 26, rpBox.y + 23, 44, false);
      }
      hitZones.push(rpBox);
    }

    // 7. 桌面 Flag 便利贴
    var flagBox = { id: 'flag', x: x + w * 0.28, y: y + h * 0.60, w: w * 0.44, h: 36 };
    ctx.fillStyle = '#FFF6C9';
    ctx.strokeStyle = '#DFC47B';
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, flagBox.x, flagBox.y, flagBox.w, flagBox.h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#6B4C35';
    ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var flagStr = String(desk.flagText || '今天也要认真专注呀');
    if (flagStr.length > 13) flagStr = flagStr.slice(0, 12) + '…';
    ctx.fillText('📝 ' + flagStr, flagBox.x + flagBox.w * 0.5, flagBox.y + flagBox.h * 0.5);
    hitZones.push(flagBox);

    // 暖黄台灯柔光叠层
    if (desk.lampOn) {
      var warm = ctx.createRadialGradient(x + w * 0.18, y + h * 0.20, 12, x + w * 0.35, y + h * 0.50, w * 0.85);
      warm.addColorStop(0, 'rgba(255, 214, 130, 0.22)');
      warm.addColorStop(1, 'rgba(255, 214, 130, 0)');
      ctx.fillStyle = warm;
      drawRoundedRect(ctx, x, y, w, h, 18);
      ctx.fill();
    }

    ctx.restore();
    return hitZones;
  }

  function renderStudyStage(canvas, state) {
    if (!canvas || typeof canvas.getContext !== 'function') return [];
    var ctx = canvas.getContext('2d');
    var dpr = Math.min(2, (global.devicePixelRatio || 1));
    var cssW = canvas.clientWidth || 360;
    var cssH = canvas.clientHeight || 420;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    ctx.save();
    ctx.scale(dpr, dpr);

    // 背景壁纸
    if (roomBgLoaded && roomBgImage) {
      ctx.drawImage(roomBgImage, 0, 0, cssW, cssH);
    } else {
      var bgGrad = ctx.createLinearGradient(0, 0, 0, cssH);
      bgGrad.addColorStop(0, '#F5E6D3');
      bgGrad.addColorStop(0.62, '#EAD4BA');
      bgGrad.addColorStop(1, '#D7B996');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, cssW, cssH);
    }

    var profile = state.profile || {};
    var desk = profile.desk || {};
    var isMidnight = Meta ? Meta.isMidnightWatchWindow(state.nowMs) : false;
    var hitZones = [];

    // 顶部窗景 + 便利贴墙 + 倒数牌
    var winBox = { id: 'window', x: 14, y: 10, w: cssW * 0.44, h: 74 };
    renderWindowSky(ctx, winBox.x, winBox.y, winBox.w, winBox.h, desk.weather || 'morning', isMidnight);
    hitZones.push(winBox);

    var wallBox = { id: 'stickyWall', x: winBox.x + winBox.w + 10, y: 10, w: cssW - (winBox.x + winBox.w + 24), h: 74 };
    ctx.fillStyle = 'rgba(230, 198, 160, 0.85)';
    ctx.strokeStyle = '#B99268';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, wallBox.x, wallBox.y, wallBox.w, wallBox.h, 12);
    ctx.fill();
    ctx.stroke();

    // 倒数立牌或便签预览
    var cd = Meta ? Meta.calcCountdownDays(desk.countdown, state.nowMs) : null;
    ctx.fillStyle = '#5E422E';
    ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    if (cd) {
      ctx.fillText('📅 距' + cd.title, wallBox.x + 10, wallBox.y + 10);
      ctx.fillStyle = '#C95B42';
      ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(cd.daysLeft + ' 天', wallBox.x + 10, wallBox.y + 30);
    } else {
      ctx.fillText('📌 每日便利贴墙', wallBox.x + 10, wallBox.y + 10);
      ctx.fillStyle = '#7D5C43';
      ctx.font = '11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      var sampleNote = (state.stickyNotes && state.stickyNotes[0] && state.stickyNotes[0].text) || '今天也要认真专注呀';
      ctx.fillText(sampleNote.slice(0, 11) + '…', wallBox.x + 10, wallBox.y + 32);
      ctx.fillText('轻点查看 7 张便签', wallBox.x + 10, wallBox.y + 50);
    }
    hitZones.push(wallBox);

    // 中远景：5 位同桌（上方 3 位 + 下方 2 位，绝不画重复的 [⭐我]）
    var seats = Array.isArray(state.seats) ? state.seats.slice(0, 5) : [];
    var midTop = 94;
    var midH = Math.max(150, cssH - 228);
    var row1H = Math.floor(midH * 0.48);
    var row2H = Math.floor(midH * 0.48);
    var gap = 8;
    var w3 = Math.floor((cssW - 28 - gap * 2) / 3);
    var w2 = Math.floor((cssW - 56 - gap) / 2);

    for (var i = 0; i < seats.length; i += 1) {
      var sb;
      if (i < 3) {
        sb = { id: 'seat', seatIndex: i, seatData: seats[i], x: 14 + i * (w3 + gap), y: midTop, w: w3, h: row1H };
      } else {
        sb = { id: 'seat', seatIndex: i, seatData: seats[i], x: 28 + (i - 3) * (w2 + gap), y: midTop + row1H + 6, w: w2, h: row2H };
      }
      renderDeskAvatar(ctx, seats[i], sb, { coStudyActive: !!state.coStudyActive });
      hitZones.push(sb);
    }

    // 近景第一人称个人大书桌
    var deskBox = { x: 10, y: cssH - 126, w: cssW - 20, h: 118 };
    var deskHits = renderForegroundDesk(ctx, deskBox, state);
    for (var hIdx = 0; hIdx < deskHits.length; hIdx += 1) {
      hitZones.push(deskHits[hIdx]);
    }

    ctx.restore();
    return hitZones;
  }

  // =========================================================
  // 3:4 (900×1200) 双风格出片母版（严格遵守 y 轴像素预算，底部留白 >= 28px）
  // =========================================================
  function wrapTextLines(ctx, text, maxWidth, maxLines) {
    var chars = String(text || '').split('');
    var lines = [];
    var line = '';
    for (var i = 0; i < chars.length; i += 1) {
      var test = line + chars[i];
      if (ctx.measureText(test).width > maxWidth && line.length > 0) {
        lines.push(line);
        line = chars[i];
        if (lines.length >= maxLines) break;
      } else {
        line = test;
      }
    }
    if (line && lines.length < maxLines) lines.push(line);
    if (lines.length === maxLines && chars.join('').length > lines.join('').length) {
      var last = lines[maxLines - 1];
      lines[maxLines - 1] = last.slice(0, Math.max(1, last.length - 1)) + '…';
    }
    return lines;
  }

  function createOffscreenCanvas(w, h) {
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      var c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    }
    return null;
  }

  function generateStudyPolaroidDataUrl(snapshot) {
    var snap = snapshot || {};
    var canvas = createOffscreenCanvas(900, 1200);
    if (!canvas || typeof canvas.getContext !== 'function') return '';
    var ctx = canvas.getContext('2d');

    // y: 0~1200 奶油拍立得底纸
    ctx.fillStyle = '#FDF6EC';
    ctx.fillRect(0, 0, 900, 1200);

    // 柔和纸纹边界框
    ctx.strokeStyle = '#E8D9C3';
    ctx.lineWidth = 4;
    drawRoundedRect(ctx, 18, 18, 864, 1164, 24);
    ctx.stroke();

    // y: 40~820 圆角实景画面区
    ctx.save();
    drawRoundedRect(ctx, 44, 40, 812, 780, 26);
    ctx.clip();
    var bg = ctx.createLinearGradient(44, 40, 44, 820);
    bg.addColorStop(0, '#F5E4CC');
    bg.addColorStop(1, '#E4C7A3');
    ctx.fillStyle = bg;
    ctx.fillRect(44, 40, 812, 780);

    renderWindowSky(ctx, 74, 68, 360, 210, snap.weather || 'morning', !!snap.isMidnight);

    // 左上倒数牌
    if (snap.countdown) {
      ctx.fillStyle = 'rgba(255, 250, 242, 0.94)';
      drawRoundedRect(ctx, 74, 294, 240, 74, 14);
      ctx.fill();
      ctx.fillStyle = '#6B4C35';
      ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('📅 距' + snap.countdown.title + ' ' + snap.countdown.daysLeft + ' 天', 92, 338);
    }

    // 角色 / 双人合拍展示
    if (snap.buddy) {
      renderDeskAvatar(ctx, snap.buddy, { x: 110, y: 390, w: 310, h: 260 }, { coStudyActive: true });
      renderDeskAvatar(ctx, {
        nickname: '我',
        avatarId: snap.avatarId || 0,
        accId: snap.accId || 0,
        petFlag: snap.petId ? 1 : 0,
        petId: snap.petId,
        statusId: 0
      }, { x: 480, y: 390, w: 310, h: 260 }, { coStudyActive: true });
    } else {
      renderDeskAvatar(ctx, {
        nickname: snap.nickname || '认真学习的我',
        avatarId: snap.avatarId || 0,
        accId: snap.accId || 0,
        petFlag: snap.petId ? 1 : 0,
        petId: snap.petId,
        statusId: 0
      }, { x: 260, y: 340, w: 380, h: 310 }, {});
    }

    // 近景桌面条
    var theme = Catalog ? Catalog.getThemeById(snap.themeId || 'TH01') : { deskTop: '#DFC3A1', matColor: '#F6EADB' };
    ctx.fillStyle = theme.deskTop;
    ctx.fillRect(44, 670, 812, 150);
    ctx.fillStyle = theme.matColor;
    drawRoundedRect(ctx, 88, 690, 724, 110, 16);
    ctx.fill();
    drawFallbackDeskProp(ctx, (snap.slots && snap.slots.lamp) || 'DP01', 165, 744, 88, true);
    drawSucculentPlant(ctx, 450, 744, 72, 3);
    drawFallbackDeskProp(ctx, (snap.slots && snap.slots.drink) || 'DP02', 735, 744, 84, false);

    // 右上角 (700, 68) 达标印章 / 月牙章 / 限定印章
    ctx.save();
    ctx.translate(744, 130);
    ctx.rotate(-0.14);
    var stampObj = snap.selectedStamp && Catalog ? Catalog.getStampById(snap.selectedStamp) : null;
    ctx.strokeStyle = stampObj ? stampObj.color : (snap.isMidnight ? '#4A5B8C' : '#D45745');
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.font = 'bold 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var stampTitle = stampObj ? stampObj.name : (snap.isMidnight ? '夜光月牙' : (snap.gotStamp ? '番茄达标' : '专心打卡'));
    ctx.fillText(stampTitle, 0, -6);
    ctx.font = 'bold 14px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(snap.dateStr || 'TODAY', 0, 20);
    ctx.restore();
    ctx.restore();

    // y: 840~920 Flag（最多 2 行）+ 房号 NO.101
    ctx.fillStyle = '#4B3626';
    ctx.font = 'bold 30px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    var flagLines = wrapTextLines(ctx, '「' + (snap.flagText || '今天也要认真专注呀') + '」', 610, 2);
    for (var l = 0; l < flagLines.length; l += 1) {
      ctx.fillText(flagLines[l], 52, 842 + l * 38);
    }
    ctx.fillStyle = '#A67A52';
    ctx.font = 'bold 28px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('NO.' + (snap.roomNo || 101), 848, 848);

    // y: 930~1020 本次时长 / 今日累计 / 段位徽章
    ctx.fillStyle = '#F5E7D3';
    drawRoundedRect(ctx, 52, 932, 796, 86, 18);
    ctx.fill();
    ctx.fillStyle = '#5B3E2B';
    ctx.font = 'bold 26px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('本次专注 ' + (snap.sessionMin || 25) + ' 分钟', 80, 960);
    ctx.fillText('今日累计 ' + (snap.todayMin || snap.sessionMin || 25) + ' 分钟', 360, 960);
    ctx.fillStyle = '#C9654B';
    ctx.textAlign = 'right';
    ctx.fillText('🏅 ' + (snap.tierName || '自习萌新'), 820, 960);

    // y: 1035~1125 同桌码 / 双人合拍条
    ctx.fillStyle = '#FFFDF9';
    ctx.strokeStyle = '#DFC3A1';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 52, 1036, 796, 84, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#6B4C35';
    ctx.font = 'bold 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    if (snap.buddy) {
      ctx.fillText('🤝 与 ' + snap.buddy.nickname + ' 双人共振合拍完成', 80, 1064);
    } else {
      ctx.fillText('🎟️ 我的 6 位同桌码：' + (snap.inviteCode || 'K7M3P9'), 80, 1064);
    }
    ctx.fillStyle = '#9A785B';
    ctx.font = '20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('连签 ' + (snap.streakDays || 1) + ' 天', 820, 1066);

    // y: 1140~1172 自然口令（底部留白 28px >= 28px）
    ctx.fillStyle = '#9C7E63';
    ctx.font = '22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('小红书搜「云端自习室」和我当同桌', 450, 1142);

    return canvas.toDataURL('image/jpeg', 0.90);
  }

  function generateStudyReceiptDataUrl(snapshot) {
    var snap = snapshot || {};
    var canvas = createOffscreenCanvas(900, 1200);
    if (!canvas || typeof canvas.getContext !== 'function') return '';
    var ctx = canvas.getContext('2d');

    // y: 0~1200 柔灰暖调桌面底
    ctx.fillStyle = '#E8E0D5';
    ctx.fillRect(0, 0, 900, 1200);

    // 锯齿热敏纸（宽 750px，左右留白 75px，y: 56 ~ 1165，底部留白 35px >= 28px）
    var left = 75;
    var right = 825;
    var topY = 56;
    var botY = 1165;
    var teeth = 25;
    var toothW = (right - left) / teeth;

    ctx.save();
    ctx.fillStyle = '#FFFDF8';
    ctx.shadowColor = 'rgba(70, 50, 35, 0.14)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.beginPath();
    ctx.moveTo(left, topY);
    for (var t = 0; t < teeth; t += 1) {
      ctx.lineTo(left + (t + 0.5) * toothW, topY - 12);
      ctx.lineTo(left + (t + 1) * toothW, topY);
    }
    ctx.lineTo(right, botY);
    for (var b = teeth - 1; b >= 0; b -= 1) {
      ctx.lineTo(left + (b + 0.5) * toothW, botY + 12);
      ctx.lineTo(left + b * toothW, botY);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // y: 56~210 店招 + 房号 + 日期 + 虚线
    ctx.fillStyle = '#2E2620';
    ctx.font = 'bold 40px "Courier New", monospace, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('CLOUD STUDY ROOM', 450, 82);
    ctx.fillStyle = '#6E5A4B';
    ctx.font = '22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    var badgeSuffix = snap.receiptBadge ? (' · ' + snap.receiptBadge) : '';
    ctx.fillText((snap.buildingName || '云端自习室') + ' NO.' + (snap.roomNo || 101) + badgeSuffix, 450, 134);
    ctx.fillStyle = '#8F7B6C';
    ctx.font = '20px "Courier New", monospace';
    ctx.fillText(snap.dateTimeStr || '2026-11-30  SELF-STUDY RECEIPT', 450, 170);

    var drawDash = function (yPos) {
      ctx.save();
      ctx.strokeStyle = '#C9BCB0';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(115, yPos);
      ctx.lineTo(785, yPos);
      ctx.stroke();
      ctx.restore();
    };
    drawDash(206);

    // y: 220~680 定高 6 行消费明细
    var rows = [
      ['深度专注时长', (snap.sessionMin || 25) + ' MIN'],
      ['收获饱满番茄', '× ' + (snap.tomatoes || Math.floor((snap.sessionMin || 25) / 25))],
      ['伴学白噪音', snap.soundLabel || 'Lo-Fi + 细雨'],
      ['桌面微互动次数', (snap.interactions || 3) + ' 次'],
      ['桌宠暖心陪伴', snap.petName || '云端小暖灯'],
      ['战胜拖延症', '× 1  [PAID]']
    ];
    ctx.font = '26px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    for (var r = 0; r < rows.length; r += 1) {
      var ry = 236 + r * 72;
      ctx.fillStyle = '#3C322A';
      ctx.textAlign = 'left';
      ctx.fillText(rows[r][0], 122, ry);
      ctx.fillStyle = '#5B493B';
      ctx.textAlign = 'right';
      ctx.fillText(rows[r][1], 778, ry);
    }
    drawDash(682);

    // y: 695~835 今日总计 + 网感学霸人设标签 + 单行截断 Flag
    ctx.fillStyle = '#2B211A';
    ctx.font = 'bold 38px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('今日累计', 122, 706);
    ctx.textAlign = 'right';
    ctx.fillText((snap.todayMin || snap.sessionMin || 25) + ' 分钟', 778, 706);

    ctx.fillStyle = '#C9654B';
    ctx.font = 'bold 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('人设认证：' + (snap.receiptTag || '元气开卷新人'), 122, 760);

    var flagSingle = String(snap.flagText || '今天也要认真专注呀');
    if (flagSingle.length > 20) flagSingle = flagSingle.slice(0, 19) + '…';
    ctx.fillStyle = '#6E5A4B';
    ctx.font = '22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('FLAG: ' + flagSingle, 122, 798);
    drawDash(838);

    // y: 850~1030 装饰条形码 + 右侧印章 + 桌宠脚印签名
    var barX = 126;
    var pattern = [4, 2, 6, 3, 2, 5, 2, 4, 7, 2, 3, 5, 2, 4, 2, 6, 3, 2, 5, 3, 4, 2, 6, 2, 4, 3];
    ctx.fillStyle = '#2E2620';
    for (var p = 0; p < pattern.length; p += 1) {
      if (p % 2 === 0) ctx.fillRect(barX, 868, pattern[p] * 2.2, 92);
      barX += pattern[p] * 2.8 + 4;
    }
    ctx.font = '18px "Courier New", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('CODE ' + (snap.inviteCode || 'K7M3P9') + '  ·  ' + (snap.tierName || '自习萌新'), 126, 976);

    // 右侧圆形印章
    ctx.save();
    ctx.translate(690, 932);
    ctx.rotate(0.16);
    var st = snap.selectedStamp && Catalog ? Catalog.getStampById(snap.selectedStamp) : null;
    ctx.strokeStyle = st ? st.color : '#C95B42';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(st ? st.name : '自律签收', 0, -4);
    ctx.font = '13px "Courier New", monospace';
    ctx.fillText(snap.petName ? '🐾 ' + snap.petName : 'STUDY OK', 0, 20);
    ctx.restore();

    if (snap.countdown) {
      ctx.fillStyle = '#7D5C43';
      ctx.font = '20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('📅 距' + snap.countdown.title + ' 还有 ' + snap.countdown.daysLeft + ' 天', 450, 1024);
    }

    // y: 1068~1145 底部自然口令（锯齿纸底 1165，留白 35px >= 28px）
    ctx.fillStyle = '#8C7768';
    ctx.font = '22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('小红书搜「云端自习室」打印你的学习小票', 450, 1094);

    return canvas.toDataURL('image/jpeg', 0.90);
  }

  var SceneRenderer = {
    preloadAtlases: preloadAtlases,
    drawAtlasCell: drawAtlasCell,
    renderDeskAvatar: renderDeskAvatar,
    renderForegroundDesk: renderForegroundDesk,
    renderStudyStage: renderStudyStage,
    generateStudyPolaroidDataUrl: generateStudyPolaroidDataUrl,
    generateStudyReceiptDataUrl: generateStudyReceiptDataUrl
  };

  global.SceneRenderer = SceneRenderer;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SceneRenderer;
  }
}(typeof window !== 'undefined' ? window : globalThis));
