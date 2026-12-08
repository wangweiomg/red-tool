# 出海风控自测表（risk-overseas-quiz）

出海小贷 / 消金团队的风控规则盲区自测与反欺诈规则优先级计算工具。纯离线 H5，无网络请求、无外部资源，产物为可上传创服平台的离线 ZIP。

## 功能

### 模块一：风控盲区自测（30 题）

- 覆盖 6 个维度，每维 5 题：
  - 设备指纹与反作弊（是否依赖单一 IMEI / 广告 ID、重装识别、模拟器防护）
  - 收款账户与资金链路（账户复用检测、实名一致性、借贷还账户关联）
  - 额度与冷启动策略（首贷额度一刀切、渠道分层、提额路径）
  - 逾期定义与账龄管理（DPD 口径统一、首逾定义、迁徙率）
  - 身份核验与多头借贷（KYC 深度、多头数据源、黑名单管理）
  - 关系网络与行为规则（团伙识别、规则生命周期、阈值校准）
- 每题 4 个选项，每个选项带风险分值（0=稳健，1=小注意，2=盲区，3=高危盲区）与解析；选完立即看解析。
- 判分：每题按最高风险选项归一为满分 3 分（权重 = 3 / 该题最高风险），总分满分 90，每层满分 15，保证各层条形图可横向比较。
- 结果页：粗分 + 等级（低危 0–10 / 中危 11–25 / 高危 26–90）、「你最可能在「××」这一层出问题」、六层风险条形图、需关注回答逐条回顾（含解析）。

### 模块二：反欺诈规则优先级计算器

- 输入：五个信号类型（身份 / 设备 / 关系 / 行为 / 多头）竖向排列，各填大致规则数量，总数自动合计；数量为 0 的层视为未覆盖。
- 输出：覆盖度（x / 5 + 等级）、五层「实际占比 vs 建议占比」明细（缺口层高亮）、缺口提示「下一优先补 ×× 层」及理由、建议动作。
- 规则（见 `engine.js` 的 `analyze`）：
  1. 有未覆盖层 → 按 身份 → 设备 → 行为 → 多头 → 关系 的优先级补第一缺口；
  2. 五层全覆盖但总量 < 15 条 → 深度不足，优先补强规则数最薄的层（并列先补建议占比高的层）；
  3. 总量 15–59 条 → 补「实际占比与建议占比（身份 20% / 设备 25% / 行为 25% / 多头 20% / 关系 10%）差距最大」的层；
  4. 总量 ≥ 60 条 → 不再补层，转为质量动作（回测、清理、阈值版本管理）。

## 技术实现

- 纯静态 H5：`dist/index.html` + `style.css` + `data.js` + `engine.js` + `app.js`；经典外置脚本，无内联脚本、无行内事件、无 `eval` / `new Function`、无模块语法。
- 兼容基线：ES2017 / Chrome 61；CSS 只用 Chrome 61 基线（flex + margin，无 gap / clamp / 逻辑属性等），无现代 CSS 依赖；交互为 click / touch，不依赖 `:hover`。
- 存储：仅 `window.xhs.miniTool` Storage（`riskquiz.v1.state`，保存自测次数、历史最低粗分、上次薄弱层、计算器上次输入与声音开关）；API 缺失或失败时降级为页面内数据并提示，**不回退浏览器存储**。
- 声音：音效默认开（选答案按风险播不同提示音、翻页、计算、完成），背景音乐默认开（C 大调五声音阶音乐盒旋律 + C–Am–F–G 慢速和弦，32 步约 12.8 秒循环，Web Audio 合成）；开关保存在 `riskquiz.v1.state` 的 `sound` 字段；首次触摸解锁音频，切后台自动暂停
- 无任何平台能力依赖（无照片 / 麦克风 / 分享 / 网络权限），无外链资源，无 Canvas/WebGL。

## 构建与校验

```bash
# 单元测试（数据完整性 + 判分 + 计算器规则）
node tests/engine.test.js

# 语法检查
node --check dist/data.js
node --check dist/engine.js
node --check dist/app.js

# 打包
python3 scripts/package.py dist risk-overseas-quiz.zip

# 审计
node "$HOME/.claude/skills/minitool-zip-builder/scripts/audit_artifact.mjs" dist
node "$HOME/.claude/skills/minitool-zip-builder/scripts/audit_artifact.mjs" risk-overseas-quiz.zip
python3 "$HOME/.claude/skills/minitool-zip-builder/scripts/audit_artifact.py" risk-overseas-quiz.zip
```

## 发布状态

- 版本：0.1.0（正式版）
- 状态：已送审，审核中（截至 2026-12-09）；此前两版旧预览均已作废
- appId：`6b182ee1fae1a500156a3502`（`status=1 审核中`；`history` 对该新 appId 报「小工具不存在」，以 `status`/`list` 为准）
- 送审时间：2026-12-09；已送审代码包 fileId：`red_app/c3bzkCVmE9-Qjr5ZURjedUbKJCHJnd_LazpDvzVhpI7wSVE.zip`
- 已送审 ZIP SHA-256：`6f2ed691a08d6ed0a10d05000d4e548e862989414e61f9ab904ed594967e5eff`（md5 `3ded4a62107dbe036af98f6bec3fd3a8`）
- 送审预览 appId：`6b182dca53ca3e0015fb89c5`；预览二维码：`~/.local/state/redapp-cli/risk-overseas-quiz/2026-12-08-upload-preview/preview-qr-20261209-2.png`（用户已回复「预览通过，可以送审」）
- 图标 fileId：`red_skill_tool_image/Cno_Aq4uAolw697hAP8dm6CV8mbeZFjRQ7wBn025yEvJYMU.png`
- 封面 fileId：`red_skill_tool_image/j7_by4qmMqwEW0hZtZi_XAdhY-Fxkk4Mku70NK7_WlPel78.png`
- 类目：`learning_education`；权限：无
- 操作记录：`~/.local/state/redapp-cli/risk-overseas-quiz/2026-12-08-upload-preview/session.json`
- 本地 ZIP：`risk-overseas-quiz.zip`（29,439 B）
- ZIP SHA-256：`6f2ed691a08d6ed0a10d05000d4e548e862989414e61f9ab904ed594967e5eff`（md5 `3ded4a62107dbe036af98f6bec3fd3a8`）
- 建议类目：`learning_education`（知识自测 / 效率工具，送审前按平台类目表确认）
- 权限：无
- 素材：`publish/icon-512.png`（512×512）、`publish/cover-900x1200.png`（900×1200，3:4），SVG 源文件同目录；`publish/` 不进 ZIP

## 内容边界与风险说明

- 题目与解析为出海信贷风控的行业通识整理（参考常见风控架构与公开资料），**不构成合规或风控决策依据**；不同国家监管口径不同，工具内已内置免责声明。
- 内容不涉及任何真实客户数据、真实账户或真实机构；所有场景均为虚构假设题。
- 送审前建议人工逐题复核：DPD / 首逾 / 迁徙率等定义在不同地区有差异，题目解析采用行业通用口径（自然日计、约定还款日次日起算）。

## 验证提醒

Headless 浏览器直跑结果不可作为平台验收依据。上传后请依次验证：
1. 创服平台模拟器完整功能验证（两个模块全流程）
2. Android 真机扫码验证
3. iOS 真机扫码验证
