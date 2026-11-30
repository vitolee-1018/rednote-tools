(function (global) {
  'use strict';

  var Catalog = global.StudyCatalog || (typeof require === 'function' ? require('./catalog.js') : null);

  var SHARD_BY_RARITY = { N: 1, R: 3, SR: 10, SSR: 30 };

  function fnv1a32(str) {
    var h = 2166136261;
    var s = String(str || '');
    for (var i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  // 全局本地自然日口径（YYYY-MM-DD）：统一用于 checkin、focus、深夜奇遇与倒数牌
  function getLocalDateKey(nowMs) {
    var d = new Date(typeof nowMs === 'number' ? nowMs : Date.now());
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function getYesterdayLocalDateKey(nowMs) {
    var d = new Date(typeof nowMs === 'number' ? nowMs : Date.now());
    d.setDate(d.getDate() - 1);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function diffLocalDays(keyA, keyB) {
    var ma = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(keyA || ''));
    var mb = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(keyB || ''));
    if (!ma || !mb) return 999;
    var utcA = Date.UTC(Number(ma[1]), Number(ma[2]) - 1, Number(ma[3]));
    var utcB = Date.UTC(Number(mb[1]), Number(mb[2]) - 1, Number(mb[3]));
    return Math.round((utcB - utcA) / 86400000);
  }

  function isClockFrozen(checkin, nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    return !!(checkin && checkin.lastSeenAt && ts < checkin.lastSeenAt - 3600000);
  }

  // =========================================================
  // 1. 01 签到系统：次日推轮 + 本地日口径 + 仅纯币日双倍/券猫日+40 + 补签双入口
  // =========================================================
  function normalizeCheckinCycle(checkin, todayKey) {
    if (!checkin) return;
    if (checkin.claimedCount >= 7 && checkin.lastClaimDate && checkin.lastClaimDate !== todayKey) {
      checkin.round = (checkin.round || 1) + 1;
      checkin.claimedCount = 0;
      checkin.repairedInRound = false;
    }
  }

  function markDailyStudyActivity(checkin, localDateKey, yesterdayLocalDateKey) {
    if (!checkin) return false;
    if (checkin.checkedInDate === localDateKey) return false;
    if (checkin.checkedInDate === yesterdayLocalDateKey) {
      checkin.streakDays = (checkin.streakDays || 0) + 1;
      checkin.brokenStreakPrev = 0;
      checkin.brokenDate = '';
      checkin.brokenDays = 0;
    } else {
      var hasPrev = !!checkin.checkedInDate;
      checkin.brokenStreakPrev = hasPrev ? (checkin.streakDays || 0) : 0;
      checkin.brokenDate = hasPrev ? localDateKey : '';
      checkin.brokenDays = hasPrev ? Math.max(1, diffLocalDays(checkin.checkedInDate, localDateKey) - 1) : 0;
      checkin.streakDays = 1;
    }
    checkin.checkedInDate = localDateKey;
    checkin.maxStreakDays = Math.max(checkin.maxStreakDays || 0, checkin.streakDays || 0);
    return true;
  }

  function getCheckinTable(round) {
    if (!Catalog) return [];
    return (Number(round) || 1) === 1 ? Catalog.CHECKIN_REWARDS_ROUND1 : Catalog.CHECKIN_REWARDS_LOOP;
  }

  function getCheckinStatus(checkin, nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var todayKey = getLocalDateKey(ts);
    var yesterdayKey = getYesterdayLocalDateKey(ts);
    var c = checkin || {};
    var frozen = isClockFrozen(c, ts);
    if (!frozen) normalizeCheckinCycle(c, todayKey);

    var round = Math.max(1, Number(c.round) || 1);
    var claimedCount = Math.max(0, Math.min(7, Number(c.claimedCount) || 0));
    var claimedToday = (c.lastClaimDate === todayKey);
    var canDoubleToday = claimedToday && (c.lastDoubleDate !== todayKey) && !frozen;
    var nextDay = claimedToday ? Math.max(1, claimedCount) : ((claimedCount % 7) + 1);

    // 两种可补签入口态（均要求断签窗口 <= 3 天且本轮未使用补签）
    var gapBeforeClaim = (c.checkedInDate && c.checkedInDate < yesterdayKey)
      ? Math.max(0, diffLocalDays(c.checkedInDate, todayKey) - 1)
      : 0;
    var canRepairEntry1 = !!(c.checkedInDate && c.checkedInDate !== todayKey && c.checkedInDate !== yesterdayKey && (c.streakDays || 0) > 0 && gapBeforeClaim >= 1 && gapBeforeClaim <= 3);
    var canRepairEntry2 = !!((c.brokenStreakPrev || 0) > 0 && c.brokenDate === todayKey && (c.brokenDays || 0) >= 1 && (c.brokenDays || 0) <= 3);
    var canRepairStreak = !c.repairedInRound && !frozen && (canRepairEntry1 || canRepairEntry2);

    return {
      dateKey: todayKey,
      yesterdayDateKey: yesterdayKey,
      round: round,
      claimedCount: claimedCount,
      nextDay: nextDay,
      claimedToday: claimedToday,
      canClaimToday: !claimedToday && !frozen,
      canDoubleToday: canDoubleToday,
      canRepairStreak: canRepairStreak,
      streakDays: Number(c.streakDays) || 0,
      maxStreakDays: Number(c.maxStreakDays) || 0,
      brokenStreakPrev: Number(c.brokenStreakPrev) || 0,
      brokenDays: canRepairEntry2 ? (c.brokenDays || 0) : gapBeforeClaim,
      clockFrozen: frozen,
      rewards: getCheckinTable(round)
    };
  }

  function claimDailyCheckin(checkin, profile, nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var status = getCheckinStatus(checkin, ts);
    if (status.clockFrozen) {
      return { ok: false, reason: 'clock_frozen', message: '检测到系统时间回拨超过 1 小时，恢复正常时间后即可签到' };
    }
    if (status.claimedToday) {
      return { ok: false, reason: 'already_claimed', message: '今天已经签过到啦，明天再来吧~' };
    }
    var table = status.rewards;
    var dayIdx = status.claimedCount % 7;
    var reward = table[dayIdx];
    if (!reward) return { ok: false, reason: 'invalid_reward' };

    if (profile) {
      profile.coins = (profile.coins || 0) + (reward.coins || 0);
      profile.tickets = (profile.tickets || 0) + (reward.tickets || 0);
      if (reward.petId && profile.compendium) {
        if (profile.compendium.unlockedIds.indexOf(reward.petId) < 0) {
          profile.compendium.unlockedIds.push(reward.petId);
          profile.compendium.newIds.push(reward.petId);
        }
        if (profile.avatar && !profile.avatar.petId) {
          profile.avatar.petId = reward.petId;
        }
      }
    }

    // 关键：Day 7 当天保持 claimedCount = 7 且 round 不变，次日由 normalizeCheckinCycle 推轮
    checkin.claimedCount = dayIdx + 1;
    checkin.lastClaimDate = status.dateKey;
    checkin.lastSeenAt = Math.max(checkin.lastSeenAt || 0, ts);
    markDailyStudyActivity(checkin, status.dateKey, status.yesterdayDateKey);

    return {
      ok: true,
      day: reward.day,
      reward: reward,
      completedRound: checkin.claimedCount >= 7,
      streakDays: checkin.streakDays
    };
  }

  function claimDoubleByShare(checkin, profile, nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    if (isClockFrozen(checkin, ts)) {
      return { ok: false, reason: 'clock_frozen', message: '检测到系统时间异常，校准后再领取~' };
    }
    var todayKey = getLocalDateKey(ts);
    if (!checkin || checkin.lastClaimDate !== todayKey) {
      return { ok: false, reason: 'not_claimed_today', message: '请先领取今日基础签到奖励' };
    }
    if (checkin.lastDoubleDate === todayKey) {
      return { ok: false, reason: 'already_doubled', message: '今日已领取分享额外奖励啦' };
    }
    var dayIdx = Math.max(0, Math.min(6, (checkin.claimedCount || 1) - 1));
    var table = getCheckinTable(checkin.round || 1);
    var reward = table[dayIdx];
    if (!reward) return { ok: false, reason: 'invalid_reward' };

    // 仅纯币日翻倍；券日与 Day 7 猫日分享固定补 +40 币
    var bonusCoins = reward.pureCoin ? (reward.coins || 0) : (reward.shareBonusCoins || 40);
    if (profile) {
      profile.coins = (profile.coins || 0) + bonusCoins;
    }
    checkin.lastDoubleDate = todayKey;
    checkin.lastSeenAt = Math.max(checkin.lastSeenAt || 0, ts);
    return {
      ok: true,
      bonusCoins: bonusCoins,
      bonusTickets: 0,
      message: '分享成功！额外获赠 ' + bonusCoins + ' 专注币'
    };
  }

  function repairStreakByShare(checkin, nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    if (!checkin) return { ok: false, reason: 'invalid' };
    if (isClockFrozen(checkin, ts)) {
      return { ok: false, reason: 'clock_frozen', message: '检测到系统时间异常，校准后再补签~' };
    }
    var todayKey = getLocalDateKey(ts);
    var yesterdayKey = getYesterdayLocalDateKey(ts);
    normalizeCheckinCycle(checkin, todayKey);

    if (checkin.repairedInRound) {
      return { ok: false, reason: 'already_repaired', message: '本轮 7 日周期已使用过补签机会' };
    }

    // 入口态 ②：今日已打卡并触发断签（brokenStreakPrev > 0 && brokenDate === todayKey && brokenDays <= 3）
    if ((checkin.brokenStreakPrev || 0) > 0 && checkin.brokenDate === todayKey) {
      if ((checkin.brokenDays || 0) > 3) {
        return { ok: false, reason: 'window_expired', message: '断签超过 3 天，超出本轮补签窗口~' };
      }
      checkin.streakDays = checkin.brokenStreakPrev + 1;
      checkin.brokenStreakPrev = 0;
      checkin.brokenDate = '';
      checkin.brokenDays = 0;
      checkin.repairedInRound = true;
      checkin.maxStreakDays = Math.max(checkin.maxStreakDays || 0, checkin.streakDays || 0);
      return { ok: true, streakDays: checkin.streakDays, message: '补签成功！连签已恢复至 ' + checkin.streakDays + ' 天' };
    }

    // 入口态 ①：今日尚未打卡且 checkedInDate < yesterdayKey（断签天数 <= 3）
    if (checkin.checkedInDate && checkin.checkedInDate !== todayKey && checkin.checkedInDate !== yesterdayKey && (checkin.streakDays || 0) > 0) {
      var gapDays = diffLocalDays(checkin.checkedInDate, todayKey) - 1;
      if (gapDays < 1 || gapDays > 3) {
        return { ok: false, reason: 'window_expired', message: '断签超过 3 天，超出本轮补签窗口~' };
      }
      checkin.checkedInDate = yesterdayKey;
      checkin.repairedInRound = true;
      checkin.maxStreakDays = Math.max(checkin.maxStreakDays || 0, checkin.streakDays || 0);
      return { ok: true, streakDays: checkin.streakDays, message: '补签成功！今日打卡即可延续 ' + (checkin.streakDays + 1) + ' 天连签' };
    }

    return { ok: false, reason: 'no_broken_streak', message: '当前连签状态良好，无需补签' };
  }

  // =========================================================
  // 2. 04 抽卡盲盒系统（券+90币混扣 + 即时入库 + 严格隔离 source==='blindbox'）
  // =========================================================
  function calcBlindBoxCost(tickets, coins, count) {
    if (count === 5) {
      var usedTickets = Math.min(Math.max(0, Number(tickets) || 0), 5);
      var needCoins = (5 - usedTickets) * 90;
      return { ok: (Number(coins) || 0) >= needCoins, usedTickets: usedTickets, needCoins: needCoins };
    }
    if ((Number(tickets) || 0) >= 1) {
      return { ok: true, usedTickets: 1, needCoins: 0 };
    }
    return { ok: (Number(coins) || 0) >= 100, usedTickets: 0, needCoins: 100 };
  }

  function pickWeightedItem(candidates, unlockedIds, rand) {
    var totalWeight = 0;
    var weights = [];
    for (var i = 0; i < candidates.length; i += 1) {
      var owned = unlockedIds.indexOf(candidates[i].id) >= 0;
      var w = owned ? 1 : 3;
      weights.push(w);
      totalWeight += w;
    }
    var roll = rand() * totalWeight;
    var acc = 0;
    for (var j = 0; j < candidates.length; j += 1) {
      acc += weights[j];
      if (roll < acc) return candidates[j];
    }
    return candidates[candidates.length - 1];
  }

  function pullOneBlindBox(gacha, unlockedIds, newIds, poolItems, rng) {
    var rand = typeof rng === 'function' ? rng : Math.random;
    var allPool = Array.isArray(poolItems)
      ? poolItems.filter(function (it) { return it && it.source === 'blindbox'; })
      : (Catalog ? Catalog.getGachaPoolItems() : []);
    var cfg = Catalog ? Catalog.GACHA_CONFIG : { firstPullIds: ['DP12', 'DP13', 'DP14'] };

    var rarity = 'N';
    var forcePoolIds = null;

    if (!gacha.firstPullDone) {
      rarity = 'SR';
      forcePoolIds = cfg.firstPullIds;
      gacha.firstPullDone = true;
      gacha.pitySR = 0;
      gacha.pitySSR = (gacha.pitySSR || 0) + 1;
    } else if ((gacha.pitySSR || 0) >= 29) {
      rarity = 'SSR';
      gacha.pitySSR = 0;
      gacha.pitySR = 0;
    } else {
      var pSSR = Math.min(1, 0.02 + Math.max(0, (gacha.pitySSR || 0) - 19) * 0.03);
      if ((gacha.pitySR || 0) >= 9) {
        rarity = rand() < pSSR ? 'SSR' : 'SR';
      } else {
        var pSR = Math.min(0.10, Math.max(0, 1 - pSSR));
        var rem = Math.max(0, 1 - pSSR - pSR);
        var pR = rem * (28 / 88);
        var r = rand();
        if (r < pSSR) rarity = 'SSR';
        else if (r < pSSR + pSR) rarity = 'SR';
        else if (r < pSSR + pSR + pR) rarity = 'R';
        else rarity = 'N';
      }
      if (rarity === 'SSR') {
        gacha.pitySSR = 0;
        gacha.pitySR = 0;
      } else if (rarity === 'SR') {
        gacha.pitySR = 0;
        gacha.pitySSR = (gacha.pitySSR || 0) + 1;
      } else {
        gacha.pitySR = (gacha.pitySR || 0) + 1;
        gacha.pitySSR = (gacha.pitySSR || 0) + 1;
      }
    }
    gacha.totalPulls = (gacha.totalPulls || 0) + 1;

    var candidates = [];
    if (forcePoolIds) {
      candidates = allPool.filter(function (it) { return forcePoolIds.indexOf(it.id) >= 0; });
    }
    if (!candidates.length) {
      candidates = allPool.filter(function (it) { return it.rarity === rarity; });
    }
    if (!candidates.length) candidates = allPool;

    var picked = pickWeightedItem(candidates, unlockedIds, rand);
    var isDup = unlockedIds.indexOf(picked.id) >= 0;
    var shardsGained = 0;
    if (isDup) {
      shardsGained = SHARD_BY_RARITY[picked.rarity] || 1;
      gacha.shards = (gacha.shards || 0) + shardsGained;
    } else {
      unlockedIds.push(picked.id);
      if (Array.isArray(newIds) && newIds.indexOf(picked.id) < 0) {
        newIds.push(picked.id);
      }
    }

    var allCollected = true;
    for (var c = 0; c < allPool.length; c += 1) {
      if (unlockedIds.indexOf(allPool[c].id) < 0) { allCollected = false; break; }
    }

    return {
      item: picked,
      rarity: picked.rarity,
      isNew: !isDup,
      isDuplicate: isDup,
      shardsGained: shardsGained,
      allCollected: allCollected
    };
  }

  function exchangeByShards(gacha, unlockedIds, newIds, itemOrId) {
    var item = (typeof itemOrId === 'string' && Catalog) ? Catalog.getItemById(itemOrId) : itemOrId;
    if (!item || item.source !== 'blindbox') {
      return { ok: false, reason: 'not_exchangeable', message: '该物品不支持星尘兑换' };
    }
    if (unlockedIds.indexOf(item.id) >= 0) {
      return { ok: false, reason: 'already_owned', message: '你已经拥有这件物品啦' };
    }
    var cost = (SHARD_BY_RARITY[item.rarity] || 10) * 5;
    if ((gacha.shards || 0) < cost) {
      return { ok: false, reason: 'insufficient_shards', message: '星尘不足，还需要 ' + (cost - (gacha.shards || 0)) + ' 星尘' };
    }
    gacha.shards -= cost;
    unlockedIds.push(item.id);
    if (Array.isArray(newIds) && newIds.indexOf(item.id) < 0) {
      newIds.push(item.id);
    }
    return { ok: true, item: item, cost: cost };
  }

  // =========================================================
  // 3. 后期消耗黑洞（桌垫 / 印章 / 零食罐优先扣免费 profile.snacks）
  // =========================================================
  function buyWorkbenchTheme(profile, themeId) {
    var theme = Catalog ? Catalog.getThemeById(themeId) : null;
    if (!theme || theme.id !== themeId) {
      return { ok: false, reason: 'not_found', message: '未找到该桌垫主题' };
    }
    if (profile.desk.ownedThemes.indexOf(themeId) >= 0) {
      profile.desk.themeId = themeId;
      return { ok: true, equippedOnly: true, theme: theme, message: '已切换桌垫：' + theme.name };
    }
    if ((profile.coins || 0) < theme.price) {
      return { ok: false, reason: 'not_enough_coins', message: '专注币不足，还需要 ' + (theme.price - (profile.coins || 0)) + ' 币' };
    }
    profile.coins -= theme.price;
    profile.desk.ownedThemes.push(themeId);
    profile.desk.themeId = themeId;
    return { ok: true, equippedOnly: false, theme: theme, cost: theme.price, message: '解锁并铺上「' + theme.name + '」桌垫！' };
  }

  function buyPhotoStamp(profile, stampId, payByShards) {
    var stamp = Catalog ? Catalog.getStampById(stampId) : null;
    if (!stamp) return { ok: false, reason: 'not_found', message: '未找到该印章' };
    if (profile.desk.ownedStamps.indexOf(stampId) >= 0) {
      profile.desk.selectedStamp = stampId;
      return { ok: true, equippedOnly: true, stamp: stamp, message: '已选用印章：' + stamp.name };
    }
    if (stamp.source && stamp.source !== 'shop') {
      return { ok: false, reason: 'achievement_only', message: stamp.hint || '该限定印章需通过成就解锁' };
    }
    if (payByShards) {
      if ((profile.gacha.shards || 0) < stamp.priceShards) {
        return { ok: false, reason: 'not_enough_shards', message: '星尘不足，需 ' + stamp.priceShards + ' 星尘' };
      }
      profile.gacha.shards -= stamp.priceShards;
    } else {
      if ((profile.coins || 0) < stamp.priceCoins) {
        return { ok: false, reason: 'not_enough_coins', message: '专注币不足，需 ' + stamp.priceCoins + ' 币' };
      }
      profile.coins -= stamp.priceCoins;
    }
    profile.desk.ownedStamps.push(stampId);
    profile.desk.selectedStamp = stampId;
    return { ok: true, equippedOnly: false, stamp: stamp, message: '已入手限定印章「' + stamp.name + '」！' };
  }

  function feedPetSnack(profile, payByShards) {
    var petId = profile && profile.avatar && profile.avatar.petId;
    if (!petId) {
      return { ok: false, reason: 'no_pet', message: '先装备一只桌宠再投喂零食罐吧~' };
    }
    var usedFreeSnack = false;
    if ((profile.snacks || 0) > 0) {
      profile.snacks -= 1;
      usedFreeSnack = true;
    } else {
      var price = Catalog ? Catalog.PET_SNACK_PRICE : { coins: 80, shards: 15 };
      if (payByShards) {
        if ((profile.gacha.shards || 0) < price.shards) {
          return { ok: false, reason: 'not_enough_shards', message: '星尘不足，需 ' + price.shards + ' 星尘' };
        }
        profile.gacha.shards -= price.shards;
      } else {
        if ((profile.coins || 0) < price.coins) {
          return { ok: false, reason: 'not_enough_coins', message: '专注币不足，需 ' + price.coins + ' 币' };
        }
        profile.coins -= price.coins;
      }
    }

    if (!profile.avatar.petAffinity || typeof profile.avatar.petAffinity !== 'object') {
      profile.avatar.petAffinity = {};
    }
    var aff = profile.avatar.petAffinity[petId] || { lv: 1, exp: 0 };
    aff.exp = (aff.exp || 0) + 1;
    var leveledUp = false;
    var needExp = Math.min(5, aff.lv);
    if (aff.lv < 10 && aff.exp >= needExp) {
      aff.exp -= needExp;
      aff.lv += 1;
      leveledUp = true;
    }
    profile.avatar.petAffinity[petId] = aff;
    var quotes = Catalog ? Catalog.PET_AFFINITY_QUOTES : ['好香的零食！谢谢你！'];
    var quote = quotes[Math.min(quotes.length - 1, Math.max(0, aff.lv - 1))];
    return {
      ok: true,
      petId: petId,
      usedFreeSnack: usedFreeSnack,
      lv: aff.lv,
      exp: aff.exp,
      leveledUp: leveledUp,
      quote: quote,
      message: leveledUp
        ? ('亲密度升至 Lv.' + aff.lv + '！解锁新语录~')
        : (usedFreeSnack ? '使用免费零食罐投喂成功，亲密度 +1！' : '桌宠开心吃掉零食罐，亲密度 +1！')
    };
  }

  // =========================================================
  // 4. 02 图鉴宝箱(8个=1,120币) & 18项纯游玩成就(prereqId 门控)
  // =========================================================
  function evaluateCompendiumMilestones(unlockedIds, claimedMilestones) {
    var items = Catalog ? Catalog.ITEMS : [];
    var milestones = Catalog ? Catalog.COMPENDIUM_MILESTONES : [];
    var unlocked = Array.isArray(unlockedIds) ? unlockedIds : [];
    var claimed = Array.isArray(claimedMilestones) ? claimedMilestones : [];

    var totalsByCat = {};
    var ownedByCat = {};
    for (var i = 0; i < items.length; i += 1) {
      var it = items[i];
      totalsByCat[it.category] = (totalsByCat[it.category] || 0) + 1;
      if (unlocked.indexOf(it.id) >= 0) {
        ownedByCat[it.category] = (ownedByCat[it.category] || 0) + 1;
      }
    }

    var results = [];
    for (var m = 0; m < milestones.length; m += 1) {
      var ms = milestones[m];
      var total = totalsByCat[ms.category] || 1;
      var owned = ownedByCat[ms.category] || 0;
      var targetCount = Math.ceil(total * ms.ratio);
      var isClaimed = claimed.indexOf(ms.id) >= 0;
      var isReady = owned >= targetCount;
      results.push({
        id: ms.id,
        category: ms.category,
        title: ms.title,
        coins: ms.coins,
        owned: owned,
        total: total,
        targetCount: targetCount,
        ready: isReady,
        claimed: isClaimed,
        claimable: isReady && !isClaimed
      });
    }
    return results;
  }

  function claimCompendiumMilestone(profile, milestoneId) {
    var list = evaluateCompendiumMilestones(profile.compendium.unlockedIds, profile.compendium.claimedMilestones);
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === milestoneId) {
        if (!list[i].claimable) return { ok: false, reason: 'not_claimable' };
        profile.compendium.claimedMilestones.push(milestoneId);
        profile.coins = (profile.coins || 0) + list[i].coins;
        return { ok: true, coins: list[i].coins, title: list[i].title };
      }
    }
    return { ok: false, reason: 'not_found' };
  }

  function getAchievementMetricValue(profile, metric) {
    var p = profile || {};
    var c = (p.achievements && p.achievements.counters) || {};
    if (metric === 'totalMinutes') return (p.focus && p.focus.totalMinutes) || 0;
    if (metric === 'totalTomatoes') return (p.focus && p.focus.totalTomatoes) || 0;
    if (metric === 'totalPulls') return (p.gacha && p.gacha.totalPulls) || 0;
    if (metric === 'maxStreakDays') return Math.max((p.checkin && p.checkin.maxStreakDays) || 0, (p.checkin && p.checkin.streakDays) || 0);
    if (metric === 'unlockedDrinksCount') return (p.compendium && p.compendium.unlockedDrinks ? p.compendium.unlockedDrinks.length : 0);
    return Number(c[metric]) || 0;
  }

  function evaluateAchievements(profile) {
    var achs = Catalog ? Catalog.ACHIEVEMENTS : [];
    var claimed = (profile && profile.achievements && profile.achievements.claimedIds) || [];
    var unlocked = (profile && profile.achievements && profile.achievements.unlockedIds) || [];
    var out = [];
    for (var i = 0; i < achs.length; i += 1) {
      var a = achs[i];
      var cur = getAchievementMetricValue(profile, a.metric);
      var prereqSatisfied = !a.prereqId || claimed.indexOf(a.prereqId) >= 0;
      var reached = cur >= a.target || unlocked.indexOf(a.id) >= 0;
      var isClaimed = claimed.indexOf(a.id) >= 0;
      if (reached && unlocked.indexOf(a.id) < 0 && profile && profile.achievements && Array.isArray(profile.achievements.unlockedIds)) {
        profile.achievements.unlockedIds.push(a.id);
      }
      out.push({
        id: a.id,
        group: a.group,
        prereqId: a.prereqId || null,
        prereqSatisfied: prereqSatisfied,
        title: a.title,
        desc: a.desc,
        coins: a.coins,
        stampId: a.stampId || null,
        frameId: a.frameId || null,
        hidden: !!a.hidden,
        current: Math.min(cur, a.target),
        target: a.target,
        reached: reached,
        claimed: isClaimed,
        claimable: reached && prereqSatisfied && !isClaimed
      });
    }
    return out;
  }

  function claimAchievement(profile, achId) {
    var list = evaluateAchievements(profile);
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === achId) {
        if (!list[i].prereqSatisfied) return { ok: false, reason: 'prereq_not_claimed', message: '请先领取前置阶段成就奖励' };
        if (!list[i].claimable) return { ok: false, reason: 'not_claimable' };
        profile.achievements.claimedIds.push(achId);
        profile.coins = (profile.coins || 0) + list[i].coins;
        if (list[i].stampId && profile.desk && Array.isArray(profile.desk.ownedStamps) && profile.desk.ownedStamps.indexOf(list[i].stampId) < 0) {
          profile.desk.ownedStamps.push(list[i].stampId);
        }
        if (list[i].frameId && profile.desk && Array.isArray(profile.desk.ownedFrames) && profile.desk.ownedFrames.indexOf(list[i].frameId) < 0) {
          profile.desk.ownedFrames.push(list[i].frameId);
        }
        return { ok: true, coins: list[i].coins, title: list[i].title, stampId: list[i].stampId, frameId: list[i].frameId };
      }
    }
    return { ok: false, reason: 'not_found' };
  }

  // =========================================================
  // 5. 03 加盐哈希暗号 & 06 学霸段位 + 本地超越百分比插值
  // =========================================================
  function hashSecretCode(raw) {
    var salt = Catalog ? Catalog.SECRET_CODE_SALT : 'vsr11_salt_2026:';
    var clean = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
    return fnv1a32(salt + clean);
  }

  function redeemSecretCode(profile, rawCode) {
    var clean = String(rawCode || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!clean) return { ok: false, reason: 'empty', message: '请输入暗号后再兑换' };
    var hashed = hashSecretCode(clean);
    var entries = Catalog ? Catalog.SECRET_CODE_HASHES : [];
    var matched = null;
    for (var i = 0; i < entries.length; i += 1) {
      if (entries[i].hash === hashed) { matched = entries[i]; break; }
    }
    if (!matched) {
      return { ok: false, reason: 'invalid', message: '暗号不对哦，去博主主页最新笔记看看吧~' };
    }
    var redeemed = (profile && profile.growth && profile.growth.redeemedCodes) || [];
    if (redeemed.indexOf(matched.id) >= 0) {
      return { ok: false, reason: 'already_redeemed', message: '这个暗号你已经兑换过啦~' };
    }
    redeemed.push(matched.id);
    var rw = matched.reward || {};
    profile.coins = (profile.coins || 0) + (rw.coins || matched.coins || 0);
    if (rw.snacks) {
      profile.snacks = (profile.snacks || 0) + rw.snacks;
    }
    if (rw.sticker && profile.desk && Array.isArray(profile.desk.ownedStickers) && profile.desk.ownedStickers.indexOf(rw.sticker) < 0) {
      profile.desk.ownedStickers.push(rw.sticker);
    }
    if (rw.badge && profile.desk && Array.isArray(profile.desk.ownedReceiptBadges) && profile.desk.ownedReceiptBadges.indexOf(rw.badge) < 0) {
      profile.desk.ownedReceiptBadges.push(rw.badge);
    }
    return { ok: true, id: matched.id, coins: rw.coins || matched.coins || 0, reward: rw, message: matched.msg };
  }

  function estimateLocalPercent(totalMinutes) {
    var mins = Math.max(0, Number(totalMinutes) || 0);
    var anchors = (Catalog && Catalog.STUDY_PERCENT_ANCHORS) || [[0, 5], [6000, 99.5]];
    if (mins <= anchors[0][0]) return anchors[0][1];
    for (var i = 1; i < anchors.length; i += 1) {
      if (mins <= anchors[i][0]) {
        var x0 = anchors[i - 1][0], y0 = anchors[i - 1][1];
        var x1 = anchors[i][0], y1 = anchors[i][1];
        var ratio = (mins - x0) / Math.max(1, x1 - x0);
        return Math.round((y0 + (y1 - y0) * ratio) * 10) / 10;
      }
    }
    return anchors[anchors.length - 1][1];
  }

  function resolveStudyTier(totalMinutes) {
    var mins = Math.max(0, Math.floor(Number(totalMinutes) || 0));
    var tiers = Catalog ? Catalog.STUDY_TIERS : [{ min: 0, name: '自习萌新', color: '#95A5A6', comment: '', receiptTag: '元气开卷新人' }];
    var currentIdx = 0;
    for (var i = 0; i < tiers.length; i += 1) {
      if (mins >= tiers[i].min) currentIdx = i;
    }
    var current = tiers[currentIdx];
    var next = tiers[currentIdx + 1] || null;
    var nextTierDiff = next ? Math.max(0, next.min - mins) : 0;
    var progress = next
      ? Math.max(0, Math.min(1, (mins - current.min) / Math.max(1, next.min - current.min)))
      : 1;
    return {
      index: currentIdx,
      name: current.name,
      color: current.color,
      comment: current.comment,
      receiptTag: current.receiptTag,
      localBeatPercent: estimateLocalPercent(mins),
      nextName: next ? next.name : null,
      nextMin: next ? next.min : null,
      nextTierDiff: nextTierDiff,
      progress: progress
    };
  }

  // =========================================================
  // 6. 课间特调（00:00~04:00 本地时钟必出深夜温牛奶）& 目标倒数翻页立牌
  // =========================================================
  function isMidnightWatchWindow(nowMs) {
    var d = new Date(typeof nowMs === 'number' ? nowMs : Date.now());
    var h = d.getHours();
    var win = Catalog ? Catalog.MIDNIGHT_WINDOW : { startHour: 0, endHour: 4 };
    return h >= win.startHour && h < win.endHour;
  }

  function shakeBreakDrink(unlockedDrinks, nowMs, rng) {
    var drinks = Catalog ? Catalog.BREAK_DRINKS : [];
    var rand = typeof rng === 'function' ? rng : Math.random;
    var idx = isMidnightWatchWindow(nowMs) ? 15 : Math.floor(rand() * 15);
    var drink = drinks[idx] || { id: 'DR01', name: '桂花拿铁', cupColor: '#E8C496', foamColor: '#FFF7E8', note: '继续加油！' };
    var list = Array.isArray(unlockedDrinks) ? unlockedDrinks : [];
    var isNew = list.indexOf(idx) < 0;
    if (isNew && Array.isArray(unlockedDrinks)) {
      unlockedDrinks.push(idx);
    }
    return {
      index: idx,
      drink: drink,
      drinkName: drink.name,
      isHiddenMidnight: idx === 15,
      isNew: isNew
    };
  }

  function calcCountdownDays(countdown, nowMs) {
    if (!countdown || !countdown.title || !countdown.targetDate) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(countdown.targetDate).trim());
    if (!m) return null;
    var targetUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    var now = new Date(typeof nowMs === 'number' ? nowMs : Date.now());
    var todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    var diffDays = Math.ceil((targetUtc - todayUtc) / 86400000);
    var maxLen = (Catalog && Catalog.COUNTDOWN_LIMITS) ? Catalog.COUNTDOWN_LIMITS.titleMaxLen : 8;
    return {
      title: String(countdown.title).trim().slice(0, maxLen),
      targetDate: countdown.targetDate,
      daysLeft: Math.max(0, diffDays)
    };
  }

  function formatNoteFromTemplate(template, vars) {
    var v = vars || {};
    var repl = function (str) {
      return String(str || '')
        .replace(/\{min\}/g, String(v.min || 25))
        .replace(/\{todayMin\}/g, String(v.todayMin || v.min || 25))
        .replace(/\{roomNo\}/g, String(v.roomNo || 101))
        .replace(/\{flag\}/g, String(v.flag || '今天也要认真专注呀'))
        .replace(/\{code\}/g, String(v.code || 'K7M3P9'))
        .replace(/\{tier\}/g, String(v.tier || '自习萌新'))
        .replace(/\{streak\}/g, String(v.streak || 1));
    };
    return {
      title: repl(template.title).slice(0, 20),
      content: repl(template.content)
    };
  }

  var MetaSystems = {
    fnv1a32: fnv1a32,
    hashSecretCode: hashSecretCode,
    getLocalDateKey: getLocalDateKey,
    getYesterdayLocalDateKey: getYesterdayLocalDateKey,
    diffLocalDays: diffLocalDays,
    normalizeCheckinCycle: normalizeCheckinCycle,
    markDailyStudyActivity: markDailyStudyActivity,
    getCheckinStatus: getCheckinStatus,
    claimDailyCheckin: claimDailyCheckin,
    claimDoubleByShare: claimDoubleByShare,
    repairStreakByShare: repairStreakByShare,
    calcBlindBoxCost: calcBlindBoxCost,
    pullOneBlindBox: pullOneBlindBox,
    exchangeByShards: exchangeByShards,
    buyWorkbenchTheme: buyWorkbenchTheme,
    buyPhotoStamp: buyPhotoStamp,
    feedPetSnack: feedPetSnack,
    evaluateCompendiumMilestones: evaluateCompendiumMilestones,
    claimCompendiumMilestone: claimCompendiumMilestone,
    evaluateAchievements: evaluateAchievements,
    claimAchievement: claimAchievement,
    redeemSecretCode: redeemSecretCode,
    estimateLocalPercent: estimateLocalPercent,
    resolveStudyTier: resolveStudyTier,
    isMidnightWatchWindow: isMidnightWatchWindow,
    shakeBreakDrink: shakeBreakDrink,
    calcCountdownDays: calcCountdownDays,
    formatNoteFromTemplate: formatNoteFromTemplate
  };

  global.MetaSystems = MetaSystems;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MetaSystems;
  }
}(typeof window !== 'undefined' ? window : globalThis));
