# Stage 3：UI 美学、手感（Juice）打磨与本地矢量素材生产

> **目标**：消除“廉价小游戏感”，把操作手感、3:4 出片海报与上架图标/封面打磨到小红书爆款水准。  
> **必加载 Skill**：`game-ui-design`、`game-feel`。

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

## Step 3.3 上架图标（1:1）与封面（3:4）生产 — 本地高精 SVG/Canvas 优先
> **实战优选方案**：生成 `publish-assets/icon.png`（`1024×1024`）与 `publish-assets/cover-3x4.png`（`900×1200`）时，**优先使用本地高精 SVG/Canvas + Edge/Chrome Headless 渲染方案**（零外部生图配额限制、中文排版精准无乱码、配色/画风与游戏内 100% 统一、秒级出多套对比微调）。

### 标准生产步骤
1. 在临时脚本中编写 **2~3 套不同风格** 的 SVG 画板（如：甜酷波普贴纸卡通、高定黑金杂志色卡、奶油治愈手绘风），严格遵循规格：
   - 图标：`1024×1024`（`width === height`，≤ 5 MiB）；
   - 封面：`900×1200`（严格满足 `width * 4 === height * 3`，≤ 10 MiB）。
2. 调用本机 Edge Headless 无损渲染：
   ```bash
   msedge.exe --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1024,1024 --screenshot=icon.png file:///.../icon.html
   msedge.exe --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=900,1200 --screenshot=cover.png file:///.../cover.html
   ```
3. **自检再交付**：用图像查看工具逐张检查渲染结果（排查文字重叠、深色背景对比度不足、边缘裁切），修完后生成对比预览文档交由用户选定，并将最终选定方案落盘至 `<game>/publish-assets/`。

---

## Stage 3 出口门禁（Checklist）
- [ ] 本地手机竖屏视口（`390×844`）视觉验收通过，零溢出、零控制台报错
- [ ] 结算页 4 按钮配齐公共矢量 SVG 图标，对齐美观
- [ ] 用户已从候选方案中确认最终 1:1 图标与 3:4 封面，并已落盘至 `publish-assets/`
