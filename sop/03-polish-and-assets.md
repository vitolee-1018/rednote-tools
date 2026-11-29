# Stage 3：UI 美学、手感（Juice）打磨与本地矢量素材生产

> **目标**：消除“廉价小游戏感”，把操作手感、3:4 出片海报与上架图标/封面打磨到小红书爆款水准。  
> **必加载 Skill**：`game-feel`、`game-ui-ux`、`game-ui-design`。  
> **按需加载 Skill**：
> - 美术圣经与资产规范：`art-bible`（色板/线条/风格统一）、`asset-spec`、`create-game-assets`、`asset-audit`（命名/体积/引用检查）
> - UX 交互评审：`ux-design`、`ux-review`（安全区、拇指热区、可读性与无障碍）
> - 帧率与低端机优化：`performance-optimization`、`perf-profile`（Canvas 2D 离屏烘焙、对象池、防 GC 抖动）
> - 外部 AI 资产辅助：`fal-assets`（仅当明确需要外部 AI 生成素材且已配置 fal 时按需使用；上架图标/封面仍优先本地高精 SVG/Canvas 渲染）

---

## Step 3.1 手感与音画震联动（落地 `game-feel`）
为每个关键事件划分反馈等级（Small / Medium / Large），严禁平淡无反馈或过度炫光：
1. **视觉微交互**：
   - **弹性回弹（Squash & Stretch + Overshoot）**：点击命中/合成/放置触发 `cubic-bezier(0.34, 1.56, 0.64, 1)` 弹性缩放，结束必归位 `scale(1)`；
   - **轻量粒子（Juice Sparks）**：里程碑连击（如 Fever）或完美操作在非遮挡区爆出 6~12 颗极轻 CSS/Canvas 微粒（`pointer-events: none`）；
   - **错误轻抖**：仅抖动视觉卡片外框，绝不偏移点击热区；闪烁频率严格遵守防光敏安全标准。
2. **Web Audio 合成 + 阶梯触感解耦**：
   - 连击使用**递增五声音阶**，里程碑触发**大九和弦琶音**，终局最后 10s/5s 启动动态 BPM 心跳滴答；
   - `vibrateShort`（`9.50+`）做 **60ms 节流**，按轻/中/重映射到普通/秒答/失误；
   - **静音开关全局同步且与震动解耦**：静音时 `GainNode` 归零、停心跳，但不剥夺震动反馈，且持久化偏好。
3. **激励细节**：
   - 局内首次解锁新图鉴项弹出 `NEW · 已收录` 徽章；
   - 结算页展示「距下一档仅差 X 分」临门一脚提示，拉升重开率。

## Step 3.2 3:4 战绩海报坐标预算防裁切
Canvas 2D 生成 `900×1200`（严格 3:4）战绩海报供「保存相册」与「发笔记」复用时，必须遵守：
1. **极端最满内容核算**：按**最满信息量**（长称号 + 升段提示 + 全部指标条 + 多行金句 + 复盘列表 + 底部挑战码）手工核算 `y` 轴总高度，确保绝不超出卡片 `clip()` 区域。
2. **底部锚定留白**：底部核心模块（如挑战码框）优先锚定在 `cardBottom - boxH - 28`，保底留足 `≥ 28px` 呼吸空间。
3. **高质感细节**：柔暖渐变底纸 + 极轻纸纹颗粒 + 圆角卡片阴影 + 清晰中文字体栈。

## Step 3.3 美术资产与上架图标/封面生产（双路径协同）

### 路径 A：AI 风格锁死提示词 → 用户生成（ChatGPT 等）→ 本地脚本自动抠图切图（手绘/水彩/卡通风首选）
1. **先查公共素材库，再盘点增量清单**（避免重复画通用 UI 图标，同时保证全量资产画风统一）：
   - **优先复用 `shared/art/`**：先查阅 `shared/art/manifest.json`，通用手绘 UI 小图标（如 `watercolor/ui-icons.png`）、通用遮罩（`watercolor/locks.png`）等直接声明引用，运行 `node scripts/sync-shared.mjs` 按需同步到 `<game>/dist/assets/img/`；
   - **增量盘点本游戏专属资产**：场景背景（旧/新双态）、核心物品图集（`N×M` 纯白底网格）、专属角色/宠物图集与本游戏特有图标。
2. **输出统一风格锁死 Prompt**：由 Agent 编写带明确画风、色调、纯白底、无文字、固定行列网格的 Prompt，交由用户在 ChatGPT 等生图工具生成原图并传回。
3. **标准 CLI 一键抠图切图**：使用仓库标准化的 `scripts/cutout-grid.mjs` 执行 **BFS 漫水填充去白底 + 可选边缘跨格杂点过滤（`--edge-speck`）**，输出紧凑透明 PNG 图集：
   ```powershell
   node scripts/cutout-grid.mjs --src "<raw.jpg>" --out "<out.png>" --cols 4 --rows 4 --cell 96 --edge-speck
   ```
   若新产出的 UI 图标/贴纸具备跨项目复用价值，直接沉淀进 `shared/art/<style>/` 并在 `manifest.json` 登记。

### 路径 B：本地高精 SVG/Canvas + Edge Headless 渲染（极简杂志风 / 精准中文排版首选）
> 适用于 `publish-assets/icon.png`（`1024×1024`）与 `publish-assets/cover-3x4.png`（`900×1200`）或极简扁平游戏画面（零配额限制、中文排版精准无乱码）。
1. 在临时脚本中编写 **2~3 套不同风格** 的 SVG 画板，严格遵循规格：
   - 图标：`1024×1024`（`width === height`，≤ 5 MiB）；
   - 封面：`900×1200`（严格满足 `width * 4 === height * 3`，≤ 10 MiB）。
2. 调用本机 Edge Headless 无损渲染：
   ```bash
   msedge.exe --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1024,1024 --screenshot=icon.png file:///.../icon.html
   msedge.exe --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=900,1200 --screenshot=cover.png file:///.../cover.html
   ```
3. **自检再交付**：逐张检查文字重叠、对比度与边缘裁切，交由用户选定后落盘至 `<game>/publish-assets/`。

## Step 3.4 玩家视角全量文案去“策划黑话”扫描
- 全面排查引导、按钮、弹窗、成就与提示文案，严禁出现「收星回体」「母体」「爆产」「白嫖」「软锁」等内部术语，统一替换为直觉大白话（如「送甜品攒星星」「点烤箱出食材」）。

---

## Stage 3 出口门禁（Checklist）
- [ ] 本地手机竖屏视口（`390×844`）视觉验收通过，零溢出、零棋盘跳动、零控制台报错
- [ ] 全量游戏资产画风统一（无遗留系统 emoji 或旧风格占位块），玩家文案无策划黑话
- [ ] 分享 / 发笔记等传播入口显眼直达（不藏在二级弹窗深处）
- [ ] 用户已确认最终 1:1 图标与 3:4 封面，并已落盘至 `publish-assets/`
