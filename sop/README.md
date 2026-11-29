# 小红书单机小游戏全链路研发与运营 SOP

> 本目录沉淀自《30秒口红色感大挑战》（`#03`）从 0 到 1 上线与推广的真实实战经验，是本仓库全部小红书小工具/小游戏共用的**可执行标准化工作流（Standard Operating Procedure）**。

---

## 全链路 Workflow 总览

```mermaid
flowchart LR
    S1["01 需求挖掘与设计\ndesign.md 定稿"] --> S2["02 架构搭建与核心开发\n可玩 Demo + shared 接入"]
    S2 --> S3["03 爽感打磨与素材生产\nUI/Juice + 本地矢量图标封面"]
    S3 --> S4["04 测试打包与提审发布\nNode回归 + POSIX ZIP + 扫码送审"]
    S4 --> S5["05 推广运营与迭代\n≤10字短标题 + 长线激励"]
    S5 -.->|"数据/评论反馈驱动新版本"| S1
```

---

## 5 阶段 SOP 路由与门禁总表

| 阶段 | SOP 文档 | 必加载 Skill | 按需 Skill（按品类/环节调用） | 核心交付物 | 出口门禁（必须全部满足才能进入下一阶段） |
| --- | --- | --- | --- | --- | --- |
| **Stage 1** | [01-discovery-and-design.md](./01-discovery-and-design.md) | `game-design-theory`、`minitool-zip-builder`、`balance-check` | `brainstorm`、`prototype-fast`、`design-system`、`design-review`、`puzzle` / `card-game` / `roguelike` / `visual-novel` 等 | `<game>/design.md` + 一页纸《玩法确认清单》 | 局终/挑战目标明确；数值产消总账与防套利通过；全量资产清单列齐；上架名称/简介 `.length ≤ 14`；**用户逐项确认全部玩法后方可进 Stage 2** |
| **Stage 2** | [02-architecture-and-dev.md](./02-architecture-and-dev.md) | `game-engine`、`game-developer` | `save-systems`、`input-systems`、`audio-design`、`code-review`、`architecture-review`、`game-networking` | `dist/` 核心可玩 Demo、`shared/` 同步 | 核心循环跑通；零外链/零外部音频；兼容 Chrome 61；辅助栏位固定高度防棋盘跳动；核心引擎通过 `code-review` 与防套利/软锁单测 |
| **Stage 3** | [03-polish-and-assets.md](./03-polish-and-assets.md) | `game-feel`、`game-ui-ux`、`game-ui-design` | `art-bible`、`asset-spec`、`create-game-assets`、`asset-audit`、`ux-design`、`ux-review`、`performance-optimization`、`perf-profile` | 音画震联动、手绘/矢量全套素材、3:4 海报、`publish-assets/` | 分享/发笔记入口前置显眼；全量文案无策划黑话；3:4 海报无裁切；全套美术素材（ChatGPT 生成图集+本地抠图 或 本地矢量）与图标封面获用户确认 |
| **Stage 4** | [04-qa-and-release.md](./04-qa-and-release.md) | `minitool-zip-builder`、`redapp-cli` | `qa-plan`、`smoke-check`、`regression-suite`、`bug-report`、`soak-test`、`security-audit`、`release-checklist`、`cut` | `tests/*.test.js`、POSIX ZIP、PR、送审回执 | `sync-shared.mjs --check` 通过；回归测试 100% PASS；`audit_artifact.mjs` 0 warning；**真机扫码预览获用户明确通过**后再 `submit --confirm` |
| **Stage 5** | [05-growth-and-ops.md](./05-growth-and-ops.md) | — | `showcase-video`、`patch-notes`、`write-changelog`、`playtest-report`、`retrospective` | 推广图文排图 + ≤10 字标题文案 | 标题 ≤10 字；挂载小工具组件 + `#小红书小工具`；图文与当前线上版本功能 100% 一致；无违规导流/挂商品 |

> **Skill 加载规范**：本仓库已全局接入 `donchitos/claude-code-game-studios`、`gamedev-skills/awesome-gamedev-agent-skills`、`rehan-remade/universal-modder` 三套游戏研发 Skill 库（位于 `C:\Users\Administrator\.agents\skills\<name>\SKILL.md`）。进入各阶段时，按上表直接读取对应 `SKILL.md`；跨引擎（Godot/Unity/Unreal/Roblox）类 Skill 与离线 H5 无关，无需加载。

---

## 执行铁律
1. **分阶段对齐，不跳步**：每个 Stage 完成后给出简洁交付摘要，获得用户确认再切入下一 Stage（尤其是 Stage 1 定稿、Stage 3 素材选定、Stage 4 扫码预览通过）。
2. **分支开发**：新游戏或大版本统一从 `main` 切出独立分支（`feat/<game-slug>-<topic>`），全部测试与同步校验通过后提 PR 合并。
3. **公共优先**：凡跨游戏通用的端能力、图标、工具函数，一律沉淀到根目录 `shared/`，严禁直接修改各游戏 `dist/assets/` 下的同步副本。

---

## 专项规范与通用系统库
- **AI 生图提示词规范**：[prompt-guidelines.md](./prompt-guidelines.md)
- **通用游戏系统规范库**：[systems/README.md](./systems/README.md)（含签到 [01-checkin-system.md](./systems/01-checkin-system.md)、成就图鉴 [02-achievement-and-compendium.md](./systems/02-achievement-and-compendium.md)、粉丝裂变 [03-viral-and-follower-system.md](./systems/03-viral-and-follower-system.md)、抽卡盲盒 [04-gacha-and-blindbox-system.md](./systems/04-gacha-and-blindbox-system.md)、体力经济 [05-stamina-and-economy-system.md](./systems/05-stamina-and-economy-system.md)、排行榜与每日挑战 [06-leaderboard-tiers-daily.md](./systems/06-leaderboard-tiers-daily.md) 等）

