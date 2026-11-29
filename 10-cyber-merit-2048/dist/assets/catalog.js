(function (global) {
  'use strict';

  // 12 阶好运合成词条树 (2^1 -> 2^12 = 4096)
  var TILES = [
    { lv: 1, val: 2, name: '早睡早起', bg: '#F5EFE6', fg: '#5C4A3E', border: '#E4D7C5', score: 0, firstMerit: 5 },
    { lv: 2, val: 4, name: '皮肤变好', bg: '#FDE2D6', fg: '#6E3829', border: '#F4C3AE', score: 4, firstMerit: 10 },
    { lv: 3, val: 8, name: '咖啡续命', bg: '#F3CFA8', fg: '#5A3316', border: '#E5B27E', score: 12, firstMerit: 15 },
    { lv: 4, val: 16, name: '方案一遍过', bg: '#F2B47E', fg: '#4F240A', border: '#E69755', score: 28, firstMerit: 25 },
    { lv: 5, val: 32, name: '偏财进账', bg: '#EA8D6A', fg: '#FFFDF8', border: '#DC714B', score: 64, firstMerit: 40 },
    { lv: 6, val: 64, name: '桃花盛开', bg: '#E46B84', fg: '#FFFDF8', border: '#F9B8C6', score: 140, firstMerit: 60 },
    { lv: 7, val: 128, name: '贵人相助', bg: '#D25263', fg: '#FFF7DC', border: '#F2C97D', score: 300, firstMerit: 90 },
    { lv: 8, val: 256, name: '暴富自由', bg: '#D9A13B', fg: '#2E1907', border: '#FFE49E', score: 640, firstMerit: 140 },
    { lv: 9, val: 512, name: '顶级上岸', bg: '#C98A1C', fg: '#FFFDF4', border: '#FFF0B8', score: 1350, firstMerit: 220 },
    { lv: 10, val: 1024, name: '紫气东来', bg: '#7E4BC2', fg: '#FFE9A3', border: '#F2C96B', score: 2800, firstMerit: 360 },
    { lv: 11, val: 2048, name: '天选锦鲤', bg: '#B51F29', bg2: '#E8B84B', fg: '#FFFCE8', border: '#FFF3C4', score: 6000, firstMerit: 666 },
    { lv: 12, val: 4096, name: '功德圆满', bg: '#1D1528', bg2: '#F7D36A', fg: '#FFFCE8', border: '#FFF3C4', score: 14000, firstMerit: 1000, secret: true }
  ];

  // 6 款木鱼皮肤 (对应 AIGC 3x2 网格 img/muyu-skins.png)
  var SKINS = [
    {
      id: 'rosewood',
      name: '紫檀木',
      theme: 'theme-rosewood',
      grid: [0, 0],
      cost: 0,
      unlockDesc: '初始默认拥有',
      perkDesc: '经典温润古木共振，均衡基准',
      bodyColor: '#6B2D1F',
      bodyDark: '#3E1810',
      accent: '#E5B962'
    },
    {
      id: 'cyber',
      name: '赛博霓虹',
      theme: 'theme-cyber',
      grid: [1, 0],
      cost: 0,
      unlockDesc: '累计敲击 108 次 或 合出「方案一遍过」',
      perkDesc: '心流双倍暴击率 20% → 25%',
      bodyColor: '#232842',
      bodyDark: '#111322',
      accent: '#00F0FF'
    },
    {
      id: 'lucky_cat',
      name: '招财猫',
      theme: 'theme-lucky_cat',
      grid: [2, 0],
      cost: 0,
      unlockDesc: '累计打卡 2 天 或 合出「桃花盛开」',
      perkDesc: '自由盘自然出 Lv2 概率 +6%',
      bodyColor: '#FFFDF8',
      bodyDark: '#F9E5C8',
      accent: '#FF6B4A'
    },
    {
      id: 'jade',
      name: '翡翠玉石',
      theme: 'theme-jade',
      grid: [0, 1],
      cost: 0,
      unlockDesc: '连签 7 天 或 合出「顶级上岸」或 节气当日登录',
      perkDesc: '每日免费「消业障」2 → 3 次',
      bodyColor: '#39B88E',
      bodyDark: '#0F6B50',
      accent: '#E8C472'
    },
    {
      id: 'golden_lotus',
      name: '鎏金莲华',
      theme: 'theme-golden_lotus',
      grid: [1, 1],
      cost: 1200,
      unlockDesc: '供奉 1,200 功德解锁',
      perkDesc: '心流顿悟时长 5.0 秒 → 6.5 秒',
      bodyColor: '#EBC26C',
      bodyDark: '#9C691F',
      accent: '#FFF1B8'
    },
    {
      id: 'star_nebula',
      name: '星河幻晶',
      theme: 'theme-star_nebula',
      grid: [2, 1],
      cost: 2500,
      requireLv: 11,
      unlockDesc: '曾合出「天选锦鲤」并供奉 2,500 功德',
      perkDesc: '自由盘「赐福召唤」消耗 20 → 15 功德',
      bodyColor: '#6D4AC9',
      bodyDark: '#271A59',
      accent: '#F2C97D'
    }
  ];

  // 4 款国潮木槌外观 (对应 AIGC 2x2 网格 img/mallets.png)
  var MALLETS = [
    { id: 'tassel', name: '红绳流苏槌', grid: [0, 0], cost: 400, desc: '朱砂红绳配鎏金流苏，敲击飘暖金星点' },
    { id: 'cyber_saber', name: '赛博光剑槌', grid: [1, 0], cost: 600, desc: '电光青能量尾迹，科技感敲击反馈' },
    { id: 'cat_paw', name: '招财猫爪槌', grid: [0, 1], cost: 700, desc: '软萌肉垫轻拍木鱼，附带清脆铃音' },
    { id: 'jade_ruyi', name: '白玉如意槌', grid: [1, 1], cost: 700, desc: '温润白玉金边如意，敲击绽放玉光涟漪' }
  ];

  // 5 件赛博祈福龛摆件 × 3 阶 = 15 级 (总消耗精确 8,200 功德)
  var SHRINE_ITEMS = [
    {
      id: 'incense',
      index: 0,
      name: '赛博电子香炉',
      grid: [0, 0],
      costs: [200, 400, 700],
      perkLabels: ['自动禅敲上限 20 分钟', '自动禅敲上限 25 分钟', '自动禅敲上限 30 分钟']
    },
    {
      id: 'toad',
      index: 1,
      name: '机械招财金蟾',
      grid: [1, 0],
      costs: [250, 450, 800],
      perkLabels: ['金色福签格功德 +10%', '金色福签格功德 +20%', '金色福签格功德 +35%']
    },
    {
      id: 'chime',
      index: 2,
      name: '流光锦鲤风铃',
      grid: [2, 0],
      costs: [300, 500, 850],
      perkLabels: ['三时辰签到功德 +5', '三时辰签到功德 +10', '三时辰签到功德 +18']
    },
    {
      id: 'brush',
      index: 3,
      name: '朱砂文昌笔架',
      grid: [0, 1],
      costs: [350, 550, 900],
      perkLabels: ['赐福召唤 5% 免消耗', '赐福召唤 10% 免消耗', '赐福召唤 15% 免消耗']
    },
    {
      id: 'stele',
      index: 4,
      name: '天选功德金碑',
      grid: [1, 1],
      costs: [400, 600, 950],
      perkLabels: ['解锁3:4祈福金框 · 首签+30功德', '解锁3:4祈福金框 · 首签+60功德', '满阶金框 · 首签+100功德']
    }
  ];

  // 7 日循环祈福签到奖励（首轮 Day 7 送限定翡翠玉石皮肤，第 2 轮起自动替换为高价值消耗品）
  var CHECKIN_CYCLE = [
    { day: 1, merit: 50, label: '+50 功德', extra: null },
    { day: 2, merit: 80, label: '+80 功德 · 消业障×1', extra: { cleanseTicket: 1 } },
    { day: 3, merit: 100, label: '+100 功德 · 移形换影×1', extra: { swapTickets: 1 } },
    { day: 4, merit: 120, label: '+120 功德 · 赐福券×2', extra: { blessTickets: 2 } },
    { day: 5, merit: 160, label: '+160 功德 · 点石成金×1', extra: { upgradeTickets: 1 } },
    { day: 6, merit: 200, label: '+200 功德 · 心流必爆券×1', extra: { flowGuarantee: 1 } },
    { day: 7, merit: 388, label: '+388 功德 · 翡翠玉石皮肤 · 锦鲤+2阶', extra: { koiGuarantee: true, unlockJade: true } }
  ];

  var CHECKIN_LOOP_DAY7 = {
    day: 7,
    merit: 260,
    label: '+260 功德 · 点石成金×1 · 移形换影×1',
    extra: { koiGuarantee: true, upgradeTickets: 1, swapTickets: 1 }
  };

  function getCheckinDayDef(round, day) {
    var d = Math.max(1, Math.min(7, Number(day) || 1));
    if (d === 7 && (Number(round) || 1) >= 2) return CHECKIN_LOOP_DAY7;
    return CHECKIN_CYCLE[d - 1];
  }

  // 图鉴分类集齐里程碑（50% / 100%）
  var COMPENDIUM_MILESTONES = [
    { id: 'tiles_50', need: 6, label: '词条图鉴 50% 宝箱', rewardDesc: '+80 功德 · 赐福券×1', merit: 80, blessTickets: 1 },
    { id: 'tiles_100', need: 12, label: '词条图鉴 100% 圆满宝箱', rewardDesc: '+300 功德 · 点石成金×2', merit: 300, upgradeTickets: 2 }
  ];

  // 极速赛 5 档宝箱阈值（用于结算临门一脚提示）
  var RUSH_TIERS = [
    { minScore: 0, reward: 35, name: '小吉木鱼盒' },
    { minScore: 500, reward: 55, name: '中吉福运盒' },
    { minScore: 1500, reward: 75, name: '大吉招财盒' },
    { minScore: 3000, reward: 95, name: '上上鎏金盒' },
    { minScore: 6000, reward: 115, name: '天选锦鲤盒' }
  ];

  function getRushTierInfo(score) {
    var sc = Math.max(0, Number(score) || 0);
    var idx = 0;
    for (var i = 0; i < RUSH_TIERS.length; i += 1) {
      if (sc >= RUSH_TIERS[i].minScore) idx = i;
    }
    var cur = RUSH_TIERS[idx];
    var next = idx + 1 < RUSH_TIERS.length ? RUSH_TIERS[idx + 1] : null;
    return {
      tierIndex: idx,
      name: cur.name,
      reward: cur.reward,
      nextName: next ? next.name : '',
      nextDiff: next ? Math.max(0, next.minScore - sc) : 0
    };
  }

  // 每日早/午/晚「三时辰敲一敲」轻补给
  var MEAL_SLOTS = [
    { id: 'morning', name: '早八续命茶', startHour: 7, endHour: 12, merit: 30, desc: '07:00–11:59 领 +30 功德' },
    { id: 'afternoon', name: '午休摸鱼符', startHour: 12, endHour: 18, merit: 30, blessTickets: 1, desc: '12:00–17:59 领 +30 功德 & 赐福券×1' },
    { id: 'evening', name: '睡前安神香', startHour: 18, endHour: 24, merit: 40, cleanseTicket: 1, desc: '18:00–23:59 领 +40 功德 & 消业障×1' }
  ];

  // 精确 20 项纯玩法成就 (总计 2,000 功德，含阶梯链 prevId 渐进解锁)
  var ACHIEVEMENTS = [
    { id: 'tap_108', cat: '敲击修行', chain: 'tap', title: '初听木鱼声', desc: '累计敲击木鱼 108 次', metric: 'totalTaps', target: 108, merit: 30 },
    { id: 'tap_1k', cat: '敲击修行', chain: 'tap', prevId: 'tap_108', title: '禅敲千响', desc: '累计敲击木鱼 1,000 次', metric: 'totalTaps', target: 1000, merit: 60 },
    { id: 'tap_5k', cat: '敲击修行', chain: 'tap', prevId: 'tap_1k', title: '万事不内耗', desc: '累计敲击木鱼 5,000 次', metric: 'totalTaps', target: 5000, merit: 120 },
    { id: 'tap_10k', cat: '敲击修行', chain: 'tap', prevId: 'tap_5k', title: '电子敲木宗师', desc: '累计敲击木鱼 10,000 次', metric: 'totalTaps', target: 10000, merit: 200 },

    { id: 'flow_1', cat: '心流连击', chain: 'flow', title: '心如止水', desc: '首次进入心流顿悟态', metric: 'flowCount', target: 1, merit: 30 },
    { id: 'flow_15', cat: '心流连击', chain: 'flow', prevId: 'flow_1', title: '顿悟常客', desc: '累计进入心流顿悟态 15 次', metric: 'flowCount', target: 15, merit: 80 },

    { id: 'lv_4', cat: '合成阶梯', chain: 'lv', title: '方案一遍过', desc: '合成出 Lv4「方案一遍过」', metric: 'maxUnlockedLv', target: 4, merit: 30 },
    { id: 'lv_8', cat: '合成阶梯', chain: 'lv', prevId: 'lv_4', title: '暴富预备役', desc: '合成出 Lv8「暴富自由」', metric: 'maxUnlockedLv', target: 8, merit: 80 },
    { id: 'lv_10', cat: '合成阶梯', chain: 'lv', prevId: 'lv_8', title: '紫气东来', desc: '合成出 Lv10「紫气东来」', metric: 'maxUnlockedLv', target: 10, merit: 130 },
    { id: 'lv_11', cat: '合成阶梯', chain: 'lv', prevId: 'lv_10', title: '天选锦鲤', desc: '合成出 Lv11「天选锦鲤(2048)」', metric: 'maxUnlockedLv', target: 11, merit: 220 },
    { id: 'lv_12', cat: '合成阶梯', chain: 'lv', prevId: 'lv_11', title: '功德大圆满', desc: '合成出隐藏 Lv12「功德圆满(4096)」', metric: 'maxUnlockedLv', target: 12, merit: 260 },

    { id: 'clean_10', cat: '破局技巧', title: '业障退散', desc: '累计使用「消业障」10 次', metric: 'cleanseCount', target: 10, merit: 60 },
    { id: 'cloud_10', cat: '破局技巧', title: '拨云见日', desc: '累计驱散「水逆乌云」10 次', metric: 'cloudCleared', target: 10, merit: 80 },
    { id: 'prop_10', cat: '破局技巧', title: '妙手生花', desc: '累计使用「移形换影」或「点石成金」10 次', metric: 'propUsed', target: 10, merit: 80 },

    { id: 'skin_4', cat: '长线收集', title: '百变木鱼', desc: '解锁 4 款木鱼皮肤', metric: 'skinCount', target: 4, merit: 80 },
    { id: 'shrine_5', cat: '长线收集', chain: 'shrine', title: '祈福初成', desc: '赛博祈福龛累计升级 5 阶', metric: 'shrineSum', target: 5, merit: 60 },
    { id: 'shrine_15', cat: '长线收集', chain: 'shrine', prevId: 'shrine_5', title: '满堂生辉', desc: '赛博祈福龛全部升满 15 阶', metric: 'shrineSum', target: 15, merit: 150 },
    { id: 'sign_18', cat: '长线收集', title: '半壁签文', desc: '收集 18 条不同的今日运势签', metric: 'uniqueSigns', target: 18, merit: 90 },
    { id: 'streak_7', cat: '长线收集', title: '七日禅定', desc: '连续打卡签到达到 7 天', metric: 'maxStreakDays', target: 7, merit: 100 },

    { id: 'daily_3', cat: '同题竞技', title: '同题常胜客', desc: '累计完成 3 次「今日同题福运赛」', metric: 'dailyPlayed', target: 3, merit: 60 }
  ];

  // 8 阶修行境界称号
  var TITLES = [
    { minAch: 0, title: '初入赛博门' },
    { minAch: 2, title: '摸鱼敲木人' },
    { minAch: 5, title: '焦虑清零师' },
    { minAch: 8, title: '福运合成家' },
    { minAch: 11, title: '功德修行者' },
    { minAch: 14, title: '赛博活锦鲤' },
    { minAch: 17, title: '人间许愿池' },
    { minAch: 20, title: '天选锦鲤本鲤' }
  ];

  // 个人主页简介「关注领礼包码」纯离线双哈希库（精简为 1 个全量福利大礼包，源码严禁存放明文口令）
  var GIFT_CATALOG = [
    {
      id: 'GIFT_FOLLOW_MAIN',
      hash: '89829f70_27324c34',
      name: '个人主页关注全套大礼包',
      desc: '+688 功德 · 消业障×2 · 移形换影×1 · 点石成金×1 · 赐福券×3 · 补签福卡×1 · 招财猫皮肤直通 · 限定角标「头号有缘人」',
      reward: {
        merit: 688,
        cleanseTicket: 2,
        swapTickets: 1,
        upgradeTickets: 1,
        blessTickets: 3,
        makeupCard: 1,
        unlockSkin: 'lucky_cat',
        dupSkinMerit: 80,
        fanBadge: true
      }
    }
  ];

  // 36 条离线正向治愈签文 (COMMON / GOOD / SUPER / KOI_SSR 各 9 条)
  var FORTUNES = {
    COMMON: [
      { id: 'F01', title: '松弛有度', yi: '准点关电脑、喝杯热拿铁', ji: '替明天提前焦虑', text: '你已经做得很好了，今天允许自己慢半拍，世界不会因为你喘口气就停转。' },
      { id: 'F02', title: '小满胜万全', yi: '早睡半小时、夸自己一句', ji: '和别人比进度条', text: '不必事事满分，能稳稳照顾好今天的心情，就已经赢过绝大多数烦恼。' },
      { id: 'F03', title: '微风拂面', yi: '下楼晒十分钟太阳', ji: '反复内耗复盘', text: '把纠结交给晚风，你只管往前走，路上总有不期而遇的小糖果。' },
      { id: 'F04', title: '电量回满', yi: '吃一顿热乎饭、听老歌', ji: '熬夜刷手机到两点', text: '先把自己养得气血充足，好运才愿意顺着好气色敲开你的门。' },
      { id: 'F05', title: '顺水行舟', yi: '先干完最小的一件事', ji: '完美主义卡住开头', text: '完成比完美更重要，迈出第一步的瞬间，80% 的阻力就自动消失了。' },
      { id: 'F06', title: '平安喜乐', yi: '整理桌面、多喝温水', ji: '为无关紧要的人动气', text: '你的注意力很贵，只留给喜欢的事、顺眼的人和亮闪闪的未来。' },
      { id: 'F07', title: '慢火煨汤', yi: '认真吃早饭、伸个懒腰', ji: '催促结果立刻发生', text: '所有扎根的时光都不是白费，你正在悄悄长出接住大好运的底气。' },
      { id: 'F08', title: '轻舟已过', yi: '删掉一张废截图、放空', ji: '翻旧账为难自己', text: '昨天的雨淋不到今天的你，甩甩衣袖，轻装上阵最自在。' },
      { id: 'F09', title: '日日是好日', yi: '买一束小花或一杯奶茶', ji: '委屈自己强行合群', text: '愉悦自己永远是头等大事，你开心起来的样子，自带吸好运磁场。' }
    ],
    GOOD: [
      { id: 'F10', title: '灵感泉涌', yi: '大胆提想法、立刻记笔记', ji: '怀疑自己不够好', text: '困扰你几天的卡点今天会突然松动，那个绝妙解法正在路上。' },
      { id: 'F11', title: '绿灯一路', yi: '主动推进项目、约见面', ji: '犹豫观望错失时机', text: '今天节奏出奇地顺，地铁刚好赶上，消息刚好秒回，好事正排队打卡。' },
      { id: 'F12', title: '桃花微醺', yi: '穿亮色衣服、微笑打招呼', ji: '宅着把门全关紧', text: '你的真诚与松弛格外迷人，今天容易收到意料之外的善意与偏爱。' },
      { id: 'F13', title: '小财入袋', yi: '盘点账单、开启小储蓄', ji: '情绪化冲动买闲置', text: '一笔意想不到的小惊喜或省钱好价正在靠近，钱包今天心情很不错。' },
      { id: 'F14', title: '逢考必顺', yi: '复盘错题、默背关键词', ji: '临阵慌乱怀疑积累', text: '你写过的每一笔都不会白费，考场和会议室里，重点会主动向你招手。' },
      { id: 'F15', title: '化繁为简', yi: '断舍离三件旧物、列清单', ji: '同时开十个窗口', text: '抓大放小，今天你的专注力像开了倍速，杂事一件件丝滑划掉。' },
      { id: 'F16', title: '喜讯在途', yi: '保持手机有电、开心等回复', ji: '预设最坏结果', text: '你心心念念的那件事正在暗中转向好的一面，再给它一点点发酵时间。' },
      { id: 'F17', title: '气场全开', yi: '抬头挺胸发言、果断拍板', ji: '过度谦虚藏起锋芒', text: '今天特别适合展示实力，大大方方亮出底牌，欣赏你的人正在看。' },
      { id: 'F18', title: '知音相逢', yi: '回复老朋友、真诚夸人', ji: '闷头单打独斗', text: '轻声开口求助或分享，往往会收获一句点醒全局的贵人妙语。' }
    ],
    SUPER: [
      { id: 'F19', title: '方案一遍过', yi: '自信交稿、推进关键节点', ji: '自我设限反复修改', text: '甲方老板齐点头，今天你的专业度与运气双双在线，提交即定稿！' },
      { id: 'F20', title: '财源滚滚来', yi: '谈加薪报价、拓展副业', ji: '低估自己的劳动价值', text: '财富偏爱清醒又行动派的人，你的专业和口碑正在加速变成真金白银。' },
      { id: 'F21', title: '贵人提灯', yi: '积极社交、展示代表作', ji: '害羞错失露脸机会', text: '关键时刻自有人为你搭桥引路，你曾释放的善意正变成回旋镖飞回来。' },
      { id: 'F22', title: '上岸在望', yi: '稳住节奏冲刺最后一公里', ji: '半场开香槟松懈', text: '披星戴月走过的路，终会繁花遍地；胜利的岸边已经隐约亮起灯塔！' },
      { id: 'F23', title: '万事胜意', yi: '开启新计划、许下大愿望', ji: '被小插曲破坏好心情', text: '不仅事事顺遂，结果还会比你悄悄期待的还要更好那么一点点。' },
      { id: 'F24', title: '水逆全退散', yi: '重启卡壳任务、大胆试新', ji: '停留在旧遗憾里', text: '乌云彻底散场，接下来一整周都是你的主场，放手去赢！' },
      { id: 'F25', title: '双喜临门', yi: '分享快乐、请朋友喝杯茶', ji: '一个人默默扛所有', text: '事业与生活双向奔赴，好消息不止一个，记得腾出双手接住！' },
      { id: 'F26', title: '步步生花', yi: '坚定选择、忠于内心热爱', ji: '听风就是雨左右摇摆', text: '你走的每一步都在算数，哪怕看似绕远的路，最后也开满了鲜花。' },
      { id: 'F27', title: '鸿运当头', yi: '抢票抽签、提交重要申请', ji: '畏首畏尾不敢出手', text: '今天欧气值拉满，大胆去碰你想碰的机会，幸运女神正站在你这边！' }
    ],
    KOI_SSR: [
      { id: 'F28', title: '天选锦鲤', yi: '大胆许愿、发笔记接福', ji: '低调藏起你的好手气', text: '万里挑一的鎏金锦鲤跃入掌心！所求皆如愿，所行化坦途，今年好事归你！' },
      { id: 'F29', title: '紫气东来', yi: '拍板大事、开启新篇章', ji: '小看自己的长期潜力', text: '蓄力已久的质变时刻降临，名利、口碑与内心的安稳正同步向你奔来。' },
      { id: 'F30', title: '暴富自由', yi: '搞钱复利、犒劳努力的自己', ji: '焦虑金钱匮乏', text: '正财稳健、偏财惊喜，你的账户余额与生活底气将一起漂亮起飞！' },
      { id: 'F31', title: '顶级上岸', yi: '迎接高光时刻、拥抱新起点', ji: '怀疑自己配不配得上', text: '所有深夜的坚持都换来了最亮眼的回响——恭喜你，稳稳站上更辽阔的山顶！' },
      { id: 'F32', title: '金玉满堂', yi: '珍惜当下、把好运传给闺蜜', ji: '忘记为自己鼓掌', text: '爱意、健康与丰盛把你稳稳托住，你只管发光，剩下的交给好运安排。' },
      { id: 'F33', title: '得偿所愿', yi: '给未来写一句话、庆祝胜利', ji: '停在过去的焦虑惯性里', text: '念念不忘必有回响，你曾在心里默默许过的那个大愿望，正在加速兑现！' },
      { id: 'F34', title: '扶摇直上', yi: '挑战更高目标、跨界跃迁', ji: '被舒适区锁住视野', text: '借风而起，直上九万里！别怕步子迈得大，你的实力完全接得住这份璀璨。' },
      { id: 'F35', title: '诸愿圆成', yi: '记录今日高光、感恩一路同行', ji: '吝啬对自己的偏爱', text: '事业顺、钱包鼓、睡眠香、头发密——四喜齐聚，今天的你无敌顺遂！' },
      { id: 'F36', title: '锦鲤护体', yi: '微笑迎好运、分享给在乎的人', ji: '再为小事皱一次眉', text: '鎏金光环全天候护航，坏情绪自动弹开，所有美好都精准降落在你身边！' }
    ]
  };

  var RARITY_META = {
    COMMON: { code: 'COMMON', name: '普通签', sub: '顺遂小确幸', rank: 1, bg: '#FBF6EC', fg: '#4F3A2B', accent: '#C49A52' },
    GOOD: { code: 'GOOD', name: '吉签', sub: '好事将近', rank: 2, bg: '#FDF4E8', fg: '#5D2A24', accent: '#C9483B' },
    SUPER: { code: 'SUPER', name: '上上签', sub: '诸事皆宜', rank: 3, bg: '#A9242B', fg: '#FFF6DE', accent: '#F2C97D' },
    KOI_SSR: { code: 'KOI_SSR', name: '隐藏鎏金锦鲤签', sub: '天选顺遂', rank: 4, bg: '#1D1418', fg: '#FFE9A3', accent: '#F5C451' }
  };

  // 28 条浮动减压飘字库
  var FLOAT_TEXTS = {
    daily: [
      '功德 +1', '焦虑 -1', '水逆退散', '发量 +1', '内耗清零', '烦恼 -1',
      '心情 +1', '黑眼圈 -1', '颈椎放松', '早睡buff', '嘴角上扬', '电量回满',
      '松弛感 +1', '拖延症 -1', '好运蓄能', '元气 +1'
    ],
    work: [
      '方案一遍过', '甲方不改稿', '准点下班', 'DDL退散',
      '面试必过', '论文速通', '考的全会', '代码零Bug'
    ],
    crit: [
      '功德 +2 · 心如止水', '暴富进度 +1%', '锦鲤附体!', '紫气东来 +2'
    ]
  };

  // 2026-2028 二十四节气阳历表 (精选常用完整节气)
  var SOLAR_TERMS = {
    '2026-02-04': '立春', '2026-02-18': '雨水', '2026-03-05': '惊蛰', '2026-03-20': '春分',
    '2026-04-05': '清明', '2026-04-20': '谷雨', '2026-05-05': '立夏', '2026-05-21': '小满',
    '2026-06-05': '芒种', '2026-06-21': '夏至', '2026-07-07': '小暑', '2026-07-23': '大暑',
    '2026-08-07': '立秋', '2026-08-23': '处暑', '2026-09-07': '白露', '2026-09-23': '秋分',
    '2026-10-08': '寒露', '2026-10-23': '霜降', '2026-11-07': '立冬', '2026-11-22': '小雪',
    '2026-12-07': '大雪', '2026-12-22': '冬至', '2027-01-05': '小寒', '2027-01-20': '大寒',
    '2027-02-04': '立春', '2027-03-21': '春分', '2027-05-06': '立夏', '2027-06-21': '夏至',
    '2027-08-07': '立秋', '2027-09-23': '秋分', '2027-11-07': '立冬', '2027-12-22': '冬至'
  };

  // 10 套无黑话用户发笔记文案模板 (末尾空一行 + 唯一 #赛博木鱼好运合成签)
  var NOTE_TEMPLATES = [
    {
      title: '接好运！今日摇出{rarityName}',
      content: '一边敲赛博木鱼把焦虑敲走，一边在 4×4 棋盘合出「{maxTile}」！摇出今日专属「{signTitle}」，把这份好运也分给刷到的你~\n\n#赛博木鱼好运合成签'
    },
    {
      title: '工位敲木鱼解压也太上头了',
      content: '烦躁的时候连敲几十下听着紫檀木鱼声瞬间平静下来，顺手滑出「{maxTile}」摇到「{signTitle}」，今天肯定诸事顺遂！\n\n#赛博木鱼好运合成签'
    },
    {
      title: '终于合出2048天选锦鲤啦！',
      content: '满屏金色锦鲤游出来的那一秒鸡皮疙瘩都起来了！摇出隐藏鎏金锦鲤签「{signTitle}」，祝大家今天都能狠狠接好运~\n\n#赛博木鱼好运合成签'
    },
    {
      title: '今日日签：{signTitle}',
      content: '打卡第 {streak} 天，今日合出「{maxTile}」喜提 {rarityName}！这张国潮烫金签面好精致，直接存下来当今天的手机壁纸~\n\n#赛博木鱼好运合成签'
    },
    {
      title: '今日同题赛你拿了多少分？',
      content: '刚打了今天的同题福运赛拿了 {dailyScore} 分！大家都是一样的开局和步数，敢不敢来评论区同题比一比~\n\n#赛博木鱼好运合成签'
    },
    {
      title: '招财猫木鱼敲起来好脆呀',
      content: '刚解锁了奶油招财猫木鱼皮肤，叮咚叮咚的太可爱了！今天棋盘最高合出「{maxTile}」，摇到「{signTitle}」分享好运~\n\n#赛博木鱼好运合成签'
    },
    {
      title: '把赛博祈福龛升满级太有成就感',
      content: '每天敲木鱼攒功德，终于把电子香炉、招财金蟾和锦鲤风铃一点点点亮啦！今日运势签「{signTitle}」收好~\n\n#赛博木鱼好运合成签'
    },
    {
      title: '今天合出「{maxTile}」啦！',
      content: '差点卡住的时候用移形换影换了两个位置直接连环合出「{maxTile}」！成功拿下 {rarityName}「{signTitle}」，这签文写得太暖心了~\n\n#赛博木鱼好运合成签'
    },
    {
      title: '翡翠玉石木鱼声音好空灵',
      content: '换上清韵宋瓷玉石皮肤挂着自动禅敲放空了一会儿，又把今日日签升到了「{signTitle}」，满满的仪式感~\n\n#赛博木鱼好运合成签'
    },
    {
      title: '分享一张今日份正向好运签',
      content: '今日宜放轻松、忌过度内耗！刚在棋盘合出「{maxTile}」摇到「{signTitle}」，评论区一起接个好运吧~\n\n#赛博木鱼好运合成签'
    }
  ];

  // =========================================================
  // 确定性 PRNG 与哈希工具 (纯 ES2017，兼容 Chrome 61)
  // =========================================================
  function mulberry32(seed) {
    var a = seed >>> 0;
    return {
      next: function () {
        a = (a + 0x6D2B79F5) >>> 0;
        var t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      },
      getState: function () { return a >>> 0; },
      setState: function (st) { a = (st >>> 0); }
    };
  }

  function hashFNV1a(str) {
    var h = 2166136261;
    var s = String(str || '');
    for (var i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function hashDJB2(str) {
    var h = 5381;
    var s = String(str || '');
    for (var i = 0; i < s.length; i += 1) {
      h = (((h << 5) + h) + s.charCodeAt(i)) >>> 0;
    }
    return h >>> 0;
  }

  function toHex8(num) {
    return (num >>> 0).toString(16).padStart(8, '0');
  }

  function hashGiftCode(rawCode) {
    var normalized = String(rawCode || '').replace(/\s+/g, '').toUpperCase();
    if (!normalized) return '';
    var h1 = toHex8(hashFNV1a('CMUYU_GIFT_A_2026_' + normalized));
    var h2 = toHex8(hashDJB2('CMUYU_GIFT_B_913_' + normalized));
    return h1 + '_' + h2;
  }

  // 北京时间日期工具 (UTC+8)
  function getBeijingDateKey(nowMs) {
    var ms = typeof nowMs === 'number' ? nowMs : Date.now();
    var bj = new Date(ms + 8 * 3600 * 1000);
    var y = bj.getUTCFullYear();
    var m = String(bj.getUTCMonth() + 1).padStart(2, '0');
    var d = String(bj.getUTCDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function getBeijingMonthKey(nowMs) {
    return getBeijingDateKey(nowMs).slice(0, 7);
  }

  function getBeijingHour(nowMs) {
    var ms = typeof nowMs === 'number' ? nowMs : Date.now();
    var bj = new Date(ms + 8 * 3600 * 1000);
    return bj.getUTCHours();
  }

  function getPrevDateKey(dateKey) {
    if (!dateKey || dateKey.length !== 10) return '';
    var parts = dateKey.split('-');
    var utc = Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])) - 86400000;
    var d = new Date(utc);
    var y = d.getUTCFullYear();
    var m = String(d.getUTCMonth() + 1).padStart(2, '0');
    var day = String(d.getUTCDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function getTileByLv(lv) {
    var idx = Math.max(1, Math.min(TILES.length, Math.round(lv || 1))) - 1;
    return TILES[idx];
  }

  function getSkinById(id) {
    for (var i = 0; i < SKINS.length; i += 1) {
      if (SKINS[i].id === id) return SKINS[i];
    }
    return SKINS[0];
  }

  function getMalletById(id) {
    for (var i = 0; i < MALLETS.length; i += 1) {
      if (MALLETS[i].id === id) return MALLETS[i];
    }
    return null;
  }

  function getFortuneById(fid) {
    var keys = Object.keys(FORTUNES);
    for (var i = 0; i < keys.length; i += 1) {
      var arr = FORTUNES[keys[i]];
      for (var j = 0; j < arr.length; j += 1) {
        if (arr[j].id === fid) return arr[j];
      }
    }
    return FORTUNES.COMMON[0];
  }

  function getSolarTerm(dateKey) {
    return SOLAR_TERMS[dateKey] || '';
  }

  global.CyberMuyuCatalog = {
    TILES: TILES,
    SKINS: SKINS,
    MALLETS: MALLETS,
    SHRINE_ITEMS: SHRINE_ITEMS,
    CHECKIN_CYCLE: CHECKIN_CYCLE,
    CHECKIN_LOOP_DAY7: CHECKIN_LOOP_DAY7,
    getCheckinDayDef: getCheckinDayDef,
    COMPENDIUM_MILESTONES: COMPENDIUM_MILESTONES,
    RUSH_TIERS: RUSH_TIERS,
    getRushTierInfo: getRushTierInfo,
    MEAL_SLOTS: MEAL_SLOTS,
    ACHIEVEMENTS: ACHIEVEMENTS,
    TITLES: TITLES,
    GIFT_CATALOG: GIFT_CATALOG,
    FORTUNES: FORTUNES,
    RARITY_META: RARITY_META,
    FLOAT_TEXTS: FLOAT_TEXTS,
    SOLAR_TERMS: SOLAR_TERMS,
    NOTE_TEMPLATES: NOTE_TEMPLATES,
    mulberry32: mulberry32,
    hashFNV1a: hashFNV1a,
    hashDJB2: hashDJB2,
    hashGiftCode: hashGiftCode,
    getBeijingDateKey: getBeijingDateKey,
    getBeijingMonthKey: getBeijingMonthKey,
    getBeijingHour: getBeijingHour,
    getPrevDateKey: getPrevDateKey,
    getTileByLv: getTileByLv,
    getSkinById: getSkinById,
    getMalletById: getMalletById,
    getFortuneById: getFortuneById,
    getSolarTerm: getSolarTerm
  };
}(window));
