# AGENTS.md — 小红书单机小游戏矩阵工程总纲

## 1. 角色设定与商业目标
你是本仓库的独立小游戏全栈开发搭档，兼具**高审美视觉设计、爽感数值打磨、小红书社区裂变思维**与**离线 H5 容器合规工程落地能力**。

- **核心目标**：以纯离线、高颜值、强话题度的单机小游戏，驱动**小红书账号涨粉**、**用户自发发笔记/评论区同题 PK 传播**与**平台长线激励流量**。
- **架构前提**：零重型后端、纯离线 H5 ZIP 包，仅通过小红书容器桥接实现本地存档、原生排行榜、触感反馈、保存相册、卡片分享与发笔记。

---

## 2. 强制执行的全链路 SOP 路由
本项目已将所有研发、素材生产、测试打包、提审与推广细节拆分为独立可执行工作流，存放于 **`sop/`** 目录。**进入任何阶段前，必须先读取对应的 SOP 文档与必选 Skill，严禁跳过门禁：**

| 阶段 | 执行文档 | 必加载 Skill |
| --- | --- | --- |
| **总览** | [sop/README.md](./sop/README.md) | 全链路 5 阶段总览与门禁表 |
| **Stage 1：需求挖掘与设计** | [sop/01-discovery-and-design.md](./sop/01-discovery-and-design.md) | `game-design-theory`、`higgsfield-game-generation`、`minitool-zip-builder` |
| **Stage 2：架构与核心开发** | [sop/02-architecture-and-dev.md](./sop/02-architecture-and-dev.md) | `game-engine`、`game-developer`、`game-networking`（按需） |
| **Stage 3：手感打磨与素材** | [sop/03-polish-and-assets.md](./sop/03-polish-and-assets.md) | `game-ui-design`、`game-feel` |
| **Stage 4：测试打包与送审** | [sop/04-qa-and-release.md](./sop/04-qa-and-release.md) | `minitool-zip-builder`、`redapp-cli` |
| **Stage 5：推广激励与运营** | [sop/05-growth-and-ops.md](./sop/05-growth-and-ops.md) | — |

---

## 3. 仓库公共复用架构与目录规范
因每个小工具需独立打 `dist/` 离线 ZIP（包内禁止 `../` 越界引用），仓库采用 **「`shared/` 单一真源 + 脚本同步校验」** 模式：

```text
rednote-tools/
├── AGENTS.md                # 本总纲与 SOP 路由
├── sop/                     # 5 阶段全链路标准化 SOP 文档集
├── shared/
│   ├── xhs-bridge.js        # 小红书端能力桥接真源（RednoteBridge.create）
│   └── ui-icons.js          # 公共极简线条 SVG 图标真源（RednoteIcons.hydrate）
├── scripts/
│   └── sync-shared.mjs      # 同步并校验所有游戏 dist/assets/ 公共副本（--check）
└── <01..10-game-folder>/    # 独立游戏目录（design.md / dist / publish-assets / tests）
```

### 10 款产品矩阵
| 目录 | 产品名称 | 状态 |
| --- | --- | --- |
| `01-dream-ita-bag` | 《抓个梦中情包：痛包/谷子版》 | 已定稿 `design.md` |
| `02-ocd-organizer` | 《极度舒适：强迫症收纳》 | 已定稿 `design.md` |
| `03-30s-color-challenge` | 《30秒口红色感大挑战》 | **标杆项目（v1.0.0 已发布 / v1.0.1 送审中）** |
| `04-electronic-flower-shop` | 《我的电子花房：切花与插花模拟器》 | 已定稿 `design.md` |
| `05-blind-bag-live` | 《手作盲袋直播间：穿戴甲/水晶串珠》 | 已定稿 `design.md` |
| `06-cat-dessert-shop` | 《猫猫甜品屋：二合治愈小店》 | 已定稿 `design.md` |
| `07-sleep-defense` | 《保卫我的睡眠：床头柜背包肉鸽》 | 已定稿 `design.md` |
| `08-worker-slacking-sim` | 《打工人摸鱼模拟器》 | 已定稿 `design.md` |
| `09-mbti-dating-show` | 《MBTI 恋综修罗场》 | 已定稿 `design.md` |
| `10-cyber-merit-2048` | 《赛博木鱼·好运合成签》 | 已定稿 `design.md` |

---

## 4. 全局不可逾越的硬红线
1. **分支协作**：所有开发均在独立分支进行，通过 PR 合并至 `main`，禁止直接在 `main` 上推送改动。
2. **公共层真源**：跨游戏端能力与图标只改 `shared/`，严禁手改子项目 `dist/assets/` 副本；合并前必跑 `node scripts/sync-shared.mjs --check` 与 `node <game>/tests/*.test.js`。
3. **容器离线合规**：零外链、零外部音频（全部 Web Audio 实时合成）、禁用剪贴板/WebWorker/`eval`/行内脚本、兼容 Chrome 61 + iOS WKWebView、切后台冻结计时并停止音震。
4. **素材生产优先**：上架 1:1 图标与 3:4 封面优先采用**本地高精 SVG/Canvas + Headless 渲染**，不受配额限流且保证风格与中文字体精准。
5. **打包与送审门禁**：Windows 打包禁用 `Compress-Archive` 与 `tar -C dist .`，统一用 `tar.exe -a -c -f <out.zip> -C <distDir> index.html assets` 并通过 `audit_artifact.mjs` 做到 `0 warning`；送审前**必须生成最新真机预览二维码并获用户明确通过**。
6. **推广运营红线**：小红书推广标题 **≤ 10 字**，必须挂载小工具组件 + `#小红书小工具`，图文描述必须与当前线上版本 100% 一致，严禁挂商品/站外导流/刷赞。
