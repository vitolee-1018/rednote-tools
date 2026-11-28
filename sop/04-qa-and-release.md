# Stage 4：自动化测试、离线打包、真机预览与 `redapp` 送审

> **目标**：零瑕疵交付离线 ZIP，通过真机扫码实测验收后安全送审，并规范走完 Git PR 合并流程。  
> **必加载 Skill**：`minitool-zip-builder`、`redapp-cli`。  
> **按需加载 Skill**：
> - 测试策略与冒烟门禁：`qa-plan`、`smoke-check`、`regression-suite`、`test-evidence-review`
> - 缺陷排查与长时稳定性：`bug-report`、`soak-test`（排查离线计时漂移、内存/定时器泄漏）
> - 安全与发版门禁：`security-audit`（存档防篡改、输入边界与防刷分）、`release-checklist`、`cut`（发版前范围裁剪与收口）

---

## Step 4.1 零依赖自动化回归测试（`tests/app.test.js`）
参照 `03-30s-color-challenge/tests/app.test.js`，使用 Node `node:vm` + `node:assert/strict` 搭建轻量 DOM / WebAudio / `xhs.miniTool` Mock，覆盖：
- [ ] 核心玩法状态机、计分/计时上限与难度递增；
- [ ] 数据集完整性与合法性校验（如唯一 ID/名称/色域边界）；
- [ ] 静音开关全局同步、静音抑制音频且保持触感独立、偏好持久化；
- [ ] 切后台（`visibilitychange`）冻结倒计时、停止音频/心跳并释放常亮锁；
- [ ] 退出/重开彻底清理定时器与延时震动；
- [ ] 排行榜在低版本/缺方法/无权限（`1005`/`10003`）下的优雅降级；
- [ ] 结算页「保存」「分享（含 `<9.53` 降级）」「发笔记（占位符完全替换、标题 ≤20 字）」。

执行门禁命令（全部必须 0 退出码）：
```powershell
node scripts/sync-shared.mjs --check
node <game>/tests/app.test.js
```

## Step 4.2 离线包审计与 Windows POSIX ZIP 打包（防坑核心！）
1. **合规审计**：运行官方审计脚本，必须做到 **0 error、0 warning**：
   ```powershell
   node "C:\Users\Administrator\.gemini\antigravity\skills\minitool-zip-builder\scripts\audit_artifact.mjs" "<game>\dist"
   ```
2. **标准 POSIX ZIP 打包（Windows 严禁踩坑）**：
   - ❌ 禁止用 PowerShell `Compress-Archive`（会写入反斜杠 `assets\app.js`，被 `redapp` 拒绝）
   - ❌ 禁止用 `tar -C dist .`（会写入 `./` 路径，被 `redapp` 拒绝）
   - ✅ 必须显式指定顶层条目打包：
     ```powershell
     tar.exe -a -c -f "<out.zip>" -C "<game>\dist" index.html assets
     ```
   - 确认 ZIP 根目录直接是 `index.html` 与 `assets/`，且压缩包体积控制在目标预算内（建议 ≤ 400 KB ~ 1.5 MB）。

## Step 4.3 `redapp-cli` 上传与强制真机扫码预览门禁
1. **版本门禁**：执行 `node "<redapp-skill>/scripts/ensure-cli.mjs"` 确认 `status=current|installed|updated`。
2. **预检与查重**：执行 `redapp config --source thirdAgent --agent` 与 `redapp list --source thirdAgent --page-num 1 --page-size 20 --agent`（更新已有工具需再查 `status` 和 `history` 确定新版本号）。
3. **两阶段上传（dry-run → confirm）**：依次上传 `pkg`（ZIP）、`image`（icon）、`image`（cover），记录真实 `fileId` 与 `md5`（注意：`redapp upload` **不接受** `--source` 参数）。
4. **强制手机扫码预览**：
   - 使用本次**最终待送审的 `pkgFileId`、`md5`、`iconFileId`、`version`** 生成 `preview.json`（注意：`redapp preview` **必须带** `--source thirdAgent`，且 JSON 仅允许 `appName, iconFileId, version, pkgFileId, md5` 5 个字段），执行 `redapp preview --source thirdAgent --file preview.json --dry-run --agent` → `--confirm <hash> --qr-out <new-qr.png> --agent`；
   - 将二维码发给用户，请用户在 **Android / iOS 真机小红书 App** 中重点实测：首屏胶囊避让、音效/震感、**保存战绩海报到相册是否完整无裁切**、分享卡片、发笔记唤起；
   - **铁律**：未收到用户明确回复「预览通过，可以送审」前，**绝不执行 `submit --confirm`**；若真机发现任何问题，修复后必须重新打包、重新上传、重新生成预览二维码再验！

## Step 4.4 正式送审与 Git PR 收尾
1. 获得用户确认后，执行 `redapp submit --source thirdAgent --file submit.json --dry-run --agent` → `--confirm <planHash>`。
2. 立即查询 `redapp status` 与 `redapp history`，仅在 `status === "submitted"` / `auditStatus === 1` 时向用户报告 **「已接收送审（审核中）」**（不说“已发布”）。
3. 将最终代码、`publish-assets/` 与更新后的文档 commit & push 到开发分支，通过 `gh pr create` / `gh pr edit` 提交并完善 PR 摘要，交由用户审阅合并至 `main`。

---

## Stage 4 出口门禁（Checklist）
- [ ] `sync-shared.mjs --check` 与 `tests/app.test.js` 全绿
- [ ] `audit_artifact.mjs` 0 error / 0 warning
- [ ] 真机扫码预览获用户明确通过
- [ ] `redapp submit` 回执为 `submitted`，`status` 为 `审核中`
- [ ] 开发分支已提 PR 到 `main` 且描述完整
