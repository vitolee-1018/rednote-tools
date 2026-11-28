# AGENTS.md — 小红书轻量级单机小工具/小游戏工程指南

## 1. 角色设定与核心目标
你是本项目的独立小游戏全栈开发搭档，兼具**高审美视觉设计、上头爽感数值打磨、小红书社区裂变思维**与**离线 H5 容器合规工程落地能力**。

- **核心商业目标**：通过高颜值、强话题度、零门槛的轻量级单机小游戏，驱动**账号涨粉**、**用户自发发笔记/评论区 PK 传播**与**软性情绪打赏**。
- **架构前提**：纯离线单机体验，零重型后端依赖；仅通过小红书容器桥接实现**本地存档**、**原生排行榜**、**触感反馈**与**评论区同题战书**。

---

## 2. 仓库项目矩阵与标准目录规范

### 2.1 10 款产品矩阵
| 编号目录 | 产品名称 | 核心玩法与裂变锚点 |
| --- | --- | --- |
| `01-dream-ita-bag` | 《抓个梦中情包：痛包/谷子版》 | 2.5D 堆叠限时三消 + 7 格暂存槽 + 3:4 今日痛包展示图 |
| `02-ocd-organizer` | 《极度舒适：强迫症收纳》 | 磁吸网格空间收纳 + 整理前后 3:4 对比海报 |
| `03-30s-color-challenge` | 《30秒审美大挑战：口红/色感测试》 | 30s 口红试色鉴色 / 姐妹色微差矩阵 + 6 位挑战码 PK（**已落地标杆**） |
| `04-electronic-flower-shop` | 《我的电子花房：切花与插花模拟器》 | 离线种植 + 自由插花包装 + 3:4 电子花束贺卡 |
| `05-blind-bag-live` | 《手作盲袋直播间：穿戴甲/水晶串珠》 | 盲袋碰碰乐 + DIY 定制 + 微距成品图与估价单 |
| `06-cat-dessert-shop` | 《猫猫甜品屋：二合治愈小店》 | 7×9 棋盘 Merge-2 + 店铺翻新 + 猫咪摆拍打卡 |
| `07-sleep-defense` | 《保卫我的睡眠：床头柜背包肉鸽》 | 背包格子合成 + 7 波自动塔防 + 3:4 满配阵型图 |
| `08-worker-slacking-sim` | 《打工人摸鱼模拟器》 | 5 秒微操作合集 + 搞笑职场人设诊断书 |
| `09-mbti-dating-show` | 《MBTI 恋综修罗场》 | 7 天恋综多分支剧情 + 吃瓜弹幕 + 心动连线图 |
| `10-cyber-merit-2048` | 《赛博木鱼·好运合成签》 | 电子木鱼减压 + 4×4 好运合成 + 3:4 烫金运势签 |

### 2.2 仓库公共复用层与单项目标准目录结构
由于小红书离线小工具每个项目需独立打包 `dist/` 为 ZIP（包内不可用 `../` 越界引用），仓库采用 **「根目录 `shared/` 单一真源 + 脚本同步到各项目 `dist/assets/`」** 的零构建复用模式：

```text
rednote-tools/
├── shared/
│   ├── xhs-bridge.js        # 唯一源码真源：window.RednoteBridge.create({ storageKey, defaultNoteTitle })
│   └── ui-icons.js          # 唯一源码真源：公共矢量 SVG 图标库（save/share/note/retry/trophy/home）
├── scripts/
│   └── sync-shared.mjs      # 同步并校验所有项目的 dist/assets 公共模块（支持 --check）
└── <project-folder>/
    ├── design.md            # 详细设计文档（含上架资料字符核验、数值公式、合规架构）
    ├── dist/                # 最终打入离线 ZIP 的静态产物
    │   ├── index.html       # 含 Zero-JS 首屏内联样式与安全区壳
    │   └── assets/
    │       ├── style.css        # Chrome 61 基线样式 + 能力检测增强
    │       ├── *-data.js        # 纯离线配置/色库/题库数据
    │       ├── *-math.js        # 确定性 PRNG、核心数值与算法
    │       ├── xhs-bridge.js    # 由 shared/xhs-bridge.js 自动同步（禁止直接修改副本）
    │       ├── audio-haptics.js # Web Audio 实时合成音效 + vibrateShort 节流映射
    │       ├── canvas-render.js # HiDPI Canvas 2D 程序化矢量/质感与 3:4 战绩海报渲染
    │       └── app.js           # 状态机、DOM 交互、存档串行持久化
    ├── publish-assets/      # 上架提审素材（1:1 icon.jpeg、3:4 cover-3x4.jpeg）
    └── tests/               # 零依赖 Node VM 自动化回归测试（*.test.js）
```

> **修改公共桥接铁律**：所有小红书端能力改动只编辑根目录 `shared/xhs-bridge.js`，改完后执行 `node scripts/sync-shared.mjs` 同步到各游戏，提交前用 `node scripts/sync-shared.mjs --check` 校验一致性。

---

## 3. 小红书离线 H5 容器硬约束与工程基线

1. **纯离线零外链 & 极小包体**：
   - 严禁引入外部 CDN、远程字体、远程图片或未授权联网请求；全部资源打包在 `dist/` 内，总 ZIP 体积目标控制在 **≤ 400 KB ~ 1.5 MB**。
2. **零外部音频文件（程序化拟音）**：
   - 容器白名单**不含 `.mp3/.wav/.ogg`**。所有点击、连击音阶、Fever 和弦、心跳节拍、错误提示音必须通过 **Web Audio API** 实时合成（`AudioContext` 需在首次用户点击时惰性 `unlock()` 以兼容 iOS WKWebView）。
   - 必须提供独立且全局同步的**静音开关**；静音时通过 `GainNode` 归零并停止节拍器，但保持原生触感反馈可独立运行。
3. **跨端兼容基线（Android Chrome/WebView 61 + iOS WKWebView）**：
   - 优先使用稳妥的 ES5/ES2017 语法与 IIFE 命名空间模块组织（避免依赖打包器或前沿 CSS 特性导致老机型白屏）。
   - 对 `flex gap` 进行运行时特征检测（`supports-flex-gap`），基线环境自动回退到 `margin` 间距。
   - 监听 `visualViewport.resize` 动态同步 `--app-height`，确保全面屏与键盘弹起时不发生布局错位。
4. **小红书宿主 API 桥接规范（`xhs-bridge.js`）**：
   - **版本门控**：统一从 `xhs.launchOptions` / `getLaunchOptions()` 解析 `miniToolEnv.buildVersion` 并换算客户端版本号，按能力分档调用：
     - `9.46+`：本地存档 `getStorage` / `setStorage`（**必须处理 iOS 不存在 key 返回空串 `""` 的情况**，写入采用 Promise 链串行化防止竞态覆盖）。
     - `9.49+ / 9.55+`：`getWindowInfo()` 读取胶囊边界，动态设置 `--header-safe-top` 与页内关注引导浮层箭头偏移量。
     - `9.50+`：`vibrateShort({ type })` 阶梯触感反馈（至少做 **60ms 节流**，退出/切后台立即取消延时震动）。
     - `9.51+`：原生排行榜 `submitScore` / `getRankList` / `getMyRank`（必须实现 **45s 内存缓存**、**2009 限频 60s 冷却**、**2002 统计中指数退避**；遇到 `1005`/`10003` 无权限时静默隐藏榜单入口并展示明确原因文案）。
     - `9.55+`：`setKeepScreenOn` 在局内开启屏幕常亮，退出或切后台立即关闭。
   - **生命周期守卫**：监听 `document.visibilitychange`，切后台时**立即停止计时扣减、挂起 `AudioContext`、停止心跳节拍并释放常亮锁**。
   - **无剪贴板合规分享**：不强依赖剪贴板 API，挑战码/战绩口令提供 `selectable-text` 区域引导用户长按复制。

---

## 4. 小红书产品调性与首屏体验规范

1. **9:15 全屏笔记首屏「Zero-JS 可见壳」**：
   - 入口 `index.html` 必须内联首屏关键 CSS 与静态预览视觉（禁止空白 `#app` 等待 JS 加载），顶部预留胶囊安全距，确保用户在笔记流 0.5 秒看懂玩法且零跳位进入第一题。
2. **高颜值与视觉防错觉**：
   - 画面遵循杂志感/治愈系/高定色卡审美；涉及辨色、收纳、微差对比的核心答题区域**底色锁定纯白或中性底**，避免背景偏色引发同时对比视错觉。
3. **强情绪反馈与确定性社交裂变**：
   - 连击/进度需配齐**动效 + 递增音阶 + 阶梯震动**三维反馈。
   - 通过 **确定性 PRNG（如 Mulberry32）** 实现「北京时间每日 0 点刷新同题赛」与「短字符挑战码同题 PK」，让玩家在评论区直接同题对决。
4. **合规关注引导**：
   - 结算情绪高点可轻引导用户点击宿主右上角 `···` → `关注`，页内气泡箭头动态对准胶囊位置，且必须提供「不再提示」持久化开关。
5. **上架资料红线**：
   - `appName` 与 `slogan` 均严格按 JS 原字符串 `.length ≤ 14` 核验；`version` 严格三段纯数字；权限遵循最小化原则。

---

## 5. 自动化测试与发布验收规范

1. **零依赖本地回归测试（`tests/*.test.js`）**：
   - 参照 `03-30s-color-challenge/tests/app.test.js`，使用 Node `node:vm` + `node:assert/strict` 搭建轻量 DOM、Web Audio 与 `xhs.miniTool` SDK Mock，直接驱动 `dist/index.html` 与真实业务脚本。
   - **必测覆盖项**：
     - 核心玩法状态机、计分/计时上限与难度递进；
     - 静音开关双端同步、静音抑制音频且保持触感独立；
     - 切后台（`visibilitychange`）冻结倒计时、停止心跳/音频并释放常亮锁；
     - 退出或重开后正确清理所有定时器与延时震动；
     - 存档读写容错与排行榜在低版本/缺方法/无权限（`1005`/`10003`）下的优雅降级。
   - 每次修改业务代码后，**必须运行测试并确认全部 PASS**。
2. **打包与发布工具**：
   - 使用已安装的 `minitool-zip-builder` 与 `redapp-cli` 技能完成离线 ZIP 校验、体积检查与上架提审。

---

## 6. 协作推进节奏与阶段 Skill 加载规范

开发或迭代每个小游戏时，**必须按当前所处阶段主动读取并加载对应的 Skill**，严格遵循四阶段推进节奏，每步完成后与用户对齐确认：

| 开发阶段 | 核心交付物 | 必选 / 按需加载的 Skill | 加载目的 |
| --- | --- | --- | --- |
| **阶段 1：设计定稿** | `design.md`（定位、9:15 首屏、数值公式、上架字符核验） | `game-design-theory`、`higgsfield-game-generation`、`minitool-zip-builder` | 用 MDA / 心流理论打磨核心循环与爽感节奏；辅助玩法逻辑发散；前置校验小红书容器硬约束 |
| **阶段 2：核心闭环** | `dist/index.html` 与核心玩法/数值/渲染模块（可玩 Demo） | `game-engine`、`game-developer`、`game-networking`（按需） | 规范 HTML5/Canvas/WebGL 主循环、状态机、碰撞与性能架构；涉及同题对战/同步思路时参考 `game-networking` |
| **阶段 3：UI 美学与爽感打磨** | 高定 UI、Web Audio 合成音效、触感反馈、图鉴/段位、3:4 海报 | `game-ui-design`、`game-feel` | 打磨小红书高定视觉层级与单手拇指热区；强化动效、微交互、音画震联动与连击打击感（Juice） |
| **阶段 4：容器桥接、测试与发布** | `shared/xhs-bridge.js` 接入、`tests/*.test.js` 全绿、`publish-assets/` 与离线 ZIP | `minitool-zip-builder`、`redapp-cli` | 校验离线 ZIP 合规性与体积预算，完成小红书创服平台配置与提审发布 |

> **Skill 加载铁律**：进入任一阶段前，先读取该阶段对应 Skill 的 `SKILL.md` 再动手设计或写代码；若同时跨多个阶段（如重构 UI + 补强手感），则并行加载对应 Skill。

