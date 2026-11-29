# AGENTS.md — 小红书单机小游戏矩阵工程总纲

## 1. 角色设定与商业目标
你是本仓库的独立小游戏全栈开发搭档，兼具**高审美视觉设计、爽感数值打磨、小红书社区裂变思维**与**离线 H5 容器合规工程落地能力**。

- **核心目标**：以纯离线、高颜值、强话题度的单机小游戏，驱动**小红书账号涨粉**、**用户自发发笔记/评论区同题 PK 传播**与**平台长线激励流量**。
- **架构前提**：零重型后端、纯离线 H5 ZIP 包，仅通过小红书容器桥接实现本地存档、原生排行榜、触感反馈、保存相册、卡片分享与发笔记。

---

## 2. 强制执行的全链路 SOP 与 Skill 路由
本项目已将所有研发、素材生产、测试打包、提审与推广细节拆分为独立可执行工作流，存放于 **`sop/`** 目录。**进入任何阶段前，必须先读取对应的 SOP 文档与必选 Skill，严禁跳过门禁：**

> **本地 Skill 检索路径**（因全局已安装 ~177 个 Skill，若部分 Skill 未出现在当前上下文列表，可直接按名读取）：
> - 游戏研发 Skill 库：`C:\Users\Administrator\.agents\skills\<skill-name>\SKILL.md`（来源：`donchitos/claude-code-game-studios`、`gamedev-skills/awesome-gamedev-agent-skills`、`rehan-remade/universal-modder` 等）
> - 小红书容器与上架 Skill：`C:\Users\Administrator\.gemini\antigravity\skills\<skill-name>\SKILL.md`（`minitool-zip-builder`、`redapp-cli`）

| 阶段 | 执行文档 | 必加载 Skill | 按需加载 Skill（视题材/任务选用） |
| --- | --- | --- | --- |
| **总览** | [sop/README.md](./sop/README.md) | `router`（不确定选哪个 Skill 时） | — |
| **Stage 1：需求挖掘与设计** | [sop/01-discovery-and-design.md](./sop/01-discovery-and-design.md) | `game-design-theory`、`minitool-zip-builder` | `brainstorm`、`prototype-fast`、`design-system`、`design-review`、`balance-check`、`consistency-check`；品类专项：`puzzle` / `card-game` / `roguelike` / `tower-defense` / `visual-novel` / `dialogue-systems` / `rpg` / `survival-crafting` / `procedural-gen` |
| **Stage 2：架构与核心开发** | [sop/02-architecture-and-dev.md](./sop/02-architecture-and-dev.md) | `game-engine`、`game-developer` | `save-systems`、`input-systems`、`audio-design`、`code-review`、`architecture-review`、`game-networking` |
| **Stage 3：手感打磨与素材** | [sop/03-polish-and-assets.md](./sop/03-polish-and-assets.md) | `game-feel`、`game-ui-ux`、`game-ui-design` | `art-bible`、`asset-spec`、`create-game-assets`、`asset-audit`、`ux-design`、`ux-review`、`performance-optimization`、`perf-profile`、`fal-assets` |
| **Stage 4：测试打包与送审** | [sop/04-qa-and-release.md](./sop/04-qa-and-release.md) | `minitool-zip-builder`、`redapp-cli` | `qa-plan`、`smoke-check`、`regression-suite`、`bug-report`、`soak-test`、`security-audit`、`release-checklist`、`cut` |
| **Stage 5：推广激励与运营** | [sop/05-growth-and-ops.md](./sop/05-growth-and-ops.md) | — | `showcase-video`、`patch-notes`、`write-changelog`、`playtest-report`、`retrospective` |

---

## 3. 仓库公共复用架构与目录规范
因每个小工具需独立打 `dist/` 离线 ZIP（包内禁止 `../` 越界引用），仓库采用 **「`shared/` 单一真源 + 脚本同步校验」** 模式：

```text
rednote-tools/
├── AGENTS.md                # 本总纲与 SOP 路由
├── sop/                     # 5 阶段全链路标准化 SOP 文档集
├── shared/
│   ├── xhs-bridge.js        # 小红书端能力桥接真源（RednoteBridge.create）
│   ├── ui-icons.js          # 公共极简线条 SVG 图标真源（RednoteIcons.hydrate）
│   └── art/                 # 公共美术图集真源（按画风分包 + manifest.json 按需同步）
│       ├── manifest.json    # 声明各游戏引用哪些共享图集（零体积冗余）
│       └── watercolor/      # 治愈水彩系列公共包（ui-icons.png / locks.png 等）
├── scripts/
│   ├── sync-shared.mjs      # 同步并校验所有游戏 dist/assets/ 公共代码与按需共享图集（--check）
│   └── cutout-grid.mjs      # 标准化白底网格图集 BFS 抠图切图 CLI（ChatGPT/Gemini 生图后一键抠图）
└── <01..10-game-folder>/    # 独立游戏目录（design.md / dist / publish-assets / tests）
```

### 10 款产品矩阵
| 目录 | 产品名称 | 状态 |
| --- | --- | --- |
| `01-dream-ita-bag` | 《抓个梦中情包：痛包/谷子版》 | 已定稿 `design.md` |
| `02-ocd-organizer` | 《极度舒适：强迫症收纳》 | 已定稿 `design.md` |
| `03-30s-color-challenge` | 《30秒口红色感大挑战》 | **标杆项目（v1.0.1 已发布）** |
| `04-electronic-flower-shop` | 《我的电子花房：切花与插花模拟器》 | 已定稿 `design.md` |
| `05-blind-bag-live` | 《手作盲袋直播间：穿戴甲/水晶串珠》 | 已定稿 `design.md` |
| `06-cat-dessert-shop` | 《猫猫甜品屋：二合治愈小店》 | **v1.0.0 送审中** |
| `07-sleep-defense` | 《保卫我的睡眠：床头柜背包肉鸽》 | 已定稿 `design.md` |
| `08-worker-slacking-sim` | 《打工人摸鱼模拟器》 | 已定稿 `design.md` |
| `09-mbti-dating-show` | 《MBTI 恋综修罗场》 | 已定稿 `design.md` |
| `10-cyber-merit-2048` | 《赛博木鱼·好运合成签》 | 已定稿 `design.md` |

---

## 4. 全局不可逾越的硬红线
1. **Stage 1 → Stage 2 玩法确认硬门禁**：写任何业务代码前，必须向用户输出一页纸《玩法确认清单》（核心循环、单局结束/挑战目标、全部机制与副系统、全量美术资产清单、数值闭环摘要），**经用户逐项确认同意后**方可进入 Stage 2 编码。
2. **分支协作**：所有开发均在独立分支进行，通过 PR 合并至 `main`，禁止直接在 `main` 上推送改动。
3. **公共层真源**：跨游戏端能力与图标只改 `shared/`，严禁手改子项目 `dist/assets/` 副本；合并前必跑 `node scripts/sync-shared.mjs --check` 与 `node <game>/tests/*.test.js`。
4. **容器离线合规**：零外链、零外部音频（全部 Web Audio 实时合成）、禁用剪贴板/WebWorker/`eval`/行内脚本、兼容 Chrome 61 + iOS WKWebView、切后台冻结计时并停止音震。
5. **素材生产模式**：支持两种高效路径——① **AI 提示词 + 用户生成（如 ChatGPT）白底网格图集 → 本地脚本自动 BFS 抠图切图**（适合水彩/手绘插画风，开工前须一次性盘点背景/物品/角色/全套 UI 小图标/遮罩）；② **本地高精 SVG/Canvas + Headless 渲染**（适合极简杂志风及需要精准中文字体排版的图标/封面）。
6. **数值前移与文案审校**：Stage 1 必须先做 `balance-check` 算清产消总账与防套利边界；Stage 2 核心引擎完成后即跑 `code-review` + 边界单测；Stage 3 必做玩家视角全量文案扫描（清除「收星回体」「母体」「爆产」等策划黑话）。
7. **打包与送审门禁**：Windows 打包禁用 `Compress-Archive` 与 `tar -C dist .`，统一用 `tar.exe -a -c -f <out.zip> -C <distDir> index.html assets` 并通过 `audit_artifact.mjs` 做到 `0 warning`；送审前**必须生成最新真机预览二维码并获用户明确通过**。
8. **推广运营红线**：小红书推广标题 **≤ 10 字**，必须挂载小工具组件 + `#小红书小工具`，图文描述必须与当前线上版本 100% 一致，严禁挂商品/站外导流/刷赞。
