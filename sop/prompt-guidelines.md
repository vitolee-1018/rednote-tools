# 小红书小游戏 AI 提示词工程原则与标准模式

## 一、 核心设计原则（5 条底层逻辑）

1. **视觉翻译原则（玩法可视化）**
   - 不写抽象概念（如“好玩、解压、赚钱”），必须翻译成**具体的物理动作与反馈符号**：
     - 合成/收集类 → 虚线拖拽轨迹、3D 卡通白手套点击、目标虚线高亮圈。
     - 爽感/数值类 → 金币飞溅、礼盒爆开、粒子光效、进度条满格发光。
2. **单一画风锚点原则**
   - 每套游戏只锁定 **1 种主画风 + 1 种渲染质感**，避免混搭导致画面割裂（例如不能同时写“水彩手绘”和“C4D 3D 渲染”）。
3. **文字与画面一体化原则（尽可能一次性生成）**
   - 在封面、海报等需要展示标题或引导文案的场景，**直接将精确文案、字体风格与排版位置写入提示词，尽可能一次性直出成品**，减少后期二次排版成本：
     - 用引号明确指定文字内容（如 `top title text "做个豆荚娃娃吧"`）。
     - 明确字体质感（如 `bold rounded Chinese bubble font with thick brown outline and cream fill` / `comic sticker style typography`）。
     - 明确文字位置与主次层级（主标题大字居中顶部、副标题/引导条置于底部）。
   - 仅在需要程序自动抠图或作为底层画布的「白底网格图集 / 单个图标 / 纯净背景底图」中，才要求无多余文字标签与水印。
4. **动态留白原则（按场景按需预留）**
   - 不写死固定角落，而是根据当前页面的实际排版需求，在提示词中明确**需要留白的区域**（如：顶部预留标题视觉区、底部预留操作栏、画面中心留白放棋盘）。
5. **工程友好原则（面向后续切图与合图）**
   - 凡是需要进程序抠图/切图的资产，必须在提示词阶段就消灭**投影、粘连、渐变底、裁切**，从源头降低后期处理成本。

---

## 二、 5 段式黄金提示词结构（通用公式）

每次生成提示词，均按以下固定顺序组装：

```text
[1. 画风与渲染引擎] + [2. 视角与构图] + [3. 核心主体与交互动作] + [4. 材质光影与色彩] + [5. 文字排版/留白与技术约束]
```

### 各模块高频可用词库

| 模块 | 细化参考词库（按需选取组合） |
| :--- | :--- |
| **1. 画风与渲染** | • **体素 3D 风**：`3D voxel art, cute blocky characters, Blender Cycles render, isometric toy style`<br>• **手作俯拍风**：`top-down flat lay photography, handmade felt and linen texture, cozy craft style`<br>• **二次元厚涂风**：`anime chibi illustration, bold clean outlines, cel shading with rich highlights, vibrant`<br>• **治愈水彩风**：`warm watercolor illustration, soft gouache texture, hand-painted storybook style` |
| **2. 视角与构图** | • `front-facing slightly high angle`（正面微俯视，适合叙事场景）<br>• `90-degree top-down flat lay`（90° 垂直俯拍，适合桌面/收纳/手作）<br>• `centered composition, full object visible`（居中完整构图，适合图标/单品）<br>• `dynamic wide angle, subject occupies 60% of frame`（动态广角，适合强冲击封面） |
| **3. 主体与动作** | • `a cute 3D white-gloved hand dragging an item along a dotted line`（白手套沿虚线拖拽）<br>• `glowing golden coins bursting out with sparkle particles`（金币与星光粒子爆出）<br>• `overflowing shopping cart, expressive excited face`（满载溢出感+夸张情绪） |
| **4. 材质与光影** | • **材质**：`matte clay`（哑光黏土）、`glossy acrylic`（高光亚克力）、`knitted wool`（针织毛线）、`frosted glass`（磨砂玻璃）<br>• **光影**：`warm sunlight rim light`（暖阳轮廓光）、`soft ambient occlusion`（柔和环境光遮蔽）、`studio softbox lighting`（棚拍柔光）<br>• **色彩**：`high saturation pastel pink and gold`（高饱和粉金）、`warm cream and caramel palette`（奶油焦糖色系） |
| **5. 文字/留白与约束** | • **封面直出文字**：`bold stylized Chinese title "[标题文案]" at the top, cute sticker-style outline font, bottom banner "[引导文案]"`<br>• **底图/图集纯净约束**：`simple uncluttered center area`, `no text, no labels, no watermark, no signature` |

---

## 三、 4 类核心资产的标准提示词模板

### 模板 A：信息流封面 / 宣传海报图（文字+画面一次性直出）
- **适用场景**：小红书笔记封面、小工具卡片头图。
- **核心要求**：0.5 秒吸睛、主体占画面 50%~65%、强情绪或强交互感、**直接把标题与引导文案融入画面一次性生成**。
- **标准结构**：
  > `[画风锚点], [动态视角], [核心角色/物品 + 正在发生的爽感动作或交互], [高饱和配色 + 强氛围光效], bold eye-catching Chinese title "[主标题]" at the top with thick outline and pop-out sticker style, [可选: bottom banner text "[引导语]"], high detail, 8k, no watermark`
- **负面提示词**：`blurry, low contrast, dull colors, cropped main subject, messy unreadable text, watermark, signature`

### 模板 B：游戏内背景图（底图）
- **适用场景**：棋盘底层、桌面背景、商店/房间底图。
- **核心要求**：**低对比度、不抢前景道具视线、中心区域干净**。
- **标准结构**：
  > `[画风锚点], [90度俯拍或正面平视], [环境主题，如：warm wooden desk / cozy pastel room], soft diffused lighting, low contrast, subtle bokeh or gentle texture, large clean uncluttered center area for game board, no characters, no foreground clutter, no text`
- **负面提示词**：`high contrast, busy pattern, sharp details in center, characters, text, watermark, harsh shadows`

### 模板 C：白底网格图集（用于自动 BFS 抠图切图）
- **适用场景**：道具库、贴纸库、合成物品序列、UI 小图标集合。
- **核心要求**：**纯白 `#FFFFFF` 背景、严格网格对齐、物体间留足安全间距、零投影、不裁切**。
- **标准结构**：
  > `A neat [N]x[M] grid sprite sheet of [物品主题], [画风锚点], isolated on pure solid white background (#FFFFFF), uniform front view / isometric view, generous even spacing between each item, each item completely visible and uncropped, flat even studio lighting, NO drop shadows, NO cast shadows, NO text, NO numbers`
- **负面提示词**：`drop shadow, cast shadow, ground shadow, gray background, gradient background, overlapping items, touching edges, cropped, text, labels, grid lines`
  *(注：明确写 `NO grid lines`，避免 AI 把网格黑线也画出来导致抠图粘连)*

### 模板 D：单个高精度 UI 图标 / 核心道具
- **适用场景**：游戏 Logo 图标、核心收集物、徽章。
- **核心要求**：小尺寸下依然轮廓清晰、体积感强、居中完整。
- **标准结构**：
  > `Single centered game icon of [物品名称], [画风锚点], bold silhouette, rich [材质] texture, vibrant colors, isolated on pure solid white background (#FFFFFF), soft studio lighting, NO shadow on background, uncropped, no text`
- **负面提示词**：`multiple objects, background scenery, cast shadow, text, watermark, blurry edges`

---

## 四、 跨图集画风一致性控制技巧

当一款游戏需要生成多张图（背景 + 道具 + 封面）时，用以下 3 招锁死一致性：
1. **固定画风前缀**：把 `[画风锚点] + [色彩词] + [光影词]` 做成固定前缀，同一项目所有提示词原封不动复用。
2. **统一视角与描边**：如果道具是 `uniform isometric view`（统一等轴测）或 `bold dark brown outlines`（深棕粗描边），所有道具图集必须保持完全一致，否则拼进游戏后会像两款游戏。
3. **控制比例锚点**：在提示词中加入尺寸参考（如 `chibi 1:2 head-to-body ratio` 或 `consistent icon scale`），防止同一套图集里物品大小悬殊。

---

## 五、 出图后快速质检清单（过检再用）

- [ ] **文字与纯净度**：封面图中的汉字是否清晰无错字、无多余水印？图集/底图是否完全无多余标签文字？
- [ ] **可抠性**（针对图集）：背景是否为纯白？物体之间是否有明显空隙且无阴影粘连？有无画多余的网格线？
- [ ] **可用性**（针对背景）：前景道具放上去后，是否一眼分得清“哪里是背景、哪里是可交互物体”？
- [ ] **吸睛度**（针对封面）：缩放到手机信息流大小（拇指盖大小）时，主体、情绪和标题是否依然一眼看清？
