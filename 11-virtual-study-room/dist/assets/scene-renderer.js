(function (global) {
  'use strict';

  var Catalog = global.StudyCatalog || (typeof require === 'function' ? require('./catalog.js') : null);
  var Meta = global.MetaSystems || (typeof require === 'function' ? require('./meta-systems.js') : null);

  var atlasImages = {};
  var atlasLoaded = {};
  var roomBgImages = {};
  var roomBgLoaded = {};

  var AVATAR_PALETTES = [
    { hair: '#4A3528', outfit: '#F4A261', skin: '#FFE4CE' },
    { hair: '#5C4332', outfit: '#E6CCB2', skin: '#FFE5D4' },
    { hair: '#2E3440', outfit: '#89B0AE', skin: '#FDE2CC' },
    { hair: '#6A4131', outfit: '#E5989B', skin: '#FFE6D4' },
    { hair: '#3B322C', outfit: '#6D8B74', skin: '#FFE3CD' },
    { hair: '#7F4F24', outfit: '#D4A373', skin: '#FFE5D0' },
    { hair: '#4E445A', outfit: '#B8C0FF', skin: '#FFE7D8' },
    { hair: '#3D2B1F', outfit: '#9B4D42', skin: '#FFE3CE' }
  ];

  var PET_PALETTES = {
    PT01: { body: '#F2A65A', ear: '#D9822B', accent: '#FFF4E6' },
    PT02: { body: '#F3EEE8', ear: '#8E7F74', accent: '#7AB4D9' },
    PT03: { body: '#E5A158', ear: '#C97B36', accent: '#FFF7ED' },
    PT04: { body: '#E8B87D', ear: '#C68D52', accent: '#FFF3E2' }
  };

  function preloadAtlases(onReady) {
    if (typeof Image === 'undefined' || !Catalog) return;
    var meta = Catalog.ATLAS_META || {};
    var keys = Object.keys(meta);
    var pending = keys.length + 4;
    var doneOne = function () {
      pending -= 1;
      if (pending <= 0 && typeof onReady === 'function') onReady();
    };
    for (var b = 1; b <= 4; b += 1) {
      (function (boardIdx) {
        var bg = new Image();
        bg.onload = function () { roomBgImages[boardIdx] = bg; roomBgLoaded[boardIdx] = true; doneOne(); };
        bg.onerror = function () { roomBgLoaded[boardIdx] = false; doneOne(); };
        bg.src = './assets/img/room-bg-' + boardIdx + '.jpg';
      }(b));
    }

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

  // =========================================================
  // 统一物品渲染入口（先走 AIGC 图集 drawAtlasCell，缺失再降级轻量矢量，杜绝双轨割裂）
  // =========================================================
  function drawFallbackPet(ctx, petId, cx, cy, r, cheer) {
    var pal = PET_PALETTES[petId] || PET_PALETTES.PT01;
    ctx.save();
    ctx.strokeStyle = '#5B3E2B';
    ctx.lineWidth = Math.max(1.4, r * 0.08);
    ctx.fillStyle = pal.ear;
    ctx.beginPath();
    ctx.arc(cx - r * 0.58, cy - r * 0.64, r * 0.32, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.58, cy - r * 0.64, r * 0.32, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = pal.body;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.82, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.22, r * 0.52, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3F2A1D';
    if (cheer) {
      ctx.beginPath();
      ctx.arc(cx - r * 0.32, cy - r * 0.06, r * 0.14, Math.PI, Math.PI * 2);
      ctx.arc(cx + r * 0.32, cy - r * 0.06, r * 0.14, Math.PI, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx - r * 0.32, cy - r * 0.06, r * 0.10, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.32, cy - r * 0.06, r * 0.10, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawItemVisual(ctx, itemOrId, box, opts) {
    var item = (typeof itemOrId === 'string' && Catalog) ? Catalog.getItemById(itemOrId) : itemOrId;
    var o = opts || {};
    var x = box.x, y = box.y, w = box.w, h = box.h;
    var cx = x + w * 0.5, cy = y + h * 0.5, sz = Math.min(w, h);

    if (item && item.atlasKey) {
      var idx = (item.category === 'pet' && o.cheer && typeof item.cheerAtlasIndex === 'number')
        ? item.cheerAtlasIndex
        : item.atlasIndex;
      var drawX = cx - sz * 0.5;
      var drawY = cy - sz * 0.5;
      if (drawAtlasCell(ctx, item.atlasKey, idx, drawX, drawY, sz, sz)) return true;
    }

    if (item && item.category === 'pet') {
      drawFallbackPet(ctx, item.id, cx, cy + sz * 0.05, sz * 0.36, !!o.cheer);
      return true;
    }

    // 轻量矢量兜底（台灯 / 饮品 / 左右摆件 / 桌面饰品）
    ctx.save();
    ctx.strokeStyle = '#5B3E2B';
    ctx.lineWidth = Math.max(1.5, sz * 0.036);
    var id = item ? item.id : String(itemOrId || '');

    if (item && item.slot === 'lamp') {
      if (o.lampOn) {
        var glow = ctx.createRadialGradient(cx, cy - sz * 0.1, sz * 0.08, cx, cy, sz * 0.95);
        glow.addColorStop(0, 'rgba(255, 224, 145, 0.50)');
        glow.addColorStop(1, 'rgba(255, 214, 130, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(cx, cy, sz * 0.95, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = id === 'DP07' ? '#4C8B6A' : (id === 'DP12' ? '#F29A76' : '#FFF3DC');
      ctx.beginPath();
      ctx.moveTo(cx - sz * 0.34, cy - sz * 0.06);
      ctx.lineTo(cx + sz * 0.34, cy - sz * 0.06);
      ctx.lineTo(cx + sz * 0.20, cy - sz * 0.40);
      ctx.lineTo(cx - sz * 0.20, cy - sz * 0.40);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx, cy - sz * 0.06); ctx.lineTo(cx, cy + sz * 0.32); ctx.stroke();
      ctx.fillStyle = '#C9A27A';
      drawRoundedRect(ctx, cx - sz * 0.24, cy + sz * 0.28, sz * 0.48, sz * 0.11, 5);
      ctx.fill(); ctx.stroke();
    } else if (item && item.slot === 'drink') {
      ctx.fillStyle = id === 'DP08' ? '#9EC48C' : (id === 'DP11' ? '#F6B8C3' : '#F4E5D3');
      drawRoundedRect(ctx, cx - sz * 0.22, cy - sz * 0.18, sz * 0.44, sz * 0.44, 7);
      ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx + sz * 0.24, cy + sz * 0.04, sz * 0.11, -Math.PI * 0.5, Math.PI * 0.5); ctx.stroke();
    } else if (item && item.category === 'accessory' && item.slot === 'desk') {
      ctx.fillStyle = id === 'AC06' ? '#E06B58' : (id === 'AC08' ? '#A8D8EA' : '#FCE38A');
      ctx.beginPath(); ctx.arc(cx, cy, sz * 0.34, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#5B3E2B';
      ctx.font = 'bold ' + Math.max(9, Math.round(sz * 0.24)) + 'px -apple-system, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(id === 'AC06' ? '福' : (id === 'AC08' ? '风' : '钟'), cx, cy);
    } else {
      ctx.fillStyle = id === 'DP15' ? '#F7EFE5' : (id === 'DP14' ? '#DCE8F2' : (id === 'DP16' ? '#7DA2C9' : (id === 'DP13' ? '#E9B98A' : '#D9A773')));
      drawRoundedRect(ctx, x + w * 0.10, y + h * 0.16, w * 0.80, h * 0.68, 8);
      ctx.fill(); ctx.stroke();
      if (item && item.name) {
        ctx.fillStyle = '#5B3E2B';
        ctx.font = 'bold ' + Math.max(9, Math.round(sz * 0.20)) + 'px -apple-system, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(item.name.slice(0, 3), cx, cy);
      }
    }
    ctx.restore();
    return true;
  }

  function drawSucculentPlant(ctx, box, stage) {
    var st = Math.max(0, Math.min(3, Number(stage) || 0));
    var sz = Math.min(box.w, box.h);
    var drawX = box.x + (box.w - sz) * 0.5;
    var drawY = box.y + (box.h - sz) * 0.5;
    if (drawAtlasCell(ctx, 'petsPlants', 8 + st, drawX, drawY, sz, sz)) return;
    var cx = box.x + box.w * 0.5, cy = box.y + box.h * 0.54;
    ctx.save();
    ctx.strokeStyle = '#5B3E2B'; ctx.lineWidth = 1.8;
    ctx.fillStyle = '#D98A6C';
    ctx.beginPath();
    ctx.moveTo(cx - sz * 0.28, cy); ctx.lineTo(cx + sz * 0.28, cy);
    ctx.lineTo(cx + sz * 0.20, cy + sz * 0.30); ctx.lineTo(cx - sz * 0.20, cy + sz * 0.30);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    var leafCount = 3 + st * 2;
    ctx.fillStyle = '#7FB069';
    for (var i = 0; i < leafCount; i += 1) {
      var angle = -Math.PI + ((i + 0.5) / leafCount) * Math.PI;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(angle) * sz * (0.14 + st * 0.03), cy - sz * 0.05 + Math.sin(angle) * sz * (0.16 + st * 0.04), sz * 0.12, sz * 0.07, angle, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    if (st >= 3) {
      ctx.fillStyle = '#FFD166';
      ctx.beginPath(); ctx.arc(cx, cy - sz * 0.30, sz * 0.09, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  function drawFallbackChibi(ctx, avatarId, accId, x, y, size) {
    var pal = AVATAR_PALETTES[avatarId % AVATAR_PALETTES.length];
    var cx = x + size * 0.5, headY = y + size * 0.42, headR = size * 0.24;
    ctx.save();
    ctx.strokeStyle = '#5B3E2B';
    ctx.lineWidth = Math.max(1.4, size * 0.022);
    ctx.fillStyle = pal.outfit;
    drawRoundedRect(ctx, cx - size * 0.22, headY + headR * 0.72, size * 0.44, size * 0.28, size * 0.10);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = pal.hair;
    ctx.beginPath(); ctx.arc(cx, headY - headR * 0.06, headR * 1.10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = pal.skin;
    ctx.beginPath(); ctx.arc(cx, headY + headR * 0.05, headR * 0.92, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = pal.hair;
    ctx.beginPath(); ctx.arc(cx, headY - headR * 0.16, headR * 0.94, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3F2A1D';
    ctx.beginPath();
    ctx.arc(cx - headR * 0.32, headY + headR * 0.14, Math.max(1.5, size * 0.024), 0, Math.PI * 2);
    ctx.arc(cx + headR * 0.32, headY + headR * 0.14, Math.max(1.5, size * 0.024), 0, Math.PI * 2);
    ctx.fill();

    // 头顶饰品兜底 (0,1,3,4,6) + 桌面饰品兜底 (2=闹钟, 5=达摩, 7=小风扇)
    if (accId === 0 || accId === 1) {
      ctx.fillStyle = accId === 0 ? '#FFF3D6' : '#FFD166';
      ctx.beginPath(); ctx.arc(cx + headR * 0.50, headY - headR * 0.50, headR * 0.22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (accId === 3) {
      ctx.fillStyle = '#E06D6D';
      ctx.beginPath();
      ctx.ellipse(cx - headR * 0.24, headY - headR * 0.90, headR * 0.24, headR * 0.14, -0.25, 0, Math.PI * 2);
      ctx.ellipse(cx + headR * 0.24, headY - headR * 0.90, headR * 0.24, headR * 0.14, 0.25, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    } else if (accId === 4) {
      ctx.beginPath();
      ctx.arc(cx - headR * 0.32, headY + headR * 0.14, headR * 0.22, 0, Math.PI * 2);
      ctx.arc(cx + headR * 0.32, headY + headR * 0.14, headR * 0.22, 0, Math.PI * 2);
      ctx.stroke();
    } else if (accId === 6) {
      ctx.fillStyle = '#F7C6CE';
      ctx.beginPath();
      ctx.moveTo(cx - headR * 0.70, headY - headR * 0.70); ctx.lineTo(cx - headR * 0.46, headY - headR * 1.14); ctx.lineTo(cx - headR * 0.20, headY - headR * 0.82);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + headR * 0.70, headY - headR * 0.70); ctx.lineTo(cx + headR * 0.46, headY - headR * 1.14); ctx.lineTo(cx + headR * 0.20, headY - headR * 0.82);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (accId === 2 || accId === 5 || accId === 7) {
      var deskItem = Catalog && Catalog.ITEMS ? Catalog.ITEMS[8 + accId] : null;
      drawItemVisual(ctx, deskItem, { x: x + size * 0.72, y: y + size * 0.62, w: size * 0.26, h: size * 0.26 });
    }
    ctx.restore();
  }

  function renderDeskAvatar(ctx, seatData, box, options) {
    var x = box.x, y = box.y, w = box.w, h = box.h;
    var opts = options || {};
    var isBuddy = !!(seatData && seatData.isInvitedBuddy);

    ctx.save();
    if (isBuddy && opts.coStudyActive) {
      var halo = ctx.createRadialGradient(x + w * 0.5, y + h * 0.5, w * 0.15, x + w * 0.5, y + h * 0.5, w * 0.72);
      halo.addColorStop(0, 'rgba(255, 214, 120, 0.38)');
      halo.addColorStop(1, 'rgba(255, 214, 120, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(x + w * 0.5, y + h * 0.5, w * 0.72, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = 'rgba(255, 249, 240, 0.90)';
    ctx.strokeStyle = isBuddy ? '#E69F45' : '#D9C2A6';
    ctx.lineWidth = isBuddy ? 2.4 : 1.5;
    drawRoundedRect(ctx, x, y, w, h, 14);
    ctx.fill(); ctx.stroke();

    var avSize = Math.min(w * 0.72, h * 0.62);
    var avX = x + (w - avSize) * 0.5;
    var avY = y + h * 0.08;
    var drewAtlas = drawAtlasCell(ctx, 'avatars', seatData.avatarId || 0, avX, avY, avSize, avSize);
    if (!drewAtlas) {
      drawFallbackChibi(ctx, seatData.avatarId || 0, seatData.accId || 0, avX, avY, avSize);
    } else if (Catalog) {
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
        drawItemVisual(ctx, accItem, { x: ax, y: ay, w: accSz, h: accSz });
      }
    }

    ctx.fillStyle = '#DFC3A1';
    drawRoundedRect(ctx, x + 6, y + h * 0.66, w - 12, h * 0.14, 6);
    ctx.fill();

    var k = Math.max(1, w / 110);
    var seatPetId = seatData.petId || (seatData.petFlag ? 'PT01' : null);
    if (seatPetId) {
      var petSz = Math.round(22 * k);
      drawItemVisual(ctx, seatPetId, { x: x + w - petSz - Math.round(4 * k), y: y + h * 0.48, w: petSz, h: petSz });
    }

    var stText = seatData.statusId === 1 ? '冲刺' : (seatData.statusId === 2 ? '喝水' : '专注');
    var stColor = seatData.statusId === 1 ? '#D96B52' : (seatData.statusId === 2 ? '#5E93A6' : '#6A9B68');
    var pillW = Math.round(29 * k), pillH = Math.round(15 * k), pillPad = Math.round(5 * k);
    ctx.fillStyle = stColor;
    drawRoundedRect(ctx, x + w - pillW - pillPad, y + pillPad, pillW, pillH, Math.round(7 * k));
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold ' + Math.round(9 * k) + 'px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(stText, x + w - pillPad - pillW * 0.5, y + pillPad + pillH * 0.5);

    ctx.fillStyle = '#6A4D38';
    ctx.font = '600 ' + Math.round(11 * k) + 'px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(String(seatData.nickname || '同桌').slice(0, 7), x + w * 0.5, y + h * 0.89);
    ctx.restore();
  }

  function renderWindowSky(ctx, x, y, w, h, weather, isMidnight) {
    var wObj = null;
    if (Catalog && Catalog.WEATHERS) {
      for (var i = 0; i < Catalog.WEATHERS.length; i += 1) {
        if (Catalog.WEATHERS[i].id === weather) { wObj = Catalog.WEATHERS[i]; break; }
      }
    }
    if (isMidnight) wObj = { skyTop: '#161E38', skyMid: '#243054', skyBot: '#3A466B', accent: '#FFE08A' };
    if (!wObj) wObj = { skyTop: '#F9D8A7', skyMid: '#FCEBD2', skyBot: '#FFF8EE', accent: '#F2A65A' };

    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, 14);
    ctx.clip();
    var grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, wObj.skyTop); grad.addColorStop(0.6, wObj.skyMid); grad.addColorStop(1, wObj.skyBot);
    ctx.fillStyle = grad; ctx.fillRect(x, y, w, h);

    if (isMidnight || weather === 'night') {
      ctx.fillStyle = '#FFF3C4';
      var stars = [[0.14, 0.22], [0.28, 0.18], [0.45, 0.30], [0.68, 0.16], [0.82, 0.26], [0.58, 0.42]];
      for (var s = 0; s < stars.length; s += 1) {
        ctx.beginPath(); ctx.arc(x + w * stars[s][0], y + h * stars[s][1], s % 2 === 0 ? 2.0 : 1.3, 0, Math.PI * 2); ctx.fill();
      }
      if (isMidnight) {
        ctx.strokeStyle = 'rgba(255, 240, 190, 0.78)'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(x + w * 0.74, y + h * 0.16); ctx.lineTo(x + w * 0.56, y + h * 0.34); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(20, 25, 44, 0.55)'; ctx.fillRect(x, y + h * 0.68, w, h * 0.32);
      ctx.fillStyle = '#FBD980';
      for (var b = 0; b < 8; b += 1) ctx.fillRect(x + 12 + b * (w / 8.5), y + h * 0.76 + (b % 2) * 7, 5, 7);
    } else if (weather === 'rain') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'; ctx.lineWidth = 1.3;
      for (var r = 0; r < 14; r += 1) {
        var rx = x + ((r * 37) % Math.max(10, Math.floor(w - 10))) + 5;
        var ry = y + ((r * 23) % Math.max(10, Math.floor(h - 20))) + 6;
        ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 4, ry + 11); ctx.stroke();
      }
    } else {
      ctx.fillStyle = weather === 'sunset' ? '#FF9F68' : '#FFF1B8';
      ctx.beginPath(); ctx.arc(x + w * 0.78, y + h * 0.30, 15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.ellipse(x + w * 0.30, y + h * 0.34, 22, 9, 0, 0, Math.PI * 2);
      ctx.ellipse(x + w * 0.58, y + h * 0.52, 18, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = '#B78C63'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.5, y); ctx.lineTo(x + w * 0.5, y + h);
    ctx.moveTo(x, y + h * 0.55); ctx.lineTo(x + w, y + h * 0.55);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = '#9C734C'; ctx.lineWidth = 3;
    drawRoundedRect(ctx, x, y, w, h, 14); ctx.stroke();
    ctx.restore();
  }

  // 近景第一人称大书桌：严格三行分区，全部槽位互不重叠（零误触）
  function renderForegroundDesk(ctx, deskBox, state) {
    var x = deskBox.x, y = deskBox.y, w = deskBox.w, h = deskBox.h;
    var profile = state.profile || {};
    var desk = profile.desk || {};
    var slots = desk.slots || {};
    var theme = Catalog ? Catalog.getThemeById(desk.themeId) : { id: 'TH01', deskTop: '#DFC3A1', deskEdge: '#C7A27A', matColor: '#F6EADB', pattern: 'wood' };
    var hasRoomBg = !!state.hasRoomBg;
    var isDefaultWood = !desk.themeId || desk.themeId === 'TH01';
    var hitZones = [];

    ctx.save();
    if (!hasRoomBg) {
      ctx.fillStyle = theme.deskTop;
      drawRoundedRect(ctx, x, y, w, h, 18); ctx.fill();
      ctx.fillStyle = theme.deskEdge;
      ctx.fillRect(x, y + h - 8, w, 8);
    }

    if (!hasRoomBg || !isDefaultWood) {
      var matX = x + w * 0.05, matY = y + h * 0.06, matW = w * 0.90, matH = h * 0.84;
      ctx.save();
      if (hasRoomBg) ctx.globalAlpha = 0.88;
      ctx.fillStyle = theme.matColor;
      drawRoundedRect(ctx, matX, matY, matW, matH, 12); ctx.fill();
      if (hasRoomBg) {
        ctx.strokeStyle = 'rgba(138, 107, 82, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    var row1Y = y + Math.round(h * 0.06);
    var row1H = Math.round(h * 0.34);
    var row2Y = y + Math.round(h * 0.43);
    var row2H = Math.round(h * 0.25);
    var row3Y = y + Math.round(h * 0.72);
    var row3H = Math.round(h * 0.21);

    // Row 1（4 个互不重叠槽位）：台灯 | 多肉 | 桌宠/值班橘猫 | 饮品
    var lampId = slots.lamp || 'DP01';
    var lampBox = { id: 'lamp', propId: lampId, x: x + Math.round(w * 0.04), y: row1Y, w: Math.round(w * 0.20), h: row1H };
    drawItemVisual(ctx, lampId, lampBox, { lampOn: !!desk.lampOn });
    hitZones.push(lampBox);

    var plantBox = { id: 'plant', x: x + Math.round(w * 0.27), y: row1Y, w: Math.round(w * 0.20), h: row1H };
    drawSucculentPlant(ctx, plantBox, state.plantStage);
    hitZones.push(plantBox);

    var petId = (profile.avatar && profile.avatar.petId) || null;
    var displayPetId = petId || 'PT01';
    var petBox = { id: 'pet', propId: displayPetId, isDutyCat: !petId, x: x + Math.round(w * 0.51), y: row1Y, w: Math.round(w * 0.22), h: row1H };
    drawItemVisual(ctx, displayPetId, petBox, { cheer: !!state.petCheering });
    hitZones.push(petBox);

    var drinkId = slots.drink || 'DP02';
    var drinkBox = { id: 'drink', propId: drinkId, x: x + Math.round(w * 0.76), y: row1Y, w: Math.round(w * 0.20), h: row1H };
    drawItemVisual(ctx, drinkId, drinkBox, {});
    hitZones.push(drinkBox);

    // Row 2（3 个互不重叠槽位）：桌面饰品第5锚点 | 左摆件 | 右摆件
    var accIdx = (profile.avatar && typeof profile.avatar.accId === 'number') ? profile.avatar.accId : 0;
    var accItem = Catalog && Catalog.ITEMS ? Catalog.ITEMS[8 + accIdx] : null;
    if (accItem && accItem.slot === 'desk') {
      var accBox = { id: 'deskAcc', propId: accItem.id, x: x + Math.round(w * 0.05), y: row2Y, w: Math.round(w * 0.16), h: row2H };
      drawItemVisual(ctx, accItem, accBox, {});
      hitZones.push(accBox);
    }

    if (slots.leftProp) {
      var lpBox = { id: 'leftProp', propId: slots.leftProp, x: x + Math.round(w * 0.25), y: row2Y, w: Math.round(w * 0.28), h: row2H };
      drawItemVisual(ctx, slots.leftProp, lpBox, {});
      hitZones.push(lpBox);
    }

    if (slots.rightProp) {
      var rpBox = { id: 'rightProp', propId: slots.rightProp, x: x + Math.round(w * 0.58), y: row2Y, w: Math.round(w * 0.28), h: row2H };
      drawItemVisual(ctx, slots.rightProp, rpBox, {});
      hitZones.push(rpBox);
    }

    // Row 3（底部独占行）：学习 Flag 便利贴
    var flagBox = { id: 'flag', x: x + Math.round(w * 0.16), y: row3Y, w: Math.round(w * 0.68), h: row3H };
    ctx.fillStyle = '#FFF6C9';
    ctx.strokeStyle = '#DFC47B';
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, flagBox.x, flagBox.y, flagBox.w, flagBox.h, 8);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#6B4C35';
    ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var flagStr = String(desk.flagText || '今天也要认真专注呀');
    if (flagStr.length > 14) flagStr = flagStr.slice(0, 13) + '…';
    ctx.fillText('Flag · ' + flagStr, flagBox.x + flagBox.w * 0.5, flagBox.y + flagBox.h * 0.5);
    hitZones.push(flagBox);

    if (desk.lampOn) {
      var warm = ctx.createRadialGradient(x + w * 0.16, y + h * 0.20, 12, x + w * 0.35, y + h * 0.45, w * 0.85);
      warm.addColorStop(0, 'rgba(255, 214, 130, 0.22)');
      warm.addColorStop(1, 'rgba(255, 214, 130, 0)');
      ctx.fillStyle = warm;
      drawRoundedRect(ctx, x, y, w, h, 18); ctx.fill();
    }

    ctx.restore();
    return hitZones;
  }

  function drawImageCover(ctx, img, dx, dy, dw, dh) {
    var iw = (img && (img.naturalWidth || img.width)) || dw;
    var ih = (img && (img.naturalHeight || img.height)) || dh;
    if (!iw || !ih || !dw || !dh) return;
    var scale = Math.max(dw / iw, dh / ih);
    var sw = dw / scale;
    var sh = dh / scale;
    var sx = (iw - sw) * 0.5;
    var sy = (ih - sh) * 0.5;
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  }

  function renderStudyStage(canvas, state) {
    if (!canvas || typeof canvas.getContext !== 'function') return [];
    var ctx = canvas.getContext('2d');
    var dpr = Math.min(2, (global.devicePixelRatio || 1));
    var cssW = canvas.clientWidth || 360;
    var cssH = canvas.clientHeight || 480;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    ctx.save();
    ctx.scale(dpr, dpr);

    var profile = state.profile || {};
    var boardIdx = (profile.room && (profile.room.board || profile.room.lastPublicBoard)) || 1;
    if (boardIdx < 1 || boardIdx > 4) boardIdx = 1;
    var hasRoomBg = !!(roomBgLoaded[boardIdx] && roomBgImages[boardIdx]);
    if (hasRoomBg) {
      drawImageCover(ctx, roomBgImages[boardIdx], 0, 0, cssW, cssH);
    } else {
      var bgGrad = ctx.createLinearGradient(0, 0, 0, cssH);
      bgGrad.addColorStop(0, '#F5E6D3'); bgGrad.addColorStop(0.58, '#EAD4BA'); bgGrad.addColorStop(1, '#D7B996');
      ctx.fillStyle = bgGrad; ctx.fillRect(0, 0, cssW, cssH);
    }

    var desk = profile.desk || {};
    var isMidnight = Meta ? Meta.isMidnightWatchWindow(state.nowMs) : false;
    var weatherId = desk.weather || 'morning';
    var hitZones = [];

    var isCompactH = cssH < 380;
    var winH = isCompactH ? Math.max(36, Math.round(cssH * 0.14)) : Math.max(58, Math.min(72, Math.round(cssH * 0.14)));
    var winBox = { id: 'window', x: 14, y: 8, w: Math.round(cssW * 0.44), h: winH };
    if (hasRoomBg) {
      // 实景底图已自带窗户：仅叠轻量半透明天色/细雨/星光特效，保留点击热区（凌晨守夜优先星空）
      ctx.save();
      drawRoundedRect(ctx, winBox.x, winBox.y, winBox.w, winBox.h, 12);
      ctx.clip();
      if (isMidnight || weatherId === 'night') {
        ctx.fillStyle = 'rgba(30, 39, 68, 0.26)';
        ctx.fillRect(winBox.x, winBox.y, winBox.w, winBox.h);
        ctx.fillStyle = 'rgba(255, 241, 184, 0.78)';
        ctx.beginPath();
        ctx.arc(winBox.x + 26, winBox.y + 18, 2, 0, Math.PI * 2);
        ctx.arc(winBox.x + 62, winBox.y + 28, 1.5, 0, Math.PI * 2);
        ctx.arc(winBox.x + winBox.w - 28, winBox.y + 20, 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (weatherId === 'rain') {
        ctx.fillStyle = 'rgba(108, 142, 173, 0.22)';
        ctx.fillRect(winBox.x, winBox.y, winBox.w, winBox.h);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
        ctx.lineWidth = 1.2;
        for (var r = 0; r < 6; r += 1) {
          var rx = winBox.x + 16 + r * (winBox.w / 6);
          ctx.beginPath(); ctx.moveTo(rx, winBox.y + 8); ctx.lineTo(rx - 6, winBox.y + winBox.h - 10); ctx.stroke();
        }
      } else if (weatherId === 'sunset') {
        ctx.fillStyle = 'rgba(229, 138, 109, 0.20)';
        ctx.fillRect(winBox.x, winBox.y, winBox.w, winBox.h);
      } else {
        ctx.fillStyle = 'rgba(255, 232, 178, 0.14)';
        ctx.fillRect(winBox.x, winBox.y, winBox.w, winBox.h);
      }
      ctx.restore();
    } else {
      renderWindowSky(ctx, winBox.x, winBox.y, winBox.w, winBox.h, weatherId, isMidnight);
    }
    hitZones.push(winBox);

    var wallBox = { id: 'stickyWall', x: winBox.x + winBox.w + 10, y: 8, w: cssW - (winBox.x + winBox.w + 24), h: winH };
    ctx.save();
    ctx.fillStyle = hasRoomBg ? 'rgba(255, 250, 240, 0.72)' : 'rgba(230, 198, 160, 0.85)';
    ctx.strokeStyle = hasRoomBg ? 'rgba(185, 146, 104, 0.45)' : '#B99268';
    ctx.lineWidth = hasRoomBg ? 1.2 : 2;
    drawRoundedRect(ctx, wallBox.x, wallBox.y, wallBox.w, wallBox.h, 12); ctx.fill(); ctx.stroke();
    ctx.restore();

    var cd = Meta ? Meta.calcCountdownDays(desk.countdown, state.nowMs) : null;
    ctx.fillStyle = '#5E422E';
    ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    if (cd) {
      ctx.fillText('距' + cd.title, wallBox.x + 10, wallBox.y + 8);
      ctx.fillStyle = '#C95B42';
      ctx.font = 'bold 18px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(cd.daysLeft + ' 天', wallBox.x + 10, wallBox.y + 28);
    } else {
      ctx.fillText('每日便利贴墙', wallBox.x + 10, wallBox.y + 8);
      ctx.fillStyle = '#7D5C43';
      ctx.font = '11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      var sampleNote = (state.stickyNotes && state.stickyNotes[0] && state.stickyNotes[0].text) || '今天也要认真专注呀';
      ctx.fillText(sampleNote.slice(0, 10) + '…', wallBox.x + 10, wallBox.y + 28);
      ctx.fillText('轻点查看 7 张便签', wallBox.x + 10, wallBox.y + 44);
    }
    hitZones.push(wallBox);

    var deskH = isCompactH
      ? Math.max(108, Math.round(cssH * 0.36))
      : (hasRoomBg ? Math.max(156, Math.min(206, Math.round(cssH * 0.32))) : Math.max(168, Math.min(220, Math.round(cssH * 0.40))));
    var midTop = winH + (isCompactH ? 12 : 16);
    var maxMidH = Math.max(40, cssH - midTop - deskH - 10);
    var midH = isCompactH ? maxMidH : Math.min(maxMidH, Math.max(124, cssH - midTop - deskH - 14));
    var seats = Array.isArray(state.seats) ? state.seats.slice(0, 5) : [];
    var row1H = Math.floor((midH - 6) * 0.5);
    var row2H = Math.floor((midH - 6) * 0.5);
    var gap = 8;
    var w3 = Math.floor((cssW - 28 - gap * 2) / 3);
    var w2 = Math.floor((cssW - 56 - gap) / 2);

    for (var i = 0; i < 5; i += 1) {
      var sb = i < 3
        ? { id: i < seats.length ? 'seat' : 'emptySeat', seatIndex: i, seatData: seats[i] || null, x: 14 + i * (w3 + gap), y: midTop, w: w3, h: row1H }
        : { id: i < seats.length ? 'seat' : 'emptySeat', seatIndex: i, seatData: seats[i] || null, x: 28 + (i - 3) * (w2 + gap), y: midTop + row1H + 6, w: w2, h: row2H };
      if (sb.seatData) {
        renderDeskAvatar(ctx, sb.seatData, sb, { coStudyActive: !!state.coStudyActive });
      } else {
        ctx.save();
        ctx.fillStyle = 'rgba(255, 249, 240, 0.42)';
        ctx.strokeStyle = 'rgba(185, 146, 104, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        drawRoundedRect(ctx, sb.x, sb.y, sb.w, sb.h, 14);
        ctx.fill(); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#9C7B5E';
        ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('空位 · 邀同桌', sb.x + sb.w * 0.5, sb.y + sb.h * 0.5);
        ctx.restore();
      }
      hitZones.push(sb);
    }

    var deskBox = { x: 10, y: cssH - deskH - 6, w: cssW - 20, h: deskH };
    var deskHits = renderForegroundDesk(ctx, deskBox, {
      profile: state.profile,
      plantStage: state.plantStage,
      petCheering: state.petCheering,
      hasRoomBg: hasRoomBg
    });
    for (var hIdx = 0; hIdx < deskHits.length; hIdx += 1) hitZones.push(deskHits[hIdx]);

    ctx.restore();
    return hitZones;
  }

  // =========================================================
  // 3:4 (900×1200) 双风格出片母版（拍立得复用 drawItemVisual 完整渲染 4 摆件槽 + 桌宠）
  // =========================================================
  function wrapTextLines(ctx, text, maxWidth, maxLines) {
    var chars = String(text || '').split('');
    var lines = [];
    var line = '';
    for (var i = 0; i < chars.length; i += 1) {
      var test = line + chars[i];
      if (ctx.measureText(test).width > maxWidth && line.length > 0) {
        lines.push(line); line = chars[i];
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
      c.width = w; c.height = h;
      return c;
    }
    return null;
  }

  function generateStudyPolaroidDataUrl(snapshot) {
    var snap = snapshot || {};
    var canvas = createOffscreenCanvas(900, 1200);
    if (!canvas || typeof canvas.getContext !== 'function') return '';
    var ctx = canvas.getContext('2d');

    ctx.fillStyle = '#FDF6EC'; ctx.fillRect(0, 0, 900, 1200);
    if (snap.hasGoldFrame) {
      ctx.strokeStyle = '#D4AC0D'; ctx.lineWidth = 6;
      drawRoundedRect(ctx, 18, 18, 864, 1164, 24); ctx.stroke();
      ctx.strokeStyle = '#F3D266'; ctx.lineWidth = 2;
      drawRoundedRect(ctx, 28, 28, 844, 1144, 20); ctx.stroke();
    } else {
      ctx.strokeStyle = '#E8D9C3'; ctx.lineWidth = 4;
      drawRoundedRect(ctx, 18, 18, 864, 1164, 24); ctx.stroke();
    }

    ctx.save();
    drawRoundedRect(ctx, 44, 40, 812, 780, 26); ctx.clip();
    var bg = ctx.createLinearGradient(44, 40, 44, 820);
    bg.addColorStop(0, '#F5E4CC'); bg.addColorStop(1, '#E4C7A3');
    ctx.fillStyle = bg; ctx.fillRect(44, 40, 812, 780);

    renderWindowSky(ctx, 74, 68, 360, 200, snap.weather || 'morning', !!snap.isMidnight);

    if (snap.countdown) {
      ctx.fillStyle = 'rgba(255, 250, 242, 0.94)';
      drawRoundedRect(ctx, 454, 78, 206, 76, 14); ctx.fill();
      ctx.fillStyle = '#6B4C35';
      ctx.font = 'bold 16px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('距' + snap.countdown.title, 470, 104, 176);
      ctx.fillStyle = '#C95B42';
      ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(snap.countdown.daysLeft + ' 天', 470, 136, 176);
    }

    if (snap.hasCodeSticker) {
      ctx.save();
      ctx.fillStyle = '#FFF5D6';
      ctx.strokeStyle = '#E09F3E';
      ctx.lineWidth = 2.5;
      drawRoundedRect(ctx, 454, 172, 186, 40, 12);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#B85D19';
      ctx.font = 'bold 18px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('上岸好运贴纸', 547, 192);
      ctx.restore();
    }

    if (snap.buddy) {
      renderDeskAvatar(ctx, snap.buddy, { x: 110, y: 360, w: 310, h: 260 }, { coStudyActive: true });
      renderDeskAvatar(ctx, { nickname: snap.nickname || '我', avatarId: snap.avatarId || 0, accId: snap.accId || 0, petFlag: snap.petId ? 1 : 0, petId: snap.petId, statusId: 0 }, { x: 480, y: 360, w: 310, h: 260 }, { coStudyActive: true });
    } else {
      renderDeskAvatar(ctx, { nickname: snap.nickname || '认真学习的我', avatarId: snap.avatarId || 0, accId: snap.accId || 0, petFlag: snap.petId ? 1 : 0, petId: snap.petId, statusId: 0 }, { x: 260, y: 320, w: 380, h: 300 }, {});
    }

    // 近景 6 槽大书桌（全部统一走 drawItemVisual：优先真图集，完整绘制 lamp/leftProp/plant/pet/rightProp/drink）
    var theme = Catalog ? Catalog.getThemeById(snap.themeId || 'TH01') : { deskTop: '#DFC3A1', matColor: '#F6EADB' };
    ctx.fillStyle = theme.deskTop; ctx.fillRect(44, 646, 812, 174);
    ctx.fillStyle = theme.matColor; drawRoundedRect(ctx, 74, 664, 752, 138, 16); ctx.fill();

    var sl = snap.slots || {};
    drawItemVisual(ctx, sl.lamp || 'DP01', { x: 90, y: 678, w: 96, h: 96 }, { lampOn: true });
    if (sl.leftProp) drawItemVisual(ctx, sl.leftProp, { x: 194, y: 686, w: 92, h: 88 }, {});
    drawSucculentPlant(ctx, { x: 296, y: 682, w: 92, h: 92 }, 3);
    drawItemVisual(ctx, snap.petId || 'PT01', { x: 398, y: 682, w: 92, h: 92 }, { cheer: true });
    if (sl.rightProp) drawItemVisual(ctx, sl.rightProp, { x: 500, y: 686, w: 92, h: 88 }, {});
    drawItemVisual(ctx, sl.drink || 'DP02', { x: 604, y: 680, w: 92, h: 92 }, {});
    if (Catalog && Catalog.ITEMS) {
      var polaroidAcc = Catalog.ITEMS[8 + (snap.accId || 0)];
      if (polaroidAcc && polaroidAcc.slot === 'desk') {
        drawItemVisual(ctx, polaroidAcc, { x: 710, y: 688, w: 64, h: 64 }, {});
      }
    }

    // 右上角达标手绘勋章（study-badges.png：0=番茄金章 / 1=星光加油 / 2=夜光月牙 / 3=双人共振）
    var badgeIdx = snap.buddy ? 3 : (snap.isMidnight ? 2 : (snap.gotStamp ? 0 : 1));
    var drewBadge = drawAtlasCell(ctx, 'badges', badgeIdx, 680, 68, 128, 128);
    var stampObj = snap.selectedStamp && Catalog ? Catalog.getStampById(snap.selectedStamp) : null;
    if (!drewBadge || stampObj) {
      ctx.save();
      ctx.translate(drewBadge ? 744 : 744, drewBadge ? 228 : 130);
      ctx.rotate(-0.14);
      ctx.strokeStyle = stampObj ? stampObj.color : (snap.isMidnight ? '#4A5B8C' : '#D45745');
      ctx.lineWidth = drewBadge ? 3.5 : 5;
      if (drewBadge) {
        ctx.fillStyle = 'rgba(255, 251, 244, 0.92)';
        drawRoundedRect(ctx, -64, -22, 128, 44, 10);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle;
        ctx.font = 'bold 18px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(stampObj.name, 0, 0);
      } else {
        ctx.beginPath(); ctx.arc(0, 0, 64, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle;
        ctx.font = 'bold 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(stampObj ? stampObj.name : (snap.isMidnight ? '夜光月牙' : (snap.gotStamp ? '番茄达标' : '专心打卡')), 0, -6);
        ctx.font = 'bold 14px -apple-system, sans-serif';
        ctx.fillText(snap.dateStr || 'TODAY', 0, 20);
      }
      ctx.restore();
    }
    ctx.restore();

    ctx.fillStyle = '#4B3626';
    ctx.font = 'bold 30px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    var flagLines = wrapTextLines(ctx, '「' + (snap.flagText || '今天也要认真专注呀') + '」', 610, 2);
    for (var l = 0; l < flagLines.length; l += 1) ctx.fillText(flagLines[l], 52, 842 + l * 38);
    ctx.fillStyle = '#A67A52'; ctx.font = 'bold 28px -apple-system, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('NO.' + (snap.roomNo || 101), 848, 848);

    var pSessionMin = typeof snap.sessionMin === 'number' ? snap.sessionMin : 0;
    var pTodayMin = typeof snap.todayMin === 'number' ? snap.todayMin : pSessionMin;
    var pStreakDays = typeof snap.streakDays === 'number' ? snap.streakDays : 0;

    ctx.fillStyle = '#F5E7D3'; drawRoundedRect(ctx, 52, 932, 796, 86, 18); ctx.fill();
    ctx.fillStyle = '#5B3E2B'; ctx.font = 'bold 26px -apple-system, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('本次专注 ' + pSessionMin + ' 分钟', 80, 960);
    ctx.fillText('今日累计 ' + pTodayMin + ' 分钟', 360, 960);
    ctx.fillStyle = '#C9654B'; ctx.textAlign = 'right';
    ctx.fillText(snap.tierName || '自习萌新', 820, 960);

    ctx.fillStyle = '#FFFDF9'; ctx.strokeStyle = '#DFC3A1'; ctx.lineWidth = 2;
    drawRoundedRect(ctx, 52, 1036, 796, 84, 16); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#6B4C35'; ctx.font = 'bold 24px -apple-system, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(snap.buddy ? ('与 ' + String(snap.buddy.nickname || '同桌').slice(0, 10) + ' 双人共振合拍完成') : ('我的 6 位同桌码：' + (snap.inviteCode || 'K7M3P9')), 80, 1064, 580);
    ctx.fillStyle = '#9A785B'; ctx.font = '20px -apple-system, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('连签 ' + pStreakDays + ' 天', 820, 1066);

    ctx.fillStyle = '#9C7E63'; ctx.font = '22px -apple-system, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText('小红书搜「我的好同桌」和我当同桌', 450, 1142);
    return canvas.toDataURL('image/jpeg', 0.90);
  }

  function generateStudyReceiptDataUrl(snapshot) {
    var snap = snapshot || {};
    var canvas = createOffscreenCanvas(900, 1200);
    if (!canvas || typeof canvas.getContext !== 'function') return '';
    var ctx = canvas.getContext('2d');

    ctx.fillStyle = '#E8E0D5'; ctx.fillRect(0, 0, 900, 1200);
    var left = 75, right = 825, topY = 56, botY = 1165, teeth = 25, toothW = (right - left) / teeth;

    ctx.save();
    ctx.fillStyle = '#FFFDF8';
    ctx.shadowColor = 'rgba(70, 50, 35, 0.14)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
    ctx.beginPath(); ctx.moveTo(left, topY);
    for (var t = 0; t < teeth; t += 1) { ctx.lineTo(left + (t + 0.5) * toothW, topY - 12); ctx.lineTo(left + (t + 1) * toothW, topY); }
    ctx.lineTo(right, botY);
    for (var b = teeth - 1; b >= 0; b -= 1) { ctx.lineTo(left + (b + 0.5) * toothW, botY + 12); ctx.lineTo(left + b * toothW, botY); }
    ctx.closePath(); ctx.fill(); ctx.restore();

    ctx.fillStyle = '#2E2620'; ctx.font = 'bold 40px "Courier New", monospace, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText('CLOUD STUDY ROOM', 450, 82);
    ctx.fillStyle = '#6E5A4B'; ctx.font = '22px -apple-system, sans-serif';
    var badgeSuffix = snap.receiptBadge ? (' · ' + snap.receiptBadge) : '';
    ctx.fillText((snap.buildingName || '我的好同桌') + ' NO.' + (snap.roomNo || 101) + badgeSuffix, 450, 134);
    ctx.fillStyle = '#8F7B6C'; ctx.font = '20px "Courier New", monospace';
    ctx.fillText(snap.dateTimeStr || '2026-11-30  SELF-STUDY RECEIPT', 450, 170);

    var drawDash = function (yPos) {
      ctx.save(); ctx.strokeStyle = '#C9BCB0'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(115, yPos); ctx.lineTo(785, yPos); ctx.stroke(); ctx.restore();
    };
    drawDash(206);

    var rSessionMin = typeof snap.sessionMin === 'number' ? snap.sessionMin : 0;
    var rTodayMin = typeof snap.todayMin === 'number' ? snap.todayMin : rSessionMin;
    var rTomatoes = typeof snap.tomatoes === 'number' ? snap.tomatoes : Math.floor(rSessionMin / 25);
    var rInteractions = typeof snap.interactions === 'number' ? snap.interactions : 0;

    var rows = [
      ['深度专注时长', rSessionMin + ' MIN'],
      ['收获饱满番茄', '× ' + rTomatoes],
      ['伴学白噪音', snap.soundLabel || 'Lo-Fi + 细雨'],
      ['桌面微互动次数', rInteractions + ' 次'],
      ['桌宠暖心陪伴', snap.petName || '值班橘猫'],
      ['战胜拖延症', '× 1  [PAID]']
    ];
    ctx.font = '26px -apple-system, sans-serif';
    for (var r = 0; r < rows.length; r += 1) {
      var ry = 236 + r * 72;
      ctx.fillStyle = '#3C322A'; ctx.textAlign = 'left'; ctx.fillText(rows[r][0], 122, ry);
      ctx.fillStyle = '#5B493B'; ctx.textAlign = 'right'; ctx.fillText(rows[r][1], 778, ry);
    }
    drawDash(682);

    ctx.fillStyle = '#2B211A'; ctx.font = 'bold 38px -apple-system, sans-serif';
    ctx.textAlign = 'left'; ctx.fillText('今日累计', 122, 700);
    ctx.textAlign = 'right'; ctx.fillText(rTodayMin + ' 分钟', 778, 700);

    ctx.fillStyle = '#C9654B'; ctx.font = 'bold 23px -apple-system, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('人设认证：' + (snap.receiptTag || '元气开卷新人'), 122, 752);
    var flagSingle = String(snap.flagText || '今天也要认真专注呀');
    if (flagSingle.length > 20) flagSingle = flagSingle.slice(0, 19) + '…';
    ctx.fillStyle = '#6E5A4B'; ctx.font = '21px -apple-system, sans-serif';
    ctx.fillText('FLAG: ' + flagSingle, 122, 790);
    drawDash(836);

    var barX = 126;
    var pattern = [4, 2, 6, 3, 2, 5, 2, 4, 7, 2, 3, 5, 2, 4, 2, 6, 3, 2, 5, 3, 4, 2, 6, 2, 4, 3];
    ctx.fillStyle = '#2E2620';
    for (var p = 0; p < pattern.length; p += 1) {
      if (p % 2 === 0) ctx.fillRect(barX, 864, pattern[p] * 2.2, 88);
      barX += pattern[p] * 2.8 + 4;
    }
    ctx.font = '18px "Courier New", monospace'; ctx.textAlign = 'left';
    ctx.fillText('CODE ' + (snap.inviteCode || 'K7M3P9') + '  ·  ' + (snap.tierName || '自习萌新'), 126, 970);

    ctx.save(); ctx.translate(690, 926); ctx.rotate(0.16);
    var st = snap.selectedStamp && Catalog ? Catalog.getStampById(snap.selectedStamp) : null;
    ctx.strokeStyle = st ? st.color : '#C95B42'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, 56, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle; ctx.font = 'bold 20px -apple-system, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(st ? st.name : '自律签收', 0, -4);
    ctx.font = '13px "Courier New", monospace';
    var petLine = snap.petName ? ((snap.petAffinityLv >= 10) ? (snap.petName + ' ♥挚友') : snap.petName) : 'STUDY OK';
    ctx.fillText(petLine, 0, 20);
    ctx.restore();

    if (snap.countdown) {
      ctx.fillStyle = '#7D5C43'; ctx.font = '20px -apple-system, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('距' + snap.countdown.title + ' 还有 ' + snap.countdown.daysLeft + ' 天', 450, 1020);
    }

    ctx.fillStyle = '#8C7768'; ctx.font = '22px -apple-system, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('小红书搜「我的好同桌」打印你的学习小票', 450, 1094);
    return canvas.toDataURL('image/jpeg', 0.90);
  }

  var SceneRenderer = {
    preloadAtlases: preloadAtlases,
    drawAtlasCell: drawAtlasCell,
    drawItemVisual: drawItemVisual,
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
