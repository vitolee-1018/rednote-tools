(function (global) {
  'use strict';

  var CC = global.ColorChallenge = global.ColorChallenge || {};
  var DEG2RAD = Math.PI / 180;
  var RAD2DEG = 180 / Math.PI;
  var POW25_7 = 6103515625; // 25^7

  // =========================================================
  // 1. 确定性 PRNG（Mulberry32）与北京时间每日同题 Seed
  // =========================================================
  function createMulberry32(seed) {
    var a = seed >>> 0;
    return function nextFloat() {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function fnv1a32(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function getBeijingDateKey(nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var bj = new Date(ts + 8 * 3600 * 1000);
    var y = bj.getUTCFullYear();
    var m = String(bj.getUTCMonth() + 1).padStart(2, '0');
    var d = String(bj.getUTCDate()).padStart(2, '0');
    return String(y) + m + d;
  }

  function formatDateBadge(dateKey) {
    if (!dateKey || dateKey.length !== 8) return '每日更新';
    return dateKey.slice(4, 6) + '.' + dateKey.slice(6, 8);
  }

  function getDailySeed(dateKey) {
    var key = dateKey || getBeijingDateKey();
    var raw = fnv1a32('CC_DAILY_' + key) & 262143;
    return raw === 0 ? 131071 : raw;
  }

  function randomSeed18() {
    var raw = Math.floor(Math.random() * 262142) + 1;
    return raw & 262143;
  }

  // =========================================================
  // 2. 30-bit 6 位 Crockford Base32 挑战码编解码
  // =========================================================
  var BASE32_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

  function computeChecksum2(seed18, score10) {
    return (seed18 ^ (seed18 >>> 6) ^ (seed18 >>> 12) ^ score10 ^ (score10 >>> 4) ^ 2) & 3;
  }

  function encodePkCode(seed, score) {
    var seed18 = (seed >>> 0) & 262143;
    if (seed18 === 0) seed18 = 1;
    var score10 = Math.max(0, Math.min(1023, Math.round((Number(score) || 0) / 50)));
    var chk2 = computeChecksum2(seed18, score10);
    var packed = ((seed18 << 12) | (score10 << 2) | chk2) >>> 0;
    var chars = [];
    for (var i = 5; i >= 0; i -= 1) {
      chars[i] = BASE32_ALPHABET.charAt(packed & 31);
      packed = packed >>> 5;
    }
    return chars.join('');
  }

  function decodePkCode(rawCode) {
    if (typeof rawCode !== 'string') return null;
    var cleaned = rawCode.trim().toUpperCase().replace(/[\s-]/g, '');
    if (cleaned.length !== 6) return null;
    var normalized = '';
    for (var i = 0; i < 6; i += 1) {
      var ch = cleaned.charAt(i);
      if (ch === 'O') ch = '0';
      else if (ch === 'I' || ch === 'L') ch = '1';
      var idx = BASE32_ALPHABET.indexOf(ch);
      if (idx === -1) return null;
      normalized += ch;
    }
    var packed = 0;
    for (var j = 0; j < 6; j += 1) {
      packed = (packed * 32) + BASE32_ALPHABET.indexOf(normalized.charAt(j));
    }
    var chk2 = packed & 3;
    var score10 = (packed >>> 2) & 1023;
    var seed18 = (packed >>> 12) & 262143;
    if (seed18 === 0) return null;
    if (computeChecksum2(seed18, score10) !== chk2) return null;
    return {
      code: normalized,
      seed: seed18,
      challengerScore: score10 * 50
    };
  }

  // =========================================================
  // 3. sRGB <-> CIE XYZ <-> CIELAB <-> CIEDE2000 颜色空间引擎
  // =========================================================
  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function hexToRgb(hex) {
    var clean = String(hex).replace('#', '');
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16)
    };
  }

  function rgbToHex(r, g, b) {
    var rr = clamp(Math.round(r), 0, 255).toString(16).padStart(2, '0');
    var gg = clamp(Math.round(g), 0, 255).toString(16).padStart(2, '0');
    var bb = clamp(Math.round(b), 0, 255).toString(16).padStart(2, '0');
    return ('#' + rr + gg + bb).toUpperCase();
  }

  function srgbToLinear(c) {
    var n = c / 255;
    return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
  }

  function linearToSrgb(u) {
    var clipped = clamp(u, 0, 1);
    var v = clipped <= 0.0031308 ? 12.92 * clipped : 1.055 * Math.pow(clipped, 1 / 2.4) - 0.055;
    return clamp(Math.round(v * 255), 0, 255);
  }

  function rgbToLab(rgb) {
    var r = srgbToLinear(rgb.r);
    var g = srgbToLinear(rgb.g);
    var b = srgbToLinear(rgb.b);
    var x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
    var y = (0.2126729 * r + 0.7151522 * g + 0.0721750 * b) / 1.00000;
    var z = (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883;

    var eps = 216 / 24389;
    var kappa = 24389 / 27;
    var fx = x > eps ? Math.cbrt(x) : (kappa * x + 16) / 116;
    var fy = y > eps ? Math.cbrt(y) : (kappa * y + 16) / 116;
    var fz = z > eps ? Math.cbrt(z) : (kappa * z + 16) / 116;

    return {
      L: 116 * fy - 16,
      a: 500 * (fx - fy),
      b: 200 * (fy - fz)
    };
  }

  function labToRgb(lab) {
    var fy = (lab.L + 16) / 116;
    var fx = lab.a / 500 + fy;
    var fz = fy - lab.b / 200;

    var eps = 216 / 24389;
    var kappa = 24389 / 27;
    var fx3 = fx * fx * fx;
    var fz3 = fz * fz * fz;

    var xr = fx3 > eps ? fx3 : (116 * fx - 16) / kappa;
    var yr = lab.L > kappa * eps ? Math.pow((lab.L + 16) / 116, 3) : lab.L / kappa;
    var zr = fz3 > eps ? fz3 : (116 * fz - 16) / kappa;

    var x = xr * 0.95047;
    var y = yr * 1.00000;
    var z = zr * 1.08883;

    var rl = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
    var gl = -0.9692660 * x + 1.8760108 * y + 0.0415560 * z;
    var bl = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;

    var inGamut = (rl >= -0.002 && rl <= 1.002 && gl >= -0.002 && gl <= 1.002 && bl >= -0.002 && bl <= 1.002);
    return {
      r: linearToSrgb(rl),
      g: linearToSrgb(gl),
      b: linearToSrgb(bl),
      inGamut: inGamut
    };
  }

  function hexToLab(hex) {
    return rgbToLab(hexToRgb(hex));
  }

  function deltaE2000(lab1, lab2) {
    var C1 = Math.sqrt(lab1.a * lab1.a + lab1.b * lab1.b);
    var C2 = Math.sqrt(lab2.a * lab2.a + lab2.b * lab2.b);
    var Cbar = (C1 + C2) / 2;
    var Cbar7 = Math.pow(Cbar, 7);
    var G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + POW25_7)));

    var a1p = (1 + G) * lab1.a;
    var a2p = (1 + G) * lab2.a;
    var C1p = Math.sqrt(a1p * a1p + lab1.b * lab1.b);
    var C2p = Math.sqrt(a2p * a2p + lab2.b * lab2.b);

    var h1p = (lab1.b === 0 && a1p === 0) ? 0 : ((Math.atan2(lab1.b, a1p) * RAD2DEG) + 360) % 360;
    var h2p = (lab2.b === 0 && a2p === 0) ? 0 : ((Math.atan2(lab2.b, a2p) * RAD2DEG) + 360) % 360;

    var dLp = lab2.L - lab1.L;
    var dCp = C2p - C1p;
    var dhp = 0;
    if (C1p * C2p !== 0) {
      var diff = h2p - h1p;
      if (Math.abs(diff) <= 180) dhp = diff;
      else if (diff > 180) dhp = diff - 360;
      else dhp = diff + 360;
    }
    var dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * DEG2RAD);

    var Lbarp = (lab1.L + lab2.L) / 2;
    var Cbarp = (C1p + C2p) / 2;
    var hbarp = h1p + h2p;
    if (C1p * C2p !== 0) {
      if (Math.abs(h1p - h2p) <= 180) {
        hbarp = (h1p + h2p) / 2;
      } else if (h1p + h2p < 360) {
        hbarp = (h1p + h2p + 360) / 2;
      } else {
        hbarp = (h1p + h2p - 360) / 2;
      }
    }

    var T = 1
      - 0.17 * Math.cos((hbarp - 30) * DEG2RAD)
      + 0.24 * Math.cos((2 * hbarp) * DEG2RAD)
      + 0.32 * Math.cos((3 * hbarp + 6) * DEG2RAD)
      - 0.20 * Math.cos((4 * hbarp - 63) * DEG2RAD);

    var dTheta = 30 * Math.exp(-Math.pow((hbarp - 275) / 25, 2));
    var Cbarp7 = Math.pow(Cbarp, 7);
    var RC = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + POW25_7));
    var lm50sq = Math.pow(Lbarp - 50, 2);
    var SL = 1 + (0.015 * lm50sq) / Math.sqrt(20 + lm50sq);
    var SC = 1 + 0.045 * Cbarp;
    var SH = 1 + 0.015 * Cbarp * T;
    var RT = -Math.sin(2 * dTheta * DEG2RAD) * RC;

    var termL = dLp / SL;
    var termC = dCp / SC;
    var termH = dHp / SH;
    return Math.sqrt(termL * termL + termC * termC + termH * termH + RT * termC * termH);
  }

  // 真实口红色域硬守卫：严格锁死在红/橘棕/豆沙/奶茶/裸粉/浆果区间，杜绝一切蓝/绿/青/诡异紫
  function isRealisticLipstickLab(lab, rgb) {
    if (!rgb || !rgb.inGamut) return false;
    // 红通道必须明显高于绿、蓝通道，视觉上 100% 是真实口红色系
    if (rgb.r < rgb.g + 16 || rgb.r < rgb.b + 12) return false;
    return lab.L >= 24 && lab.L <= 78 && lab.a >= 14 && lab.a <= 72 && lab.b >= -8 && lab.b <= 48;
  }

  // 预计算 28 色库 Lab 坐标与 28x28 色差矩阵（启动耗时 < 2ms）
  var shades = CC.Data ? CC.Data.LIPSTICK_SHADES : [];
  var SHADE_LABS = [];
  var SHADE_DE_MATRIX = [];
  for (var si = 0; si < shades.length; si += 1) {
    SHADE_LABS.push(hexToLab(shades[si].hex));
  }
  for (var ri = 0; ri < shades.length; ri += 1) {
    var row = [];
    for (var ci = 0; ci < shades.length; ci += 1) {
      row.push(ri === ci ? 0 : deltaE2000(SHADE_LABS[ri], SHADE_LABS[ci]));
    }
    SHADE_DE_MATRIX.push(row);
  }

  // 在真实口红 Lab 色域内沿指定方向二分搜索 8-bit 量化后精确命中目标 ΔE 的口红色
  function synthesizeLipstickColorAtDeltaE(baseLab, baseHex, dir, targetDe) {
    var attempts = [
      dir,
      { dL: -dir.dL, da: -dir.da, db: -dir.db },
      { dL: 0.9, da: 0.3, db: 0.3 },
      { dL: -0.9, da: -0.3, db: -0.3 }
    ];
    var best = null;

    for (var k = 0; k < attempts.length; k += 1) {
      var u = attempts[k];
      var lo = 0.5;
      var hi = targetDe * 2.5;
      for (var iter = 0; iter < 8; iter += 1) {
        var mid = (lo + hi) / 2;
        var candLab = {
          L: clamp(baseLab.L + u.dL * mid, 24, 78),
          a: clamp(baseLab.a + u.da * mid, 14, 72),
          b: clamp(baseLab.b + u.db * mid, -8, 48)
        };
        var rgb = labToRgb(candLab);
        var realLab = rgbToLab(rgb);
        var hex = rgbToHex(rgb.r, rgb.g, rgb.b);
        var realDe = deltaE2000(baseLab, realLab);
        var err = Math.abs(realDe - targetDe);
        if (hex !== baseHex && isRealisticLipstickLab(realLab, rgb) && (!best || err < best.err)) {
          best = { hex: hex, realDe: realDe, err: err };
        }
        if (realDe < targetDe) lo = mid;
        else hi = mid;
      }
      if (best && best.err <= 0.45) return best;
    }
    return best;
  }

  function shuffleInPlace(arr, rng) {
    for (var i = arr.length - 1; i > 0; i -= 1) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  // =========================================================
  // 4. 纯口红双题型确定性生成器（支持全色系 & 6 大色系专场）
  // =========================================================
  function createQuestionScheduler(seed, familyKey) {
    var rng = createMulberry32(seed);
    var bag = [];
    var recentTypes = [];
    var lastShadeIdxA = -1;
    var lastShadeIdxB = -1;

    // 预筛当前专场对应的真实色号索引池
    var poolIndices = [];
    for (var pi = 0; pi < shades.length; pi += 1) {
      if (!familyKey || familyKey === 'all' || shades[pi].family === familyKey) {
        poolIndices.push(pi);
      }
    }
    if (poolIndices.length === 0) {
      for (var pj = 0; pj < shades.length; pj += 1) poolIndices.push(pj);
    }

    function pickPoolIndex(prevIdx) {
      if (poolIndices.length === 1) return poolIndices[0];
      var pos = Math.floor(rng() * poolIndices.length);
      var picked = poolIndices[pos];
      if (picked === prevIdx) {
        picked = poolIndices[(pos + 1 + Math.floor(rng() * (poolIndices.length - 1))) % poolIndices.length];
      }
      return picked;
    }

    function nextType(qNum) {
      // 前 5 题节奏编排：A -> B -> A -> B -> A
      if (qNum === 1) return 'A';
      if (qNum === 2) return 'B';
      if (qNum === 3) return 'A';
      if (qNum === 4) return 'B';
      if (qNum === 5) return 'A';

      if (bag.length === 0) {
        bag = shuffleInPlace(['A', 'A', 'B', 'B'], rng);
      }
      if (recentTypes.length >= 2 && recentTypes[0] === recentTypes[1] && bag[0] === recentTypes[0]) {
        for (var i = 1; i < bag.length; i += 1) {
          if (bag[i] !== recentTypes[0]) {
            var swap = bag[0];
            bag[0] = bag[i];
            bag[i] = swap;
            break;
          }
        }
      }
      var picked = bag.shift();
      recentTypes.unshift(picked);
      if (recentTypes.length > 2) recentTypes.pop();
      return picked;
    }

    // 题型 A：口红试色鉴色 4 选 1
    function buildLipstickQuestion(qNum) {
      var idx = pickPoolIndex(lastShadeIdxA);
      lastShadeIdxA = idx;

      var target = shades[idx];
      var targetLab = SHADE_LABS[idx];

      var isSingleFamily = !!(familyKey && familyKey !== 'all');
      var minDe = isSingleFamily ? 6.0 : 18.0;
      var maxDe = isSingleFamily ? 24.0 : 38.0;
      if (qNum >= 21) { minDe = 3.8; maxDe = 6.5; }
      else if (qNum >= 13) { minDe = 5.5; maxDe = 10.5; }
      else if (qNum >= 6) { minDe = isSingleFamily ? 5.0 : 9.0; maxDe = isSingleFamily ? 14.0 : 18.0; }

      var candidates = [];
      var searchSet = isSingleFamily ? poolIndices : null;
      if (searchSet) {
        for (var s = 0; s < searchSet.length; s += 1) {
          var sId = searchSet[s];
          if (sId === idx) continue;
          var sDe = SHADE_DE_MATRIX[idx][sId];
          if (sDe >= 3.5 && sDe <= maxDe) {
            candidates.push({ shade: shades[sId], de: sDe, idx: sId });
          }
        }
      } else {
        for (var i = 0; i < shades.length; i += 1) {
          if (i === idx) continue;
          var de = SHADE_DE_MATRIX[idx][i];
          if (de >= minDe && de <= maxDe) {
            candidates.push({ shade: shades[i], de: de, idx: i });
          }
        }
      }
      shuffleInPlace(candidates, rng);

      var chosen = [];
      var chosenHexes = [target.hex.toUpperCase()];
      var chosenLabs = [targetLab];

      function isDistinctEnough(candLab, candHex) {
        if (chosenHexes.indexOf(candHex.toUpperCase()) !== -1) return false;
        for (var c = 0; c < chosenLabs.length; c += 1) {
          if (deltaE2000(candLab, chosenLabs[c]) < 3.4) return false;
        }
        return true;
      }

      for (var j = 0; j < candidates.length && chosen.length < 3; j += 1) {
        var cIdx = candidates[j].idx;
        if (isDistinctEnough(SHADE_LABS[cIdx], candidates[j].shade.hex)) {
          chosen.push({
            id: candidates[j].shade.id,
            code: candidates[j].shade.code,
            name: candidates[j].shade.name,
            hex: candidates[j].shade.hex,
            de: candidates[j].de,
            isCorrect: false
          });
          chosenHexes.push(candidates[j].shade.hex.toUpperCase());
          chosenLabs.push(SHADE_LABS[cIdx]);
        }
      }

      // 姐妹色补位（严格锁在真实口红色域内）
      var sisterLabels = ['暖橘调', '玫粉调', '深棕调', '浅奶调', '复古调'];
      var sisterDirs = [
        { dL: 0.25, da: 0.40, db: 0.88 },
        { dL: 0.20, da: 0.72, db: -0.66 },
        { dL: -0.82, da: -0.30, db: 0.48 },
        { dL: 0.84, da: -0.32, db: 0.43 },
        { dL: -0.68, da: 0.55, db: -0.48 }
      ];
      var sisterAttempt = 0;
      while (chosen.length < 3 && sisterAttempt < sisterDirs.length) {
        var desiredDe = minDe + rng() * (maxDe - minDe);
        var synth = synthesizeLipstickColorAtDeltaE(targetLab, target.hex, sisterDirs[sisterAttempt], desiredDe);
        if (synth) {
          var sLab = hexToLab(synth.hex);
          if (isDistinctEnough(sLab, synth.hex)) {
            chosen.push({
              id: target.id + '_s' + sisterAttempt,
              code: target.code + '-' + (sisterAttempt + 1),
              name: target.name + '·' + sisterLabels[sisterAttempt],
              hex: synth.hex,
              de: synth.realDe,
              isCorrect: false
            });
            chosenHexes.push(synth.hex.toUpperCase());
            chosenLabs.push(sLab);
          }
        }
        sisterAttempt += 1;
      }

      // 兜底：从真实 28 色库按最接近 ΔE 补齐
      if (chosen.length < 3) {
        var fallback = [];
        for (var fi = 0; fi < shades.length; fi += 1) {
          if (fi === idx) continue;
          fallback.push({
            idx: fi,
            shade: shades[fi],
            de: SHADE_DE_MATRIX[idx][fi],
            dist: Math.abs(SHADE_DE_MATRIX[idx][fi] - (minDe + maxDe) / 2)
          });
        }
        fallback.sort(function (a, b) { return a.dist - b.dist; });
        for (var fk = 0; fk < fallback.length && chosen.length < 3; fk += 1) {
          if (chosenHexes.indexOf(fallback[fk].shade.hex.toUpperCase()) === -1) {
            chosen.push({
              id: fallback[fk].shade.id,
              code: fallback[fk].shade.code,
              name: fallback[fk].shade.name,
              hex: fallback[fk].shade.hex,
              de: fallback[fk].de,
              isCorrect: false
            });
            chosenHexes.push(fallback[fk].shade.hex.toUpperCase());
          }
        }
      }

      var options = chosen.concat([{
        id: target.id,
        code: target.code,
        name: target.name,
        hex: target.hex,
        de: 0,
        isCorrect: true
      }]);
      shuffleInPlace(options, rng);

      return {
        type: 'A',
        qNum: qNum,
        seedVal: Math.floor(rng() * 1000000),
        target: target,
        hideNames: qNum >= 16,
        options: options,
        difficultyDe: minDe
      };
    }

    // 题型 B：纯口红色系微色差矩阵（2x2 -> 6x6，ΔE 28.0 -> 3.5，100% 源自真实口红色号！）
    function buildMatrixQuestion(qNum) {
      var gridSize = 2;
      var targetDe = 24.0;
      var lWeight = 0.8;

      if (qNum <= 3) {
        gridSize = 2;
        targetDe = 22.0 + rng() * 4.0;
        lWeight = 0.8;
      } else if (qNum <= 7) {
        gridSize = 3;
        targetDe = 15.0 + rng() * 5.5;
        lWeight = 0.6;
      } else if (qNum <= 13) {
        gridSize = 4;
        targetDe = 9.5 + rng() * 5.0;
        lWeight = 0.35;
      } else if (qNum <= 21) {
        gridSize = 5;
        targetDe = 6.0 + rng() * 3.2;
        lWeight = 0.22;
      } else if (qNum <= 30) {
        gridSize = 6;
        targetDe = 4.2 + rng() * 1.5;
        lWeight = 0.14;
      } else {
        gridSize = 6;
        targetDe = Math.max(3.5, 4.2 - 0.06 * (qNum - 30));
        lWeight = 0.12;
      }

      // 直接从当前色系池的真实口红色号中抽取基准色（绝不随机抽蓝/绿/青）
      var sIdx = pickPoolIndex(lastShadeIdxB);
      lastShadeIdxB = sIdx;

      var baseShade = shades[sIdx];
      var baseHex = baseShade.hex;
      var baseLab = SHADE_LABS[sIdx];

      // 在真实口红 Lab 色域内沿偏明度/冷暖/红橘方向生成异色口红块
      var angle = rng() * Math.PI * 2;
      var lSign = rng() < 0.5 ? 1 : -1;
      var chromaW = Math.sqrt(Math.max(0.01, 1 - lWeight * lWeight));
      var dir = {
        dL: lSign * lWeight,
        da: chromaW * Math.cos(angle),
        db: chromaW * Math.sin(angle)
      };

      var oddResult = synthesizeLipstickColorAtDeltaE(baseLab, baseHex, dir, targetDe);
      if (!oddResult || oddResult.hex === baseHex) {
        var bestIdx = (sIdx + 1) % shades.length;
        var bestDiff = 999;
        for (var k = 0; k < shades.length; k += 1) {
          if (k === sIdx) continue;
          var d = Math.abs(SHADE_DE_MATRIX[sIdx][k] - targetDe);
          if (d < bestDiff) {
            bestDiff = d;
            bestIdx = k;
          }
        }
        oddResult = {
          hex: shades[bestIdx].hex,
          realDe: SHADE_DE_MATRIX[sIdx][bestIdx]
        };
      }

      var total = gridSize * gridSize;
      var oddIndex = Math.floor(rng() * total);

      return {
        type: 'B',
        qNum: qNum,
        gridSize: gridSize,
        shadeId: baseShade.id,
        shadeName: baseShade.name,
        shadeCode: baseShade.code,
        baseHex: baseHex,
        oddHex: oddResult.hex,
        oddIndex: oddIndex,
        realDe: Math.round(oddResult.realDe * 10) / 10
      };
    }

    return {
      nextQuestion: function (qNum) {
        var t = nextType(qNum);
        if (t === 'A') return buildLipstickQuestion(qNum);
        return buildMatrixQuestion(qNum);
      }
    };
  }

  // =========================================================
  // 5. 时间预算、计分公式与本地估算百分位
  // =========================================================
  var TIME_INIT = 30.0;
  var TIME_MAX = 35.0;
  var GAIN_BUDGET_MAX = 28.0;

  function getTimeRules(qNum) {
    if (qNum <= 5) return { ok: 1.2, err: 2.0 };
    if (qNum <= 10) return { ok: 1.0, err: 3.0 };
    if (qNum <= 18) return { ok: 0.7, err: 3.0 };
    if (qNum <= 28) return { ok: 0.4, err: 3.5 };
    return { ok: 0.25, err: 3.5 };
  }

  function applyCorrectTime(timeLeft, gainBudgetUsed, qNum, newCombo) {
    var rules = getTimeRules(qNum);
    var milestoneBonus = (newCombo > 0 && newCombo % 10 === 0) ? 1.5 : 0;
    var rawGain = rules.ok + milestoneBonus;
    var budgetLeft = Math.max(0, GAIN_BUDGET_MAX - gainBudgetUsed);
    var capLeft = Math.max(0, TIME_MAX - timeLeft);
    var actualGain = Math.max(0, Math.min(rawGain, budgetLeft, capLeft));
    return {
      timeLeft: timeLeft + actualGain,
      gainBudgetUsed: gainBudgetUsed + actualGain,
      actualGain: actualGain,
      milestoneBonus: milestoneBonus
    };
  }

  function applyWrongTime(timeLeft, qNum) {
    var rules = getTimeRules(qNum);
    return {
      timeLeft: Math.max(0, timeLeft - rules.err),
      penalty: rules.err
    };
  }

  function computeQuestionScore(type, qNum, reactionSec, newCombo) {
    var base = type === 'A' ? 120 : 100;
    var diffMult = 1 + 0.08 * Math.min(qNum - 1, 30);
    var speedMult = reactionSec <= 1.0 ? 1.35 : (reactionSec <= 2.0 ? 1.15 : 1.0);
    var comboMult = 1 + Math.min(1.5, 0.1 * Math.floor(newCombo / 2));
    return Math.round(base * diffMult * speedMult * comboMult);
  }

  function estimatePercentile(score) {
    var s = Math.max(0, Number(score) || 0);
    var val = 100 / (1 + Math.exp(-1.85 * (Math.log(s + 1) - Math.log(3000))));
    return Math.round(clamp(val, 1.0, 99.9) * 10) / 10;
  }

  CC.Math = {
    TIME_INIT: TIME_INIT,
    TIME_MAX: TIME_MAX,
    GAIN_BUDGET_MAX: GAIN_BUDGET_MAX,
    createMulberry32: createMulberry32,
    getBeijingDateKey: getBeijingDateKey,
    formatDateBadge: formatDateBadge,
    getDailySeed: getDailySeed,
    randomSeed18: randomSeed18,
    encodePkCode: encodePkCode,
    decodePkCode: decodePkCode,
    hexToRgb: hexToRgb,
    rgbToHex: rgbToHex,
    hexToLab: hexToLab,
    deltaE2000: deltaE2000,
    createQuestionScheduler: createQuestionScheduler,
    applyCorrectTime: applyCorrectTime,
    applyWrongTime: applyWrongTime,
    computeQuestionScore: computeQuestionScore,
    estimatePercentile: estimatePercentile
  };
}(window));