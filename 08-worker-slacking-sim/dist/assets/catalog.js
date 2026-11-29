(function (global) {
  'use strict';

  // 12 交互骨架 × 2 套热梗换皮 = 24 个独立职场场景
  // skeleton 取值:
  //   'switch' | 'timing' | 'voiceWait' | 'resist' | 'mash' | 'dodge'
  //   'holdBalance' | 'maze' | 'erase' | 'swipeReject' | 'freeze' | 'spotReal'
  var SCENES = [
    // 1. 单点秒切
    {
      id: 'S01', skeleton: 'switch', cmd: '秒切报表！', baseTime: 4.6,
      roleKey: 'boss_serious', roleAltKey: 'boss_sneaky', propKey: 'laptop',
      flavor: '看猫片被老板盯上了', fakeScreen: 'EXCEL 季度复盘表', realScreen: '🐱 吸猫摸鱼中...',
      tagGroup: 'slack', meltLine: '我不装了！我就是在看猫！'
    },
    {
      id: 'S13', skeleton: 'switch', cmd: '秒切工作！', baseTime: 4.5,
      roleKey: 'hr_smile', roleAltKey: 'hr_smile', propKey: 'phone',
      flavor: '笑面虎 HR 巡逻工位', fakeScreen: '企业文化学习文档', realScreen: '📱 刷小红书种草...',
      tagGroup: 'slack', meltLine: '看一眼小红书怎么了？！'
    },
    // 2. 精准卡点
    {
      id: 'S02', skeleton: 'timing', cmd: '卡点下班！', baseTime: 4.4,
      roleKey: 'guard', roleAltKey: 'boss_sneaky', propKey: 'punch_machine',
      flavor: '18:00:00 准点指纹打卡', targetLabel: '18:00:00', unit: 'time',
      tagGroup: 'calm', meltLine: '早退！早退！打卡机砸了！'
    },
    {
      id: 'S14', skeleton: 'timing', cmd: '准点抢饭！', baseTime: 4.3,
      roleKey: 'colleague_gossip', roleAltKey: 'colleague_gossip', propKey: 'microwave',
      flavor: '微波炉 00:00 准点「叮」取出', targetLabel: '00:00 叮', unit: 'heat',
      tagGroup: 'calm', meltLine: '抢不到热饭这班上不了一点！'
    },
    // 3. 克制+抢答
    {
      id: 'S03', skeleton: 'voiceWait', cmd: '秒回收到！', baseTime: 4.8,
      roleKey: 'client', roleAltKey: 'client', propKey: 'phone',
      flavor: '等甲方 59 秒语音彻底停再回', actionBtn: '收到！马上改',
      midBait: '哦对了字体放大同时缩小！',
      tagGroup: 'calm', meltLine: '您自己听 60 条空白语音吧！'
    },
    {
      id: 'S15', skeleton: 'voiceWait', cmd: '等发完回！', baseTime: 4.7,
      roleKey: 'boss_serious', roleAltKey: 'boss_sneaky', propKey: 'laptop',
      flavor: '老板“正在输入…”停了再秒回', actionBtn: '好的老板收到！',
      midBait: '还有一件事明天早会讲！',
      tagGroup: 'calm', meltLine: '正在输入半小时就发了个「？」！'
    },
    // 4. 克制忍耐
    {
      id: 'S04', skeleton: 'resist', cmd: '别回怼！', baseTime: 4.2,
      roleKey: 'colleague_toxic', roleAltKey: 'colleague_toxic', propKey: 'keyboard',
      flavor: '奇葩同事群里甩锅 @你', trapText: '回怼：你放屁！',
      baitText: '点击领5万年终奖！', calmText: '微笑忍住',
      tagGroup: 'calm', meltLine: '这锅你自己背回家炖汤吧！'
    },
    {
      id: 'S16', skeleton: 'resist', cmd: '装死别回！', baseTime: 4.2,
      roleKey: 'boss_sneaky', roleAltKey: 'boss_sneaky', propKey: 'phone',
      flavor: '凌晨两点老板问「睡了吗？」', trapText: '已读秒回：在的！',
      baitText: '点击看加薪通知！', calmText: '假装已睡着',
      tagGroup: 'calm', meltLine: '两点发消息你自己不睡吗？！'
    },
    // 5. 疯狂连点
    {
      id: 'S05', skeleton: 'mash', cmd: '狂记笔记！', baseTime: 4.5,
      roleKey: 'boss_serious', roleAltKey: 'boss_serious', propKey: 'keyboard',
      flavor: '老板画大饼，假装狂敲记笔记', targetTaps: 14,
      buzzwords: ['赋能', '抓手', '底层逻辑', '颗粒度', '闭环', '拉通', '复盘'],
      tagGroup: 'speed', meltLine: '我一个字也没听进去！！！'
    },
    {
      id: 'S17', skeleton: 'mash', cmd: '狂抢车票！', baseTime: 4.5,
      roleKey: 'worker_sweat', roleAltKey: 'worker_sweat', propKey: 'ticket',
      flavor: '周五 17:58 狂点候补回家高铁', targetTaps: 14,
      buzzwords: ['候补+1', '刷新中', '冲啊', '有余票', '快出票', '我要回家'],
      tagGroup: 'speed', meltLine: '抢不到票我就在工位过周末！'
    },
    // 6. 左右滑躲避
    {
      id: 'S06', skeleton: 'dodge', cmd: '躲大饼！', baseTime: 4.6,
      roleKey: 'boss_sneaky', roleAltKey: 'boss_sneaky', propKey: 'pie_normal',
      flavor: '左右滑动躲避老板画的大饼', hazardText: '明年上市', bonusText: '下午茶',
      tagGroup: 'speed', meltLine: '饼太噎人，先发工资！'
    },
    {
      id: 'S18', skeleton: 'dodge', cmd: '躲加班卡！', baseTime: 4.6,
      roleKey: 'hr_smile', roleAltKey: 'hr_smile', propKey: 'pie_gold',
      flavor: '躲开 HR 派发的周末志愿加班卡', hazardText: '志愿加班', bonusText: '调休券',
      tagGroup: 'speed', meltLine: '谁爱志愿谁去，我要双休！'
    },
    // 7. 长按稳控
    {
      id: 'S07', skeleton: 'holdBalance', cmd: '稳住信号！', baseTime: 4.6,
      roleKey: 'guard', roleAltKey: 'guard', propKey: 'toilet_paper',
      flavor: '带薪如厕举高手机稳住 5G 信号', btnLabel: '按住举高手机',
      tagGroup: 'slack', meltLine: '上个厕所还要写周报吗？！'
    },
    {
      id: 'S19', skeleton: 'holdBalance', cmd: '憋住吸管！', baseTime: 4.5,
      roleKey: 'hr_smile', roleAltKey: 'hr_smile', propKey: 'coffee',
      flavor: '行政路过，控制力度别吸出声', btnLabel: '按住轻吸奶茶',
      tagGroup: 'slack', meltLine: '喝口冰美式续命怎么你了！'
    },
    // 8. 迷宫走位
    {
      id: 'S08', skeleton: 'maze', cmd: '避开八卦！', baseTime: 4.8,
      roleKey: 'colleague_gossip', roleAltKey: 'colleague_gossip', propKey: 'coffee',
      flavor: '端冰美式绕过同事八卦雷达回工位', hazardLabel: '听说你俩…',
      tagGroup: 'slack', meltLine: '别拉着我聊天了我要回工位！'
    },
    {
      id: 'S20', skeleton: 'maze', cmd: '绕开需求！', baseTime: 4.8,
      roleKey: 'pm_pie', roleAltKey: 'pm_pie', propKey: 'folder',
      flavor: '下班前绕开迎面抱急件走来的 PM', hazardLabel: '就改一行…',
      tagGroup: 'slack', meltLine: '下班了别拿着文件夹追我！'
    },
    // 9. 涂抹擦除（新增）
    {
      id: 'S21', skeleton: 'erase', cmd: 'P掉老板！', baseTime: 4.4,
      roleKey: 'boss_serious', roleAltKey: 'boss_sneaky', propKey: 'phone',
      flavor: '发朋友圈前，手速涂抹 P 掉入镜老板', eraseLabel: '涂抹擦除老板身影',
      tagGroup: 'slack', meltLine: '连发个自拍背景里都有老板！'
    },
    {
      id: 'S22', skeleton: 'erase', cmd: '擦掉辞职信！', baseTime: 4.4,
      roleKey: 'worker_sweat', roleAltKey: 'worker_sweat', propKey: 'laptop',
      flavor: '发周报前涂掉误打的「我想辞职」', eraseLabel: '涂抹抹掉敏感草稿',
      tagGroup: 'calm', meltLine: '手滑发出去了那就真辞了吧！'
    },
    // 10. 滑块拒接（新增）
    {
      id: 'S23', skeleton: 'swipeReject', cmd: '划走团建！', baseTime: 4.3,
      roleKey: 'hr_smile', roleAltKey: 'hr_smile', propKey: 'folder',
      flavor: '把「周六免费爬山团建」左滑进垃圾桶', cardTitle: '周六团建：爬山8小时',
      tagGroup: 'calm', meltLine: '周六爬山不如让我直接躺平！'
    },
    {
      id: 'S24', skeleton: 'swipeReject', cmd: '划走白嫖！', baseTime: 4.3,
      roleKey: 'client', roleAltKey: 'client', propKey: 'pie_normal',
      flavor: '把甲方「顺便免费改十版」滑进垃圾桶', cardTitle: '顺便再免费改一版呗',
      tagGroup: 'calm', meltLine: '预算三百块要五百强效果？！'
    },
    // 11. 装死静止（新增）
    {
      id: 'S25', skeleton: 'freeze', cmd: '别动隐身！', baseTime: 4.0,
      roleKey: 'boss_serious', roleAltKey: 'boss_serious', propKey: 'desk',
      flavor: '早会抽查点名，手指别碰屏幕装隐身', alertText: '老板环视寻找冤大头…',
      tagGroup: 'calm', meltLine: '对视上了！别点我起来发言！'
    },
    {
      id: 'S26', skeleton: 'freeze', cmd: '灯灭装死！', baseTime: 4.0,
      roleKey: 'guard', roleAltKey: 'guard', propKey: 'desk',
      flavor: '深夜感应灯灭，保持静止等保安走过', alertText: '保安手电筒扫过工位…',
      tagGroup: 'slack', meltLine: '我就加班取个外卖别照了！'
    },
    // 12. 真假辨识（新增）
    {
      id: 'S27', skeleton: 'spotReal', cmd: '挑对黑话！', baseTime: 4.5,
      roleKey: 'pm_pie', roleAltKey: 'pm_pie', propKey: 'laptop',
      flavor: '从 4 个词里点出唯一正经的周报词',
      options: ['对齐颗粒度', '老板是傻叉', '明天就跑路', '全员摸大鱼'],
      correctIndex: 0,
      tagGroup: 'speed', meltLine: '周报里不小心写了大实话！'
    },
    {
      id: 'S28', skeleton: 'spotReal', cmd: '抢真奶茶！', baseTime: 4.5,
      roleKey: 'boss_sneaky', roleAltKey: 'boss_sneaky', propKey: 'coffee',
      flavor: '下午茶里点出唯一真冰美式，避开毒鸡汤',
      options: ['真·冰美式', '老板画的饼', '加班鸡汤', '白开水兑苦'],
      correctIndex: 0,
      tagGroup: 'slack', meltLine: '喝了一大口老板画的鸡汤！'
    }
  ];

  // 3 个多段复合 Boss
  var BOSSES = [
    {
      id: 'BOSS01',
      name: '午休前“同步一下需求”',
      cmd: 'BOSS！保卫午休！',
      baseTime: 8.5,
      roleKey: 'pm_pie',
      propKey: 'bento',
      meltLine: '干饭不积极，思想有问题！午休神圣不可侵犯！'
    },
    {
      id: 'BOSS02',
      name: 'HR 团建强行破冰',
      cmd: 'BOSS！拒绝破冰！',
      baseTime: 8.8,
      roleKey: 'hr_smile',
      propKey: 'headphone',
      meltLine: '我只是想安静上个班，不想演才艺！'
    },
    {
      id: 'BOSS03',
      name: '17:59 突然拉会',
      cmd: '终极BOSS！17:59拉会！',
      baseTime: 9.5,
      roleKey: 'boss_sneaky',
      propKey: 'punch_machine',
      meltLine: '这班谁爱加谁加，老子先去大理了！'
    }
  ];

  // 4 种通用突发捣乱词条（第 6 关起概率叠加）
  var MODIFIERS = [
    { id: 'MOD_PRIVACY', name: '防窥膜反光', desc: '四周变暗，仅中心清晰', wageMult: 1.15 },
    { id: 'MOD_POPUP', name: '消息弹窗遮挡', desc: '顶部假消息条随机滑落', wageMult: 1.15 },
    { id: 'MOD_SHAKE', name: '咖啡因手抖', desc: '核心按钮轻微晃动', wageMult: 1.15 },
    { id: 'MOD_DOUBLE', name: '双倍窝囊费', desc: '本关结算窝囊费翻倍！', wageMult: 2.00 }
  ];

  // 14 张「今日职场人设诊断书」（6通关 + 6发疯 + 2暗号彩蛋）
  var DIAGNOSES = [
    { id: 'C01', branch: 'clear', name: '六边形摸鱼天尊', rarity: 'SSR', color: '#C69B53', clue: '满理智通关第15关且四维均值≥75', prescription: '工位坐姿稳如卷王，灵魂早已在海边冲浪。建议颁发年度职场奥斯卡小金人。' },
    { id: 'C02', branch: 'clear', name: '带薪拉屎大师', rarity: 'SR', color: '#2B7FFF', clue: '安全下班且摸鱼力(SL)最高≥65', prescription: '公司隔间是你唯一的心灵避风港，经测算今日至少有 38% 窝囊费产自卫生间。' },
    { id: 'C03', branch: 'clear', name: '情绪稳定活菩萨', rarity: 'SR', color: '#00D67D', clue: '安全下班且忍耐力(PA)最高≥65', prescription: '甲方改 18 稿你仍能秒回「好的呢亲」，情绪稳定到建议直接申报非遗。' },
    { id: 'C04', branch: 'clear', name: '表面卷王影帝', rarity: 'SR', color: '#9B51E0', clue: '安全下班且手速值(SP)最高≥65', prescription: '机械键盘敲出火星子，老板以为你在做百亿项目，其实文档里全是「对齐颗粒度」。' },
    { id: 'C05', branch: 'clear', name: '礼貌微笑反骨仔', rarity: 'SR', color: '#FF7A2F', clue: '安全下班且反骨值(RB)≥55', prescription: '嘴上说着收到，18:00:00 整点人影已经消失在电梯口，建议查查你的下班步频。' },
    { id: 'C06', branch: 'clear', name: '窝囊费收割机', rarity: 'R', color: '#18181B', clue: '任意方式撑过15关安全下班', prescription: '虽然下午三点差点当场破防，但看在这几百块窝囊费的份上，明天还能再忍一天！' },
    { id: 'M01', branch: 'meltdown', name: '反PUA掀桌战神', rarity: 'SSR', color: '#FF3B5C', clue: '在甩锅或Boss关反骨值≥60时理智归零', prescription: '忍无可忍无需再忍！今日工位方圆三米内已拉起警戒线，无人敢再提「赋能抓手」。' },
    { id: 'M02', branch: 'meltdown', name: '17:59大冤种', rarity: 'SR', color: '#FF3B5C', clue: '倒在第14关或第15关终极拉会Boss', prescription: '包都背好了电脑都快合上了，硬是被一通临时拉会干碎理智，一曲凉凉送给你。' },
    { id: 'M03', branch: 'meltdown', name: '赛博加班幽灵', rarity: 'SR', color: '#9B51E0', clue: '进入无尽加班模式(第16关+)后理智归零', prescription: '明明 18:00 就能体面走人，偏要为了三倍窝囊费硬熬通宵，感应灯都为你落泪。' },
    { id: 'M04', branch: 'meltdown', name: '光速精神离职员', rarity: 'R', color: '#64748B', clue: '前3关内光速理智归零', prescription: '上午九点打卡上班，九点三十五精神离职，成功刷新本公司最脆打工人历史纪录。' },
    { id: 'M05', branch: 'meltdown', name: '键盘粉碎手残党', rarity: 'R', color: '#2B7FFF', clue: '在手速/躲避/走位关失误且手速<55', prescription: '脑子：我完美躲开了！手指：不，你一头扎进了老板画的「明年上市」大饼里。' },
    { id: 'M06', branch: 'meltdown', name: '工位间歇发疯员', rarity: 'R', color: '#475569', clue: '其余方式理智归零发疯掀桌', prescription: '表面风平浪静微笑办公，实则手机备忘录里已备好 7 封不同语气的辞职草稿。' },
    // 2 张暗号解锁隐藏彩蛋病历
    { id: 'E01', branch: 'secret', name: '带薪摸鱼仙人', rarity: 'SSR', color: '#EAB308', clue: '通过主页「🎁 工位暗号」解锁（暗号见作者置顶笔记）', prescription: '掌握了工位隐身大法的传说人物，老板从身边路过十次都以为你在潜心钻研业务。' },
    { id: 'E02', branch: 'secret', name: '全勤抗压锦鲤', rarity: 'SSR', color: '#EC4899', clue: '通过主页「🎁 工位暗号」解锁（暗号见作者置顶笔记）', prescription: '每次 17:59 拉会前都能精准接到朋友的暗号救命电话，天选准点下班锦鲤！' }
  ];

  // 8 档职场段位（06 排行榜与段位系统）
  var TIERS = [
    { minScore: 0, name: '职场小透明', color: '#94A3B8', comment: '刚入职第一天，连咖啡机在哪都还在找。' },
    { minScore: 300, name: '准点干饭人', color: '#22C55E', comment: '天塌下来也不能耽误 11:30 抢外卖！' },
    { minScore: 700, name: '茶水间情报员', color: '#3B82F6', comment: '全公司哪两个部门要吵架你门清。' },
    { minScore: 1100, name: '摸鱼课代表', color: '#8B5CF6', comment: '切屏速度比老板回头速度还要快 0.2 秒。' },
    { minScore: 1600, name: '带薪资深演员', color: '#EC4899', comment: '对着空白文档能敲出年度战略汇报的气势。' },
    { minScore: 2500, name: '反画饼专家', color: '#F97316', comment: '老板刚张嘴画饼，你已经把调休单递上去了。' },
    { minScore: 4000, name: '加班永动机', color: '#EAB308', comment: '三倍窝囊费面前，写字楼保安都熬不过你。' },
    { minScore: 6000, name: '六边形摸鱼宗师', color: '#C69B53', comment: '人在工位，魂游太虚，窝囊费照拿不误！' }
  ];

  // 短/中/长期渐进成就（02 成就系统）
  var ACHIEVEMENTS = [
    // 短期
    { id: 'ACH_FIRST_PLAY', cat: 'progress', tierGroup: null, order: 1, title: '第一天上班', desc: '完成任意 1 局上班打卡体验', badge: '💼', targetType: 'totalRuns', targetVal: 1 },
    { id: 'ACH_FIRST_CLEAR', cat: 'progress', tierGroup: null, order: 2, title: '准点跑路！', desc: '首次撑过 15 关准点 18:00 下班', badge: '🏃', targetType: 'totalClears', targetVal: 1 },
    { id: 'ACH_FIRST_MELT', cat: 'fun', tierGroup: null, order: 3, title: '工位掀桌初体验', desc: '首次理智归零当场发疯掀桌', badge: '💥', targetType: 'totalMeltdowns', targetVal: 1 },
    // 中期阶梯链（前一档领奖后才解锁下一档）
    { id: 'ACH_WAGE_1', cat: 'tasks', tierGroup: 'wage_chain', order: 1, title: '窝囊费入门 I', desc: '累计赚取 ¥3,000 窝囊费', badge: '🪙', targetType: 'totalWage', targetVal: 3000 },
    { id: 'ACH_WAGE_2', cat: 'tasks', tierGroup: 'wage_chain', order: 2, title: '窝囊费大户 II', desc: '累计赚取 ¥15,000 窝囊费', badge: '💰', targetType: 'totalWage', targetVal: 15000 },
    { id: 'ACH_WAGE_3', cat: 'tasks', tierGroup: 'wage_chain', order: 3, title: '职场富豪 III', desc: '累计赚取 ¥50,000 窝囊费', badge: '👑', targetType: 'totalWage', targetVal: 50000 },
    // 长期/高难/隐藏
    { id: 'ACH_NO_HIT', cat: 'skill', tierGroup: null, order: 4, title: '情绪绝对稳定', desc: '满 3 点理智无伤通过第 15 关', badge: '🧘', targetType: 'perfectClearCount', targetVal: 1 },
    { id: 'ACH_ENDLESS_25', cat: 'skill', tierGroup: null, order: 5, title: '熬鹰冠军', desc: '无尽加班模式撑过第 25 关', badge: '🦉', targetType: 'maxStages', targetVal: 25 },
    { id: 'ACH_DEX_ALL', cat: 'progress', tierGroup: null, order: 6, title: '精神状态收藏家', desc: '解锁 12 张基础诊断书', badge: '📖', targetType: 'baseDexCount', targetVal: 12 },
    { id: 'ACH_SECRET_REBEL', cat: 'fun', tierGroup: null, order: 7, isHidden: true, title: '反骨天花板', desc: '在群里甩锅关故意猛点回怼键触发掀桌', badge: '🔥', targetType: 'rebelMeltCount', targetVal: 1 }
  ];

  // 神秘暗号彩蛋库（03 粉丝裂变主页导流，纯离线校验）
  var SECRET_CODES = {
    'MOYU666': { diagId: 'E01', title: '解锁隐藏诊断书「带薪摸鱼仙人」' },
    'XIABAN1800': { diagId: 'E02', title: '解锁隐藏诊断书「全勤抗压锦鲤」' },
    'DAGONG888': { diagId: 'E01', title: '解锁隐藏诊断书「带薪摸鱼仙人」' }
  };

  // 10 套无黑话用户发笔记文案模板（末尾空一行 + 唯一 #打工人摸鱼模拟器）
  var NOTE_TEMPLATES = [
    {
      title: '确诊「{diagName}」窝囊费¥{wage}',
      content: '今天在工位连闯 {stages} 关，攒下 ¥{wage} 窝囊费！系统直接给我开了张「{diagName}」诊断书，医嘱写得也太精准扎心了吧哈哈哈~\n\n#打工人摸鱼模拟器 '
    },
    {
      title: '18:00:00卡点逃生成功！',
      content: '顶着老板回马枪和 17:59 突然拉会，居然守住理智准点打卡下班了！喜提 ¥{wage} 窝囊费和「{diagName}」认证，打工魂燃起来了~\n\n#打工人摸鱼模拟器 '
    },
    {
      title: '救命我在第{stages}关当场掀桌了',
      content: '本来忍得好好的，结果奇葩同事甩锅那关手滑点了回怼直接理智归零掀翻办公桌！收获「{diagName}」诊断书一张，笑到停不下来~\n\n#打工人摸鱼模拟器 '
    },
    {
      title: '今日工位精神状态诊断报告',
      content: '摸鱼五分钟测出今日人设「{diagName}」，累计窝囊费 ¥{wage}！附 3:4 职场诊断单，大家今天都是什么工位精神状态呀？\n\n#打工人摸鱼模拟器 '
    },
    {
      title: '谁懂17:59突然拉会的绝望',
      content: '眼看就要冲过 18:00 闸机门了，电脑突然弹窗拉会吓我一跳！好在死按关机键逃出生天，今日战绩 ¥{wage} 窝囊费~\n\n#打工人摸鱼模拟器 '
    },
    {
      title: '5秒一关也太上头了吧',
      content: '秒切 Excel 躲老板、P掉团建合照里的老板、划走周末爬山团建，每关都笑死我了！今天确诊「{diagName}」~\n\n#打工人摸鱼模拟器 '
    },
    {
      title: '无尽加班卷出¥{wage}窝囊费',
      content: '18:00 通关没走，硬是冲进无尽加班模式连撑 {stages} 关！拿到「{diagName}」诊断书，写字楼感应灯都在为我鼓掌~\n\n#打工人摸鱼模拟器 '
    },
    {
      title: '终于忍住没回怼奇葩同事！',
      content: '那个满屏乱跑的「你放屁！」按钮居然还会变装骗我手滑！好在稳住心态拿了 ¥{wage} 窝囊费，喜提「{diagName}」~\n\n#打工人摸鱼模拟器 '
    },
    {
      title: '病历诊断书图鉴已集{dex}/14',
      content: '为了刷出隐藏掀桌战神，今天故意在甩锅关放飞自我了一把！新解锁「{diagName}」，离集齐全部职场病历越来越近啦~\n\n#打工人摸鱼模拟器 '
    },
    {
      title: '下班前解压来一局刚刚好',
      content: '90 秒走完 8 小时打工日常，不管通关还是掀桌都超解压！今日确诊「{diagName}」，窝囊费 ¥{wage}，祝大家今天都能准点下班~\n\n#打工人摸鱼模拟器 '
    }
  ];

  var Catalog = {
    SCENES: SCENES,
    BOSSES: BOSSES,
    MODIFIERS: MODIFIERS,
    DIAGNOSES: DIAGNOSES,
    TIERS: TIERS,
    ACHIEVEMENTS: ACHIEVEMENTS,
    SECRET_CODES: SECRET_CODES,
    NOTE_TEMPLATES: NOTE_TEMPLATES
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Catalog;
  } else {
    global.SlackingCatalog = Catalog;
  }
}(typeof window !== 'undefined' ? window : globalThis));
