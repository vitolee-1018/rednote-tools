# 《我的好同桌》（原云端自习室）详细技术设计文档（Tech Design）

> **对应需求文档**：[design.md](./design.md) (V1.4)  
> **运行基线**：小红书小工具离线 H5 容器（零外链、零 `.mp3/.wav`、ES2017 / Android Chrome 61 / iOS WKWebView、复用 `shared/xhs-bridge.js` & `shared/ui-icons.js`）  
> **架构目标**：全模块纯逻辑与 DOM/Canvas 视图彻底解耦；所有纯逻辑引擎（模块 1~4）支持在 Node.js 零依赖直跑自动化单测。

---

## 一、 工程目录与模块依赖总览

```text
11-virtual-study-room/
├── design.md                      # 需求与玩法定稿文档 (V1.4)
├── tech-design.md                 # 本技术设计文档
├── dist/
│   ├── index.html                 # Zero-JS 首屏静态可见壳 + defer 脚本引入（严禁内联脚本）
│   └── assets/
│       ├── style.css              # Chrome 61 基线样式（禁 inset:0 / flex gap）
│       ├── xhs-bridge.js          # [自动同步] 小红书端能力桥接真源（已内置只读方法 fetchRankListOnly）
│       ├── ui-icons.js            # [自动同步] 极简公共图标真源
│       ├── catalog.js             # [模块 1] 静态数据配置 + 200 真实感昵称池
│       ├── room-sync-engine.js    # [模块 2] 32 房位图编解码 + 200 昵称无差别人机 + 6 位同桌码
│       ├── focus-engine.js        # [模块 3] 番茄钟/息屏时间戳续算 + 防作弊结算
│       ├── meta-systems.js        # [模块 4] 01签到 / 02成就图鉴 / 03暗号 / 04盲盒 / 06段位
│       ├── audio-mixer.js         # [模块 5] Web Audio 双轨混音台（Lo-Fi/八音盒 + 4白噪音）
│       ├── scene-renderer.js      # [模块 6] AIGC 零错位渲染 + 桌面微互动 + 3:4 打卡照导出
│       ├── app.js                 # [模块 7] 主状态机 + 6 分钟心跳调度 + 切后台生命周期守卫
│       └── img/                   # AIGC 底图与 cutout-grid.mjs 切图 + [按需同步] shared/art/watercolor/ui-icons.png（目标总 ZIP ≤ 1.15 MiB，红线 ≤ 1.50 MiB）
├── publish-assets/                # icon.png (1024×1024, ≤250K) + cover-3x4.png (900×1200)
└── tests/
    └── app.test.js                # Node 自动化回归测试套件
```

### 模块调用关系
```mermaid
flowchart TD
    APP["app.js (主控制器/状态机/心跳调度)"]
    CAT["catalog.js (配置 + 200昵称池)"]
    ROOM["room-sync-engine.js (32房位图 + 人机 + 6位码)"]
    FOCUS["focus-engine.js (专注计时 + 防调表)"]
    META["meta-systems.js (签到/图鉴/成就/盲盒/暗号/段位)"]
    AUDIO["audio-mixer.js (Web Audio 音乐+白噪音)"]
    RENDER["scene-renderer.js (AIGC渲染 + 3:4海报)"]
    BRIDGE["xhs-bridge.js (存储/榜单/常亮/分享/发笔记)"]

    APP --> ROOM
    APP --> FOCUS
    APP --> META
    APP --> AUDIO
    APP --> RENDER
    APP --> BRIDGE
    ROOM --> CAT
    FOCUS --> CAT
    META --> CAT
    RENDER --> CAT
```

---

## 二、 核心模块详细实现逻辑与伪代码

---

### 模块 1：全局目录与 200 昵称库（`catalog.js`）

**职责**：声明全项目不可变静态真源（4 栋楼 32 房配置、36 件图鉴物品、盲盒概率池、签到表、成就表、8 档段位、8 套无黑话发笔记模板、以及 **200 个小红书风格昵称池**）。

```js
// 4 栋楼 × 8 间子房 = 32 间真实房号映射
const BUILDINGS = [
  { board: 1, prefix: 1, name: '考研考公冲刺楼', defaultWeather: 'morning', tag: '备考', studyTags: ['考研政治', '行测刷题', '申论背诵', '专业课'] },
  { board: 2, prefix: 2, name: '高校期末图书馆', defaultWeather: 'rain',    tag: '期末', studyTags: ['高数刷题', '六级词汇', '期末论文', '线代复盘'] },
  { board: 3, prefix: 3, name: '深夜居家办公屋', defaultWeather: 'night',   tag: '办公', studyTags: ['周报整理', '写代码', '副业剪辑', '复盘PPT'] },
  { board: 4, prefix: 4, name: '雅思英语打卡角', defaultWeather: 'sunset',  tag: '语言', studyTags: ['雅思口语', '外刊精读', '听力精听', '托福写作'] }
];
// 房号规则：roomNo = building.prefix * 100 + (subRoom + 1)
// 例如：board=2, subRoom=4 -> 房号 205
const STICKY_NOTE_POOL = [ /* 24 张高共鸣学习便签池（由 FNV-1a + Mulberry32 每日确定性轮换 6 张） */ ];

// 36 件主图鉴（4 初始免费 + 1 首轮 Day 7 签到专属不进盲盒池 + 31 盲盒常驻池 [8N / 11R / 9SR / 3SSR]）
const ITEMS = [
  // 角色形象 (8)：初始 AV01 元气丸子头；盲盒 N: AV02 针织毛衣学姐, AV03 卫衣清爽学长；
  //              盲盒 R: AV04 双马尾研友, AV05 圆框眼镜学霸, AV06 贝雷帽插画生；
  //              盲盒 SR: AV07 睡衣熬夜修仙鹅, AV08 复古英伦学院派
  // 可爱饰品 (8)：初始 AC01 奶油发夹(head)；盲盒 N: AC02 星星发卡(head), AC03 迷你闹钟立牌(desk)；
  //              盲盒 R: AC04 蝴蝶结发带(head), AC05 护眼蓝光镜(head), AC06 招财小达摩(desk)；
  //              盲盒 SR: AC07 降噪猫耳耳机(head), AC08 迷你小风扇(desk)
  // 治愈桌宠 (4)：Day 7 签到专属(不进盲盒池) PT01 橘猫团子(SSR)；
  //              盲盒 SSR: PT02 布偶奶盖, PT03 招财小柯基, PT04 啃瓜子仓鼠
  // 书桌摆件 (16)：初始 DP01 奶油护眼台灯(lamp), DP02 热美式马克杯(drink)；
  //              盲盒 N: DP03 考研真题书堆(leftProp), DP04 复古铁皮笔筒(leftProp), DP05 便利贴盒(rightProp), DP06 陶瓷水壶(drink)；
  //              盲盒 R: DP07 绿罩复古台灯(lamp), DP08 冰摇抹茶拿铁(drink), DP09 翻页桌历(rightProp), DP10 护颈毛绒靠垫(leftProp), DP11 草莓牛奶盒(drink)；
  //              盲盒 SR: DP12 落日氛围灯(lamp), DP13 雪松香薰蜡烛(rightProp), DP14 iPad 手写笔套装(leftProp), DP15 复古机械青轴键盘(leftProp), DP16 星空玻璃沙漏(rightProp)
];

// 6 槽自由桌搭 DIY 槽位定义（所见即所得，直接驱动场景渲染与打卡照）
const DESK_SLOTS_META = ['lamp', 'drink', 'leftProp', 'rightProp', 'pet', 'themeId'];

// 后期消耗黑洞（桌搭工坊 / 小卖部，不计入主图鉴 100%）
const WORKBENCH_THEMES = [
  { id: 'TH01', name: '原木默认', price: 0 },
  { id: 'TH02', name: '奶油格纹', price: 300 },
  { id: 'TH03', name: '胡桃复古', price: 400 },
  { id: 'TH04', name: '抹茶日式', price: 500 },
  { id: 'TH05', name: '薄荷苏打', price: 600 },
  { id: 'TH06', name: '法式蕾丝', price: 800 },
  { id: 'TH07', name: '暗夜星河', price: 1000 } // 6 套付费合计 3,600 币
];
const PHOTO_STAMPS = [ /* 4 款限定出片印章：上岸大吉/全科高分/早睡早起/松弛大师，每款 400 币或 40 星尘 */ ];
const PET_SNACK_PRICE = { coins: 80, shards: 15 }; // 无限复购提升亲密度 Lv.1~10

// 3 组离线暗号（仅存加盐 FNV-1a 哈希，源码与文档严禁出现明文，不计入主图鉴 100%）
// 归一化 + 加盐规则：hashSecretCode(raw) = fnv1a32('vsr11_salt_2026:' + String(raw || '').trim().toUpperCase())
const SECRET_CODE_HASHES = [
  { hash: 0x00000000, reward: { coins: 80, sticker: 'STK_CODE_A' } },    // 暗号A: +80币+贴纸
  { hash: 0x00000000, reward: { coins: 80, snacks: 1 } },                // 暗号B: +80币+零食×1
  { hash: 0x00000000, reward: { coins: 100, badge: '头号学友' } }        // 暗号C: +100币+小票角标
]; // Stage 2 编码时填入真实 FNV-1a 32-bit 哈希常量

// 8 档学霸段位（按生涯 totalMinutes，补齐 sop/systems/06 四要素 + 无榜本地超越百分比插值锚点）
const STUDY_TIERS = [
  { min: 0,    name: '自习萌新',   color: '#95A5A6', comment: '刚翻开第一页，书桌灯光已为你点亮~' },
  { min: 30,   name: '课桌常客',   color: '#5DADE2', comment: '坐得住半小时，就已经赢过拖延症啦' },
  { min: 120,  name: '心流学徒',   color: '#48C9B0', comment: '逐渐进入无人打扰的专注小宇宙' },
  { min: 360,  name: '番茄达人',   color: '#F5B041', comment: '一颗颗熟透的番茄，都是认真生活的证据' },
  { min: 900,  name: '考场卷王',   color: '#EB984E', comment: '同桌都在偷偷看你的刷题背影' },
  { min: 1800, name: '自律先锋',   color: '#E67E22', comment: '把枯燥的日常熬成稳定的掌控感' },
  { min: 3600, name: '通宵守夜人', color: '#8E44AD', comment: '见过凌晨星空的自习室，终将迎来天亮' },
  { min: 6000, name: '图书馆传说', color: '#D4AC0D', comment: '自习室里的定海神针，全楼的学霸标杆！' }
];
const STUDY_PERCENT_ANCHORS = [ [0, 5], [30, 28], [120, 52], [360, 74], [900, 88], [1800, 94], [3600, 98], [6000, 99.5] ];

// 课间 5 分钟 16 款好运特调拉花（00:00~04:00 必出隐藏款 DR16 深夜温牛奶）
const BREAK_DRINKS = [
  '桂花拿铁', '冰摇西柚美式', '海盐芝士乌龙', '焦糖玛奇朵',
  '抹茶生椰', '热可可棉花糖', '柚子气泡冰咖', '燕麦拿铁',
  '白桃乌龙冰萃', '姜饼暖拿铁', '芋泥波波鲜奶', '伯爵红茶拿铁',
  '黑芝麻厚乳', '荔枝玫瑰冷萃', '青提冰美式', '深夜温牛奶' // DR16 深夜隐藏款
];
const MIDNIGHT_WINDOW = { startHour: 0, endHour: 4 }; // 00:00~04:00 深夜守夜人彩蛋时段
const COUNTDOWN_LIMITS = { titleMaxLen: 8 };           // 自定义目标倒数翻页立牌标题上限 8 字

// 图集元数据契约（cutout-grid.mjs 切图对齐，禁止单图 scatter 加载）
var ATLAS_META = {
  avatars:    { src: './assets/img/avatars-sheet.png',     cols: 4, rows: 4, cell: 160 },
  petsPlants: { src: './assets/img/pets-plants-sheet.png', cols: 4, rows: 3, cell: 144 },
  deskProps:  { src: './assets/img/desk-props-sheet.png',  cols: 4, rows: 4, cell: 144 }, // 完整 16 格对应 DP01~DP16
  badges:     { src: './assets/img/study-badges.png',      cols: 2, rows: 2, cell: 128 },
  uiIcons:    { src: './assets/img/ui-icons.png',          cols: 4, rows: 5, cell: 96  }
};

// 8 位角色独立头顶锚点（避免不同发型与缩放下饰品错位）
var AVATAR_HEAD_ANCHORS = [
  { x: 0.50, y: 0.16 }, { x: 0.50, y: 0.18 }, { x: 0.52, y: 0.17 }, { x: 0.50, y: 0.15 },
  { x: 0.50, y: 0.18 }, { x: 0.48, y: 0.16 }, { x: 0.50, y: 0.19 }, { x: 0.50, y: 0.15 }
];

// 200 个小红书原生风格去重昵称池（绝不出现 AI/机器人/编号后缀）
const BOT_NICKNAMES = [
  // 备考上岸 ~40个: '阿圆要上岸', '肖四背完了吗', '高数别挂我', ...
  // 生活美食 ~50个: '一颗西柚', '冰美式续命中', '半糖去冰芋泥', ...
  // momo/网感 ~45个: 'momo在自习', '晚风吹过小院', '橘子汽水气泡', ...
  // 萌宠治愈 ~35个: '橘猫团子妈', '养一只布偶', '困困熊', ...
  // 英文混搭 ~30个: 'Luna在看书', 'Kiki_study', 'Nora写论文', ...
]; // 自动化测试强校验：BOT_NICKNAMES.length === 200 && new Set(BOT_NICKNAMES).size === 200
```

---

### 模块 2：32 房位图编解码、溢流路由与无差别人机调度引擎（`room-sync-engine.js`）

**职责**：① 20-bit 排行榜位图编解码（`statusId` 仅 `0~2`，自然 18 分钟 TTL 过期）；② 32 间公房（`101~408`）与 `501~599` 云端静音自习间双层溢流路由；③ 真人列表过滤 + `selfScore` 精准排重；④ **200 昵称无差别人机生命周期状态机**；⑤ 首页「今日学习人数 & 房间数」确定性计算；⑥ 6 位同桌邀请码编解码。

#### 2.0 公共层增量接口契约（`shared/xhs-bridge.js`）
已在 `shared/xhs-bridge.js` 新增轻量只读方法并通过 `node scripts/sync-shared.mjs` 同步全仓：
```js
// shared/xhs-bridge.js 增量方法（立省 50% 读榜 QPS，独立 rankListOnlyCache 不污染 rankCache 的 myRank 契约）
async function fetchRankListOnly(board, period, forceRefresh) {
  // 命中校验时优先只读 rankCache.list（若新鲜），写入时仅写独立 rankListOnlyCache(45s)
  // invalidateBoardCache(board) 同步清理 rankCache 与 rankListOnlyCache
  // 仅调用 miniTool.getRankList({ board: b, period: p })，彻底跳过无用的 getMyRank
  // 返回 { ok: true, cached, list } 或 { ok: false, reason, errCode }
}
```
> **榜单展示隔离红线**：`board: 1~4`（固定 `period: 'day'`）仅作后台 32 房通信通道，**绝不对玩家外露榜单数字**；排行榜弹窗 UI **仅展示 `board: 5` 学霸榜**。

#### 2.1 核心位图编解码（无 `statusId=3`，严格 `[4096, 986111] < 999,999`）
```js
var BUILDING_OVERFLOW_THRESHOLD = 36; // 单楼活跃真人阈值（留 20% 离座 TTL 缓冲，公房理论上限 32×6=192）

function getBeijingParts(nowMs) {
  var bj = new Date((nowMs || Date.now()) + 8 * 3600000);
  var y = bj.getUTCFullYear();
  var m = String(bj.getUTCMonth() + 1).padStart(2, '0');
  var d = String(bj.getUTCDate()).padStart(2, '0');
  var minuteOfDay = bj.getUTCHours() * 60 + bj.getUTCMinutes(); // 0 ~ 1439
  return {
    dateKey: '' + y + m + d,
    minuteOfDay: minuteOfDay,
    tick6: Math.floor(minuteOfDay / 6) // 0 ~ 239（每 6 分钟一格）
  };
}

// 编码：score = (tick6 + 1) * 4096 + payload12
// 取消 statusId=3 离座写入，范围：[4096, 986111] —— 永不为 0，严格 < 999,999
function encodeRoomHeartbeat(params, nowMs) {
  var tick6 = getBeijingParts(nowMs).tick6;       // 0 ~ 239
  var statusId = clampInt(params.statusId, 0, 2); // b11..b10: 0=专注 1=冲刺 2=课间喝水（禁用 3）
  var subRoom  = clampInt(params.subRoom,  0, 7); // b9..b7: 每栋楼 8 间房
  var avatarId = clampInt(params.avatarId, 0, 7); // b6..b4: 8 款完整可爱角色
  var accId    = clampInt(params.accId,    0, 7); // b3..b1: 8 款独立饰品
  var petFlag  = params.petFlag ? 1 : 0;          // b0

  var payload12 = (statusId << 10) | (subRoom << 7) | (avatarId << 4) | (accId << 1) | petFlag;
  return (tick6 + 1) * 4096 + payload12;
}

function decodeRoomHeartbeat(score) {
  var s = Math.floor(Number(score) || 0);
  if (s < 4096 || s > 986111) return null;
  var tick6 = Math.floor(s / 4096) - 1;
  var p = s & 4095;
  var statusId = (p >> 10) & 3;
  if (statusId > 2) return null; // 兼容兜底：剔除非法状态 3
  return {
    tick6: tick6,
    statusId: statusId,
    subRoom:  (p >> 7)  & 7,
    avatarId: (p >> 4)  & 7,
    accId:    (p >> 1)  & 7,
    petFlag:  p & 1
  };
}
```

#### 2.2 房号解析、双层溢流路由 & `selfScore` 精准排重
```js
// 解析用户输入房号：仅匹配纯 3 位数字 101~408（公房）与 501~599（云端静音自习间），严禁 parseInt 截断 6 位同桌码
function parseRoomNo(rawRoomNo) {
  var s = String(rawRoomNo || '').trim().toUpperCase();
  if (!/^\d{3}$/.test(s)) return null;
  var n = Number(s);
  if (n >= 501 && n <= 599) {
    return { mode: 'overflow_ai', roomNo: n, board: 0, subRoom: n - 501 };
  }
  var buildingIdx = Math.floor(n / 100); // 1 ~ 4
  var roomSlot = (n % 100) - 1;          // 0 ~ 7
  if (buildingIdx < 1 || buildingIdx > 4 || roomSlot < 0 || roomSlot > 7) return null;
  return { mode: 'public_board', roomNo: n, board: buildingIdx, subRoom: roomSlot };
}

// 统一解析入房弹窗输入（先严格匹配 3 位纯数字房号，未命中再走 6 位 Crockford Base32 同桌码）
function resolveRoomOrInviteInput(rawInput) {
  var room = parseRoomNo(rawInput);
  if (room) return { type: 'room', room: room };
  var buddy = decodeBuddyInviteCode(rawInput);
  if (buddy) return { type: 'invite', buddy: buddy };
  return null;
}

// 过滤某栋楼拉回来的 getRankList，筛出指定 subRoom 的当前在座真人（仅用 selfScore 精确跳过 1 条）
function extractActiveRealUsers(rankList, board, subRoom, nowMs, selfScore) {
  var bj = getBeijingParts(nowMs);
  var curTick = bj.tick6;
  var active = [];
  var skippedSelf = false;
  for (var i = 0; i < (rankList || []).length; i++) {
    var row = rankList[i];
    var rawScore = Number(row.score) || 0;
    if (!skippedSelf && selfScore > 0 && rawScore === selfScore) {
      skippedSelf = true; // 精准跳过自己 1 条记录，绝不按昵称误删同名路人 momo
      continue;
    }
    var d = decodeRoomHeartbeat(rawScore);
    if (!d) continue;
    // 超过 3 个 tick（18 分钟）无心跳 → 自然过期剔除，杜绝离座霸榜截断
    if (curTick - d.tick6 > 3 || d.tick6 > curTick + 1) continue;
    if (d.subRoom !== subRoom) continue;
    active.push({
      uid: 'real_' + i + '_' + (row.nickname || 'anon'),
      nickname: row.nickname || '匿名同桌',
      isReal: true, // 仅供内部排序优先保留，UI 严禁展示区分标识！
      studyTag: getStudyTagForSeat(board, bj.dateKey, row.nickname || 'anon'), // 与人机同楼共用 fnv1a32 标签池，视觉 100% 无差异
      avatarId: d.avatarId,
      accId: d.accId,
      statusId: d.statusId,
      petFlag: d.petFlag,
      lastTick6: d.tick6
    });
  }
  return active;
}

function calcOverflowRoomNo(dateKey, targetBuilding, requestedSubRoom) {
  var seed = 'overflow_' + dateKey + '_' + (targetBuilding || 1) + '_' + (requestedSubRoom != null ? requestedSubRoom : 'auto');
  return 501 + (fnv1a32(seed) % 99);
}

// 双层房间路由（冷启动仅单楼探测 1 号楼，严禁并发扫 4 栋楼；支持可选 requestedSubRoom 校验指定房号，且用 selfScore 精准跳过自己）
function routeRoomAllocation(fetchRes, targetBuilding, nowMs, requestedSubRoom, selfScore) {
  var bj = getBeijingParts(nowMs);
  var deterministicAiNo = calcOverflowRoomNo(bj.dateKey, targetBuilding, requestedSubRoom);

  // 无榜环境（<9.51 / 1005 / 10003）或 2009 限频 → 无感溢流至 501~599 静音自习间（0 QPS）
  if (!fetchRes || !fetchRes.ok) {
    return { mode: 'overflow_ai', roomNo: deterministicAiNo, board: 0, subRoom: deterministicAiNo - 501 };
  }
  var counts = [0, 0, 0, 0, 0, 0, 0, 0];
  var totalActive = 0;
  var curTick = bj.tick6;
  var skippedSelf = false;
  (fetchRes.list || []).forEach(function (row) {
    var rawScore = Number(row.score);
    if (!skippedSelf && selfScore && rawScore === selfScore) {
      skippedSelf = true;
      return;
    }
    var d = decodeRoomHeartbeat(rawScore);
    if (d && curTick - d.tick6 <= 3 && d.tick6 <= curTick + 1) {
      counts[d.subRoom] += 1;
      totalActive += 1;
    }
  });
  // 单楼活跃真人达到阈值 36 → 溢流至 501~599 静音自习间，彻底停止心跳与轮询
  if (totalActive >= BUILDING_OVERFLOW_THRESHOLD) {
    return { mode: 'overflow_ai', roomNo: deterministicAiNo, board: 0, subRoom: deterministicAiNo - 501 };
  }
  // 手动输入指定房号（0~7）：优先校验目标房是否未满 5 真人
  var requestedFull = false;
  if (typeof requestedSubRoom === 'number' && requestedSubRoom >= 0 && requestedSubRoom < 8) {
    if (counts[requestedSubRoom] < 5) {
      return {
        mode: 'public_board',
        roomNo: targetBuilding * 100 + (requestedSubRoom + 1),
        board: targetBuilding,
        subRoom: requestedSubRoom,
        requestedFull: false
      };
    }
    requestedFull = true;
  }
  // 防扎堆分配：优先 1~4 人房，次选空房，否则选最少人房
  var picked = -1;
  for (var i = 0; i < 8; i++) if (counts[i] >= 1 && counts[i] <= 4) { picked = i; break; }
  if (picked < 0) for (var j = 0; j < 8; j++) if (counts[j] === 0) { picked = j; break; }
  if (picked < 0) {
    picked = 0;
    for (var k = 1; k < 8; k++) if (counts[k] < counts[picked]) picked = k;
  }
  return {
    mode: 'public_board',
    roomNo: targetBuilding * 100 + (picked + 1),
    board: targetBuilding,
    subRoom: picked,
    requestedFull: requestedFull
  };
}
```

#### 2.3 200 昵称无差别人机调度与 6 席混排算法
```js
// 按北京时间作息曲线决定房间目标总人数（含玩家自己，6 座上限）
function getTargetRoomOccupancy(minuteOfDay, seed) {
  var h = minuteOfDay / 60;
  var rng = createMulberry32(seed);
  if ((h >= 9 && h < 11.5) || (h >= 14 && h < 17.5) || (h >= 19.5 && h < 23.5)) {
    return rng() < 0.7 ? 6 : 5; // 黄金学习时段：5~6 人（几乎满座）
  }
  if (h >= 2 && h < 7.5) {
    return 2 + Math.floor(rng() * 3); // 凌晨通宵档：2~4 人（真实深夜感）
  }
  return 4 + Math.floor(rng() * 2); // 其余时段：4~5 人
}

// 房间 6 席合成器（seatIndex = 5 固定给玩家，0~4 由「同桌码好友 > 真人 > 无差别人机」填充）
function composeRoomSeats(roomNo, realUsers, botPoolState, invitedBuddy, nowMs) {
  var bj = getBeijingParts(nowMs);
  var targetTotal = getTargetRoomOccupancy(bj.minuteOfDay, fnv1a32(bj.dateKey + '_' + roomNo));
  var neededCompanions = Math.max(1, targetTotal - 1); // 最多 5 位同桌

  // 1. 先清理已到点离座的人机，并刷新在座人机状态（满 20~25 分钟概率切休息喝水 2~4 分钟）
  botPoolState = stepBotLifecycle(botPoolState, roomNo, bj.dateKey, nowMs);

  // 2. 优先级装配同桌：同桌邀请码好友(置顶 0 号位) → 真人(最多占满5席) → 人机补齐空位
  // 跨轮换严格去重：botPoolState.usedToday 按 dateKey 记录当日已用昵称，确保同房同日绝不重名
  if (botPoolState.dateKey !== bj.dateKey) {
    botPoolState.dateKey = bj.dateKey;
    botPoolState.usedToday = {};
  }
  var companions = [];
  var activeSeatNames = {}; // 仅记录当前在座成员（invitedBuddy + realUsers + 在座人机），绝不混入历史 usedToday
  if (invitedBuddy) {
    companions.push(invitedBuddy);
    activeSeatNames[invitedBuddy.nickname] = true;
  }
  for (var i = 0; i < realUsers.length && companions.length < 5; i++) {
    // 仅跳过与 0 号位专属同桌重名者，绝不因历史人机名或同房同名真人（如两位 momo）而误删真人
    if (invitedBuddy && realUsers[i].nickname === invitedBuddy.nickname) continue;
    companions.push(realUsers[i]);
    activeSeatNames[realUsers[i].nickname] = true;
  }
  // 真人不足目标人数时，由 200 昵称人机平滑补位：复用当前活跃人机避重 activeSeatNames，仅生成全新人机时查重 botPoolState.usedToday
  while (companions.length < neededCompanions) {
    var bot = pickOrSpawnBot(botPoolState, activeSeatNames, botPoolState.usedToday, roomNo, bj.dateKey, nowMs);
    companions.push(bot);
    activeSeatNames[bot.nickname] = true;
    botPoolState.usedToday[bot.nickname] = true;
  }
  return {
    seats: companions,          // 长度 <= 5，与玩家共同组成 6 人精致小房
    occupiedCount: companions.length + 1, // 恒 <= 6，供顶栏「X/6人」展示
    realCountInRoom: Math.min(6, realUsers.length + 1),
    botPoolState: botPoolState
  };
}
```

#### 2.4 首页「今日学习人数 & 房间数」+ 6 位同桌邀请码
```js
// 首页今日学习人数（全网同一分钟看到完全一致的平滑增长数值 + 真实拉取增量）
function calcTodayStudyStats(nowMs, realListCount) {
  var bj = getBeijingParts(nowMs);
  var baseCurve = 0;
  // 按分钟积分模拟全天自然增长（0点起，早8点~280人，午14点~950人，晚22点~2400人）
  for (var h = 0; h < Math.floor(bj.minuteOfDay / 60); h++) {
    baseCurve += HOURLY_WEIGHTS[h]; // 预设 24 小时自然学习流量权重
  }
  var curHourFrac = (bj.minuteOfDay % 60) / 60;
  baseCurve += Math.round(HOURLY_WEIGHTS[Math.floor(bj.minuteOfDay / 60)] * curHourFrac);
  var jitter = (fnv1a32(bj.dateKey) % 137);
  return {
    todayLearners: baseCurve + jitter + (realListCount || 0),
    openRooms: 32 // 4 栋主题楼 × 8 间精致自习室
  };
}

// 6 位 Crockford Base32 同桌邀请码（30 bits：board(2b) | subRoom(3b) | avatar(3b) | acc(3b) | pet(3b) | weather(2b) | seed(9b) | crc5(5b)）
// - 标准 LFSR CRC-5（多项式 x^5 + x^2 + 1 = 0x05），对任何 <= 5 bit 突发错误 100% 检出（单字符篡改 100% 必拒），全程 32-bit 位运算兼容 Chrome 61；
// - boardBits = clampInt((board || 1) - 1, 0, 3)（解码 +1 还原 1~4，杜绝 board=4 溢出成 0）；
// - 5xx 静音房发码约定：处于 overflow_ai (board===0) 时回退编码默认/最近公房 (lastPublicBoard || 1, (subRoom || 0) % 8)；
//   好友输码/扫码加入时，无论当前公房是否溢流，均直接在当前房锁定 0 号专属位还原对方形象/桌宠/天气；
// - petBits(3b) 严格区分无桌宠与 PT01：0=null, 1='PT01', 2='PT02', 3='PT03', 4='PT04'；
// - weatherBits(2b)：0..3 对应 ['morning', 'rain', 'sunset', 'night']；
// - seed(9b, 0..511) 语义定义：BOT_NICKNAMES[seed % 200] 生成同桌码展示昵称（0 号位显示「同桌邀请 · xxx」），(seed >> 7) & 3 映射默认心情/桌搭；
// - 桌宠跨通道一致性约定：公房排行榜位图受 12-bit 限制，petFlag===1 时统一用 PT01 展示；
//   通过「6 位同桌码」或「评论区快照」加入的 0 号专属同桌位，精确还原对方 4 只桌宠之一（3-bit pet）。
const INVITE_B32_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const INVITE_PET_IDS = [null, 'PT01', 'PT02', 'PT03', 'PT04'];
const INVITE_WEATHERS = ['morning', 'rain', 'sunset', 'night'];

function clampInt(val, min, max) {
  var n = Math.floor(Number(val) || 0);
  return Math.max(min, Math.min(max, n));
}

function calcCrc5(payload25) {
  var crc = 0;
  for (var i = 24; i >= 0; i--) {
    var bit = (payload25 >>> i) & 1;
    var fb = ((crc >>> 4) ^ bit) & 1;
    crc = ((crc << 1) & 31) ^ (fb ? 0x05 : 0); // 标准 LFSR CRC-5: x^5 + x^2 + 1
  }
  return crc & 31;
}

function encodeBuddyInviteCode(data) {
  var safeBoard = (data.board >= 1 && data.board <= 4) ? data.board : (data.lastPublicBoard >= 1 && data.lastPublicBoard <= 4 ? data.lastPublicBoard : 1);
  var boardBits   = clampInt(safeBoard - 1, 0, 3);
  var subRoomBits = clampInt((data.subRoom || 0) % 8, 0, 7);
  var avatarBits  = clampInt(data.avatarId, 0, 7);
  var accBits     = clampInt(data.accId, 0, 7);
  var petIdx      = INVITE_PET_IDS.indexOf(data.petId || null);
  var petBits     = clampInt(petIdx >= 0 ? petIdx : 0, 0, 4);
  var weatherIdx  = INVITE_WEATHERS.indexOf(data.weather || 'morning');
  var weatherBits = clampInt(weatherIdx >= 0 ? weatherIdx : 0, 0, 3);
  var seedBits    = clampInt(data.seed, 0, 511);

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
  for (var i = 0; i < 6; i++) {
    code += INVITE_B32_ALPHABET.charAt((packed30 >>> (25 - i * 5)) & 31);
  }
  return code;
}

function decodeBuddyInviteCode(rawCode) {
  var clean = String(rawCode || '').trim().toUpperCase().replace(/[OIL]/g, function (ch) {
    return ch === 'O' ? '0' : '1';
  });
  if (clean.length !== 6) return null;
  var packed30 = 0;
  for (var i = 0; i < 6; i++) {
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
  return {
    board: board,
    subRoom: subRoom,
    roomNo: board * 100 + (subRoom + 1),
    avatarId: (payload25 >>> 17) & 7,
    accId: (payload25 >>> 14) & 7,
    petId: INVITE_PET_IDS[petBits] || null,
    weather: INVITE_WEATHERS[(payload25 >>> 9) & 3] || 'morning',
    seed: seed,
    nickname: '同桌邀请 · ' + BOT_NICKNAMES[seed % BOT_NICKNAMES.length],
    moodIdx: (seed >> 7) & 3
  };
}

// 评论区招学习搭子精简快照 Schema（JSON 实测 < 420 Bytes << 1,900 Bytes 上限）
// { v: 1, roomNo: 102, avatarId: 3, accId: 4, petId: 'PT02', weather: 'rain', sl: ['DP01', 'DP02', null, 'DP05'], flag: '高数刷完两章', msg: '一起专心刷题，上岸见！', nickname: '阿圆要上岸', focusMin: 25 }
function buildBuddyCommentSnapshot(profile, focusMin, noteMsg) { /* 昵称取 profile.nickname || 默认学友代号；裁剪 flag<=24字 / msg<=24字 / nickname<=12字，含 4 摆件槽 sl，确保 < 420 Bytes */ }
function parseLaunchBuddySnapshot(rawSnapshot) { /* 校验 v===1，还原角色/摆件 sl/手写便签 msg 并锁定 0 号专属同桌位 */ }

// 每日便利贴墙（基于北京时间 YYYYMMDD 经 FNV-1a + Mulberry32 确定性轮换 6 张 + 玩家 Flag 第 7 张）
function getDailyStickyNotes(dateKey, playerFlag) {
  // var rng = mulberry32(fnv1a32('sticky_' + dateKey)); 抽取 6 张 STICKY_NOTE_POOL + 追加 playerFlag
}

// 同桌送星光延迟回礼（延迟 2.5~6.0s，65% 概率回礼气泡，定时器纳入 runtime.cheerReplyTimers 统一清理）
function scheduleCheerBack(seatData, onReply, rng) { /* setTimeout(..., 2500 + rng() * 3500) */ }
```

---

### 模块 3：专注计时与宽松防作弊结算引擎（`focus-engine.js`）

**职责**：管理 5/15/25/45/60 分钟与自由计时；支持启动即原子落盘 + 杀进程断点续算；宽松防作弊仅防系统时间倒流负数（绝不误杀真学霸），自由计时单次达 180 分钟自动温情封存（`auto_sealed`）并完整发币；核算单日 360 分钟上限与破冰奖励。

```js
const DAILY_MAX_REWARD_MINUTES = 360; // 单日基础时长上限 360m = 720 币（加每日首颗番茄 +30 共 750 币硬顶），防通宵挂机通胀
const FREE_MODE_SINGLE_CAP_MIN = 180; // 自由计时单次达 3 小时自动温情封存并完整发币

function startFocusSession(mode, targetMinutes, nowMs) {
  return {
    active: true,
    mode: mode, // 'pomodoro' | 'free'
    targetMinutes: mode === 'pomodoro' ? targetMinutes : 0,
    startedAt: nowMs,
    lastTickAt: nowMs
  };
}

// 切回前台、冷启动恢复或每秒 tick 校准（宽松防作弊：单调时间防部分回拨倒退 + lastSeenAt > 1h 回拨冻结发币）
function evaluateFocusProgress(session, nowMs, lastSeenAt) {
  if (!session || !session.active) return { status: 'idle' };
  var timeRollback = !!(lastSeenAt && nowMs < lastSeenAt - 3600000);
  // 单调时间钳位：防止系统时间部分回拨（仍晚于 startedAt）导致已学时长倒退
  var safeNow = Math.max(nowMs, session.lastTickAt || session.startedAt);
  var safeElapsedMs = Math.max(0, safeNow - session.startedAt);
  var elapsedMin = Math.floor(safeElapsedMs / 60000);

  if (session.mode === 'pomodoro' && elapsedMin >= session.targetMinutes) {
    return {
      status: 'completed',
      elapsedMin: session.targetMinutes,
      remainMs: 0,
      plantStage: Math.min(3, Math.floor(session.targetMinutes / 5)),
      clockFrozen: timeRollback
    };
  }
  if (session.mode === 'free' && elapsedMin >= FREE_MODE_SINGLE_CAP_MIN) {
    return {
      status: 'auto_sealed', // 温柔提示“已专注满 3 小时，记得起身喝水休息，已自动封存本段学时并结算奖励”
      elapsedMin: FREE_MODE_SINGLE_CAP_MIN,
      remainMs: 0,
      plantStage: 3,
      clockFrozen: timeRollback
    };
  }
  return {
    status: 'running',
    elapsedMs: safeElapsedMs,
    elapsedMin: elapsedMin,
    remainMs: session.mode === 'pomodoro' ? Math.max(0, session.targetMinutes * 60000 - safeElapsedMs) : 0,
    plantStage: Math.min(3, Math.floor(elapsedMin / 5)), // 每 5 分钟多肉成长 1 阶（0~3）
    clockFrozen: timeRollback
  };
}

// 结束/完成结算（零倒挂：统一 2 币/分 + 每日首颗 ≥25m 番茄额外 +30 币，单日硬顶 750 币；新手首局 +90 币独立破冰不占日上限）
const DAILY_MAX_COINS = 750; // 360 分钟 × 2 + 每日首颗番茄 +30 = 750 币硬顶

function settleFocusSession(focusProfile, elapsedMin, localDateKey, clockFrozen) {
  elapsedMin = Math.floor(Math.max(0, Number(elapsedMin) || 0));
  var isSameDay = (focusProfile.todayDate === localDateKey);
  var todayMin = isSameDay ? (focusProfile.todayMinutes || 0) : 0;
  var todayCoinsEarned = isSameDay ? (focusProfile.todayCoinsEarned || 0) : 0;
  var firstTomatoClaimed = isSameDay ? !!focusProfile.todayFirstTomatoDone : false;

  if (clockFrozen) {
    return {
      sessionCoins: 0, breakIceCoins: 0, totalCoins: 0,
      validMin: 0, tomatoes: 0, gotStamp: false,
      nextFocusProfile: focusProfile, rankScore: Math.min(360, todayMin),
      reason: 'clock_frozen', message: '检测到系统时间回拨超过 1 小时，请校准时间后再领奖~'
    };
  }
  if (elapsedMin < 5) {
    return {
      sessionCoins: 0, breakIceCoins: 0, totalCoins: 0,
      validMin: 0, tomatoes: 0, gotStamp: false,
      nextFocusProfile: focusProfile, rankScore: Math.min(360, todayMin),
      reason: 'too_short', message: '这次专注未满 5 分钟，下次再接再厉~'
    };
  }

  var remainingQuota = Math.max(0, DAILY_MAX_REWARD_MINUTES - todayMin);
  var rewardableMin = Math.min(elapsedMin, remainingQuota);
  var baseCoins = rewardableMin * 2;
  // 无论番茄或自由计时，单次 >= 25m 均颁发番茄印章与番茄计数（仅发币受日上限封顶）
  var tomatoes = Math.floor(elapsedMin / 25);
  var gotStamp = (elapsedMin >= 25);
  var dailyFirstTomatoBonus = (gotStamp && rewardableMin > 0 && !firstTomatoClaimed) ? 30 : 0;
  var sessionCoins = Math.min(baseCoins + dailyFirstTomatoBonus, Math.max(0, DAILY_MAX_COINS - todayCoinsEarned));
  var breakIceCoins = (!focusProfile.firstFocusDone) ? 90 : 0; // 首局破冰独立发放，绝不挤占当日 750 币上限
  var nextTodayMinutes = todayMin + elapsedMin;

  var nextFocusProfile = Object.assign({}, focusProfile, {
    firstFocusDone: true,
    totalMinutes: (focusProfile.totalMinutes || 0) + elapsedMin,
    totalTomatoes: (focusProfile.totalTomatoes || 0) + tomatoes,
    todayDate: localDateKey,
    todayMinutes: nextTodayMinutes,
    todayCoinsEarned: todayCoinsEarned + sessionCoins,
    todayFirstTomatoDone: firstTomatoClaimed || (dailyFirstTomatoBonus > 0),
    activeSession: null
  });

  return {
    sessionCoins: sessionCoins,
    breakIceCoins: breakIceCoins,
    totalCoins: sessionCoins + breakIceCoins,
    validMin: elapsedMin,
    rewardableMin: rewardableMin,
    tomatoes: tomatoes,
    gotStamp: gotStamp,
    dailyFirstTomatoBonus: dailyFirstTomatoBonus > 0,
    firstBreakIce: breakIceCoins > 0,
    nextFocusProfile: nextFocusProfile,
    rankScore: Math.min(360, nextTodayMinutes)
  };
}
```

---

### 模块 4：通用成长系统引擎（`meta-systems.js`）

**职责**：100% 严格按 `sop/systems/01~06` 标准实现纯函数状态机，直接供 Node 单测验证。

```js
// 全局日期口径契约（严禁混用时区/格式）：
// - 本地自然日 YYYY-MM-DD（getLocalDateKey / getYesterdayLocalDateKey）：统一用于 checkin、focus（todayDate / 750币上限 / 首颗番茄）、深夜奇遇与倒数牌；
// - 北京时间 YYYYMMDD + tick6（getBeijingParts）：仅用于 board: 1~5 榜单协议层（1~4 房心跳路由 & board:5 跨日重置 lastRankDateBj）。
function getLocalDateKey(nowMs) { /* 设备本地 YYYY-MM-DD */ }
function getYesterdayLocalDateKey(nowMs) { /* 设备本地昨日 YYYY-MM-DD */ }

// 1) 01 签到系统 & 单一连签口径 markDailyStudyActivity（基础签到与 ≥5m 专注共用，仅接收本地 YYYY-MM-DD，同日不双计）
function normalizeCheckinCycle(checkin, todayKey) {
  // 领满 Day 7 当天保持 claimedCount===7 且 round 不变（确保同日 claimDoubleByShare 准确判断首轮/循环轮）；跨自然日后再推进新轮次
  if (checkin.claimedCount >= 7 && checkin.lastClaimDate && checkin.lastClaimDate !== todayKey) {
    checkin.round = (checkin.round || 1) + 1;
    checkin.claimedCount = 0;
    checkin.repairedInRound = false;
  }
}
function markDailyStudyActivity(checkin, localDateKey, yesterdayLocalDateKey) {
  if (checkin.checkedInDate === localDateKey) return false; // 同一本地自然日已推进过，绝不双计
  if (checkin.checkedInDate === yesterdayLocalDateKey) {
    checkin.streakDays = (checkin.streakDays || 0) + 1;
    checkin.brokenStreakPrev = 0;
    checkin.brokenDate = '';
    checkin.brokenDays = 0;
  } else {
    // 间隔 >= 2 天断签：记录断签前连签天数、断签日与间隔天数（供 <=3 天窗口内分享补签恢复），再重置为 1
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
function getCheckinStatus(checkin, nowMs) { /* 先调 normalizeCheckinCycle；校验 nowMs >= lastSeenAt - 3600000 否则冻结；计算 targetDay 与断签状态 */ }
function claimDailyCheckin(checkin, nowMs) { /* 校验 nowMs >= lastSeenAt - 3600000；先调 normalizeCheckinCycle；幂等校验 lastClaimDate !== todayKey；调 markDailyStudyActivity；Day 7 当天保持 claimedCount=7 */ }
function claimDoubleByShare(checkin, nowMs) { /* 校验 nowMs >= lastSeenAt - 3600000；校验 lastClaimDate === todayKey && lastDoubleDate !== todayKey；仅纯币日翻倍，券日与 Day 7 猫日分享固定补 +40 币 */ }
function repairStreakByShare(checkin, nowMs) {
  // 校验 nowMs >= lastSeenAt - 3600000（回拨 >1h 同步冻结拦截）；每轮限 1 次（!repairedInRound），支持两种入口态且限制最大断签窗口 <= 3 天：
  // ① 今日未打卡且 checkedInDate < yesterdayKey（brokenDays <= 3）：延续原 streakDays 并置 checkedInDate = yesterdayKey；
  // ② 今日已打卡触发断签（brokenStreakPrev > 0 && brokenDate === todayKey && brokenDays <= 3）：恢复 streakDays = brokenStreakPrev + 1、清零断签快照，并同步更新 checkin.maxStreakDays = Math.max(checkin.maxStreakDays || 0, checkin.streakDays)。
}

// 2) 04 抽卡盲盒系统（隔离初始4件与Day7橘猫；新手首抽锁定 DP12/DP13/DP14；全集齐后转星尘引导小卖部）
function calcBlindBoxCost(tickets, coins, count) {
  if (count === 5) {
    var usedTickets = Math.min(tickets || 0, 5);
    var needCoins = (5 - usedTickets) * 90; // 5 连享 90 币/抽折价，支持券+币混扣
    return { ok: (coins || 0) >= needCoins, usedTickets: usedTickets, needCoins: needCoins };
  }
  if ((tickets || 0) >= 1) return { ok: true, usedTickets: 1, needCoins: 0 };
  return { ok: (coins || 0) >= 100, usedTickets: 0, needCoins: 100 };
}

function pullOneBlindBox(gacha, unlockedIds, newIds, poolItems, rng) {
  var rarity = 'N';
  var forcePoolIds = null;
  if (!gacha.firstPullDone) {
    rarity = 'SR';
    forcePoolIds = ['DP12', 'DP13', 'DP14']; // 新手迎新首抽锁定高颜值桌搭摆件
    gacha.firstPullDone = true;
    gacha.pitySR = 0;
    gacha.pitySSR += 1;
  } else if (gacha.pitySSR >= 29) {
    rarity = 'SSR';
    gacha.pitySSR = 0;
    gacha.pitySR = 0;
  } else {
    var pSSR = Math.min(1, 0.02 + Math.max(0, gacha.pitySSR - 19) * 0.03);
    if (gacha.pitySR >= 9) {
      rarity = rng() < pSSR ? 'SSR' : 'SR';
    } else {
      var pSR = Math.min(0.10, Math.max(0, 1 - pSSR));
      var rem = Math.max(0, 1 - pSSR - pSR);
      var pR = rem * (28 / 88);
      var r = rng();
      if (r < pSSR) rarity = 'SSR';
      else if (r < pSSR + pSR) rarity = 'SR';
      else if (r < pSSR + pSR + pR) rarity = 'R';
      else rarity = 'N';
    }
    if (rarity === 'SSR') { gacha.pitySSR = 0; gacha.pitySR = 0; }
    else if (rarity === 'SR') { gacha.pitySR = 0; gacha.pitySSR += 1; }
    else { gacha.pitySR += 1; gacha.pitySSR += 1; }
  }
  gacha.totalPulls += 1;
  // 按 forcePoolIds 或 rarity 从 poolItems(31件，仅 source==='blindbox') 按 未拥有×3 / 已拥有×1 抽选出 picked
  // 关键：函数内立即结算入库，保证 5 连抽后续迭代实时感知已拥有状态（权重降为 ×1 且重复件转星尘）
  var isDup = unlockedIds.indexOf(picked.id) >= 0;
  if (isDup) {
    gacha.shards += SHARD_BY_RARITY[picked.rarity]; // 1/3/10/30
  } else {
    unlockedIds.push(picked.id);
    if (newIds && newIds.indexOf(picked.id) < 0) newIds.push(picked.id);
  }
  return { item: picked, isDuplicate: isDup };
}

function exchangeByShards(gacha, unlockedIds, newIds, item) {
  if (!item || item.source !== 'blindbox') return { ok: false, reason: 'not_exchangeable' }; // 严格隔离 Day 7 橘猫 PT01 与初始 4 件
  if (unlockedIds.indexOf(item.id) >= 0) return { ok: false, reason: 'already_owned' };
  var cost = SHARD_BY_RARITY[item.rarity] * 5;
  if ((gacha.shards || 0) < cost) return { ok: false, reason: 'insufficient_shards' };
  gacha.shards -= cost;
  unlockedIds.push(item.id);
  if (newIds && newIds.indexOf(item.id) < 0) newIds.push(item.id);
  return { ok: true, item: item, cost: cost };
}

// 3) 后期消耗黑洞（桌搭工坊 / 小卖部：6 桌垫 3,600 + 4 印章 1,600 + 零食罐 80币/15星尘无限复购）
function buyWorkbenchTheme(profile, themeId) { /* 扣币解锁 TH02~TH07 并自动装备 */ }
function buyPhotoStamp(profile, stampId, payByShards) { /* 400 币或 40 星尘解锁限定出片印章 */ }
function feedPetSnack(profile, payByShards) { /* 优先消耗免费库存 profile.snacks > 0，否则扣 80 币或 15 星尘，提升对应桌宠亲密度 Lv.1~10 */ }

// 4) 02 图鉴宝箱(8个=1,120币) & 共 18 项纯游玩可满成就(短期5+中期8+长期含2隐藏5=2,060币) & 03 加盐哈希暗号(260币) & 06 段位/学霸榜
function evaluateCompendiumMilestones(unlockedIds, claimedMilestones) { /* 4 类各算 50% / 100% */ }
function evaluateAchievements(profile) { /* 读取 profile.{achievements.counters, focus, gacha, compendium, checkin.maxStreakDays}；阶梯成就显式声明 prereqId 满足 sop/systems/02:32 门控 */ }
function redeemSecretCode(profile, rawCode) { /* 加盐 FNV-1a 哈希离线校验，幂等防重领 */ }
function resolveStudyTier(totalMinutes) { /* 8 档学霸段位(0..6000) + nextTierDiff + color/comment + myRank.status!=='EXACT' 时用 STUDY_PERCENT_ANCHORS 插值估算超越百分比 */ }
// 5) 课间 5 分钟特调风味小册（00:00~04:00 必出隐藏款「深夜温牛奶」，解锁 8 款触发成就 +100 币）
function isMidnightWatchWindow(nowMs) {
  // 采用设备本地时钟判定 00:00~04:00，避免海外留学生/4号楼用户白天误触发深夜奇遇
  var h = new Date(nowMs || Date.now()).getHours();
  return h >= MIDNIGHT_WINDOW.startHour && h < MIDNIGHT_WINDOW.endHour;
}
function shakeBreakDrink(unlockedDrinks, nowMs, rng) {
  var idx = isMidnightWatchWindow(nowMs) ? 15 : Math.floor((rng || Math.random)() * 15);
  return { drinkName: BREAK_DRINKS[idx], isHiddenMidnight: idx === 15, isNew: unlockedDrinks.indexOf(idx) < 0 };
}
// 6) 自定义目标倒数翻页立牌（title <= 8 字，targetDate YYYY-MM-DD）
function calcCountdownDays(countdown, nowMs) {
  if (!countdown || !countdown.title || !countdown.targetDate) return null;
  // 返回 { title: countdown.title.slice(0, 8), daysLeft: Math.max(0, diffDays) }，陈列于窗旁/横屏顶栏/双海报
}
// board: 5 学霸时长榜提交契约：固定提交当日累计有效分钟 todayMinutes (5 ~ 360)
// 对应 day(今日学霸) / week(本周单日巅峰) / all(历史单日巅峰)，严格契合 max(score) 单标量语义
```

---

### 模块 5：零外链 Web Audio 双轨混音台 + 桌面 ASMR 拟音（`audio-mixer.js`）

**职责**：零 `.mp3/.wav` 实时合成 **Lo-Fi 电钢 / 雨夜八音盒** + **4 路自然环境白噪音** + **5 组桌面摆件 ASMR 拟音**，严格处理防掉拍、防爆音、防削波与 iOS 手势解锁恢复。

```js
const SCHEDULER_INTERVAL_MS = 100;  // 标准 Lookahead 调度间隔
const SCHEDULE_AHEAD_SEC    = 0.35; // 前瞻写入窗口（彻底消灭 150ms 真空期掉拍）

// 双轨混音节点拓扑（统一串接 DynamicsCompressorNode 防多轨叠加削波失真）：
// [Music / Rain / Page / Fire / Clock / DeskASMR]
//   ──▶ masterGain ──▶ DynamicsCompressorNode(threshold:-14, knee:18, ratio:4) ──▶ ctx.destination

function applyCrossfadeLoop(ctx, buffer, fadeSec) {
  var src = buffer.getChannelData(0);
  var fadeSamples = Math.min(Math.floor(fadeSec * buffer.sampleRate), Math.floor(src.length / 4));
  var outLen = src.length - fadeSamples;
  var outBuf = ctx.createBuffer(1, outLen, buffer.sampleRate);
  var dst = outBuf.getChannelData(0);
  for (var i = 0; i < outLen; i += 1) {
    if (i < fadeSamples) {
      var t = i / fadeSamples;
      var fadeIn  = Math.sin(t * Math.PI * 0.5);
      var fadeOut = Math.cos(t * Math.PI * 0.5);
      dst[i] = src[i] * fadeIn + src[outLen + i] * fadeOut;
    } else {
      dst[i] = src[i];
    }
  }
  return outBuf; // 已截断为精确循环长度 outLen，无需依赖 loopEnd
}

function unlockAndApply(prefs) {
  // 必须在 click/touchstart 回调内调用，惰性创建 AudioContext + DynamicsCompressorNode 并 resume()
}

function scheduleMusicBar() {
  // Lo-Fi 模式：Cmaj7 -> Am7 -> Fmaj7 -> G7（BPM=68）；八音盒：五声音阶 [C5..C6]
  // while (nextNoteTime < ctx.currentTime + SCHEDULE_AHEAD_SEC) 连续前瞻排程
}

function playDeskPropAsmr(propType) {
  // 5 组摆件 ASMR 实时拟音：
  // 'keyboard'(青轴机械键盘双脉冲咔嗒) / 'ice_cup'(冰块碰杯高频清脆泛音) /
  // 'lamp'(台灯双段机械开关咔嗒) / 'hourglass'(沙漏粉噪带通缓扫) / 'calendar'(台历撕页短噪包络)
}

function suspendForBackground() {
  // visibilitychange hidden 时立即 clearInterval 调度定时器 + ctx.suspend()
}

function resumeWithIosFallback(onNeedTapPill) {
  // 切回前台先尝试 ctx.resume()；若 150ms 后 ctx.state === 'suspended' 且用户未静音，
  // 回调顶部展示轻量可点胶囊「🎵 轻点恢复白噪音」，借用户点击安全解锁 iOS WKWebView 音频
}
```

---

### 模块 6：一镜景深渲染、横屏立桌壳与 3:4 打卡照导出（`scene-renderer.js`）

**职责**：统一加载 `img/` 切图（缺失时平滑回退波普治愈占位卡，方便 Stage 2 先行开发）；渲染**一镜景深融合视角**（上方中远景 5 位同桌超大桌位 + 窗景/便签墙/倒数牌，删去重复的 `[⭐我]` 省出 `100px+`，下方自然衔接第一人称 6 槽近景大书桌）；提供横竖屏双栏 CSS 壳与离屏 Canvas `900×1200` 拍立得/小票打卡照导出。

```css
/* Chrome 61 兼容横屏旋转壳（严格禁止 inset:0 与 flex gap；顺时针 90deg 后避让右侧原生 ··· 胶囊与左侧 Home Indicator） */
.stage-shell.is-landscape-rotated {
  position: fixed;
  top: 50%; left: 50%;
  width: var(--app-height, 100vh);
  height: var(--app-width, 100vw);
  padding-right: var(--header-safe-top, 88px);
  padding-left: env(safe-area-inset-bottom, 20px);
  box-sizing: border-box;
  transform: translate(-50%, -50%) rotate(90deg);
  transform-origin: center center;
}
.stage-shell.is-landscape-native {
  position: fixed; top: 0; right: 0; bottom: 0; left: 0;
  display: flex; flex-direction: row;
}
```

```js
// 统一图集索引绘制（DOM 端走 background-position 或离屏 Canvas 切片缓存）
function drawAtlasCell(ctx, atlasKey, index, dx, dy, dw, dh) {
  var meta = ATLAS_META[atlasKey];
  var col = index % meta.cols;
  var row = Math.floor(index / meta.cols);
  ctx.drawImage(atlasImages[atlasKey], col * meta.cell, row * meta.cell, meta.cell, meta.cell, dx, dy, dw, dh);
}

// 图集网格索引契约：
// - avatars-sheet.png (4×4, 16格): 0..7 = AV01..AV08 角色整图，8..15 = AC01..AC08 分槽饰品；
// - pets-plants-sheet.png (4×3, 12格): 0..7 = PT01..PT04 各配[打盹, 欢呼]2态，8..11 = 多肉 4 阶成长(0..3)。

// 零错位分层锚点绘制（同桌与主角完全复用）
function renderDeskAvatar(ctx, seatData, box) {
  // Layer 1: 书桌底图 & 状态气泡（专注中 / 冲刺 / 喝水）；若开灯则在书桌层叠加径向暖光渐变 rgba(255, 214, 130, 0.22) + 暖色柔光滤镜
  // Layer 2: drawAtlasCell(ctx, 'avatars', seatData.avatarId, ...) 完整角色整图（绝不头身分离）
  // Layer 3: 分槽饰品 acc（slot: 'head' | 'desk' + { ox, oy, scale }）
  //   - slot === 'head': 基于 AVATAR_HEAD_ANCHORS[seatData.avatarId] 叠加 { ox, oy, scale }
  //   - slot === 'desk': 锚定在书桌桌面相对坐标
  // Layer 4: 优先按 seatData.petId 绘制对应桌宠（同桌码/评论快照精确还原 4 选 1），无 petId 时再按 seatData.petFlag === 1 回退 PT01
  // Layer 5: 底部真实感昵称小木牌（真人与人机样式 100% 相同）
}

// 近景第一人称 6 槽自由桌搭渲染（lamp/drink/leftProp/rightProp/pet/themeId + 独立角落多肉机位 + 桌面饰品第 5 锚点）+ 点击触发微动画与 ASMR 拟音
function renderForegroundDesk(ctx, deskProfile, avatarProfile) {
  // 1. 绘制桌面氛围桌垫 themeId（CSS/Canvas 纹理，零图片开销）；00:00~04:00 窗外切为流星雨/城市万家灯火夜景
  // 2. 窗旁与横屏顶栏陈列自定义目标倒数翻页立牌（如「距考研初试 23 天」）
  // 3. 按 slots.{lamp, drink, leftProp, rightProp} 调用 drawAtlasCell('deskProps', ...) 绘制已装备摆件；多肉固定于近景书桌独立角落机位
  // 4. 若 avatarProfile.accId 对应饰品 slot === 'desk'（AC03/AC06/AC08），在近景桌面第 5 锚点绘制该饰品（确保玩家抽到桌面饰品在自己桌前可见）
  // 5. 若 lampOn === true，叠加径向暖光渐变 rgba(255, 214, 130, 0.22)；petId === null 时绘制「自习室值班橘猫」（可摸踩奶）
  // 6. 绑定各槽位点击命中区，触发对应微动画 + AudioMixer.playDeskPropAsmr(propType)
}

// 图标路由规范（Stage 3 严禁 DOM 残留系统 emoji，对齐 sop/03:64）：
// - 功能按钮（save/share/note/trophy/camera/comment/book/volume/mute/close/sparkles 等）：统一走 RednoteIcons.hydrate()，缺失基础线条图标优先沉淀至 shared/ui-icons.js；
// - 货币/签到/勋章：走自研描边水粉图集或确认画风后复用 shared/art/watercolor/ui-icons.png。

// 3:4 (900×1200，对齐 sop/03) 双风格出片母版（共享保存相册/分享卡片/一键发笔记 \n\n#云端自习室/评论区招搭子）
function generateStudyPolaroidDataUrl(snapshot) {
  // 模板 A：治愈拍立得（900×1200），含同桌/双人共振合拍 + 窗景 + 6 槽书桌 + 倒数牌 + 达标金章/月牙章 + 同桌码
  // return canvas.toDataURL('image/jpeg', 0.90);
}

function generateStudyReceiptDataUrl(snapshot) {
  // 模板 B：热敏纸学习小票 Study Receipt（900×1200，100% Canvas 2D 零图片开销，锯齿纸宽 750px）
  // 含 CLOUD STUDY ROOM 店招 + 定高 6 行消费明细 + 网感学霸人设标签 + 条形码 + 日期印章 + 桌宠脚印签名
  // return canvas.toDataURL('image/jpeg', 0.90);
}
```

---

### 模块 7：主控制器、心跳调度与容器守卫（`app.js`）

**职责**：统筹全局状态机、串行落盘、6 分钟心跳写入与 60 秒只读轮询（溢流 `501~599` 静音房时彻底停发 0 QPS）、防连点锁、胶囊安全区、`setKeepScreenOn`、切后台暂停与恢复。

```js
// 核心心跳与轮询时序（严格规避 150 QPS 限频）
const HEARTBEAT_WRITE_MS = 6 * 60000; // 每 6 分钟写一次 board: profile.room.board（仅 public_board 模式）
const ROOM_POLL_READ_MS  = 60000;     // 每 60 秒只读拉一次 getRankList（命中 Bridge 45s 缓存）

var Bridge = window.RednoteBridge.create({
  storageKey: 'virtual_study_room_v1',
  defaultNoteTitle: '云端自习室·陪学屋'
});

// 触感反馈 60ms 节流（独立读取 profile.settings.haptic，与音频 muted 完全解耦）
var lastHapticAt = 0;
function triggerHaptic(type) {
  if (!profile.settings.haptic) return;
  var now = Date.now();
  if (now - lastHapticAt < 60) return;
  lastHapticAt = now;
  Bridge.vibrateShort(type || 'light');
}

function syncViewportSize() {
  var vv = window.visualViewport;
  var w = (vv && vv.width) || window.innerWidth;
  var h = (vv && vv.height) || window.innerHeight;
  document.documentElement.style.setProperty('--app-width', w + 'px');
  document.documentElement.style.setProperty('--app-height', h + 'px');
}

function boot() {
  syncViewportSize();
  var vv = window.visualViewport;
  if (vv) vv.addEventListener('resize', syncViewportSize);
  window.addEventListener('resize', syncViewportSize);

  // 监听榜单权限静默降级（1005/10003）：立即隐藏底栏 [🏆 学霸榜] 并切入 5xx 静音自习间
  Bridge.onRankAvailabilityChange(function (available) {
    if (!available) {
      hideLeaderboardEntry();
      enterOverflowAiRoom();
    }
  });
  if (profile.room.preferOffline) {
    enterOverflowAiRoom();
  }
}

async function pollCurrentRoom(forceRefresh) {
  var board = profile.room.board;
  if (profile.room.mode !== 'public_board' || board < 1 || board > 4) return;
  var mySeq = ++runtime.roomReqSeq;
  var nowMs = Date.now();
  var bj = RoomSync.getBeijingParts(nowMs);
  checkMidnightRollover(nowMs); // 60s 轮询内兜底检测跨北京时间 00:00

  var prev = (runtime.lastSubmittedByBoard || {})[board];
  // 跨入新 6 分钟 tick 或新自然日时，立即消费 pendingAvatarSync 补发心跳
  if (runtime.pendingAvatarSync && (!prev || bj.dateKey !== prev.dateKey || bj.tick6 > prev.tick6)) {
    await syncSelfHeartbeat();
    if (mySeq !== runtime.roomReqSeq) return;
    prev = (runtime.lastSubmittedByBoard || {})[board];
  }

  // 锁死 period: 'day'，调用轻量只读接口 fetchRankListOnly（跳过 getMyRank，立省 50% QPS）
  var res = await Bridge.fetchRankListOnly(board, 'day', !!forceRefresh);
  if (mySeq !== runtime.roomReqSeq) return; // 丢弃过期异步返回
  if (!res.ok) {
    // 触发 2009 限频或无榜环境 → 无感溢流至 501~599 云端静音自习间，彻底停止心跳与轮询
    enterOverflowAiRoom();
    return;
  }
  var selfScore = (prev && prev.dateKey === bj.dateKey) ? prev.bestScore : 0;
  var realUsers = RoomSync.extractActiveRealUsers(
    res.list,
    board,
    profile.room.subRoom,
    nowMs,
    selfScore // 仅用当前 board 当日服务端 bestScore 精准跳过自己 1 条
  );
  var roomNo = board * 100 + (profile.room.subRoom + 1);
  profile.room.lastPublicBoard = board;
  profile.room.roomNo = roomNo;
  var seatRes = RoomSync.composeRoomSeats(roomNo, realUsers, runtime.botPoolState, runtime.invitedBuddy, nowMs);
  runtime.botPoolState = seatRes.botPoolState;
  renderRoomSeats(seatRes);
}

function enterOverflowAiRoom(fixedRoomNo) {
  clearInterval(runtime.heartbeatTimer);
  clearInterval(runtime.pollTimer);
  runtime.heartbeatTimer = null;
  runtime.pollTimer = null;
  var nowMs = Date.now();
  var bj = RoomSync.getBeijingParts(nowMs);
  if (profile.room.board >= 1 && profile.room.board <= 4) {
    profile.room.lastPublicBoard = profile.room.board; // 溢流前保留原公房楼号，供生成同桌码与二次溢流使用
  }
  var fallbackBoard = profile.room.lastPublicBoard || 1;
  var aiNo = fixedRoomNo || RoomSync.calcOverflowRoomNo(bj.dateKey, fallbackBoard, null);
  profile.room.mode = 'overflow_ai';
  profile.room.board = 0;
  profile.room.subRoom = aiNo - 501;
  profile.room.roomNo = aiNo;
  runtime.roomMode = 'overflow_ai';
  var seatRes = RoomSync.composeRoomSeats(aiNo, [], runtime.botPoolState, runtime.invitedBuddy, nowMs); // 0 QPS 纯本地人机陪伴
  runtime.botPoolState = seatRes.botPoolState;
  renderRoomSeats(seatRes);
}

async function syncSelfHeartbeat(forceStatusId) {
  var board = profile.room.board;
  if (profile.room.mode !== 'public_board' || board < 1 || board > 4) return;
  var nowMs = Date.now();
  var bj = RoomSync.getBeijingParts(nowMs);
  var status = (forceStatusId !== undefined) ? Math.min(2, Math.max(0, forceStatusId)) : getCurrentStatusId();
  var score = RoomSync.encodeRoomHeartbeat({
    statusId: status, // 仅 0(专注) / 1(冲刺) / 2(课间喝水)，严禁写入 3
    subRoom: profile.room.subRoom,
    avatarId: profile.avatar.avatarId,
    accId: profile.avatar.accId,
    petFlag: profile.avatar.petId ? 1 : 0
  }, nowMs);

  runtime.lastSubmittedByBoard = runtime.lastSubmittedByBoard || {};
  var prev = runtime.lastSubmittedByBoard[board];
  // 仅在同一自然日（北京时间）且新 score <= 当前 board 服务端 bestScore 时跳过，避免跨日 00:00 锁死与切楼影分身
  if (prev && prev.dateKey === bj.dateKey && score <= prev.bestScore) {
    runtime.pendingAvatarSync = true;
    return;
  }
  runtime.pendingAvatarSync = false;
  var res = await Bridge.submitScore(board, score);
  if (res.ok) {
    runtime.lastSubmittedByBoard[board] = {
      dateKey: bj.dateKey,
      tick6: bj.tick6,
      bestScore: Math.max(score, res.bestScore || score)
    };
  } else if (
    res.errCode === 2009 || res.errCode === 1005 || res.errCode === 10003 ||
    res.reason === 'cooldown' || res.reason === 'unavailable'
  ) {
    enterOverflowAiRoom(); // 写榜限频 / 无权限 / 不可用兜底溢流
  }
}

function startRoomSyncTimers() {
  clearInterval(runtime.heartbeatTimer);
  clearInterval(runtime.pollTimer);
  runtime.heartbeatTimer = null;
  runtime.pollTimer = null;
  if (profile.room.mode !== 'public_board') return;
  runtime.heartbeatTimer = setInterval(function () { syncSelfHeartbeat(); }, HEARTBEAT_WRITE_MS);
  runtime.pollTimer = setInterval(function () { pollCurrentRoom(false); }, ROOM_POLL_READ_MS);
}

// 抽卡盲盒防 SL 原子落盘时序（try/finally 保底释放 uiBusy 防死锁）
async function handlePullBlindBox(count) {
  if (uiBusy) return;
  uiBusy = true;
  try {
    // 1. 校验专注币/券余额
    // 2. 一次性扣费 + 调用 MetaSystems.pullOneBlindBox() × count 算出全部结果
    // 3. 立即 await persistProfile() 落盘完成
    // 4. 落盘后再播放三段式开箱动画（出 SSR 直接展示「✨ 晒出欧气」按钮）
  } finally {
    uiBusy = false;
  }
}

// 三态隔离状态机 + 横竖屏双模式（硬性约束：横屏仅在 FOCUSING 态生效，退出 FOCUSING 强制归位竖屏）
function setUiMode(mode) {
  // 'LOBBY' | 'FOCUSING' | 'BREAK_5M'
  runtime.uiMode = mode;
  if (mode === 'FOCUSING') {
    if (profile.settings.landscapePref) toggleLandscapeMode(true);
  } else {
    toggleLandscapeMode(false); // 退出专注态强制归位竖屏，防止 LOBBY / 弹窗在 390px 高度坍塌
  }
  // FOCUSING 态自动隐藏底栏 5 键与全部红点，仅留倒计时 + [🎵混音] [🌙极暗护眼屏] [🔄横屏/竖屏] [长按1.5s结束]
  // 5m~24m 结束（或自由计时手动结束）弹出轻量结算卡（展示收益/拍打卡照/去抽盲盒/再来一局，首局回大厅自动弹首日签到）
  // BREAK_5M 态（专注>=25m）弹出高光卡（特调/打卡照/招搭子/盲盒/胶囊关注引导）+ 300s 可跳过课间倒计时与「开始下一颗番茄 / 回到大厅」双出口
}

function toggleLandscapeMode(enable) {
  if (enable && runtime.uiMode !== 'FOCUSING') return; // 非 FOCUSING 态禁止切入横屏
  var isNativeLandscape = window.innerWidth > window.innerHeight;
  stageShell.classList.remove('is-landscape-rotated', 'is-landscape-native');
  if (!enable) { runtime.isLandscape = false; return; }
  runtime.isLandscape = true;
  stageShell.classList.add(isNativeLandscape ? 'is-landscape-native' : 'is-landscape-rotated');
}

// 软键盘安全约定：横屏态下点击任何输入框入口（改 Flag / 输房号 / 设倒数牌）先自动切回竖屏再弹窗
function openInputModalSafe(openFn) {
  if (runtime.isLandscape) toggleLandscapeMode(false);
  openFn();
}

// 专注启动即原子落盘 + 冷启动断点续算（每秒 tick 同步检测跨日 checkMidnightRollover）
function startFocusUiTimer() {
  clearInterval(runtime.focusUiTimer);
  runtime.focusUiTimer = setInterval(function () {
    var nowMs = Date.now();
    if (profile.focus.activeSession && profile.focus.activeSession.active) {
      profile.focus.activeSession.lastTickAt = Math.max(profile.focus.activeSession.lastTickAt || 0, nowMs);
    }
    checkMidnightRollover(nowMs); // 前台深夜专注跨 00:00 实时触发跨日对账与心跳解锁
    // 刷新专注倒计时 / 多肉成长 / 180 分钟自动封存检查
  }, 1000);
}

async function startFocusSessionFlow(mode, targetMinutes) {
  // 必须在 await 之前同步调用 AudioMixer.unlockAndApply，防止 iOS WKWebView 手势激活态跨微任务失效
  if (!profile.settings.muted) {
    AudioMixer.unlockAndApply(profile.settings);
  }
  profile.focus.activeSession = FocusEngine.startFocusSession(mode, targetMinutes, Date.now());
  await persistProfile(); // 启动瞬间立即落盘，彻底消灭杀进程丢档
  setUiMode('FOCUSING');
  Bridge.setKeepScreenOn(true);
  startFocusUiTimer();
}

async function reconcileFocusOnReturn(nowMs) {
  if (runtime.settlingFocus) return false;
  var s = profile.focus && profile.focus.activeSession;
  if (!s || !s.active) return false;
  runtime.settlingFocus = true;
  try {
    var evalRes = FocusEngine.evaluateFocusProgress(s, nowMs || Date.now(), profile.checkin.lastSeenAt);
    if (evalRes.status === 'completed' || evalRes.status === 'auto_sealed') {
      // 关键：首个 await 之前先同步置空 activeSession 防二次触发，再执行结算与异步落盘
      profile.focus.activeSession = null;
      applyFocusSettlement(evalRes);
      setUiMode(evalRes.elapsedMin >= 25 ? 'BREAK_5M' : 'LOBBY');
      await persistProfile();
      return false;
    }
    return true;
  } finally {
    runtime.settlingFocus = false;
  }
}

async function bootFocusRecovery() {
  var s = profile.focus && profile.focus.activeSession;
  if (!s || !s.active) return;
  await reconcileFocusOnReturn(Date.now()); // 已满番茄/180m自动补结算；未满则无缝续跑
}

// 评论区招学习搭子（<9.49 自动隐藏按钮）& 业务层文案映射覆盖（屏蔽 Bridge 默认“晒店/战绩海报”串戏文案）
async function handleSaveStudyPhoto(imageDataUrl) {
  var res = await Bridge.saveImageToAlbum(imageDataUrl);
  showToast(res.ok ? '已保存学习打卡照到相册~' : '保存失败，请检查相册权限');
}

async function handlePostBuddySnapshot(focusMin, noteMsg) {
  if (!(await Bridge.canUseCommentInteraction())) return;
  var imageDataUrl = SceneRenderer.generateStudyPolaroidDataUrl(buildPolaroidSnapshot());
  var snapshot = RoomSync.buildBuddyCommentSnapshot(profile, focusMin, noteMsg);
  var content = '我在 ' + (profile.room.roomNo || 101) + ' 号自习室专注了 ' + (focusMin || 25) + ' 分钟，点卡片坐我旁边当同桌吧！';
  var res = await Bridge.postCommentWithSnapshot({ content: content, imageDataUrl: imageDataUrl, snapshotObj: snapshot });
  if (res.ok) showToast('已发送招同桌评论~');
}

// board: 5 学霸榜独立提交与并发序号锁（按北京时间日界线重置，防跨 0 点误跳过与 board: 1~4 冷却连带阻断）
async function submitStudyLeaderboard(todayRankMinutesBj) {
  var dateKeyBj = RoomSync.getBeijingParts(Date.now()).dateKey;
  if (profile.focus.lastRankDateBj !== dateKeyBj) {
    profile.focus.lastRankDateBj = dateKeyBj;
    profile.focus.todayRankMinutesBj = 0;
  }
  var rawMin = Math.floor(Number(todayRankMinutesBj != null ? todayRankMinutesBj : profile.focus.todayRankMinutesBj) || 0);
  if (rawMin < 5) return; // < 5 分钟不达上榜门槛，绝不强行抬升为 5 分钟错报上榜
  var clamped = Math.min(360, rawMin);
  var prev = runtime.lastSubmittedStudyRank;
  if (prev && prev.dateKeyBj === dateKeyBj && clamped <= prev.bestScore) return;
  var res = await Bridge.submitScore(5, clamped);
  if (res.ok) {
    runtime.lastSubmittedStudyRank = { dateKeyBj: dateKeyBj, bestScore: res.bestScore };
    runtime.pendingStudyRankSubmit = false;
  } else if (res.reason === 'cooldown' || res.errCode === 2009) {
    runtime.pendingStudyRankSubmit = true; // 冷却结束后随 loadStudyLeaderboard / handleForegroundResume 自动补提
  }
}

async function loadStudyLeaderboard(period) {
  if (runtime.pendingStudyRankSubmit && profile.focus.todayRankMinutesBj >= 5) {
    await submitStudyLeaderboard(profile.focus.todayRankMinutesBj);
  }
  var mySeq = ++runtime.rankReqSeq;
  var res = await Bridge.fetchLeaderboard(5, period || 'day', false);
  if (mySeq !== runtime.rankReqSeq) return; // 丢弃过期异步返回
  renderStudyLeaderboard(res);
}

async function bootLaunchSnapshot() {
  var raw = await Bridge.getLaunchSnapshot();
  var buddy = RoomSync.parseLaunchBuddySnapshot(raw);
  if (buddy) {
    profile.growth.invitedBuddy = buddy;
    runtime.invitedBuddy = buddy; // 同步持久化与内存态：锁定 0 号专属同桌位，桌面浮现手写便签与「🤝 坐 TA 旁边一起学 25 分钟」
  } else if (profile.growth.invitedBuddy) {
    runtime.invitedBuddy = profile.growth.invitedBuddy;
  }
}

async function clearInvitedBuddy() {
  profile.growth.invitedBuddy = null;
  runtime.invitedBuddy = null;
  await persistProfile();
  refreshRoomSeatsWithBots(Date.now());
}

function clearAllTimers() {
  clearInterval(runtime.focusUiTimer);   runtime.focusUiTimer = null;
  clearInterval(runtime.heartbeatTimer); runtime.heartbeatTimer = null;
  clearInterval(runtime.pollTimer);      runtime.pollTimer = null;
  clearTimeout(runtime.longPressTimer);  runtime.longPressTimer = null;
  clearTimeout(runtime.dimBarTimer);     runtime.dimBarTimer = null;
  (runtime.cheerReplyTimers || []).forEach(clearTimeout);
  runtime.cheerReplyTimers = [];
  (runtime.hapticTimers || []).forEach(clearTimeout);
  runtime.hapticTimers = [];
  AudioMixer.stopScheduler();
}

// 回前台恢复流程（防重入锁 + 先 await 结算对账，再决定是否重启计时器与常亮锁）
async function handleForegroundResume() {
  if (runtime.resumingForeground) return;
  runtime.resumingForeground = true;
  try {
    var nowMs = Date.now();
    // 1. 检测是否跨自然日（刷新签到红点、今日重置、窗外昼夜天色）
    checkMidnightRollover(nowMs);
    // 2. 校准 activeSession（若已满钟则先同步置空 activeSession 再结算并 await 落盘，返回 stillRunning）
    var stillRunning = false;
    if (profile.focus.activeSession && profile.focus.activeSession.active) {
      stillRunning = await reconcileFocusOnReturn(nowMs);
    }
    if (document.hidden) return;
    // 3. 重算当前人机作息状态并刷新同桌席位
    refreshRoomSeatsWithBots(nowMs);
    // 4. 只要当前未静音且混音台存在活跃音轨（含 LOBBY 态播放 Lo-Fi），回前台即唤醒音频
    if (!profile.settings.muted && AudioMixer.hasActiveTrack()) {
      AudioMixer.resumeWithIosFallback(function () {
        showTopResumeAudioPill('🎵 轻点恢复白噪音');
      });
    }
    // 5. await 对账完成后仅当 stillRunning === true 时恢复常亮并重启计时/心跳
    if (stillRunning === true) {
      Bridge.setKeepScreenOn(true);
      startFocusUiTimer();
    }
    if (profile.room.mode === 'public_board') startRoomSyncTimers();
    if (runtime.pendingStudyRankSubmit && profile.focus.todayRankMinutesBj >= 5) {
      submitStudyLeaderboard(profile.focus.todayRankMinutesBj);
    }
  } finally {
    runtime.resumingForeground = false;
  }
}

// 生命周期守卫（SOP 特例：切后台全量停表停音停震并 flush 落盘，回前台跨日/专注/人机全量对账）
document.addEventListener('visibilitychange', function () {
  if (document.hidden) {
    clearAllTimers();
    AudioMixer.suspendForBackground();
    Bridge.setKeepScreenOn(false);
    if (profile.focus.activeSession && profile.focus.activeSession.active) {
      profile.focus.activeSession.lastTickAt = Math.max(profile.focus.activeSession.lastTickAt || 0, Date.now());
      flushPersistProfile(); // 立即 flush saveChain，防止后台回收丢进度
    }
  } else {
    handleForegroundResume();
  }
});
```

---

## 三、 Chrome 61 / 容器合规检查清单（开发即遵守）

1. **CSS 基线与横竖屏安全**：禁止 `inset: 0`、禁止 Flex/Grid `gap:`（统一 `top/right/bottom/left: 0` 与 `margin` 兜底）；若 `window.visualViewport` 存在则监听 `visualViewport.resize` 动态写入 `--app-width` 与 `--app-height`，否则降级监听 `window.resize` 读取 `window.innerWidth / innerHeight`（兼容 Chrome 61）；横屏态点击任何软键盘输入入口前必须先自动切回竖屏。
2. **脚本与安全**：`index.html` 零内联 `<script>`、零 `onclick=`；所有昵称/Flag 渲染使用 `textContent` 防 XSS；禁止剪贴板 API（6 位同桌码用 `.selectable-text` 引导长按复制）。
3. **串行持久化**：所有 `Bridge.saveProfile()` 统一走 `saveChain` 串行 Promise 队列，防止并发写覆盖；绝不回退 `localStorage`。
4. **防并发串台**：`board: 1~4` 换房轮询与 `board: 5` 学霸榜切换均挂载递增序号 `reqSeq`，丢弃过期异步返回。
5. **切后台与番茄钟特例声明（`sop/02` 豁免）**：本作属于番茄钟伴学特例，切后台**必须立即停止全部 JS 定时器、挂起音频与释放 `setKeepScreenOn(false)`**，但专注时长采用**启动/切后台原子落盘 + 回前台/冷启动时间戳差分续算**，不因锁屏/切后台背单词而冻结学时。

---

## 四、 工程落地契约（存档 Schema / Zero-JS 壳 / 双海报坐标 / 测试矩阵）

### 4.1 完整存档 `DEFAULT_PROFILE`（`schemaVersion: 1`）与迁移策略
```js
var DEFAULT_PROFILE = {
  schemaVersion: 1,
  nickname: '', // 未设置时首次进房分配 1 个默认学友代号，支持在 [🪑 桌搭] 修改
  coins: 0,
  tickets: 1, // 15 秒破冰：新用户进门即赠 1 张迎新盲盒券
  snacks: 0,  // 免费桌宠零食库存（如暗号B赠送），feedPetSnack 优先扣除
  avatar: { avatarId: 0, accId: 0, petId: null, petAffinity: {} }, // 按宠独立记录亲密度：{ PT01: { lv: 1, exp: 0 }, ... }
  desk: {
    lampOn: true,
    weather: 'morning',
    themeId: 'TH01',
    ownedThemes: ['TH01'],
    ownedStamps: [],         // 含购入印章与成就解锁 'ST_MOON'（夜光月牙章）/'ST_GOLD'（3000m金章）
    ownedFrames: [],         // 成就解锁头像框（如 21天金框）
    ownedStickers: [],       // 暗号/活动解锁贴纸
    ownedReceiptBadges: [],  // 小票限定角标（如暗号C「头号学友」）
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
    todayDate: '',          // 本地自然日 YYYY-MM-DD
    lastRankDateBj: '',     // board: 5 榜单专用北京时间 YYYYMMDD
    todayRankMinutesBj: 0,  // board: 5 榜单专用北京日累计有效分钟（随 lastRankDateBj 归零，兼容海外时差）
    todayMinutes: 0,
    todayCoinsEarned: 0,
    todayFirstTomatoDone: false,
    activeSession: null // { active, mode, targetMinutes, startedAt, lastTickAt }
  },
  checkin: {
    round: 1, claimedCount: 0, lastClaimDate: '', lastDoubleDate: '',
    checkedInDate: '', streakDays: 0, maxStreakDays: 0,
    brokenStreakPrev: 0, brokenDate: '', brokenDays: 0,
    repairedInRound: false, lastSeenAt: 0
  },
  gacha: { totalPulls: 0, pitySR: 0, pitySSR: 0, shards: 0, firstPullDone: false },
  compendium: {
    unlockedIds: ['AV01', 'AC01', 'DP01', 'DP02'],
    newIds: [], claimedMilestones: [], unlockedDrinks: []
  },
  achievements: {
    counters: { lampToggles: 0, petTaps: 0, cheersSent: 0, notesOrPhotos: 0, drinksBrewed: 0, nightSessions: 0 },
    unlockedIds: [],
    claimedIds: []
  },
  growth: { followGuideMuted: false, redeemedCodes: [], notesPostedCount: 0, invitedBuddy: null },
  settings: {
    muted: false, haptic: true, musicType: 'lofi',
    volumes: { music: 0.65, rain: 0.45, page: 0.25, fire: 0.20, clock: 0.15 },
    landscapePref: false
  }
};

function deepMergeDefaults(def, raw) {
  if (def === null) {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'string') return raw; // 保留可空字符串槽位（petId / selectedStamp / leftProp / rightProp）
    if (typeof raw === 'object') return JSON.parse(JSON.stringify(raw)); // 保留 activeSession / invitedBuddy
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
  // 动态字典（如 petAffinity: {}）直接深拷贝保留 raw 全部键值对
  if (Object.keys(def).length === 0) {
    return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? JSON.parse(JSON.stringify(raw)) : {};
  }
  var out = {};
  var src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  Object.keys(def).forEach(function (k) {
    out[k] = deepMergeDefaults(def[k], src[k]);
  });
  return out;
}

function migrateProfile(raw) {
  var merged = deepMergeDefaults(DEFAULT_PROFILE, raw || {});
  // 必选初始解锁项去重补齐（防止旧档覆盖丢失初始 4 件或默认桌垫）
  ['AV01', 'AC01', 'DP01', 'DP02'].forEach(function (id) {
    if (merged.compendium.unlockedIds.indexOf(id) < 0) merged.compendium.unlockedIds.push(id);
  });
  if (merged.desk.ownedThemes.indexOf('TH01') < 0) merged.desk.ownedThemes.unshift('TH01');
  return merged;
}
```

### 4.2 Zero-JS 首屏可见壳（`index.html`）
- `index.html` 头部内联首屏关键 CSS（`<style>`），正文直接渲染静态舞台壳：顶栏占位（安全区 + `今日已有 X 位同桌在学 · 开放 32 间自习室`）、`img/room-bg.jpg` 底图、默认近景书桌和底部 `🍅 开始专注` 主按钮；
- 所有业务脚本统一 `<script defer src="./assets/..."></script>` 引入，严禁行内脚本；禁用 JS 或慢网环境下**不白屏、无布局坍塌**。

### 4.3 `900 × 1200` 双海报 y 轴像素坐标预算（底部留白 ≥ 28px 零裁切）
| 海报模板 | 逐段 y 轴像素区间（画布 `900 × 1200`） | 底部安全留白 |
| :--- | :--- | :--- |
| **模板 A：治愈拍立得（`900 × 1200`）** | `y: 0~40` 奶油纸纹顶边距 `#FDF6EC`；`y: 40~820` 圆角实景画面（同桌/双人合拍 + 窗景 + 6 槽书桌 + 左上倒数牌 + 右上 `(700, 68)` 达标金章/月牙章）；`y: 840~920` 手写体 Flag（最多 2 行省略截断）+ 房号 `NO.101`；`y: 930~1020` 本次时长 / 今日累计 / 8 档段位徽章；`y: 1035~1125` 双人合拍注记或 6 位同桌码展示条；`y: 1140~1172` 自然口令「小红书搜「云端自习室」和我当同桌」 | `1200 - 1172 = 28px ≥ 28px` |
| **模板 B：热敏纸学习小票（`900 × 1200`，100% Canvas 2D 零图片）** | `y: 0~56` 柔灰桌面底 + 锯齿热敏纸顶边（左右留白 `75px`，纸宽 `750px`）；`y: 56~210` 店招 `CLOUD STUDY ROOM` + 房号楼名 + 右角标（如暗号C解锁「头号学友」）+ 日期时间戳 + 虚线；`y: 220~680` 定高 6 行消费明细（深度专注时长、收获番茄数、伴学白噪音、桌面互动次数、桌宠陪伴、战胜拖延症 `×1`）；`y: 695~835` 今日总计大字 + 自定义目标倒数行（如「距考研初试 23 天」）+ 网感学霸人设标签 + 单行截断 Flag；`y: 850~1030` 装饰条形码 + 右侧限定日期印章 + 桌宠脚印签名；`y: 1045~1145`（锯齿纸底至 `1165`）「小红书搜「云端自习室」打印你的学习小票」 | `1200 - 1165 = 35px ≥ 28px` |

### 4.4 自动化测试矩阵（`tests/app.test.js` 8 大必测分组，一步覆盖 `sop/04` 回归门禁）
1. **静态真源校验**：`BOT_NICKNAMES.length === 200` 且全去重、`ITEMS` 精确 36 件（4 初始 + 1 Day7 + 31 盲盒 `[8N/11R/9SR/3SSR]`）、`WORKBENCH_THEMES` / `PHOTO_STAMPS` 价格与总账闭环验证、`SECRET_CODE_HASHES` 无明文且加盐归一化正确。
2. **32 房心跳与跨日/溢流熔断**：`encodeRoomHeartbeat / decodeRoomHeartbeat` `[4096, 986111]` 边界、禁用 `statusId=3`、18 分钟 TTL 过期、`lastSubmittedByBoard` 按榜分桶（写入 `Math.max(score, res.bestScore || score)`）防切楼影分身与跨北京时间 `00:00` 解锁、`pendingAvatarSync` 消费、`routeRoomAllocation` 跳过 `selfScore` 且单楼达 `36` 人 / `2009 / 1005 / 10003 / cooldown / unavailable` 确定性溢流 `501~599`。
3. **专注断点续算与防作弊结算**：启动/切后台 `activeSession` 恢复、`evaluateFocusProgress` 单调时间 `Math.max(nowMs, lastTickAt)` 防部分回拨倒退且接入 `lastSeenAt` 回拨 `>1h` 冻结、`free` 180 分钟 `auto_sealed`、`settleFocusSession` 整数钳位 + 统一 `2 币/分 + 首颗番茄 +30`（含自由计时）、首局 `+90` 破冰不占 `750 币/日` 硬顶、`gotStamp` 与 `tomatoes` 一致及 `rankScore` 钳位 `360`。
4. **盲盒双保底、隔离兑换与混合扣费**：新手首抽锁定 `DP12/DP13/DP14`、10/20/30 保底、5 连抽即时入库不吞星尘、`calcBlindBoxCost` 券+90币混扣、`exchangeByShards` 严格拦截 `PT01` 与初始 4 件。
5. **签到推轮、本地日口径与补签状态机**：`normalizeCheckinCycle` Day 7 同日不推轮（保障纯币日双倍/券猫日 `+40`）、跨日推进轮次、`markDailyStudyActivity` 本地 `YYYY-MM-DD` 同日不双计、`repairStreakByShare` 双入口态与 `brokenDays <= 3` 限制、`lastSeenAt` 回拨冻结。
6. **CRC-5 同桌码、评论区快照与存档迁移**：6 位 Crockford Base32 编解码双向无损（含 `board/subRoom/avatar/acc/pet/weather/seed/crc5` 与 5xx 映射）、单字篡改 100% 必拒、评论区找搭子快照（含 `sl` / `msg` / `flag`）生成与解析、`deepMergeDefaults` 类型防护（拦截 `null`/`NaN` 脏值）与保留数组/`petAffinity` 字典。
7. **音震解耦、结算四动作与容器降级**：`triggerHaptic` 60ms 节流且与 `muted` 解耦、`applyCrossfadeLoop` 精确截断无爆音、`Bridge.onRankAvailabilityChange(false)` 隐藏 `[🏆 学霸榜]`、`<9.53` 分享降级、`postResultNote` 占位符/`<=20` 字标题/`\n\n#云端自习室` 校验、`900×1200` 双海报极端满文 y 轴底部留白 `>= 28px`。
8. **横竖屏状态机、`reqSeq` 与生命周期守卫**：横屏仅限 `FOCUSING` 态生效（退出强制归位竖屏）、输入入口自动回竖屏、`roomReqSeq` / `rankReqSeq` 丢弃过期异步响应、`handleForegroundResume` 防重入且先 `await reconcileFocusOnReturn` 再重启计时、`clearAllTimers` 全量清理。
