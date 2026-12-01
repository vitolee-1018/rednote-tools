(function (global) {
  'use strict';

  var Catalog = global.StudyCatalog || (typeof require === 'function' ? require('./catalog.js') : null);

  var BUILDING_OVERFLOW_THRESHOLD = 36;
  var INVITE_B32_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  var INVITE_WEATHERS = ['morning', 'rain', 'sunset', 'night'];
  var INVITE_PET_IDS = [null, 'PT01', 'PT02', 'PT03', 'PT04'];

  var HOURLY_WEIGHTS = [
    42, 30, 22, 18, 16, 20, 48, 84,
    112, 128, 122, 108, 78, 96, 134, 146,
    138, 118, 104, 152, 188, 210, 174, 110
  ];

  function clampInt(val, min, max) {
    var n = Math.floor(Number(val) || 0);
    return Math.max(min, Math.min(max, n));
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function fnv1a32(str) {
    var s = String(str || '');
    var h = 2166136261;
    for (var i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function createMulberry32(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function getBeijingParts(nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var bj = new Date(ts + 8 * 3600000);
    var y = bj.getUTCFullYear();
    var m = pad2(bj.getUTCMonth() + 1);
    var d = pad2(bj.getUTCDate());
    var hour = bj.getUTCHours();
    var minute = bj.getUTCMinutes();
    var minuteOfDay = hour * 60 + minute;

    var prev = new Date(ts - 86400000 + 8 * 3600000);
    var yesterdayDateKey = '' + prev.getUTCFullYear() + pad2(prev.getUTCMonth() + 1) + pad2(prev.getUTCDate());

    return {
      year: y,
      month: bj.getUTCMonth() + 1,
      day: bj.getUTCDate(),
      hour: hour,
      minute: minute,
      dateKey: '' + y + m + d,
      isoDate: y + '-' + m + '-' + d,
      yesterdayDateKey: yesterdayDateKey,
      minuteOfDay: minuteOfDay,
      tick6: Math.floor(minuteOfDay / 6)
    };
  }

  // =========================================================
  // 1. 20-bit 排行榜位图编解码（[4096, 986111]，禁用 statusId=3）
  // =========================================================
  function encodeRoomHeartbeat(params, nowMs) {
    var p = params || {};
    var tick6 = getBeijingParts(nowMs).tick6;
    var statusId = clampInt(p.statusId, 0, 2);
    var subRoom = clampInt(p.subRoom, 0, 7);
    var avatarId = clampInt(p.avatarId, 0, 7);
    var accId = clampInt(p.accId, 0, 7);
    var petFlag = p.petFlag ? 1 : 0;

    var payload12 = (statusId << 10) | (subRoom << 7) | (avatarId << 4) | (accId << 1) | petFlag;
    return (tick6 + 1) * 4096 + payload12;
  }

  function decodeRoomHeartbeat(score) {
    var s = Math.floor(Number(score) || 0);
    if (s < 4096 || s > 986111) return null;
    var tick6 = Math.floor(s / 4096) - 1;
    if (tick6 < 0 || tick6 > 239) return null;
    var p = s & 4095;
    var statusId = (p >> 10) & 3;
    if (statusId > 2) return null;
    return {
      tick6: tick6,
      statusId: statusId,
      subRoom: (p >> 7) & 7,
      avatarId: (p >> 4) & 7,
      accId: (p >> 1) & 7,
      petFlag: p & 1
    };
  }

  // =========================================================
  // 2. 房号解析、真人过滤与双层溢流路由
  // =========================================================
  function parseRoomNo(rawRoomNo) {
    var s = String(rawRoomNo || '').trim().toUpperCase();
    if (!/^\d{3}$/.test(s)) return null;
    var n = Number(s);
    if (n >= 501 && n <= 599) {
      return { mode: 'overflow_ai', roomNo: n, board: 0, subRoom: n - 501 };
    }
    var buildingIdx = Math.floor(n / 100);
    var roomSlot = (n % 100) - 1;
    if (buildingIdx < 1 || buildingIdx > 4 || roomSlot < 0 || roomSlot > 7) return null;
    return { mode: 'public_board', roomNo: n, board: buildingIdx, subRoom: roomSlot };
  }

  function resolveRoomOrInviteInput(rawInput) {
    var room = parseRoomNo(rawInput);
    if (room) return { type: 'room', room: room };
    var buddy = decodeBuddyInviteCode(rawInput);
    if (buddy) return { type: 'invite', buddy: buddy };
    return null;
  }

  function getStudyTagForSeat(board, dateKey, nickname) {
    var safeBoard = (board >= 1 && board <= 4) ? board : ((fnv1a32(String(dateKey) + ':' + String(nickname)) % 4) + 1);
    var b = Catalog ? Catalog.getBuildingByBoard(safeBoard) : { studyTags: ['专注学习'] };
    var tags = (b && b.studyTags && b.studyTags.length) ? b.studyTags : ['专注学习'];
    return tags[fnv1a32(String(dateKey) + '_' + String(nickname)) % tags.length];
  }

  function extractActiveRealUsers(rankList, board, subRoom, nowMs, selfScore) {
    var bj = getBeijingParts(nowMs);
    var curTick = bj.tick6;
    var active = [];
    var skippedSelf = false;
    var list = Array.isArray(rankList) ? rankList : [];
    for (var i = 0; i < list.length; i += 1) {
      var row = list[i];
      if (!row) continue;
      var rawScore = Number(row.score) || 0;
      if (!skippedSelf && selfScore > 0 && rawScore === selfScore) {
        skippedSelf = true;
        continue;
      }
      var d = decodeRoomHeartbeat(rawScore);
      if (!d) continue;
      if (curTick - d.tick6 > 3 || d.tick6 > curTick + 1) continue;
      if (d.subRoom !== subRoom) continue;
      var nick = String(row.nickname || '匿名同桌').slice(0, 12);
      active.push({
        uid: 'real_' + i + '_' + (row.nickname || 'anon'),
        nickname: nick,
        isReal: true,
        studyTag: getStudyTagForSeat(board, bj.dateKey, row.nickname || 'anon'),
        avatarId: d.avatarId,
        accId: d.accId,
        statusId: d.statusId,
        petFlag: d.petFlag,
        petId: d.petFlag ? 'PT01' : null,
        lastTick6: d.tick6
      });
    }
    return active;
  }

  function calcOverflowRoomNo(dateKey, targetBuilding, requestedSubRoom) {
    var seed = 'overflow_' + dateKey + '_' + (targetBuilding || 1) + '_' + (requestedSubRoom != null ? requestedSubRoom : 'auto');
    return 501 + (fnv1a32(seed) % 99);
  }

  function routeRoomAllocation(fetchRes, targetBuilding, nowMs, requestedSubRoom, selfScore) {
    var bIdx = clampInt(targetBuilding || 1, 1, 4);
    var bj = getBeijingParts(nowMs);
    var deterministicAiNo = calcOverflowRoomNo(bj.dateKey, bIdx, requestedSubRoom);

    if (!fetchRes || !fetchRes.ok) {
      return { mode: 'overflow_ai', roomNo: deterministicAiNo, board: 0, subRoom: deterministicAiNo - 501, requestedFull: false };
    }
    var counts = [0, 0, 0, 0, 0, 0, 0, 0];
    var totalActive = 0;
    var curTick = bj.tick6;
    var skippedSelf = false;
    var list = Array.isArray(fetchRes.list) ? fetchRes.list : [];
    for (var idx = 0; idx < list.length; idx += 1) {
      var rawScore = Number(list[idx] && list[idx].score) || 0;
      if (!skippedSelf && selfScore > 0 && rawScore === selfScore) {
        skippedSelf = true;
        continue;
      }
      var d = decodeRoomHeartbeat(rawScore);
      if (d && curTick - d.tick6 <= 3 && d.tick6 <= curTick + 1) {
        counts[d.subRoom] += 1;
        totalActive += 1;
      }
    }
    if (totalActive >= BUILDING_OVERFLOW_THRESHOLD) {
      return { mode: 'overflow_ai', roomNo: deterministicAiNo, board: 0, subRoom: deterministicAiNo - 501, requestedFull: false };
    }
    var requestedFull = false;
    if (typeof requestedSubRoom === 'number' && requestedSubRoom >= 0 && requestedSubRoom < 8) {
      if (counts[requestedSubRoom] < 5) {
        return {
          mode: 'public_board',
          roomNo: bIdx * 100 + (requestedSubRoom + 1),
          board: bIdx,
          subRoom: requestedSubRoom,
          requestedFull: false
        };
      }
      requestedFull = true;
    }
    var picked = -1;
    for (var i = 0; i < 8; i += 1) {
      if (counts[i] >= 1 && counts[i] <= 4) { picked = i; break; }
    }
    if (picked < 0) {
      for (var j = 0; j < 8; j += 1) {
        if (counts[j] === 0) { picked = j; break; }
      }
    }
    if (picked < 0) {
      picked = 0;
      for (var k = 1; k < 8; k += 1) {
        if (counts[k] < counts[picked]) picked = k;
      }
    }
    return {
      mode: 'public_board',
      roomNo: bIdx * 100 + (picked + 1),
      board: bIdx,
      subRoom: picked,
      requestedFull: requestedFull
    };
  }

  // =========================================================
  // 3. 200 昵称无差别人机调度与 6 席混排（含 usedToday 跨轮换去重）
  // =========================================================
  function getTargetRoomOccupancy(minuteOfDay, seed) {
    var h = (Number(minuteOfDay) || 0) / 60;
    var rng = createMulberry32(seed || 1);
    if ((h >= 9 && h < 11.5) || (h >= 14 && h < 17.5) || (h >= 19.5 && h < 23.5)) {
      return rng() < 0.7 ? 6 : 5;
    }
    if (h >= 2 && h < 7.5) {
      return 2 + Math.floor(rng() * 3);
    }
    return 4 + Math.floor(rng() * 2);
  }

  function stepBotLifecycle(botPoolState, roomNo, dateKey, nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var sameRoomDay = !!(botPoolState && botPoolState.roomNo === roomNo && botPoolState.dateKey === dateKey);
    var prev = sameRoomDay
      ? botPoolState
      : { roomNo: roomNo, dateKey: dateKey, seq: 0, bots: [], usedToday: {} };

    var alive = [];
    for (var i = 0; i < prev.bots.length; i += 1) {
      var b = prev.bots[i];
      if (!b || ts >= b.leaveAt) continue;
      var elapsedMin = Math.floor((ts - b.joinedAt) / 60000);
      var statusId = b.baseStatusId || 0;
      var cyclePos = elapsedMin % 27;
      if (cyclePos >= 24) statusId = 2;
      else if (elapsedMin >= 15 && b.sprintLikely) statusId = 1;
      alive.push({
        uid: b.uid,
        nickname: b.nickname,
        isReal: false,
        avatarId: b.avatarId,
        accId: b.accId,
        statusId: statusId,
        petFlag: b.petFlag,
        petId: b.petId,
        studyTag: b.studyTag,
        joinedAt: b.joinedAt,
        leaveAt: b.leaveAt,
        baseStatusId: b.baseStatusId,
        sprintLikely: b.sprintLikely
      });
    }
    return {
      roomNo: roomNo,
      dateKey: dateKey,
      seq: prev.seq || 0,
      bots: alive,
      usedToday: prev.usedToday || {}
    };
  }

  function pickOrSpawnBot(botPoolState, activeSeatNames, usedToday, roomNo, dateKey, nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    // 优先复用当前活跃池中不在席且未与 activeSeatNames 冲突的人机
    for (var i = 0; i < botPoolState.bots.length; i += 1) {
      var existing = botPoolState.bots[i];
      if (!activeSeatNames[existing.nickname]) {
        return existing;
      }
    }
    var nicknames = (Catalog && Catalog.BOT_NICKNAMES) ? Catalog.BOT_NICKNAMES : ['阿圆要上岸'];
    botPoolState.seq += 1;
    var seed = fnv1a32(dateKey + '_bot_' + roomNo + '_' + botPoolState.seq);
    var rng = createMulberry32(seed);
    var startIdx = Math.floor(rng() * nicknames.length);
    var pickedName = nicknames[startIdx];
    for (var attempt = 0; attempt < nicknames.length; attempt += 1) {
      var cand = nicknames[(startIdx + attempt) % nicknames.length];
      if (!activeSeatNames[cand] && !usedToday[cand]) {
        pickedName = cand;
        break;
      }
    }
    var parsed = parseRoomNo(roomNo);
    var board = parsed && parsed.board ? parsed.board : ((roomNo % 4) + 1);
    var stayMin = 20 + Math.floor(rng() * 36);
    var hasPet = rng() < 0.35;
    var petIdx = 1 + Math.floor(rng() * 4);
    var newBot = {
      uid: 'mate_' + roomNo + '_' + botPoolState.seq,
      nickname: pickedName,
      isReal: false,
      avatarId: Math.floor(rng() * 8),
      accId: Math.floor(rng() * 8),
      statusId: rng() < 0.2 ? 1 : 0,
      baseStatusId: rng() < 0.2 ? 1 : 0,
      sprintLikely: rng() < 0.45,
      petFlag: hasPet ? 1 : 0,
      petId: hasPet ? INVITE_PET_IDS[petIdx] : null,
      studyTag: getStudyTagForSeat(board, dateKey, pickedName),
      joinedAt: ts - Math.floor(rng() * 12) * 60000,
      leaveAt: ts + stayMin * 60000
    };
    botPoolState.bots.push(newBot);
    return newBot;
  }

  function composeRoomSeats(roomNo, realUsers, botPoolState, invitedBuddy, nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var bj = getBeijingParts(ts);
    var targetTotal = getTargetRoomOccupancy(bj.minuteOfDay, fnv1a32(bj.dateKey + '_' + roomNo));
    var neededCompanions = Math.max(1, Math.min(5, targetTotal - 1));

    var nextPool = stepBotLifecycle(botPoolState, roomNo, bj.dateKey, ts);
    if (nextPool.dateKey !== bj.dateKey) {
      nextPool.dateKey = bj.dateKey;
      nextPool.usedToday = {};
    }

    var companions = [];
    var activeSeatNames = {};

    if (invitedBuddy) {
      var buddyCopy = {
        uid: invitedBuddy.uid || 'buddy_0',
        nickname: String(invitedBuddy.nickname || '专属同桌').slice(0, 14),
        isReal: true,
        isInvitedBuddy: true,
        avatarId: clampInt(invitedBuddy.avatarId, 0, 7),
        accId: clampInt(invitedBuddy.accId, 0, 7),
        statusId: clampInt(invitedBuddy.statusId, 0, 2),
        petFlag: invitedBuddy.petId ? 1 : 0,
        petId: invitedBuddy.petId || null,
        studyTag: invitedBuddy.flag ? String(invitedBuddy.flag).slice(0, 10) : getStudyTagForSeat(1, bj.dateKey, invitedBuddy.nickname || 'buddy'),
        flag: invitedBuddy.flag || '',
        msg: invitedBuddy.msg || '',
        slots: invitedBuddy.slots || null,
        weather: invitedBuddy.weather || null
      };
      companions.push(buddyCopy);
      activeSeatNames[buddyCopy.nickname] = true;
    }

    var reals = Array.isArray(realUsers) ? realUsers : [];
    for (var i = 0; i < reals.length && companions.length < 5; i += 1) {
      var u = reals[i];
      if (!u) continue;
      // 仅跳过与 0 号位专属同桌重名者，绝不误删同房同名真人（如两位 momo）
      if (invitedBuddy && u.nickname === invitedBuddy.nickname) continue;
      companions.push(u);
      activeSeatNames[u.nickname] = true;
    }

    while (companions.length < neededCompanions) {
      var bot = pickOrSpawnBot(nextPool, activeSeatNames, nextPool.usedToday, roomNo, bj.dateKey, ts);
      companions.push(bot);
      activeSeatNames[bot.nickname] = true;
      nextPool.usedToday[bot.nickname] = true;
    }

    return {
      seats: companions,
      occupiedCount: companions.length + 1,
      realCountInRoom: Math.min(6, reals.length + 1),
      botPoolState: nextPool
    };
  }

  // =========================================================
  // 4. 首页今日学习人数统计
  // =========================================================
  function calcTodayStudyStats(nowMs, realListCount) {
    var bj = getBeijingParts(nowMs);
    var baseCurve = 0;
    var curHour = Math.floor(bj.minuteOfDay / 60);
    for (var h = 0; h < curHour; h += 1) {
      baseCurve += HOURLY_WEIGHTS[h];
    }
    var curHourFrac = (bj.minuteOfDay % 60) / 60;
    baseCurve += Math.round((HOURLY_WEIGHTS[curHour] || 40) * curHourFrac);
    var jitter = fnv1a32(bj.dateKey) % 137;
    return {
      todayLearners: Math.max(28, baseCurve + jitter + (Number(realListCount) || 0)),
      openRooms: 32
    };
  }

  // =========================================================
  // 5. 6 位 Crockford Base32 同桌邀请码（30-bit 标准 LFSR CRC-5，多项式 0x05）
  //    board(2b) | subRoom(3b) | avatar(3b) | acc(3b) | pet(3b) | weather(2b) | seed(9b) | crc5(5b)
  // =========================================================
  function calcCrc5(payload25) {
    var crc = 0;
    for (var i = 24; i >= 0; i -= 1) {
      var bit = (payload25 >>> i) & 1;
      var fb = ((crc >>> 4) ^ bit) & 1;
      crc = ((crc << 1) & 31) ^ (fb ? 0x05 : 0);
    }
    return crc & 31;
  }

  function encodeBuddyInviteCode(data) {
    var d = data || {};
    var safeBoard = (d.board >= 1 && d.board <= 4)
      ? d.board
      : ((d.lastPublicBoard >= 1 && d.lastPublicBoard <= 4) ? d.lastPublicBoard : 1);
    var boardBits = clampInt(safeBoard - 1, 0, 3);
    var subRoomBits = clampInt((d.subRoom || 0) % 8, 0, 7);
    var avatarBits = clampInt(d.avatarId, 0, 7);
    var accBits = clampInt(d.accId, 0, 7);
    var petIdx = typeof d.pet === 'number' ? d.pet : INVITE_PET_IDS.indexOf(d.petId || null);
    var petBits = clampInt(petIdx >= 0 ? petIdx : 0, 0, 4);
    var weatherIdx = typeof d.weather === 'number' ? d.weather : INVITE_WEATHERS.indexOf(d.weather || 'morning');
    var weatherBits = clampInt(weatherIdx >= 0 ? weatherIdx : 0, 0, 3);
    var seedBits = clampInt(d.seed, 0, 511);

    var payload25 = (
      (boardBits << 23) |
      (subRoomBits << 20) |
      (avatarBits << 17) |
      (accBits << 14) |
      (petBits << 11) |
      (weatherBits << 9) |
      seedBits
    ) >>> 0;
    var packed30 = ((payload25 << 5) | calcCrc5(payload25)) >>> 0;
    var code = '';
    for (var i = 0; i < 6; i += 1) {
      code += INVITE_B32_ALPHABET.charAt((packed30 >>> (25 - i * 5)) & 31);
    }
    return code;
  }

  function decodeBuddyInviteCode(rawCode) {
    var clean = String(rawCode || '').trim().toUpperCase().replace(/[\s-]/g, '').replace(/[OIL]/g, function (ch) {
      return ch === 'O' ? '0' : '1';
    });
    if (clean.length !== 6) return null;
    var packed30 = 0;
    for (var i = 0; i < 6; i += 1) {
      var idx = INVITE_B32_ALPHABET.indexOf(clean.charAt(i));
      if (idx < 0) return null;
      packed30 = ((packed30 << 5) | idx) >>> 0;
    }
    var payload25 = packed30 >>> 5;
    if ((packed30 & 31) !== calcCrc5(payload25)) return null;

    var board = ((payload25 >>> 23) & 3) + 1;
    var subRoom = (payload25 >>> 20) & 7;
    var seed = payload25 & 511;
    var petBits = (payload25 >>> 11) & 7;
    if (petBits > 4) return null;
    var petId = INVITE_PET_IDS[petBits] || null;
    var nicknames = (Catalog && Catalog.BOT_NICKNAMES) ? Catalog.BOT_NICKNAMES : ['阿圆要上岸'];
    return {
      code: clean,
      board: board,
      subRoom: subRoom,
      roomNo: board * 100 + (subRoom + 1),
      avatarId: (payload25 >>> 17) & 7,
      accId: (payload25 >>> 14) & 7,
      pet: petBits,
      petId: petId,
      petFlag: petId ? 1 : 0,
      weather: INVITE_WEATHERS[(payload25 >>> 9) & 3] || 'morning',
      seed: seed,
      nickname: '同桌邀请 · ' + nicknames[seed % nicknames.length],
      moodIdx: (seed >> 7) & 3,
      statusId: 0
    };
  }

  // =========================================================
  // 6. 评论区招学习搭子精简快照（JSON < 420 Bytes）
  // =========================================================
  function buildBuddyCommentSnapshot(profile, focusMin, noteMsg, nicknameOverride) {
    var p = profile || {};
    var av = p.avatar || {};
    var dk = p.desk || {};
    var sl = dk.slots || {};
    var rm = p.room || {};
    var safeBoard = (rm.board >= 1 && rm.board <= 4)
      ? rm.board
      : ((rm.lastPublicBoard >= 1 && rm.lastPublicBoard <= 4) ? rm.lastPublicBoard : 1);
    var safeSubRoom = clampInt((rm.subRoom || 0) % 8, 0, 7);
    var roomNo = (rm.mode === 'overflow_ai' || !rm.board)
      ? (safeBoard * 100 + (safeSubRoom + 1))
      : (rm.roomNo || (safeBoard * 100 + (safeSubRoom + 1)));
    var nick = nicknameOverride || p.nickname || '云端学友';
    return {
      v: 1,
      roomNo: roomNo,
      avatarId: clampInt(av.avatarId, 0, 7),
      accId: clampInt(av.accId, 0, 7),
      petId: av.petId || null,
      weather: INVITE_WEATHERS.indexOf(dk.weather) >= 0 ? dk.weather : 'morning',
      sl: [sl.lamp || 'DP01', sl.drink || 'DP02', sl.leftProp || null, sl.rightProp || null],
      flag: String(dk.flagText || '一起专心学习').slice(0, 24),
      msg: String(noteMsg || '来坐我旁边一起专注 25 分钟吧！').slice(0, 24),
      nickname: String(nick).slice(0, 12),
      focusMin: Math.max(5, Math.min(180, Math.round(Number(focusMin) || 25)))
    };
  }

  function parseLaunchBuddySnapshot(rawSnapshot) {
    if (!rawSnapshot || typeof rawSnapshot !== 'object') return null;
    if (rawSnapshot.v !== 1) return null;
    var parsedRoom = parseRoomNo(rawSnapshot.roomNo);
    var safeBoard = (parsedRoom && parsedRoom.board >= 1 && parsedRoom.board <= 4) ? parsedRoom.board : 1;
    var safeSubRoom = parsedRoom ? clampInt((parsedRoom.subRoom || 0) % 8, 0, 7) : 0;
    var safeRoomNo = (parsedRoom && parsedRoom.mode === 'public_board')
      ? parsedRoom.roomNo
      : (safeBoard * 100 + safeSubRoom + 1);
    var petId = INVITE_PET_IDS.indexOf(rawSnapshot.petId) > 0 ? rawSnapshot.petId : null;
    var sl = Array.isArray(rawSnapshot.sl) ? rawSnapshot.sl.slice(0, 4) : ['DP01', 'DP02', null, null];
    return {
      uid: 'snapshot_buddy',
      roomNo: safeRoomNo,
      board: safeBoard,
      subRoom: safeSubRoom,
      avatarId: clampInt(rawSnapshot.avatarId, 0, 7),
      accId: clampInt(rawSnapshot.accId, 0, 7),
      petId: petId,
      petFlag: petId ? 1 : 0,
      weather: INVITE_WEATHERS.indexOf(rawSnapshot.weather) >= 0 ? rawSnapshot.weather : 'morning',
      slots: { lamp: sl[0] || 'DP01', drink: sl[1] || 'DP02', leftProp: sl[2] || null, rightProp: sl[3] || null },
      flag: String(rawSnapshot.flag || '一起专心学习').slice(0, 24),
      msg: String(rawSnapshot.msg || '来坐我旁边一起专注 25 分钟吧！').slice(0, 24),
      nickname: String(rawSnapshot.nickname || '云端同桌').slice(0, 12),
      focusMin: Math.max(5, Math.min(180, Math.round(Number(rawSnapshot.focusMin) || 25))),
      statusId: 0,
      isInvitedBuddy: true
    };
  }

  // =========================================================
  // 7. 每日便利贴墙 & 同桌送星光延迟回礼
  // =========================================================
  function getDailyStickyNotes(dateKey, playerFlag) {
    var pool = (Catalog && Catalog.STICKY_NOTE_POOL) ? Catalog.STICKY_NOTE_POOL.slice() : ['今天也要认真专注呀'];
    var rng = createMulberry32(fnv1a32('sticky_' + String(dateKey || '20260101')));
    var count = Math.min(6, pool.length);
    var notes = [];
    for (var i = 0; i < count; i += 1) {
      var j = i + Math.floor(rng() * (pool.length - i));
      var tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
      notes.push({ text: pool[i], isMine: false, colorIdx: i % 4 });
    }
    var mine = String(playerFlag || '今天也要认真专注呀').trim().slice(0, 28);
    notes.push({ text: mine || '今天也要认真专注呀', isMine: true, colorIdx: 4 });
    return notes;
  }

  function scheduleCheerBack(seatData, onReply, rng) {
    var rand = typeof rng === 'function' ? rng : Math.random;
    if (rand() >= 0.65) return null;
    var replies = (Catalog && Catalog.CHEER_REPLIES) ? Catalog.CHEER_REPLIES : ['收到星光！一起加油！'];
    var delayMs = Math.round(2500 + rand() * 3500);
    var text = replies[Math.floor(rand() * replies.length)];
    return global.setTimeout(function () {
      if (typeof onReply === 'function') {
        onReply({
          uid: seatData && seatData.uid,
          nickname: (seatData && seatData.nickname) || '同桌',
          text: text
        });
      }
    }, delayMs);
  }

  var RoomSyncEngine = {
    BUILDING_OVERFLOW_THRESHOLD: BUILDING_OVERFLOW_THRESHOLD,
    fnv1a32: fnv1a32,
    createMulberry32: createMulberry32,
    getBeijingParts: getBeijingParts,
    encodeRoomHeartbeat: encodeRoomHeartbeat,
    decodeRoomHeartbeat: decodeRoomHeartbeat,
    parseRoomNo: parseRoomNo,
    resolveRoomOrInviteInput: resolveRoomOrInviteInput,
    getStudyTagForSeat: getStudyTagForSeat,
    extractActiveRealUsers: extractActiveRealUsers,
    calcOverflowRoomNo: calcOverflowRoomNo,
    routeRoomAllocation: routeRoomAllocation,
    getTargetRoomOccupancy: getTargetRoomOccupancy,
    stepBotLifecycle: stepBotLifecycle,
    pickOrSpawnBot: pickOrSpawnBot,
    composeRoomSeats: composeRoomSeats,
    calcTodayStudyStats: calcTodayStudyStats,
    calcCrc5: calcCrc5,
    encodeBuddyInviteCode: encodeBuddyInviteCode,
    decodeBuddyInviteCode: decodeBuddyInviteCode,
    buildBuddyCommentSnapshot: buildBuddyCommentSnapshot,
    parseLaunchBuddySnapshot: parseLaunchBuddySnapshot,
    getDailyStickyNotes: getDailyStickyNotes,
    scheduleCheerBack: scheduleCheerBack
  };

  global.RoomSyncEngine = RoomSyncEngine;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RoomSyncEngine;
  }
}(typeof window !== 'undefined' ? window : globalThis));
