# Stage 2：架构搭建、核心闭环与公共层复用

> **目标**：快速跑通纯离线、零报错、兼容老机型的核心可玩 Demo，并完成仓库公共层接入。  
> **必加载 Skill**：`game-engine`、`game-developer`。  
> **按需加载 Skill**：
> - 离线存档与版本迁移：`save-systems`（序列化、原子落盘与结构升级，契合 `xhs.miniTool.Storage`）
> - 触控交互与音效设计：`input-systems`（防误触/输入缓冲/拖拽响应）、`audio-design`（音量分贝、SFX 变体防听觉疲劳，指导 Web Audio 合成）
> - 架构与代码评审：`architecture-review`、`code-review`、`router`（跨领域任务定位）
> - 同题同步/挑战码：`game-networking`（仅涉及确定性种子/同题 PK 时按需参考）

---

## Step 2.1 创建分支与标准目录
1. 从 `main` 拉取新开发分支：`git checkout -b feat/<game-slug>-v1`（严禁直接在 `main` 上开发）。
2. 初始化标准项目目录：
   ```text
   <game-folder>/
   ├── design.md
   ├── dist/
   │   ├── index.html
   │   └── assets/
   │       ├── style.css
   │       ├── *-data.js        # 静态数据/题库/配置（内容量饱满，避免玩几局就重复）
   │       ├── *-math.js        # 确定性 PRNG（Mulberry32）、核心数值、挑战码编解码
   │       ├── xhs-bridge.js    # ← 从 shared/ 自动同步
   │       ├── ui-icons.js      # ← 从 shared/ 自动同步
   │       ├── audio-haptics.js # Web Audio 实时合成音效 + vibrateShort 节流
   │       ├── canvas-render.js # HiDPI Canvas 2D 游戏画面 + 3:4 战绩海报渲染
   │       └── app.js           # 状态机、DOM 事件、串行持久化
   ├── publish-assets/
   └── tests/
       └── app.test.js
   ```

## Step 2.2 接入仓库公共复用层（严禁重复造轮子）
1. 运行 `node scripts/sync-shared.mjs` 将根目录 `shared/xhs-bridge.js` 与 `shared/ui-icons.js` 同步到 `<game>/dist/assets/`。
2. 在 `app.js` 入口处实例化当前游戏专属的桥接对象（隔离 `storageKey` 与默认笔记标题）：
   ```js
   var Bridge = global.RednoteBridge.create({
     storageKey: '<unique_game_key>_v1',
     defaultNoteTitle: '<游戏名称>'
   });
   ```
3. 启动 `boot()` 时执行：
   - `Bridge.applyCapsuleSafeTop()`（避让宿主胶囊）；
   - `global.RednoteIcons.hydrate(document)`（注入公共矢量图标）；
   - `Bridge.loadProfile()`（串行 Promise 链持久化，避免快速操作竞态覆盖）；
   - `Bridge.canUseLeaderboard()`（按需展示或优雅隐藏榜单入口）。
4. **修改公共能力铁律**：若需新增小红书 API 或公共图标，**只改 `shared/` 下源码**，改完运行 `node scripts/sync-shared.mjs` 同步全仓，绝不直接编辑 `dist/assets/` 副本。

## Step 2.3 小红书离线容器硬编码规范
- **零外链 & 零外部音频**：严禁 `fetch`、`XMLHttpRequest`、外部 CDN、外部字体、`.mp3/.wav/.ogg`。全部音效由 **Web Audio API** 实时合成，首次用户手势时惰性 `AudioContext.resume()`。
- **外置脚本**：`index.html` 中只内联首屏关键 CSS，业务 JS 全部通过 `<script defer src="./assets/...">` 外置引入，禁止 `onclick="..."` 行内事件、`eval`、`new Function`。
- **Chrome 61 + iOS WKWebView 基线**：
  - 使用稳妥 ES5/ES2017 语法与 IIFE 命名空间；
  - `flex gap` 必须做 `supports-flex-gap` 运行时检测，默认用 `margin` 兜底；
  - 监听 `visualViewport.resize` 动态更新 `--app-height`。
- **生命周期守卫**：
  - 监听 `document.visibilitychange`：切后台立即**冻结倒计时、挂起 `AudioContext`、停止心跳节拍、取消延时震动、关闭 `setKeepScreenOn(false)`**；
  - 退出/重开时统一调用 `clearTimers()` 清理全部 `rAF` / `setTimeout` / `setInterval`。
- **防跳动与胶囊安全区铁律**：
  - 棋盘/主舞台上下的所有辅助栏位（HUD、连单条、订单栏、底部选中条）必须**锁定固定高度（`height` + `flex-wrap: nowrap`）**，防止状态切换或文字换行导致棋盘上下抖动；
  - 若顶层容器已通过 `--header-safe-top` 垂直避开宿主右上角 `···` 胶囊，顶栏右侧按钮（如静音键、分享键）**不再叠加右侧胶囊 padding**，直接贴右对齐。
- **无剪贴板合规**：禁止调用 `navigator.clipboard` / `execCommand('copy')`，挑战码/口令区域添加 `.selectable-text` 引导长按选中复制。

## Step 2.4 结算页标配四动作与 `postNote` 约定
每款游戏的结算页默认具备 4 个核心操作：
1. **保存**：Canvas 2D 生成 3:4 战绩海报 → `Bridge.saveImageToAlbum(dataUrl)`（内部优先 `writeTempFile` + `saveImageToPhotosAlbum`）。
2. **分享**：`Bridge.shareMiniToolCard()`（`9.53+` 调用 `share({ type: 'card' })`，低版本提示点右上角 `···`）。
3. **发笔记**：内置 **8~10 套随机风格文案模板**（标题严格控制简短、自动替换战绩占位符），**正文末尾必须空一行（`\n\n`）另起一行写话题**以便小红书编辑器准确识别，且**用户自发分享只带 `#<游戏名>` 这 1 个专属话题**（不带 `#小红书小工具` 等创作者推广激励标签），配合 3:4 战绩海报调用 `Bridge.postResultNote({ title, content, imageDataUrl })`（容器会自动挂载当前小工具，无需传 `appId`）。
4. **再来一局**：醒目主 CTA，0.2 秒一键无缝重开。

---

## Stage 2 出口门禁（Checklist）
- [ ] 核心玩法完整跑通（开局 → 交互 → 计分/胜负 → 结算 → 重开）
- [ ] 核心引擎已完成 `code-review` + 边界单测（覆盖经济防套利、成就/解锁防软锁、状态守卫）
- [ ] `node scripts/sync-shared.mjs --check` 通过
- [ ] 无外部网络请求、无违禁 Web API、无控制台报错
