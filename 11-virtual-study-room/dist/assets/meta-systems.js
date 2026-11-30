(function (global) {
  'use strict';

  var Catalog = global.StudyCatalog || (typeof require === 'function' ? require('./catalog.js') : null);
  var RoomSync = global.RoomSyncEngine || (typeof require === 'function' ? require('./room-sync-engine.js') : null);

  function fnv1aHex(str) {
    var h = 2166136261;
    var s = String(str || '');
    for (var i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    var hex = (h >>> 0).toString(16);
    while (hex.length < 8) hex = '0' + hex;
    return hex;
  }

  function getDateInfo(nowMs) {
    if (RoomSync && typeof RoomSync.getBeijingParts === 'function') {
      return RoomSync.getBeijingParts(nowMs);
    }
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var bj = new Date(ts + 8 * 3600000);
    var prev = new Date(ts - 86400000 + 8 * 3600000);
    var p2 = function (n) { return n < 10 ? '0' + n : String(n); };
    return {
      dateKey: '' + bj.getUTCFullYear() + p2(bj.getUTCMonth() + 1) + p2(bj.getUTCDate()),
      yesterdayDateKey: '' + prev.getUTCFullYear() + p2(prev.getUTCMonth() + 1) + p2(prev.getUTCDate())
    };
  }

  // =========================================================
  // 1. 01 签到系统 & 单一连签口径 markDailyStudyActivity
  // =========================================================
  function markDailyStudyActivity(checkin, dateKey, yesterdayDateKey) {
    if (!checkin) return false;
    if (checkin.checkedInDate === dateKey) return false;
    if (checkin.checkedInDate === yesterdayDateKey) {
      checkin.streakDays = (checkin.streakDays || 0) + 1;
      checkin.brokenStreakPrev = 0;
    } else {
      checkin.brokenStreakPrev = checkin.checkedInDate ? (checkin.streakDays || 0) : 0;
      checkin.streakDays = 1;
    }
    checkin.checkedInDate = dateKey;
    return true;
  }

  function getCheckinTable(round) {
    if (!Catalog) return [];
    return (Number(round) || 1) === 1 ? Catalog.CHECKIN_REWARDS_ROUND1 : Catalog.CHECKIN_REWARDS_LOOP;
  }

  function getCheckinStatus(checkin, nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var di = getDateInfo(ts);
    var c = checkin || {};
    var clockFrozen = !!(c.lastSeenAt && (c.lastSeenAt - ts > 3600000));
    var round = Math.max(1, Number(c.round) || 1);
    var claimedCount = Math.max(0, Math.min(7, Number(c.claimedCount) || 0));
    var claimedToday = (c.lastClaimDate === di.dateKey);
    var canDoubleToday = claimedToday && (c.lastDoubleDate !== di.dateKey) && !clockFrozen;
    var nextDay = claimedToday ? Math.max(1, claimedCount) : ((claimedCount % 7) + 1);
    var isBrokenNow = !!(c.checkedInDate && c.checkedInDate !== di.dateKey && c.checkedInDate !== di.yesterdayDateKey && (c.streakDays || 0) > 0);
    var hasRecordedBroken = (Number(c.brokenStreakPrev) || 0) > 0;
    var canRepairStreak = !c.repairedInRound && (isBrokenNow || hasRecordedBroken) && !clockFrozen;

    return {
      dateKey: di.dateKey,
      yesterdayDateKey: di.yesterdayDateKey,
      round: round,
      claimedCount: claimedCount,
      nextDay: nextDay,
      claimedToday: claimedToday,
      canClaimToday: !claimedToday && !clockFrozen,
      canDoubleToday: canDoubleToday,
      canRepairStreak: canRepairStreak,
      streakDays: Number(c.streakDays) || 0,
      brokenStreakPrev: Number(c.brokenStreakPrev) || 0,
      clockFrozen: clockFrozen,
      rewards: getCheckinTable(round)
    };
  }

  function claimDailyCheckin(checkin, profile, nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var status = getCheckinStatus(checkin, ts);
    if (status.clockFrozen) {
      return { ok: false, reason: 'clock_frozen', message: '检测到系统时间异常，恢复正常时间后即可签到' };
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
        if (profile.compendium.unlockedIds.indexOf(reward.petId) === -1) {
          profile.compendium.unlockedIds.push(reward.petId);
          profile.compendium.newIds.push(reward.petId);
        }
        if (profile.avatar && !profile.avatar.petId) {
          profile.avatar.petId = reward.petId;
        }
      }
    }

    checkin.claimedCount = dayIdx + 1;
    checkin.lastClaimDate = status.dateKey;
    checkin.lastSeenAt = Math.max(checkin.lastSeenAt || 0, ts);
    markDailyStudyActivity(checkin, status.dateKey, status.yesterdayDateKey);

    var completedRound = (checkin.claimedCount >= 7);
    if (completedRound) {
      checkin.round = (checkin.round || 1) + 1;
      checkin.claimedCount = 0;
      checkin.repairedInRound = false;
    }

    return {
      ok: true,
      day: reward.day,
      reward: reward,
      completedRound: completedRound,
      streakDays: checkin.streakDays
    };
  }

  function claimDoubleByShare(checkin, profile, nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var di = getDateInfo(ts);
    if (!checkin || checkin.lastClaimDate !== di.dateKey) {
      return { ok: false, reason: 'not_claimed_today', message: '请先领取今日基础签到奖励' };
    }
    if (checkin.lastDoubleDate === di.dateKey) {
      return { ok: false, reason: 'already_doubled', message: '今日已领取双倍奖励啦' };
    }
    // 如果刚好完成第 7 天，round 已经自增，claimedCount 已归 0
    var justCompletedDay7 = (checkin.claimedCount === 0);
    var claimedRound = justCompletedDay7 ? Math.max(1, (checkin.round || 2) - 1) : Math.max(1, checkin.round || 1);
    var dayIdx = justCompletedDay7 ? 6 : Math.max(0, checkin.claimedCount - 1);
    var table = getCheckinTable(claimedRound);
    var reward = table[dayIdx];
    if (!reward) return { ok: false, reason: 'invalid_reward' };

    var bonusCoins = reward.coins || 0;
    var bonusTickets = reward.tickets || 0;
    if (reward.petId) {
      // 首轮 Day 7 触发双倍不重发猫，改为补 +80 币
      bonusCoins = reward.doubleBonusCoins || 80;
      bonusTickets = 0;
    }
    if (profile) {
      profile.coins = (profile.coins || 0) + bonusCoins;
      profile.tickets = (profile.tickets || 0) + bonusTickets;
    }
    checkin.lastDoubleDate = di.dateKey;
    return {
      ok: true,
      bonusCoins: bonusCoins,
      bonusTickets: bonusTickets,
      message: bonusTickets > 0
        ? ('分享成功！额外获赠盲盒券×' + bonusTickets + (bonusCoins > 0 ? (' + ' + bonusCoins + ' 币') : ''))
        : ('分享成功！额外获赠 ' + bonusCoins + ' 专注币')
    };
  }

  function repairStreakByShare(checkin, nowMs) {
    var ts = typeof nowMs === 'number' ? nowMs : Date.now();
    var di = getDateInfo(ts);
    if (!checkin) return { ok: false, reason: 'invalid' };
    if (checkin.repairedInRound) {
      return { ok: false, reason: 'already_repaired', message: '本轮 7 日周期已使用过补签机会' };
    }
    var prevBroken = Number(checkin.brokenStreakPrev) || 0;
    var isBrokenBeforeClaim = !!(checkin.checkedInDate && checkin.checkedInDate !== di.dateKey && checkin.checkedInDate !== di.yesterdayDateKey && (checkin.streakDays || 0) > 0);
    if (prevBroken <= 0 && !isBrokenBeforeClaim) {
      return { ok: false, reason: 'no_broken_streak', message: '当前连签状态良好，无需补签' };
    }
    if (prevBroken > 0) {
      checkin.streakDays = prevBroken + 1;
      checkin.brokenStreakPrev = 0;
    } else if (isBrokenBeforeClaim) {
      checkin.streakDays = (checkin.streakDays || 0) + 1;
      checkin.checkedInDate = di.dateKey;
    }
    checkin.repairedInRound = true;
    return { ok: true, streakDays: checkin.streakDays, message: '补签成功！连签已恢复至 ' + checkin.streakDays + ' 天' };
  }

  // =========================================================
  // 2. 04 抽卡盲盒系统（隔离初始 4 件与 Day 7 橘猫；新手首抽锁定 SR 桌搭）
  // =========================================================
  function pickWeightedItem(candidates, unlockedSet, rand) {
    var totalWeight = 0;
    var weights = [];
    for (var i = 0; i < candidates.length; i += 1) {
      var w = unlockedSet[candidates[i].id] ? 1 : 3;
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

  function pullOneBlindBox(gacha, unlockedIds, poolItems, rng) {
    var rand = typeof rng === 'function' ? rng : Math.random;
    var allPool = Array.isArray(poolItems)
      ? poolItems.filter(function (it) { return it && it.source === 'gacha'; })
      : (Catalog ? Catalog.getGachaPoolItems() : []);
    var cfg = Catalog ? Catalog.GACHA_CONFIG : {
      firstPullIds: ['DP12', 'DP13', 'DP14'],
      duplicateShards: { N: 1, R: 3, SR: 10, SSR: 30 }
    };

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

    var unlockedSet = {};
    for (var u = 0; u < (unlockedIds || []).length; u += 1) {
      unlockedSet[unlockedIds[u]] = true;
    }

    var candidates = [];
    if (forcePoolIds) {
      candidates = allPool.filter(function (it) { return forcePoolIds.indexOf(it.id) !== -1; });
    }
    if (!candidates.length) {
      candidates = allPool.filter(function (it) { return it.rarity === rarity; });
    }
    if (!candidates.length) {
      candidates = allPool;
    }

    var picked = pickWeightedItem(candidates, unlockedSet, rand);
    var isDuplicate = !!unlockedSet[picked.id];
    var shardsGained = 0;
    if (isDuplicate) {
      shardsGained = (cfg.duplicateShards && cfg.duplicateShards[picked.rarity]) || 1;
      gacha.shards = (gacha.shards || 0) + shardsGained;
    } else if (Array.isArray(unlockedIds)) {
      unlockedIds.push(picked.id);
      unlockedSet[picked.id] = true;
    }

    var allCollected = true;
    for (var c = 0; c < allPool.length; c += 1) {
      if (!unlockedSet[allPool[c].id]) { allCollected = false; break; }
    }

    return {
      item: picked,
      rarity: picked.rarity,
      isNew: !isDuplicate,
      isDuplicate: isDuplicate,
      shardsGained: shardsGained,
      allCollected: allCollected
    };
  }

  function exchangeByShards(gacha, unlockedIds, itemId) {
    var item = Catalog ? Catalog.getItemById(itemId) : null;
    if (!item || item.source !== 'gacha') {
      return { ok: false, reason: 'not_exchangeable', message: '该物品不支持星尘兑换' };
    }
    if ((unlockedIds || []).indexOf(itemId) !== -1) {
      return { ok: false, reason: 'already_owned', message: '你已经拥有这件物品啦' };
    }
    var cost = (Catalog.GACHA_CONFIG.exchangeShards[item.rarity]) || 50;
    if ((gacha.shards || 0) < cost) {
      return { ok: false, reason: 'not_enough_shards', message: '星尘不足，还需要 ' + (cost - (gacha.shards || 0)) + ' 星尘' };
    }
    gacha.shards -= cost;
    unlockedIds.push(itemId);
    return { ok: true, item: item, cost: cost };
  }

  // =========================================================
  // 3. 后期消耗黑洞（桌搭工坊 / 小卖部：桌垫 / 印章 / 零食罐）
  // =========================================================
  function buyWorkbenchTheme(profile, themeId) {
    var theme = Catalog ? Catalog.getThemeById(themeId) : null;
    if (!theme || theme.id !== themeId) {
      return { ok: false, reason: 'not_found', message: '未找到该桌垫主题' };
    }
    if (profile.desk.ownedThemes.indexOf(themeId) !== -1) {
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
    if (profile.desk.ownedStamps.indexOf(stampId) !== -1) {
      profile.desk.selectedStamp = stampId;
      return { ok: true, equippedOnly: true, stamp: stamp, message: '已选用印章：' + stamp.name };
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
      lv: aff.lv,
      exp: aff.exp,
      leveledUp: leveledUp,
      quote: quote,
      message: leveledUp ? ('亲密度升至 Lv.' + aff.lv + '！解锁新语录~') : ('桌宠开心吃掉零食罐，亲密度 +1！')
    };
  }

  // =========================================================
  // 4. 02 图鉴宝箱(8个=1,120币) & 18项纯游玩成就(2,060币)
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
      if (unlocked.indexOf(it.id) !== -1) {
        ownedByCat[it.category] = (ownedByCat[it.category] || 0) + 1;
      }
    }

    var results = [];
    for (var m = 0; m < milestones.length; m += 1) {
      var ms = milestones[m];
      var total = totalsByCat[ms.category] || 1;
      var owned = ownedByCat[ms.category] || 0;
      var targetCount = Math.ceil(total * ms.ratio);
      var isClaimed = claimed.indexOf(ms.id) !== -1;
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
    if (metric === 'streakDays') return (p.checkin && p.checkin.streakDays) || 0;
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
      var reached = cur >= a.target || unlocked.indexOf(a.id) !== -1;
      var isClaimed = claimed.indexOf(a.id) !== -1;
      if (reached && unlocked.indexOf(a.id) === -1 && profile && profile.achievements && Array.isArray(profile.achievements.unlockedIds)) {
        profile.achievements.unlockedIds.push(a.id);
      }
      out.push({
        id: a.id,
        group: a.group,
        title: a.title,
        desc: a.desc,
        coins: a.coins,
        badge: a.badge || null,
        hidden: !!a.hidden,
        current: Math.min(cur, a.target),
        target: a.target,
        reached: reached,
        claimed: isClaimed,
        claimable: reached && !isClaimed
      });
    }
    return out;
  }

  function claimAchievement(profile, achId) {
    var list = evaluateAchievements(profile);
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === achId) {
        if (!list[i].claimable) return { ok: false, reason: 'not_claimable' };
        profile.achievements.claimedIds.push(achId);
        profile.coins = (profile.coins || 0) + list[i].coins;
        return { ok: true, coins: list[i].coins, title: list[i].title, badge: list[i].badge };
      }
    }
    return { ok: false, reason: 'not_found' };
  }

  // =========================================================
  // 5. 03 离线加盐哈希暗号 & 06 学霸段位
  // =========================================================
  function redeemSecretCode(rawCode, profile) {
    var cleaned = String(rawCode || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!cleaned) return { ok: false, reason: 'empty', message: '请输入暗号后再兑换' };
    var salt = Catalog ? Catalog.SECRET_CODE_SALT : 'vsr_salt_v1_';
    var hashed = fnv1aHex(salt + cleaned);
    var entries = Catalog ? Catalog.SECRET_CODE_HASHES : [];
    var matched = null;
    for (var i = 0; i < entries.length; i += 1) {
      if (entries[i].hash === hashed) {
        matched = entries[i];
        break;
      }
    }
    if (!matched) {
      return { ok: false, reason: 'invalid', message: '暗号不对哦，去博主主页最新笔记看看吧~' };
    }
    var redeemed = (profile && profile.growth && profile.growth.redeemedCodes) || [];
    if (redeemed.indexOf(matched.id) !== -1) {
      return { ok: false, reason: 'already_redeemed', message: '这个暗号你已经兑换过啦~' };
    }
    redeemed.push(matched.id);
    profile.coins = (profile.coins || 0) + matched.coins;
    if (matched.extraType === 'receipt_badge' && profile.growth) {
      profile.growth.receiptBadge = '头号学友';
    }
    if (matched.extraType === 'snack' && profile.avatar && profile.avatar.petId) {
      var pid = profile.avatar.petId;
      var aff = profile.avatar.petAffinity[pid] || { lv: 1, exp: 0 };
      aff.exp += 1;
      profile.avatar.petAffinity[pid] = aff;
    }
    return {
      ok: true,
      id: matched.id,
      coins: matched.coins,
      extraType: matched.extraType,
      extraLabel: matched.extraLabel,
      message: matched.msg
    };
  }

  function resolveStudyTier(totalMinutes) {
    var mins = Math.max(0, Math.floor(Number(totalMinutes) || 0));
    var tiers = Catalog ? Catalog.STUDY_TIERS : [{ min: 0, name: '自习萌新', receiptTag: '元气开卷新人', color: '#8C9B7C' }];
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
      receiptTag: current.receiptTag,
      color: current.color,
      nextName: next ? next.name : null,
      nextMin: next ? next.min : null,
      nextTierDiff: nextTierDiff,
      progress: progress
    };
  }

  // =========================================================
  // 6. 课间 5 分钟特调（00:00~04:00 本地时钟必出深夜温牛奶）& 目标倒数翻页立牌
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
    var isNew = list.indexOf(idx) === -1;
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
    fnv1aHex: fnv1aHex,
    markDailyStudyActivity: markDailyStudyActivity,
    getCheckinStatus: getCheckinStatus,
    claimDailyCheckin: claimDailyCheckin,
    claimDoubleByShare: claimDoubleByShare,
    repairStreakByShare: repairStreakByShare,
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
