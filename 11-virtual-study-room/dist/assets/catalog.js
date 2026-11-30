(function (global) {
  'use strict';

  var BUILDINGS = [
    {
      board: 1,
      prefix: 1,
      name: '考研考公冲刺楼',
      shortName: '考研冲刺楼',
      defaultWeather: 'morning',
      tag: '备考',
      desc: '暖木书架与励志便利贴墙，陪你一起上岸',
      studyTags: ['考研政治', '行测刷题', '申论背诵', '专业课']
    },
    {
      board: 2,
      prefix: 2,
      name: '高校期末图书馆',
      shortName: '期末图书馆',
      defaultWeather: 'rain',
      tag: '期末',
      desc: '绿罩复古台灯与窗外梧桐细雨，安静刷完每一页',
      studyTags: ['高数刷题', '六级词汇', '期末论文', '线代复盘']
    },
    {
      board: 3,
      prefix: 3,
      name: '深夜居家办公屋',
      shortName: '深夜办公屋',
      defaultWeather: 'night',
      tag: '办公',
      desc: '落地窗城市夜景与温暖壁炉，把待办一件件划掉',
      studyTags: ['周报整理', '写代码', '副业剪辑', '复盘PPT']
    },
    {
      board: 4,
      prefix: 4,
      name: '雅思英语打卡角',
      shortName: '雅思打卡角',
      defaultWeather: 'sunset',
      tag: '语言',
      desc: '法式咖啡馆木桌与柔和落日，开口背词不孤单',
      studyTags: ['雅思口语', '外刊精读', '听力精听', '托福写作']
    }
  ];

  var WEATHERS = [
    { id: 'morning', name: '晨光微风', short: '晨光', skyTop: '#F9D8A7', skyMid: '#FCEBD2', skyBot: '#FFF8EE', accent: '#F2A65A' },
    { id: 'rain', name: '梧桐细雨', short: '细雨', skyTop: '#7B94AA', skyMid: '#A4B9C9', skyBot: '#D2DEE7', accent: '#6C8EAD' },
    { id: 'sunset', name: '橘子落日', short: '落日', skyTop: '#E58A6D', skyMid: '#F3B486', skyBot: '#FBE0B8', accent: '#DF7A57' },
    { id: 'night', name: '城市星空', short: '星空', skyTop: '#1E2744', skyMid: '#2D3A60', skyBot: '#46547C', accent: '#F7D58B' }
  ];

  var STICKY_NOTE_POOL = [
    '把今天这章看完就去奖励一杯奶茶',
    '慢一点没关系，坐下来就已经赢了一半',
    '今年一定一志愿上岸！',
    '高数虐我千百遍，我待高数如初恋',
    '再坚持 25 分钟，番茄就要熟啦',
    '不和别人比速度，只和昨天的自己比',
    '今天背的每一个词，考场上都会发光',
    '先完成，再完美，动笔就是胜利',
    '手机放远一点，梦想就会近一点',
    '深夜的台灯会记得每一次认真努力',
    '写完这一页论文，世界都是我的',
    '考公上岸，我要去吃顿大餐',
    '雅思 7.5 接好运！听力全对！',
    '保持松弛感，每天稳稳推进两小时',
    '错题本越厚，考场上心里越踏实',
    '今天的我也在悄悄变厉害',
    '喝口温水，深呼吸，继续下一轮心流',
    '每一颗番茄都是给未来存的小金币',
    '别焦虑结果，把眼前这一题做对就好',
    '同桌都在认真学，我也要稳住！',
    '早起一小时，世界安静得刚刚好',
    '把大目标拆成 25 分钟，轻松拿下',
    '星光不问赶路人，时光不负自习人',
    '今日份自律已签收，明天继续加油'
  ];

  // 36 件主图鉴：4 初始免费 + 1 首轮 Day 7 专属(不进盲盒池) + 31 盲盒常驻池 [8N / 11R / 9SR / 3SSR]
  var ITEMS = [
    // 角色形象 (8)
    { id: 'AV01', name: '元气丸子头', category: 'avatar', rarity: 'N', source: 'initial', avatarIdx: 0, atlasKey: 'avatars', atlasIndex: 0, desc: '扎起元气丸子头，开启今日份好状态' },
    { id: 'AV02', name: '针织毛衣学姐', category: 'avatar', rarity: 'N', source: 'blindbox', avatarIdx: 1, atlasKey: 'avatars', atlasIndex: 1, desc: '温柔燕麦色针织开衫，图书馆常驻学姐' },
    { id: 'AV03', name: '卫衣清爽学长', category: 'avatar', rarity: 'N', source: 'blindbox', avatarIdx: 2, atlasKey: 'avatars', atlasIndex: 2, desc: '浅蓝连帽卫衣配耳机，安静刷题零打扰' },
    { id: 'AV04', name: '双马尾研友', category: 'avatar', rarity: 'R', source: 'blindbox', avatarIdx: 3, atlasKey: 'avatars', atlasIndex: 3, desc: '活力双马尾配荧光笔，背书节奏超稳' },
    { id: 'AV05', name: '圆框眼镜学霸', category: 'avatar', rarity: 'R', source: 'blindbox', avatarIdx: 4, atlasKey: 'avatars', atlasIndex: 4, desc: '细金圆框眼镜，一眼看穿压轴大题思路' },
    { id: 'AV06', name: '贝雷帽插画生', category: 'avatar', rarity: 'R', source: 'blindbox', avatarIdx: 5, atlasKey: 'avatars', atlasIndex: 5, desc: '焦糖色贝雷帽，把笔记做成手账艺术品' },
    { id: 'AV07', name: '睡衣熬夜修仙鹅', category: 'avatar', rarity: 'SR', source: 'blindbox', avatarIdx: 6, atlasKey: 'avatars', atlasIndex: 6, desc: '云朵睡衣配小夜灯，深夜自习室人气王' },
    { id: 'AV08', name: '复古英伦学院派', category: 'avatar', rarity: 'SR', source: 'blindbox', avatarIdx: 7, atlasKey: 'avatars', atlasIndex: 7, desc: '格纹领结配毛呢马甲，自带牛津图书馆气场' },

    // 可爱饰品 (8)
    { id: 'AC01', name: '奶油发夹', category: 'accessory', rarity: 'N', source: 'initial', accIdx: 0, slot: 'head', ox: 0.16, oy: 0.04, scale: 0.42, atlasKey: 'avatars', atlasIndex: 8, desc: '奶呼呼的小云朵发夹，压住碎发不挡眼' },
    { id: 'AC02', name: '星星发卡', category: 'accessory', rarity: 'N', source: 'blindbox', accIdx: 1, slot: 'head', ox: -0.16, oy: 0.02, scale: 0.44, atlasKey: 'avatars', atlasIndex: 9, desc: '闪闪暖金小星星，把好运别在头发上' },
    { id: 'AC03', name: '迷你闹钟立牌', category: 'accessory', rarity: 'N', source: 'blindbox', accIdx: 2, slot: 'desk', ox: 0.78, oy: 0.74, scale: 0.38, atlasKey: 'avatars', atlasIndex: 10, desc: '摆在桌角的小闹钟，提醒劳逸结合' },
    { id: 'AC04', name: '蝴蝶结发带', category: 'accessory', rarity: 'R', source: 'blindbox', accIdx: 3, slot: 'head', ox: 0, oy: -0.05, scale: 0.56, atlasKey: 'avatars', atlasIndex: 11, desc: '复古丝绒蝴蝶结，软萌又显气色' },
    { id: 'AC05', name: '护眼蓝光镜', category: 'accessory', rarity: 'R', source: 'blindbox', accIdx: 4, slot: 'head', ox: 0, oy: 0.24, scale: 0.50, atlasKey: 'avatars', atlasIndex: 12, desc: '轻盈玳瑁防蓝光镜，看网课眼睛不累' },
    { id: 'AC06', name: '招财小达摩', category: 'accessory', rarity: 'R', source: 'blindbox', accIdx: 5, slot: 'desk', ox: 0.20, oy: 0.75, scale: 0.36, atlasKey: 'avatars', atlasIndex: 13, desc: '逢考必过小红达摩，点睛许愿上岸' },
    { id: 'AC07', name: '降噪猫耳耳机', category: 'accessory', rarity: 'SR', source: 'blindbox', accIdx: 6, slot: 'head', ox: 0, oy: -0.02, scale: 0.66, atlasKey: 'avatars', atlasIndex: 14, desc: '一键隔绝外界喧嚣，软萌猫耳超治愈' },
    { id: 'AC08', name: '迷你小风扇', category: 'accessory', rarity: 'SR', source: 'blindbox', accIdx: 7, slot: 'desk', ox: 0.80, oy: 0.72, scale: 0.40, atlasKey: 'avatars', atlasIndex: 15, desc: '轻柔微风吹走犯困，夏日备考神器' },

    // 治愈桌宠 (4)
    { id: 'PT01', name: '橘猫团子', category: 'pet', rarity: 'SSR', source: 'checkin_day7', petIdx: 0, atlasKey: 'petsPlants', atlasIndex: 0, cheerAtlasIndex: 1, desc: '首轮签到第 7 天专属，暖呼呼陪你打盹踩奶' },
    { id: 'PT02', name: '布偶奶盖', category: 'pet', rarity: 'SSR', source: 'blindbox', petIdx: 1, atlasKey: 'petsPlants', atlasIndex: 2, cheerAtlasIndex: 3, desc: '蓝眼睛软毛布偶猫，安静趴在书本旁看你写字' },
    { id: 'PT03', name: '招财小柯基', category: 'pet', rarity: 'SSR', source: 'blindbox', petIdx: 2, atlasKey: 'petsPlants', atlasIndex: 4, cheerAtlasIndex: 5, desc: '短腿微笑小柯基，完成番茄就会摇尾巴欢呼' },
    { id: 'PT04', name: '啃瓜子仓鼠', category: 'pet', rarity: 'SSR', source: 'blindbox', petIdx: 3, atlasKey: 'petsPlants', atlasIndex: 6, cheerAtlasIndex: 7, desc: '圆滚滚金丝熊仓鼠，和你比赛谁先学完这一章' },

    // 书桌摆件 (16) - DP15/DP16 为 SR，盲盒池精确 8N/11R/9SR/3SSR
    { id: 'DP01', name: '奶油护眼台灯', category: 'deskProp', rarity: 'N', source: 'initial', slot: 'lamp', asmrType: 'lamp', atlasKey: 'deskProps', atlasIndex: 0, desc: '经典暖白护眼台灯，轻点切换柔光伴学' },
    { id: 'DP02', name: '热美式马克杯', category: 'deskProp', rarity: 'N', source: 'initial', slot: 'drink', asmrType: 'ice_cup', atlasKey: 'deskProps', atlasIndex: 1, desc: '冒着热气的早八美式，点一点抽暖心签' },
    { id: 'DP03', name: '考研真题书堆', category: 'deskProp', rarity: 'N', source: 'blindbox', slot: 'leftProp', asmrType: 'calendar', atlasKey: 'deskProps', atlasIndex: 2, desc: '贴满彩虹索引贴的真题册，满满安全感' },
    { id: 'DP04', name: '复古铁皮笔筒', category: 'deskProp', rarity: 'N', source: 'blindbox', slot: 'leftProp', asmrType: 'lamp', atlasKey: 'deskProps', atlasIndex: 3, desc: '装满荧光笔与中性笔，随手一抽就顺手' },
    { id: 'DP05', name: '便利贴盒', category: 'deskProp', rarity: 'N', source: 'blindbox', slot: 'rightProp', asmrType: 'calendar', atlasKey: 'deskProps', atlasIndex: 4, desc: '莫兰迪色系便利贴，随时记下灵感碎片' },
    { id: 'DP06', name: '陶瓷水壶', category: 'deskProp', rarity: 'N', source: 'blindbox', slot: 'drink', asmrType: 'ice_cup', atlasKey: 'deskProps', atlasIndex: 5, desc: '手绘碎花保温水壶，提醒每小时多喝温水' },
    { id: 'DP07', name: '绿罩复古台灯', category: 'deskProp', rarity: 'R', source: 'blindbox', slot: 'lamp', asmrType: 'lamp', atlasKey: 'deskProps', atlasIndex: 6, desc: '老图书馆经典翡翠绿灯罩，一秒拉满学术氛围' },
    { id: 'DP08', name: '冰摇抹茶拿铁', category: 'deskProp', rarity: 'R', source: 'blindbox', slot: 'drink', asmrType: 'ice_cup', atlasKey: 'deskProps', atlasIndex: 7, desc: '双层渐变冰抹茶，轻摇听见清脆冰块碰杯' },
    { id: 'DP09', name: '翻页桌历', category: 'deskProp', rarity: 'R', source: 'blindbox', slot: 'rightProp', asmrType: 'calendar', atlasKey: 'deskProps', atlasIndex: 8, desc: '木质小桌历，点击撕页听见治愈纸张沙沙声' },
    { id: 'DP10', name: '护颈毛绒靠垫', category: 'deskProp', rarity: 'R', source: 'blindbox', slot: 'leftProp', asmrType: 'hourglass', atlasKey: 'deskProps', atlasIndex: 9, desc: '软绵绵小熊靠垫，久坐也能舒舒服服' },
    { id: 'DP11', name: '草莓牛奶盒', category: 'deskProp', rarity: 'R', source: 'blindbox', slot: 'drink', asmrType: 'ice_cup', atlasKey: 'deskProps', atlasIndex: 10, desc: '日系粉嫩草莓牛奶，给枯燥刷题加一点甜' },
    { id: 'DP12', name: '落日氛围灯', category: 'deskProp', rarity: 'SR', source: 'blindbox', slot: 'lamp', asmrType: 'lamp', atlasKey: 'deskProps', atlasIndex: 11, desc: '橘粉色日落光晕洒满书桌，拍照巨出片' },
    { id: 'DP13', name: '雪松香薰蜡烛', category: 'deskProp', rarity: 'SR', source: 'blindbox', slot: 'rightProp', asmrType: 'hourglass', atlasKey: 'deskProps', atlasIndex: 12, desc: '琥珀玻璃罐木芯蜡烛，静心安神进入心流' },
    { id: 'DP14', name: 'iPad 手写笔套装', category: 'deskProp', rarity: 'SR', source: 'blindbox', slot: 'leftProp', asmrType: 'keyboard', atlasKey: 'deskProps', atlasIndex: 13, desc: '无纸化学习顶配，轻点触发清脆笔尖反馈' },
    { id: 'DP15', name: '复古机械青轴键盘', category: 'deskProp', rarity: 'SR', source: 'blindbox', slot: 'leftProp', asmrType: 'keyboard', atlasKey: 'deskProps', atlasIndex: 14, desc: '奶白拼色复古键帽，轻敲响起解压青轴咔嗒声' },
    { id: 'DP16', name: '星空玻璃沙漏', category: 'deskProp', rarity: 'SR', source: 'blindbox', slot: 'rightProp', asmrType: 'hourglass', atlasKey: 'deskProps', atlasIndex: 15, desc: '蓝金星沙缓缓流淌，翻转听见细腻落沙声' }
  ];

  var DESK_SLOTS_META = ['lamp', 'drink', 'leftProp', 'rightProp', 'pet', 'themeId'];

  var WORKBENCH_THEMES = [
    { id: 'TH01', name: '原木默认', price: 0, deskTop: '#DFC3A1', deskEdge: '#C7A27A', matColor: '#F6EADB', pattern: 'wood', desc: '温润自然原木纹理' },
    { id: 'TH02', name: '奶油格纹', price: 300, deskTop: '#EEDBC2', deskEdge: '#D2B592', matColor: '#FFF7EC', pattern: 'plaid', desc: '奶黄法式格纹桌垫' },
    { id: 'TH03', name: '胡桃复古', price: 400, deskTop: '#8C644B', deskEdge: '#694734', matColor: '#D6B89A', pattern: 'walnut', desc: '沉稳胡桃木配皮质桌垫' },
    { id: 'TH04', name: '抹茶日式', price: 500, deskTop: '#D4DFC7', deskEdge: '#B0C4A0', matColor: '#EEF5E6', pattern: 'dots', desc: '清爽宇治抹茶治愈桌垫' },
    { id: 'TH05', name: '薄荷苏打', price: 600, deskTop: '#C9E5E3', deskEdge: '#9ECAC7', matColor: '#EDF9F8', pattern: 'stripe', desc: '夏日冰凉薄荷气泡感' },
    { id: 'TH06', name: '法式蕾丝', price: 800, deskTop: '#EED9D4', deskEdge: '#D5B2AA', matColor: '#FFF5F3', pattern: 'lace', desc: '温柔杏粉暗纹花边桌垫' },
    { id: 'TH07', name: '暗夜星河', price: 1000, deskTop: '#333C57', deskEdge: '#22283C', matColor: '#414C6E', pattern: 'stars', desc: '深邃午夜星辰，点金闪烁' }
  ];

  var PHOTO_STAMPS = [
    { id: 'ST01', name: '上岸大吉', source: 'shop', priceCoins: 400, priceShards: 40, color: '#D45745', sub: 'PASS 2026' },
    { id: 'ST02', name: '全科高分', source: 'shop', priceCoins: 400, priceShards: 40, color: '#D98E2B', sub: 'TOP SCORE' },
    { id: 'ST03', name: '早睡早起', source: 'shop', priceCoins: 400, priceShards: 40, color: '#4B8E78', sub: 'GOOD HABIT' },
    { id: 'ST04', name: '松弛大师', source: 'shop', priceCoins: 400, priceShards: 40, color: '#7D68A8', sub: 'CHILL FLOW' },
    { id: 'ST_GOLD', name: '三千时光', source: 'achievement', priceCoins: 0, priceShards: 0, color: '#C28B2A', sub: '3000 MIN', hint: '累计专注 3000 分钟成就解锁' },
    { id: 'ST_MOON', name: '夜光月牙', source: 'achievement', priceCoins: 0, priceShards: 0, color: '#4A5B8C', sub: 'NIGHT OWL', hint: '凌晨 00:00~04:00 专注 ≥25m 成就解锁' }
  ];

  var PET_SNACK_PRICE = { coins: 80, shards: 15 };

  var PET_AFFINITY_QUOTES = [
    '初次见面，以后我陪你一起坐书桌啦！',
    '悄悄往你手边挪近了一小步~',
    '听见你翻书的声音就觉得好安心！',
    '每次完成番茄，我都为你鼓掌啦！',
    '今天也很认真，给你盖一枚软萌脚印~',
    '我们已经是默契满分的自习拍档啦！',
    '累了就摸摸我，烦恼马上飞走！',
    '你专注的背影在台灯下闪闪发光呢！',
    '不管清晨还是深夜，我都会守在桌角等你。',
    '满级挚友认证！小票底部已解锁我的专属签名脚印~'
  ];

  // 3 组离线暗号（加盐 FNV-1a 32-bit 哈希，严禁出现明文）
  var SECRET_CODE_SALT = 'vsr11_salt_2026:';
  var SECRET_CODE_HASHES = [
    { id: 'CODE_A', hash: 0x67a4294e, coins: 80, reward: { coins: 80, sticker: 'STK_CODE_A' }, msg: '暗号核对成功！获赠 80 专注币 + 限定上岸贴纸' },
    { id: 'CODE_B', hash: 0x35369760, coins: 80, reward: { coins: 80, snacks: 1 }, msg: '暗号核对成功！获赠 80 专注币 + 桌宠零食罐×1' },
    { id: 'CODE_C', hash: 0x3c545df4, coins: 100, reward: { coins: 100, badge: '头号学友' }, msg: '暗号核对成功！获赠 100 专注币 + 小票限定角标「头号学友」' }
  ];

  var STUDY_TIERS = [
    { min: 0, name: '自习萌新', color: '#95A5A6', comment: '刚翻开第一页，书桌灯光已为你点亮~', receiptTag: '元气开卷新人' },
    { min: 30, name: '课桌常客', color: '#5DADE2', comment: '坐得住半小时，就已经赢过拖延症啦', receiptTag: '稳步进击课桌常客' },
    { min: 120, name: '心流学徒', color: '#48C9B0', comment: '逐渐进入无人打扰的专注小宇宙', receiptTag: '渐入佳境心流选手' },
    { min: 360, name: '番茄达人', color: '#F5B041', comment: '一颗颗熟透的番茄，都是认真生活的证据', receiptTag: '番茄收割机本机' },
    { min: 900, name: '考场卷王', color: '#EB984E', comment: '同桌都在偷偷看你的刷题背影', receiptTag: '悄悄惊艳所有人的卷王' },
    { min: 1800, name: '自律先锋', color: '#E67E22', comment: '把枯燥的日常熬成稳定的掌控感', receiptTag: '人间清醒自律标杆' },
    { min: 3600, name: '通宵守夜人', color: '#8E44AD', comment: '见过凌晨星空的自习室，终将迎来天亮', receiptTag: '深夜卷王预备役' },
    { min: 6000, name: '图书馆传说', color: '#D4AC0D', comment: '自习室里的定海神针，全楼的学霸标杆！', receiptTag: '图书馆永恒传说' }
  ];

  var STUDY_PERCENT_ANCHORS = [
    [0, 5], [30, 28], [120, 52], [360, 74], [900, 88], [1800, 94], [3600, 98], [6000, 99.5]
  ];

  var BREAK_DRINKS = [
    { id: 'DR01', name: '桂花拿铁', cupColor: '#E8C496', foamColor: '#FFF7E8', note: '秋风桂花落杯中，今天题感顺得像开挂' },
    { id: 'DR02', name: '冰摇西柚美式', cupColor: '#E97D66', foamColor: '#FFE5D9', note: '清爽西柚赶走困意，下一轮继续冲刺' },
    { id: 'DR03', name: '海盐芝士乌龙', cupColor: '#C9A172', foamColor: '#FFFDF7', note: '咸甜刚好不腻人，保持松弛稳稳发挥' },
    { id: 'DR04', name: '焦糖玛奇朵', cupColor: '#B87C4C', foamColor: '#FCECD9', note: '焦糖画出一颗爱心，辛苦努力的你值得被宠' },
    { id: 'DR05', name: '抹茶生椰', cupColor: '#8FB57E', foamColor: '#F3F9EE', note: '一口清甜抹茶香，背过的知识点全记住' },
    { id: 'DR06', name: '热可可棉花糖', cupColor: '#7D5139', foamColor: '#FFF8F0', note: '软乎乎棉花糖化在心口，压力通通融化' },
    { id: 'DR07', name: '柚子气泡冰咖', cupColor: '#DFB459', foamColor: '#FFFCEB', note: '气泡滋滋冒上来，灵感也跟着咕噜冒泡' },
    { id: 'DR08', name: '燕麦拿铁', cupColor: '#D6B692', foamColor: '#FAF3E8', note: '温和顺滑燕麦香，稳扎稳打就是最快节奏' },
    { id: 'DR09', name: '白桃乌龙冰萃', cupColor: '#F1B4B7', foamColor: '#FFF2F3', note: '白桃甜香伴微风，好运正悄悄向你靠近' },
    { id: 'DR10', name: '姜饼暖拿铁', cupColor: '#B97848', foamColor: '#FBEBD6', note: '暖暖肉桂焦糖香，像窝在壁炉旁看书' },
    { id: 'DR11', name: '芋泥波波鲜奶', cupColor: '#C5B0D5', foamColor: '#F8F4FC', note: '绵密香甜小芋泥，一口补满学习能量' },
    { id: 'DR12', name: '伯爵红茶拿铁', cupColor: '#C38F65', foamColor: '#FBF1E6', note: '优雅佛手柑茶香，把复杂难题抽丝剥茧' },
    { id: 'DR13', name: '黑芝麻厚乳', cupColor: '#7B7672', foamColor: '#F2EFEA', note: '浓香黑芝麻护发又提神，熬夜也有好气色' },
    { id: 'DR14', name: '荔枝玫瑰冷萃', cupColor: '#E595A1', foamColor: '#FFF0F2', note: '清甜玫瑰果香，愿你所求皆如愿上岸' },
    { id: 'DR15', name: '青提冰美式', cupColor: '#A8C97E', foamColor: '#F5FAED', note: '脆爽青提提神醒脑，最后冲刺状态拉满' },
    { id: 'DR16', name: '深夜温牛奶', cupColor: '#E9DFCF', foamColor: '#FFFFFF', isHidden: true, note: '凌晨守夜人限定！喝完这杯早点休息，明天继续发光' }
  ];

  var MIDNIGHT_WINDOW = { startHour: 0, endHour: 4 };
  var COUNTDOWN_LIMITS = { titleMaxLen: 8 };

  var ATLAS_META = {
    avatars: { src: './assets/img/avatars-sheet.png', cols: 4, rows: 4, cell: 160 },
    petsPlants: { src: './assets/img/pets-plants-sheet.png', cols: 4, rows: 3, cell: 144 },
    deskProps: { src: './assets/img/desk-props-sheet.png', cols: 4, rows: 4, cell: 144 },
    badges: { src: './assets/img/study-badges.png', cols: 2, rows: 2, cell: 128 },
    uiIcons: { src: './assets/img/ui-icons.png', cols: 4, rows: 5, cell: 96 }
  };

  var AVATAR_HEAD_ANCHORS = [
    { x: 0.50, y: 0.16 }, { x: 0.50, y: 0.18 }, { x: 0.52, y: 0.17 }, { x: 0.50, y: 0.15 },
    { x: 0.50, y: 0.18 }, { x: 0.48, y: 0.16 }, { x: 0.50, y: 0.19 }, { x: 0.50, y: 0.15 }
  ];

  // 签到表：仅纯币日可分享翻倍；券日与 Day 7 猫日分享固定补 +40 币
  var CHECKIN_REWARDS_ROUND1 = [
    { day: 1, coins: 50, tickets: 0, petId: null, pureCoin: true, label: '50 专注币' },
    { day: 2, coins: 60, tickets: 0, petId: null, pureCoin: true, label: '60 专注币' },
    { day: 3, coins: 0, tickets: 1, petId: null, pureCoin: false, shareBonusCoins: 40, label: '盲盒券 ×1' },
    { day: 4, coins: 80, tickets: 0, petId: null, pureCoin: true, label: '80 专注币' },
    { day: 5, coins: 40, tickets: 1, petId: null, pureCoin: false, shareBonusCoins: 40, label: '盲盒券×1 + 40币' },
    { day: 6, coins: 100, tickets: 0, petId: null, pureCoin: true, label: '100 专注币' },
    { day: 7, coins: 0, tickets: 0, petId: 'PT01', pureCoin: false, shareBonusCoins: 40, label: 'SSR 橘猫团子' }
  ];

  var CHECKIN_REWARDS_LOOP = [
    { day: 1, coins: 50, tickets: 0, petId: null, pureCoin: true, label: '50 专注币' },
    { day: 2, coins: 60, tickets: 0, petId: null, pureCoin: true, label: '60 专注币' },
    { day: 3, coins: 0, tickets: 1, petId: null, pureCoin: false, shareBonusCoins: 40, label: '盲盒券 ×1' },
    { day: 4, coins: 80, tickets: 0, petId: null, pureCoin: true, label: '80 专注币' },
    { day: 5, coins: 0, tickets: 1, petId: null, pureCoin: false, shareBonusCoins: 40, label: '盲盒券 ×1' },
    { day: 6, coins: 100, tickets: 0, petId: null, pureCoin: true, label: '100 专注币' },
    { day: 7, coins: 120, tickets: 1, petId: null, pureCoin: false, shareBonusCoins: 40, label: '盲盒券×1 + 120币' }
  ];

  var COMPENDIUM_MILESTONES = [
    { id: 'CM_AV_50', category: 'avatar', ratio: 0.5, coins: 60, title: '角色收集达 50%' },
    { id: 'CM_AV_100', category: 'avatar', ratio: 1.0, coins: 150, title: '角色图鉴全收集' },
    { id: 'CM_AC_50', category: 'accessory', ratio: 0.5, coins: 60, title: '饰品收集达 50%' },
    { id: 'CM_AC_100', category: 'accessory', ratio: 1.0, coins: 150, title: '饰品图鉴全收集' },
    { id: 'CM_PT_50', category: 'pet', ratio: 0.5, coins: 100, title: '桌宠收集达 50%' },
    { id: 'CM_PT_100', category: 'pet', ratio: 1.0, coins: 250, title: '治愈桌宠全收集' },
    { id: 'CM_DP_50', category: 'deskProp', ratio: 0.5, coins: 100, title: '摆件收集达 50%' },
    { id: 'CM_DP_100', category: 'deskProp', ratio: 1.0, coins: 250, title: '书桌摆件全收集' }
  ];

  // 18 项纯游玩成就（阶梯成就显式声明 prereqId 门控，连签读 maxStreakDays）
  var ACHIEVEMENTS = [
    // 短期 5 项 (190)
    { id: 'ACH_LAMP', group: 'short', title: '开灯入座', desc: '轻点台灯切换一次暖光', metric: 'lampToggles', target: 1, coins: 30, hidden: false },
    { id: 'ACH_FIRST_FOCUS', group: 'short', title: '初入心流', desc: '完成首局 ≥5 分钟专注', metric: 'totalMinutes', target: 5, coins: 50, hidden: false },
    { id: 'ACH_FIRST_PHOTO', group: 'short', title: '定格努力', desc: '生成一次 3:4 打卡照或小票', metric: 'notesOrPhotos', target: 1, coins: 40, hidden: false },
    { id: 'ACH_FIRST_CHEER', group: 'short', title: '星光同桌', desc: '首次给同桌送出星光加油', metric: 'cheersSent', target: 1, coins: 30, hidden: false },
    { id: 'ACH_FIRST_DRINK', group: 'short', title: '课间小确幸', desc: '首次摇出一杯课间特调', metric: 'drinksBrewed', target: 1, coins: 40, hidden: false },

    // 中期阶梯链 8 项 (920)
    { id: 'ACH_MIN_60', group: 'mid', title: '渐入佳境', desc: '累计专注满 60 分钟', metric: 'totalMinutes', target: 60, coins: 60, hidden: false },
    { id: 'ACH_MIN_300', group: 'mid', prereqId: 'ACH_MIN_60', title: '稳步前行', desc: '累计专注满 300 分钟', metric: 'totalMinutes', target: 300, coins: 120, hidden: false },
    { id: 'ACH_MIN_1000', group: 'mid', prereqId: 'ACH_MIN_300', title: '千分沉淀', desc: '累计专注满 1000 分钟', metric: 'totalMinutes', target: 1000, coins: 200, hidden: false },
    { id: 'ACH_TOM_5', group: 'mid', title: '番茄新手', desc: '累计收获 5 颗完整番茄', metric: 'totalTomatoes', target: 5, coins: 60, hidden: false },
    { id: 'ACH_TOM_25', group: 'mid', prereqId: 'ACH_TOM_5', title: '番茄大户', desc: '累计收获 25 颗完整番茄', metric: 'totalTomatoes', target: 25, coins: 150, hidden: false },
    { id: 'ACH_PULL_10', group: 'mid', title: '书桌收藏家', desc: '累计开启 10 次盲盒', metric: 'totalPulls', target: 10, coins: 80, hidden: false },
    { id: 'ACH_PULL_30', group: 'mid', prereqId: 'ACH_PULL_10', title: '氛围改造王', desc: '累计开启 30 次盲盒', metric: 'totalPulls', target: 30, coins: 150, hidden: false },
    { id: 'ACH_DRINKS_8', group: 'mid', title: '特调品鉴师', desc: '解锁 8 款不同课间特调', metric: 'unlockedDrinksCount', target: 8, coins: 100, hidden: false },

    // 长期 & 隐藏 5 项 (950)
    { id: 'ACH_MIN_3000', group: 'long', prereqId: 'ACH_MIN_1000', title: '三千时光', desc: '累计专注满 3000 分钟，解锁金章', metric: 'totalMinutes', target: 3000, coins: 300, stampId: 'ST_GOLD', hidden: false },
    { id: 'ACH_STREAK_7', group: 'long', title: '七日习惯', desc: '最高连续学习打卡 7 天', metric: 'maxStreakDays', target: 7, coins: 150, hidden: false },
    { id: 'ACH_STREAK_21', group: 'long', prereqId: 'ACH_STREAK_7', title: '二十一天蜕变', desc: '最高连续学习打卡 21 天，解锁金框', metric: 'maxStreakDays', target: 21, coins: 300, frameId: 'FR_GOLD_21', hidden: false },
    { id: 'ACH_NIGHT_OWL', group: 'hidden', title: '见过凌晨两点的自习室', desc: '凌晨 00:00~04:00 完成 ≥25 分钟专注', metric: 'nightSessions', target: 1, coins: 120, stampId: 'ST_MOON', hidden: true },
    { id: 'ACH_PET_50', group: 'hidden', title: '被桌宠治愈的 50 次', desc: '累计摸桌宠互动满 50 次', metric: 'petTaps', target: 50, coins: 80, hidden: true }
  ];

  var GACHA_CONFIG = {
    singleCost: 100,
    fiveCost: 450,
    pitySRMax: 10,
    softPityStart: 20,
    pitySSRMax: 30,
    firstPullIds: ['DP12', 'DP13', 'DP14'],
    duplicateShards: { N: 1, R: 3, SR: 10, SSR: 30 },
    exchangeShards: { N: 5, R: 15, SR: 50, SSR: 150 }
  };

  var NOTE_TEMPLATES = [
    {
      title: '今日份自习室打卡！{min}分钟达成',
      content: '今天在 {roomNo} 号自习室安安静静专注了 {min} 分钟，听着窗外白噪音心流直接拉满。目标：{flag}。有没有一起互助打卡的搭子？我的同桌码是 {code}，快来坐我旁边！\n\n#我的好同桌'
    },
    {
      title: '打印了一张今日学习小票🧾',
      content: '今日累计专注 {todayMin} 分钟，段位已经升到「{tier}」啦！桌面摆上新抽到的小摆件真的超治愈，完全不想刷手机。房号 {roomNo}，欢迎来当同桌～\n\n#我的好同桌'
    },
    {
      title: '在家也能拥有图书馆同款氛围',
      content: '一个人学容易走神，打开这间 6 人小自习室看着旁边同桌都在认真写字，不知不觉就学完 {min} 分钟！今天立的 Flag：{flag}。\n\n#我的好同桌'
    },
    {
      title: '和我的电子桌宠一起学习第{streak}天',
      content: '开着暖黄小台灯配雨声白噪音，专注了 {min} 分钟，感觉整个人都静下来了。今天你在学什么？评论区互相监督打卡呀！\n\n#我的好同桌'
    },
    {
      title: '今日专注战绩：{todayMin}分钟！',
      content: '把手机横过来当电子翻页时钟放桌角，居然一口气学了 {min} 分钟没碰手机！目标「{flag}」进度条又往前推了一截～\n\n#我的好同桌'
    },
    {
      title: '找同桌！我在{roomNo}号房等你',
      content: '刚刚完成一轮 {min} 分钟专注，顺便摇了一杯课间特调奖励自己。同桌码 {code}，考公/考研/期末搭子随时空降一起卷！\n\n#我的好同桌'
    },
    {
      title: '我的好同桌自习室也太好出片了',
      content: '学完顺手拍了张 3:4 打卡照，暖呼呼的画风看着心情超好！今日累计 {todayMin} 分钟，称号「{tier}」，明天继续保持！\n\n#我的好同桌'
    },
    {
      title: '自律第{streak}天｜{flag}',
      content: '不求一天突飞猛进，但求每天稳稳坐下来专注一会儿。今天拿下 {min} 分钟，给同样在努力的你送一颗星光加油✨\n\n#我的好同桌'
    }
  ];

  var COFFEE_FORTUNES = [
    '今日题感上佳，卡壳的题马上就会有思路！',
    '喝一口暖饮，紧绷的肩膀放松下来吧。',
    '你认真写字的样子，真的很有光芒。',
    '慢慢来比较快，今天已经做得很棒啦！',
    '幸运签：接下来的 25 分钟零分心，一气呵成。',
    '别害怕进度慢，每一分钟都在帮你靠近目标。',
    '窗外风很轻，书页翻得很稳，安心学吧。',
    '今天的努力正在悄悄变成未来的好消息。',
    '给自己一点掌声，坐上书桌就是今天最酷的事！',
    '好运签：背过的重点，考场上正好全考到！',
    '累了就看看窗外云朵，再回来接着闯关。',
    '你不是一个人在努力，整间自习室都在陪你。',
    '每一杯温热的咖啡，都敬坚持不放弃的你。',
    '把手机静音，把焦虑静音，只留白噪音和笔尖声。',
    '今天的自律余额已充值，奖励自己一个微笑吧！',
    '上岸的风，已经吹到你的书桌前啦。'
  ];

  var CHEER_REPLIES = [
    '收到星光！我们一起上岸！',
    '谢谢同桌加油，冲完这章就喝水！',
    '回送你一颗好运星星✨',
    '同桌好暖！继续专心刷题啦～',
    '一起加油！今天一定拿下目标！',
    '收到啦！互相监督绝不摸鱼！',
    '感谢投喂星光，状态瞬间拉满！',
    '加油呀同桌，考场见真章！',
    '哇收到鼓励了，再战 25 分钟！',
    '同桌一起冲，今天全科顺顺利利！',
    '比心！学完这轮去摇杯特调～',
    '谢谢你！有同桌陪着真的不孤单！'
  ];

  var BOT_NICKNAMES = [
    '阿圆要上岸', '肖四背完了吗', '高数别挂我', '一志愿必胜', '行测上八十',
    '申论写满格', '早八必胜客', '六级一次过', '雅思七点五', '教资面试稳过',
    '法考冲鸭', '考研政治小能手', '线代救救我', '概率论不难', '英一阅读全对',
    '背词打卡酱', '论文查重稳过', '答辩顺利鸭', 'CPA在路上', '保研小锦鲤',
    '复试逆袭酱', '国考省考都行', '二战一定成', '刷完这本真题', '专业课满血',
    '今天背完三单元', '托福分手成功', '医学狗在背书', '法学生不脱发', '会计分录大师',
    '计算机考研人', '新传背书机器', '教育学上岸啦', '经济数学冲刺', '建筑快题手',
    '汉硕冲刺日记', '临床规培加油', '选调生预备役', '图书馆占座王', '自习室常驻民',
    '一颗西柚', '冰美式续命中', '半糖去冰芋泥', '焦糖烤布蕾', '抹茶千层控',
    '生椰拿铁真爱', '桂花酒酿丸子', '草莓大福团子', '厚蛋烧加芝士', '杨枝甘露少冰',
    '烤红薯暖手', '海盐卷面包', '青提气泡水', '桃子乌龙茶', '热可可加奶盖',
    '芋圆烧仙草', '芝士焗番薯', '肉桂卷爱好者', '咸蛋黄肉松青团', '芒果班戟酱',
    '柠檬红茶去冰', '栗子蒙布朗', '黑糖珍珠鲜奶', '冰博克dirty', '蜜瓜雪冰',
    '手冲耶加雪菲', '白桃慕斯蛋糕', '开心果巴斯克', '南瓜浓汤配法棍', '蒜香黄油吐司',
    '脆皮五花肉', '番茄肥牛米线', '小笼包配醋', '关东煮萝卜', '糖炒栗子香',
    '豆乳盒子控', '提拉米苏微苦', '伯爵红茶司康', '蓝莓山药泥', '椰子鸡汤底',
    '红豆双皮奶', '烤棉花糖吐司', '牛油果奶昔', '冰镇酸梅汤', '山楂小糖葫芦',
    '糯米糍软乎乎', '可颂配黄油', '桂花酸奶碗', '苹果派刚出炉', '焦糖布丁摇摇',
    'momo在自习', '晚风吹过小院', '橘子汽水气泡', '林间小鹿酱', '慢热小行星',
    '今天也要开心呀', '不熬夜挑战中', '云朵收集癖', '落日飞行日记', '窗边听雨人',
    '电量百分百', '松弛感练习生', '早睡失败选手', '星河滚烫', '人间小甜饼',
    '安静长大的树', '山海皆可平', '微风与白衬衫', '清欢渡岁月', '偷得浮生半日',
    '月光漫过书桌', '碎冰碰壁当啷响', '夏夜萤火虫', '秋日银杏叶', '冬日暖阳里',
    '春日限定心动', 'momo爱喝美式', 'momo悄悄变强', 'momo背单词中', 'momo不摸鱼',
    '一只路过的云', '海盐味晚风', '白日梦想家', '失眠飞行员', '银河邮递员',
    '慢吞吞小蜗牛', '快乐星球居民', '温柔半两', '折纸飞机去远方', '青柠味夏天',
    '山野雾气散了', '满船清梦压星河', '热忱不减', '顺风顺水顺财神', '把日子过成诗',
    '橘猫团子妈', '养一只布偶', '困困熊', '小狗不emo', '柯基小短腿',
    '芝士柴犬', '三花猫猫头', '德文卷毛控', '仓鼠囤粮中', '垂耳兔软软',
    '水豚噜噜', '小熊猫滚滚', '萨摩耶微笑', '银渐层糯米', '金渐层招财',
    '奶牛猫拆家', '暹罗猫挖煤', '比熊棉花糖', '博美小狐狸', '金毛大暖男',
    '边牧太聪明', '蓝猫胖墩墩', '缅因大猫猫', '龙猫躲雨中', '刺猬小球球',
    '小鸭子嘎嘎', '企鹅摇摇摆摆', '海獭手拉手', '树懒慢慢来', '小狐狸打盹',
    '猫爪肉垫控', '摇尾巴小柴', '呼噜噜小奶猫', '兔子警官', '小熊软糖派',
    'Luna在看书', 'Kiki_study', 'Nora写论文', 'Milo喝拿铁', 'Chloe冲雅思',
    'Leo刷算法', 'Mia的书桌', 'Aria早起中', 'Lucas学英语', 'Zoey记笔记',
    'Eva听雨声', 'Owen写代码', 'Iris背专业课', 'Noah在图书馆', 'Ruby冲期末',
    'Coco爱自习', 'Vivi攒番茄', 'Max不摸鱼', 'Yuki学日语', 'Sora看晚霞',
    'Hana的笔记本', 'Kira小自习室', 'Amber暖台灯', 'Olive读外刊', 'Sunny好心情',
    'Momo_coffee', 'Lulu画手账', 'Tina冲刺中', 'Belle早八人', 'Ray静心学'
  ];

  var DEFAULT_PROFILE = {
    schemaVersion: 1,
    nickname: '',
    coins: 0,
    tickets: 1,
    snacks: 0,
    avatar: { avatarId: 0, accId: 0, petId: null, petAffinity: {} },
    desk: {
      lampOn: true,
      weather: 'morning',
      themeId: 'TH01',
      ownedThemes: ['TH01'],
      ownedStamps: [],
      ownedFrames: [],
      ownedStickers: [],
      ownedReceiptBadges: [],
      selectedStamp: null,
      slots: { lamp: 'DP01', drink: 'DP02', leftProp: null, rightProp: null },
      flagText: '今天也要认真专注呀',
      countdown: { title: '', targetDate: '' }
    },
    room: { mode: 'public_board', board: 1, lastPublicBoard: 1, subRoom: 0, roomNo: 101, preferOffline: false },
    focus: {
      firstFocusDone: false,
      totalMinutes: 0,
      totalTomatoes: 0,
      todayDate: '',
      lastRankDateBj: '',
      todayRankMinutesBj: 0,
      todayMinutes: 0,
      todayCoinsEarned: 0,
      todayFirstTomatoDone: false,
      activeSession: null
    },
    checkin: {
      round: 1,
      claimedCount: 0,
      lastClaimDate: '',
      lastDoubleDate: '',
      checkedInDate: '',
      streakDays: 0,
      maxStreakDays: 0,
      brokenStreakPrev: 0,
      brokenDate: '',
      brokenDays: 0,
      repairedInRound: false,
      lastSeenAt: 0
    },
    gacha: { totalPulls: 0, pitySR: 0, pitySSR: 0, shards: 0, firstPullDone: false },
    compendium: {
      unlockedIds: ['AV01', 'AC01', 'DP01', 'DP02'],
      newIds: [],
      claimedMilestones: [],
      unlockedDrinks: []
    },
    achievements: {
      counters: { lampToggles: 0, petTaps: 0, cheersSent: 0, notesOrPhotos: 0, drinksBrewed: 0, nightSessions: 0 },
      unlockedIds: [],
      claimedIds: []
    },
    growth: { followGuideMuted: false, redeemedCodes: [], notesPostedCount: 0, invitedBuddy: null },
    settings: {
      muted: false,
      haptic: true,
      musicType: 'lofi',
      volumes: { music: 0.65, rain: 0.45, page: 0.25, fire: 0.20, clock: 0.15 },
      landscapePref: false
    }
  };

  function deepClone(obj) {
    if (obj === null || typeof obj !== 'object') return obj;
    return JSON.parse(JSON.stringify(obj));
  }

  function deepMergeDefaults(def, raw) {
    if (def === null) {
      if (raw === null || raw === undefined) return null;
      if (typeof raw === 'string') return raw;
      if (typeof raw === 'object') return JSON.parse(JSON.stringify(raw));
      return null;
    }
    if (typeof def === 'number') {
      return (typeof raw === 'number' && Number.isFinite(raw)) ? raw : def;
    }
    if (typeof def === 'string') {
      return (typeof raw === 'string') ? raw : def;
    }
    if (typeof def === 'boolean') {
      return (typeof raw === 'boolean') ? raw : def;
    }
    if (Array.isArray(def)) {
      return Array.isArray(raw) ? raw.slice() : def.slice();
    }
    if (Object.keys(def).length === 0) {
      return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? JSON.parse(JSON.stringify(raw)) : {};
    }
    var out = {};
    var src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    var keys = Object.keys(def);
    for (var i = 0; i < keys.length; i += 1) {
      var k = keys[i];
      out[k] = deepMergeDefaults(def[k], src[k]);
    }
    return out;
  }

  function migrateProfile(raw) {
    var merged = deepMergeDefaults(DEFAULT_PROFILE, raw || {});
    merged.schemaVersion = 1;
    var baseUnlocked = ['AV01', 'AC01', 'DP01', 'DP02'];
    for (var i = 0; i < baseUnlocked.length; i += 1) {
      if (merged.compendium.unlockedIds.indexOf(baseUnlocked[i]) < 0) {
        merged.compendium.unlockedIds.push(baseUnlocked[i]);
      }
    }
    if (merged.desk.ownedThemes.indexOf('TH01') < 0) {
      merged.desk.ownedThemes.unshift('TH01');
    }
    if (merged.checkin.streakDays > merged.checkin.maxStreakDays) {
      merged.checkin.maxStreakDays = merged.checkin.streakDays;
    }
    return merged;
  }

  function getItemById(id) {
    for (var i = 0; i < ITEMS.length; i += 1) {
      if (ITEMS[i].id === id) return ITEMS[i];
    }
    return null;
  }

  function getGachaPoolItems() {
    var list = [];
    for (var i = 0; i < ITEMS.length; i += 1) {
      if (ITEMS[i].source === 'blindbox') list.push(ITEMS[i]);
    }
    return list;
  }

  function getBuildingByBoard(board) {
    for (var i = 0; i < BUILDINGS.length; i += 1) {
      if (BUILDINGS[i].board === board) return BUILDINGS[i];
    }
    return BUILDINGS[0];
  }

  function getThemeById(themeId) {
    for (var i = 0; i < WORKBENCH_THEMES.length; i += 1) {
      if (WORKBENCH_THEMES[i].id === themeId) return WORKBENCH_THEMES[i];
    }
    return WORKBENCH_THEMES[0];
  }

  function getStampById(stampId) {
    for (var i = 0; i < PHOTO_STAMPS.length; i += 1) {
      if (PHOTO_STAMPS[i].id === stampId) return PHOTO_STAMPS[i];
    }
    return null;
  }

  var StudyCatalog = {
    BUILDINGS: BUILDINGS,
    WEATHERS: WEATHERS,
    STICKY_NOTE_POOL: STICKY_NOTE_POOL,
    ITEMS: ITEMS,
    DESK_SLOTS_META: DESK_SLOTS_META,
    WORKBENCH_THEMES: WORKBENCH_THEMES,
    PHOTO_STAMPS: PHOTO_STAMPS,
    PET_SNACK_PRICE: PET_SNACK_PRICE,
    PET_AFFINITY_QUOTES: PET_AFFINITY_QUOTES,
    SECRET_CODE_SALT: SECRET_CODE_SALT,
    SECRET_CODE_HASHES: SECRET_CODE_HASHES,
    STUDY_TIERS: STUDY_TIERS,
    STUDY_PERCENT_ANCHORS: STUDY_PERCENT_ANCHORS,
    BREAK_DRINKS: BREAK_DRINKS,
    MIDNIGHT_WINDOW: MIDNIGHT_WINDOW,
    COUNTDOWN_LIMITS: COUNTDOWN_LIMITS,
    ATLAS_META: ATLAS_META,
    AVATAR_HEAD_ANCHORS: AVATAR_HEAD_ANCHORS,
    CHECKIN_REWARDS_ROUND1: CHECKIN_REWARDS_ROUND1,
    CHECKIN_REWARDS_LOOP: CHECKIN_REWARDS_LOOP,
    COMPENDIUM_MILESTONES: COMPENDIUM_MILESTONES,
    ACHIEVEMENTS: ACHIEVEMENTS,
    GACHA_CONFIG: GACHA_CONFIG,
    NOTE_TEMPLATES: NOTE_TEMPLATES,
    COFFEE_FORTUNES: COFFEE_FORTUNES,
    CHEER_REPLIES: CHEER_REPLIES,
    BOT_NICKNAMES: BOT_NICKNAMES,
    DEFAULT_PROFILE: DEFAULT_PROFILE,
    deepMergeDefaults: deepMergeDefaults,
    migrateProfile: migrateProfile,
    deepClone: deepClone,
    getItemById: getItemById,
    getGachaPoolItems: getGachaPoolItems,
    getBuildingByBoard: getBuildingByBoard,
    getThemeById: getThemeById,
    getStampById: getStampById
  };

  global.StudyCatalog = StudyCatalog;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = StudyCatalog;
  }
}(typeof window !== 'undefined' ? window : globalThis));
