# 《云端自习室·陪学打卡屋》详细技术设计文档（Tech Design）

> **对应需求文档**：[design.md](./design.md) (V1.3)  
> **运行基线**：小红书小工具离线 H5 容器（零外链、零 `.mp3/.wav`、ES2017 / Android Chrome 61 / iOS WKWebView、复用 `shared/xhs-bridge.js` & `shared/ui-icons.js`）  
> **架构目标**：全模块纯逻辑与 DOM/Canvas 视图彻底解耦；所有纯逻辑引擎（模块 1~4）支持在 Node.js 零依赖直跑自动化单测。

---

## 一、 工程目录与模块依赖总览

```text
11-virtual-study-room/
├── design.md                      # 需求与玩法定稿文档 (V1.3)
├── tech-design.md                 # 本技术设计文档
├── dist/
│   ├── index.html                 # Zero-JS 首屏静态可见壳 + defer 脚本引入（严禁内联脚本）
│   └── assets/
│       ├── style.css              # Chrome 61 基线样式（禁 inset:0 / flex gap）
│       ├── xhs-bridge.js          # [自动同步] 小红书端能力桥接真源
│       ├── ui-icons.js            # [自动同步] 极简公共图标真源
│       ├── catalog.js             # [模块 1] 静态数据配置 + 200 真实感昵称池
│       ├── room-sync-engine.js    # [模块 2] 32 房位图编解码 + 200 昵称无差别人机 + 6 位同桌码
│       ├── focus-engine.js        # [模块 3] 番茄钟/息屏时间戳续算 + 防作弊结算
│       ├── meta-systems.js        # [模块 4] 01签到 / 02成就图鉴 / 03暗号 / 04盲盒 / 06段位
│       ├── audio-mixer.js         # [模块 5] Web Audio 双轨混音台（Lo-Fi/八音盒 + 4白噪音）
│       ├── scene-renderer.js      # [模块 6] AIGC 零错位渲染 + 桌面微互动 + 3:4 打卡照导出
│       ├── app.js                 # [模块 7] 主状态机 + 6 分钟心跳调度 + 切后台生命周期守卫
│       └── img/                   # AIGC 底图与 cutout-grid.mjs 切图目录
├── publish-assets/                # icon.png (512×512) + cover-3x4.jpg (900×1200)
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
  { board: 1, prefix: 1, name: '考研考公冲刺楼', defaultWeather: 'morning', tag: '备考' },
  { board: 2, prefix: 2, name: '高校期末图书馆', defaultWeather: 'rain',    tag: '期末' },
  { board: 3, prefix: 3, name: '深夜居家办公屋', defaultWeather: 'night',   tag: '办公' },
  { board: 4, prefix: 4, name: '雅思英语打卡角', defaultWeather: 'sunset',  tag: '语言' }
];
// 房号规则：roomNo = building.prefix * 100 + (subRoom + 1)
// 例如：board=2, subRoom=4 -> 房号 205

// 36 件图鉴（4 大类）与 4 档品质（N/R/SR/SSR）
const ITEMS = [
  // 8 款完整软萌学习角色整图（avatarId: 0~7，零头身错位）
  // 8 款独立头顶/桌面饰品（accId: 0~7）
  // 4 只 SSR 治愈桌宠（petId: cat_orange / cat_ragdoll / corgi / hamster）
  // 16 款可交互书桌摆件（台灯/咖啡/沙漏/书堆/香薰等）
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

### 模块 2：32 房位图编解码与无差别人机调度引擎（`room-sync-engine.js`）

**职责**：① 20-bit 排行榜位图编解码；② 32 间房号解析与自动防扎堆分房；③ 真人列表过滤 + 18 分钟超时离座；④ **200 昵称无差别人机生命周期状态机**；⑤ 首页「今日学习人数 & 房间数」确定性计算；⑥ 6 位同桌邀请码编解码。

#### 2.1 核心位图编解码（严格 `< 999,999`，绝不为 `0`）
```js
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
// 范围：[4096, 987135] —— 永不为 0，且严格 < 999,999
function encodeRoomHeartbeat(params, nowMs) {
  var tick6 = getBeijingParts(nowMs).tick6;
  var statusId = clampInt(params.statusId, 0, 3); // b11..b10（3=离开置顶，同格立刻覆盖生效！）
  var subRoom  = clampInt(params.subRoom,  0, 7); // b9..b7（每栋楼 8 间房）
  var avatarId = clampInt(params.avatarId, 0, 7); // b6..b4（8 款完整可爱角色）
  var accId    = clampInt(params.accId,    0, 7); // b3..b1（8 款独立饰品）
  var petFlag  = params.petFlag ? 1 : 0;          // b0

  var payload12 = (statusId << 10) | (subRoom << 7) | (avatarId << 4) | (accId << 1) | petFlag;
  return (tick6 + 1) * 4096 + payload12;
}

function decodeRoomHeartbeat(score) {
  var s = Math.floor(Number(score) || 0);
  if (s < 4096 || s > 987135) return null;
  var tick6 = Math.floor(s / 4096) - 1;
  var p = s & 4095;
  return {
    tick6: tick6,
    statusId: (p >> 10) & 3,
    subRoom:  (p >> 7)  & 7,
    avatarId: (p >> 4)  & 7,
    accId:    (p >> 1)  & 7,
    petFlag:  p & 1
  };
}
```

#### 2.2 房号解析、自动防扎堆分房 & 真人筛选
```js
// 解析用户输入房号（101~108, 201~208, 301~308, 401~408）
function parseRoomNo(rawRoomNo) {
  var n = parseInt(String(rawRoomNo || '').trim(), 10);
  var buildingIdx = Math.floor(n / 100); // 1 ~ 4
  var roomSlot = (n % 100) - 1;          // 0 ~ 7
  if (buildingIdx < 1 || buildingIdx > 4 || roomSlot < 0 || roomSlot > 7) return null;
  return { roomNo: n, board: buildingIdx, subRoom: roomSlot };
}

// 过滤某栋楼拉回来的 getRankList，筛出指定 subRoom 的当前在座真人
function extractActiveRealUsers(rankList, subRoom, nowMs, selfNickname) {
  var curTick = getBeijingParts(nowMs).tick6;
  var active = [];
  for (var i = 0; i < (rankList || []).length; i++) {
    var row = rankList[i];
    var d = decodeRoomHeartbeat(row.score);
    if (!d) continue;
    // 超过 3 个 tick（18 分钟）无心跳，或状态为 3（主动离座）→ 剔除
    if (d.statusId === 3) continue;
    if (curTick - d.tick6 > 3 || d.tick6 > curTick + 1) continue;
    if (d.subRoom !== subRoom) continue;
    if (selfNickname && row.nickname === selfNickname) continue;
    active.push({
      uid: 'real_' + i + '_' + row.nickname,
      nickname: row.nickname || '匿名同桌',
      isReal: true, // 仅供内部排序优先保留，UI 严禁展示区分标识！
      avatarId: d.avatarId,
      accId: d.accId,
      statusId: d.statusId,
      petFlag: d.petFlag,
      lastTick6: d.tick6
    });
  }
  return active;
}

// 智能防扎堆分房：扫描当前楼 8 间房，优先分配到「1~4 真人」的房间，次选空房，全满则选人数最少的房
function pickBestSubRoom(rankList, nowMs) {
  var counts = [0, 0, 0, 0, 0, 0, 0, 0];
  var curTick = getBeijingParts(nowMs).tick6;
  (rankList || []).forEach(function (row) {
    var d = decodeRoomHeartbeat(row.score);
    if (d && d.statusId !== 3 && curTick - d.tick6 <= 3) counts[d.subRoom] += 1;
  });
  for (var i = 0; i < 8; i++) if (counts[i] >= 1 && counts[i] <= 4) return i;
  for (var j = 0; j < 8; j++) if (counts[j] === 0) return j;
  var minIdx = 0;
  for (var k = 1; k < 8; k++) if (counts[k] < counts[minIdx]) minIdx = k;
  return minIdx;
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
  var companions = [];
  var usedNames = {};
  if (invitedBuddy) {
    companions.push(invitedBuddy);
    usedNames[invitedBuddy.nickname] = true;
  }
  for (var i = 0; i < realUsers.length && companions.length < 5; i++) {
    companions.push(realUsers[i]);
    usedNames[realUsers[i].nickname] = true;
  }
  // 真人不足目标人数时，由 200 昵称人机平滑补位（去重昵称）
  while (companions.length < neededCompanions) {
    var bot = pickOrSpawnBot(botPoolState, usedNames, roomNo, bj.dateKey, nowMs);
    companions.push(bot);
    usedNames[bot.nickname] = true;
  }
  return {
    seats: companions,          // 长度 <= 5，与玩家共同组成 6 人精致小房
    realCountInRoom: realUsers.length + 1,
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

// 6 位 Crockford Base32 同桌邀请码（30 bits：board 2b + subRoom 3b + avatar 3b + acc 3b + pet 3b + weather 2b + seed 12b + parity 2b）
function encodeBuddyInviteCode(data) { /* 30-bit 打包 -> 6位无歧义码(剔除0/O/1/I/L) */ }
function decodeBuddyInviteCode(code) { /* 奇偶校验通过即还原好友形象与约定房号 */ }
```

---

### 模块 3：专注计时与防作弊结算引擎（`focus-engine.js`）

**职责**：管理 5/15/25/45/60 分钟与自由计时；处理切后台/息屏时间差续算；执行防时间回拨与调表钳位；核算单日 360 分钟上限与破冰奖励。

```js
const DAILY_MAX_REWARD_MINUTES = 360; // 单日最多 720 币，防通宵挂机通胀
const MAX_SINGLE_OFFLINE_MS = 180 * 60000; // 单次离屏超 3 小时判异常

function startFocusSession(mode, targetMinutes, nowMs) {
  return {
    active: true,
    mode: mode, // 'pomodoro' | 'free'
    targetMinutes: mode === 'pomodoro' ? targetMinutes : 0,
    startedAt: nowMs,
    lastTickAt: nowMs
  };
}

// 切回前台或每秒 tick 校准
function evaluateFocusProgress(session, nowMs) {
  if (!session || !session.active) return { status: 'idle' };
  var elapsedMs = nowMs - session.startedAt;
  // 防时间回拨 / 极端往前调表
  if (elapsedMs < -60000 || (nowMs - session.lastTickAt) > MAX_SINGLE_OFFLINE_MS) {
    return { status: 'clock_anomaly', safeElapsedMin: Math.max(0, Math.floor((session.lastTickAt - session.startedAt) / 60000)) };
  }
  var elapsedMin = Math.floor(elapsedMs / 60000);
  var completed = (session.mode === 'pomodoro' && elapsedMin >= session.targetMinutes);
  return {
    status: completed ? 'completed' : 'running',
    elapsedMs: elapsedMs,
    elapsedMin: completed ? session.targetMinutes : elapsedMin,
    remainMs: session.mode === 'pomodoro' ? Math.max(0, session.targetMinutes * 60000 - elapsedMs) : 0,
    plantStage: Math.min(3, Math.floor(elapsedMin / 5)) // 每 5 分钟多肉成长 1 阶（0~3）
  };
}

// 结束/完成结算（含 <5 分钟中断容错 & 新手首 5 分钟 +90 币破冰）
function settleFocusSession(focusProfile, elapsedMin, isFullPomodoro, targetMinutes, dateKey) {
  var todayMin = (focusProfile.todayDate === dateKey) ? focusProfile.todayMinutes : 0;
  if (elapsedMin < 5) {
    return { coins: 0, validMin: 0, reason: 'too_short', message: '这次专注未满 5 分钟，下次再接再厉~' };
  }
  var remainingQuota = Math.max(0, DAILY_MAX_REWARD_MINUTES - todayMin);
  var rewardableMin = Math.min(elapsedMin, remainingQuota);
  var baseCoins = rewardableMin * 2;
  var pomodoroBonus = (isFullPomodoro && targetMinutes >= 25 && rewardableMin > 0) ? 15 : 0;
  var firstBreakIceBonus = (!focusProfile.firstFocusDone) ? 90 : 0; // 首局 5 分钟即凑够 100 币抽盲盒！
  return {
    coins: baseCoins + pomodoroBonus + firstBreakIceBonus,
    validMin: elapsedMin,
    rewardableMin: rewardableMin,
    gotStamp: !!(isFullPomodoro && targetMinutes >= 25),
    firstBreakIce: firstBreakIceBonus > 0
  };
}
```

---

### 模块 4：通用成长系统引擎（`meta-systems.js`）

**职责**：100% 严格按 `sop/systems/01~06` 标准实现纯函数状态机，直接供 Node 单测验证。

```js
// 1) 01 签到系统（首轮7日豪礼 + 循环7日 + 点击分享即生效双倍/补签 + 防时间回拨）
function getCheckinStatus(checkin, nowMs) { /* 校验 lastSeenAt 回拨 > 1h 冻结；计算 targetDay 与断签状态 */ }
function claimDailyCheckin(checkin, nowMs) { /* 幂等校验 lastClaimDate !== today；Day 7 满轮次+1 */ }
function claimDoubleByShare(checkin, nowMs) { /* 校验 lastDoubleDate !== today，触发分享即补发 1x */ }
function repairStreakByShare(checkin, nowMs) { /* 每轮限 1 次 repairedInRound，点击分享即延续 streakDays */ }

// 2) 04 抽卡盲盒系统（新手首抽 + 10 抽小保底 + 20 抽软保底 + 30 抽大保底 + 5 倍碎片自选）
function pullOneBlindBox(gacha, ownedIds, rng) {
  var rarity = 'N';
  if (!gacha.firstPullDone) {
    rarity = 'SR'; // 新手首抽必出高颜值 SR，立刻种草！
    gacha.firstPullDone = true;
  } else if (gacha.pitySSR >= 29) {
    rarity = 'SSR';
  } else if (gacha.pitySR >= 9) {
    var ssrProb = Math.min(1, 0.02 + Math.max(0, gacha.pitySSR - 19) * 0.03);
    rarity = rng() < ssrProb ? 'SSR' : 'SR';
  } else {
    var pSSR = Math.min(1, 0.02 + Math.max(0, gacha.pitySSR - 19) * 0.03);
    var r = rng();
    if (r < pSSR) rarity = 'SSR';
    else if (r < pSSR + 0.10) rarity = 'SR';
    else if (r < pSSR + 0.10 + (1 - pSSR - 0.10) * (28 / 88)) rarity = 'R';
    else rarity = 'N';
  }
  // 计数器重置 + 未拥有物品权重 ×3 选物 + 重复自动拆解为星尘碎片(1/3/10/30)
}
function exchangeByShards(gacha, ownedIds, itemId) { /* 5倍碎片价格自选未解锁物品 */ }

// 3) 02 成就与图鉴（36 件分类进度 + 50%/100% 宝箱 + 阶梯成就链）& 03 神秘暗号 & 06 学霸段位
function evaluateCompendiumMilestones(unlockedIds, claimedMilestones) { /* 4 类各算 50% / 100% */ }
function evaluateAchievements(counters, claimedIds) { /* 阶梯链前一档领奖才亮下一档 */ }
function redeemSecretCode(rawCode, unlockedIds, redeemedCodes) { /* 离线校验，幂等防重领 */ }
function resolveStudyTier(totalMinutes) { /* 8 档学霸段位 + nextTierDiff */ }
```

---

### 模块 5：零外链 Web Audio 双轨混音台（`audio-mixer.js`）

**职责**：零 `.mp3/.wav` 实时合成 **Lo-Fi 电钢 / 雨夜八音盒** + **4 路自然环境白噪音**，严格处理 iOS 首次手势解锁与切后台挂起。

```js
// 双轨混音节点拓扑：
// [Music Track: 定时调度器 -> Oscillator(triangle+sine) -> Lowpass(1400Hz) -> musicGain] ──┐
// [Rain Track:  PinkNoise BufferSource(loop) -> Lowpass(800Hz, LFO调制) -> rainGain]      ├──▶ masterGain -> ctx.destination
// [Page Track:  随机4~9s触发 Bandpass(2400Hz) 短噪声脉冲 -> pageGain]                     │
// [Fire Track:  BrownNoise BufferSource(loop) + 随机微爆音 -> fireGain]                   │
// [Clock Track: 1Hz 短正弦脉冲(1800Hz, 12ms) -> clockGain]                                ┘

function unlockAndApply(prefs) {
  // 必须在 click/touchstart 回调内调用，惰性创建 AudioContext 并 resume()
  // 预生成 4 秒无缝循环 PinkNoise / BrownNoise AudioBuffer（内存仅 ~350KB）
}

function scheduleMusicBar() {
  // Lo-Fi 模式：每拍按 Cmaj7 -> Am7 -> Fmaj7 -> G7 播放柔和高低音分解和弦（BPM=68）
  // 八音盒模式：从五声音阶 [C5, D5, E5, G5, A5, C6] 柔和随机弹奏高音泛音
  // 使用 setInterval(250ms) 前瞻写入 ctx.currentTime + 0.1s，避免卡顿掉拍
}

function suspendForBackground() {
  // visibilitychange hidden 时立即 stop 调度定时器 + ctx.suspend()
}
```

---

### 模块 6：AIGC 零错位渲染与 3:4 打卡照导出（`scene-renderer.js`）

**职责**：统一加载 `img/` 切图（缺失时平滑回退波普治愈占位卡，方便 Stage 2 先行开发）；渲染 6 人自习室大桌、角色+饰品+桌宠锚点叠加、桌面 7 处微互动动效，以及离屏 Canvas `1080×1440` 拍立得打卡照导出。

```js
// 零错位分层锚点绘制（同桌与主角完全复用）
function renderDeskAvatar(container, seatData) {
  // Layer 1: 书桌底图 & 状态气泡（专注中 / 刷题 / 喝水）
  // Layer 2: 完整可爱角色整图 avatar_${avatarId}.png（绝不头身分离）
  // Layer 3: 独立头顶/桌面饰品 acc_${accId}.png（固定相对百分比锚点 top:-8% / right:6%）
  // Layer 4: 若 petFlag === 1，右下角叠加桌宠贴纸（呼吸微动画）
  // Layer 5: 底部真实感昵称小木牌（真人与人机样式 100% 相同）
}

// 3:4 (1080×1440) 拍立得自习打卡照导出
function generateStudyPolaroidDataUrl(snapshot) {
  // 1. 暖奶油拍立得纸纹外框 (#FDF6EC)
  // 2. 上半 72% 绘制当前自习室 6 人同桌实景 + 窗外天色 + 主角书桌近景（多肉/台灯/桌宠）
  // 3. 若 gotStamp === true，右上角斜盖金色「🍅 番茄达标 · MM.DD」印章
  // 4. 底部手写体展示：今日学习 Flag + 专注 XX 分钟 + 房号 NO.102 + 8 档学霸段位
  // 5. 底部自然搜索口令：「小红书搜「云端自习室」来和我当同桌」
  // return canvas.toDataURL('image/jpeg', 0.90);
}
```

---

### 模块 7：主控制器、心跳调度与容器守卫（`app.js`）

**职责**：统筹全局状态机、串行落盘、6 分钟心跳写入与 60 秒轮询、防连点锁、胶囊安全区、`setKeepScreenOn`、切后台暂停与恢复。

```js
// 核心心跳与轮询时序（严格规避 150 QPS 限频）
const HEARTBEAT_WRITE_MS = 6 * 60000; // 每 6 分钟写一次 board: currentBoard
const ROOM_POLL_READ_MS  = 60000;     // 每 60 秒拉一次 getRankList（命中 Bridge 缓存）

async function syncSelfHeartbeat(forceStatusId) {
  var status = (forceStatusId !== undefined) ? forceStatusId : getCurrentStatusId();
  var score = RoomSync.encodeRoomHeartbeat({
    statusId: status,
    subRoom: profile.room.subRoom,
    avatarId: profile.avatar.avatarId,
    accId: profile.avatar.accId,
    petFlag: profile.avatar.petId ? 1 : 0
  }, Date.now());

  // 同一个 tick6 内若新 score <= lastSubmittedScore（如换了更小序号角色/小房号），
  // 本地立即生效，标记 pendingAvatarSync = true，等跨入下一个 6 分钟 tick 自动补发！
  if (score <= runtime.lastSubmittedScore && runtime.lastSubmittedBoard === currentBoard) {
    runtime.pendingAvatarSync = true;
    return;
  }
  runtime.pendingAvatarSync = false;
  var res = await Bridge.submitScore(currentBoard, score);
  if (res.ok) {
    runtime.lastSubmittedScore = score;
    runtime.lastSubmittedBoard = currentBoard;
  }
}

// 抽卡盲盒防 SL 原子落盘时序
async function handlePullBlindBox(count) {
  if (uiBusy) return;
  uiBusy = true;
  // 1. 校验专注币/券余额
  // 2. 一次性扣费 + 调用 MetaSystems.pullOneBlindBox() × count 算出全部结果
  // 3. 立即 await persistProfile() 落盘完成
  // 4. 落盘后再播放三段式开箱动画（出 SSR 直接展示「✨ 晒出欧气」按钮）
  uiBusy = false;
}

// 生命周期守卫
document.addEventListener('visibilitychange', function () {
  if (document.hidden) {
    AudioMixer.suspendForBackground();
    Bridge.setKeepScreenOn(false);
    // 注意：不清除 focusSession.startedAt，允许锁屏/切去背单词继续计真时！
  } else {
    if (focusSession.active) {
      Bridge.setKeepScreenOn(true);
      AudioMixer.resumeIfEnabled();
      reconcileFocusOnReturn(); // 校验时间回拨/调表并结算已满番茄钟
    }
  }
});
```

---

## 三、 Chrome 61 / 容器合规检查清单（开发即遵守）

1. **CSS 基线**：禁止 `inset: 0`、禁止 Flex/Grid `gap:`（统一 `top/right/bottom/left: 0` 与 `margin` 兜底）；监听 `visualViewport.resize` 动态写入 `--app-height`。
2. **脚本与安全**：`index.html` 零内联 `<script>`、零 `onclick=`；所有昵称/Flag 渲染使用 `textContent` 防 XSS；禁止剪贴板 API（6 位同桌码用 `.selectable-text` 引导长按复制）。
3. **串行持久化**：所有 `Bridge.saveProfile()` 统一走 `saveChain` 串行 Promise 队列，防止并发写覆盖；绝不回退 `localStorage`。
4. **防并发串台**：`board: 1~4` 换房轮询与 `board: 5` 学霸榜切换均挂载递增序号 `reqSeq`，丢弃过期异步返回。
