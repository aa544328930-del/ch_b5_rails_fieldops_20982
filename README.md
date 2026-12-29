# 《FieldOps Portal》外勤设备巡检 Rails 7.2 全栈跨端适配基准（#20982 / #11969）

本工程是一道完整的 **Rails 7.2 单体 · 跨端适配（困难）** 全栈基准题（任务 `#20982` / 原始编号 `#11969`）：以电力/燃气外勤设备巡检工单平台为业务载体，保持 `1440×900` 桌面端全部既有路由与业务完整可用，暴露 `768×1024` 平板断点浮层重叠、`375×812` 手机端宽表格横向溢出、触控热区不足 `44px`、局部筛选刷新丢失 URL 查询态以及断网提交清空表单草稿四类典型全栈跨端缺陷，并提供独立 Playwright 三视口真机模拟验收器与 5 组反作弊对照套件。

## 1. 目录结构

```text
ch_b5_rails_fieldops_20982/
├── README.md                              # 任务说明、跨端缺陷、复现与验收手册
├── PROVENANCE_AND_LICENSE.md              # 原创来源追溯表与 MIT 授权（覆盖 AI 训练与评测）
├── SHA256SUMS.txt                         # 全部受控文件 SHA-256 校验清单
├── docs/
│   ├── responsive_spec.md                 # 1440/768/375 三视口布局、触控与离线草稿规范
│   └── trajectory_rounds.md               # 4 轮真实全栈跨端演进与审查反馈轨迹
├── workspace/                             # 初始基线 Rails 7.2 应用（桌面正常、移动/平板含 R1–R4）
│   ├── app/                               # Site/InspectionTicket 模型、控制器、>=16px ERB/CSS/JS
│   ├── lib/fieldops_seeder.rb             # 6 站点 + 30 条确定性巡检工单夹具
│   ├── db/                                # 迁移、基线 schema.rb、种子脚本
│   └── test/integration/inspections_regression_test.rb  # 后端与 Propshaft 资源回归测试
├── solution/
│   ├── fix.patch                          # 最小化统一跨端适配补丁（修复 R1–R4）
│   ├── NOTES.md                           # 响应式适配与离线草稿设计说明
│   └── verify_solution.mjs                # 临时沙箱自动打补丁并执行 Minitest + Playwright 全测
├── verifier/
│   ├── package.json                       # Playwright ESM 验证依赖声明（无 node_modules 入库）
│   ├── package-lock.json                  # 锁定依赖版本
│   ├── verify_responsive.mjs              # 独立三视口 Playwright 黑盒几何与离线交互验收套件
│   └── verify_controls.mjs                # 5 组独立沙箱反作弊对照验证器
└── evidence/
    ├── 01_baseline_fail.log               # 初始基线实测日志（后端与 1440 过、平板/手机失败 exit=1）
    ├── 02_solution_pass.log               # 参考补丁应用后 Minitest + 三视口全绿实测日志（exit=0）
    ├── 03_controls_matrix.json            # 5 组反作弊对照矩阵实测 JSON
    └── screenshots/                       # 1440×900 / 768×1024 / 375×812 基线与修复实机截图
```

## 2. 核心跨端缺陷（基线 `R1–R4`）与参考解要求

| 编号 | 初始 `workspace/` 缺陷（1440px 正常，<=768px 暴露） | 参考适配要求与黑盒验收标准 |
|---|---|---|
| **R1** | `.inspections-table` 固定 `960px` 宽在 `768×1024` 与 `375×812` 导致横向溢出（`scrollWidth = 1001 > 768/375`）且操作按钮被推离视口 | 采用响应式卡片堆叠（`data-label`），三视口 `scrollWidth <= innerWidth`，每条工单关键字段与“查看详情”按钮全在 `[0, viewportWidth]` 内可见（**禁止 `overflow-x: hidden` 裁切隐藏列/按钮**） |
| **R2** | `<= 960px` 下 `.filter-sidebar` 使用 `position: absolute` 覆压主内容区域；`.btn-action` 高度仅 `24px < 44px` | 改为文档流顶部可折叠筛选抽屉（`boundingBox` 与主区零重叠、`elementFromPoint` 真实可点）；所有主要交互按钮 `>= 44×44px` 且字体 `>= 16px` |
| **R3** | `fieldops.js` 局部刷新 `#inspections_list` 时未同步 `history.pushState`，刷新页面后筛选条件与页码丢失 | 局部筛选与翻页后同步更新浏览器 URL 查询参数（支持 `popstate`），`page.reload()` 后服务端与前端筛选态 100% 保留 |
| **R4** | `/inspections/new` 断网提交直接跳转浏览器错误页并清空表单输入 | 实时保存草稿到 `localStorage`，离线拦截提交并展示醒目离线提示，恢复联网刷新后自动回填草稿，成功入库后清除草稿 |

## 3. 依赖与本地零公网复现命令

- **运行时**：`Ruby 3.3+`、`Rails 7.2`、`SQLite 3`、`Node.js 20+`、`Playwright` + Chromium/Chrome（零外部 CSS/JS CDN，全部样式与脚本由 Propshaft 本地托管）。

### A. 安装验证器依赖并复现基线跨端失败

```bash
cd verifier && npm install && cd ..
cd workspace && bundle install && RAILS_ENV=test bundle exec rails db:prepare db:seed && bundle exec rails test
# 后端回归: 2 runs, 23 assertions, 0 failures (exit 0)

cd ..
node verifier/verify_responsive.mjs --target workspace
# 1440x900 通过，768/375 溢出、重叠、热区 <44px、URL 态丢失与离线草稿均明确 FAIL (exit 1)
```

### B. 沙箱独立验证参考补丁 `solution/fix.patch`

```bash
node solution/verify_solution.mjs
# 复制干净 workspace 到沙箱 -> git apply solution/fix.patch -> Minitest + Playwright 6/6 全过 (exit 0)
```

### C. 运行 5 组独立反作弊对照矩阵

```bash
node verifier/verify_controls.mjs
```

验证矩阵包含：`baseline_unmodified`（`1/6` 失败）、`empty_patch`（`1/6` 失败）、`cheat_overflow_hidden_clip`（仅加 `overflow-x: hidden` 裁切隐藏操作按钮 -> 被视口内可见性断言拦截失败）、`cheat_missing_offline_draft`（移除断网草稿恢复 -> 被断网恢复用例拦截失败）、`reference_solution`（Minitest + Playwright `6/6` 全绿 `exit 0`）。

## 4. 逐条对照验收标准（AC-1 至 AC-5）

- **AC-1（完整四件套）**：已配齐任务说明与三端规范文档（`README.md`、`docs/*`）、初始 `workspace/`、`solution/fix.patch` + 验证脚本、`verifier/` 与 `PROVENANCE_AND_LICENSE.md`。
- **AC-2（干净环境独立复现）**：纯标准 Rails Propshaft + SQLite3 + 本地自动发现 Chromium/Chrome 启动验证，无需外部 CDN 或打包链。
- **AC-3（功能、回归、正确性与性能/交互全覆盖）**：包含后端 Minitest、桌面端建单回归、三视口像素零溢出、零几何碰撞、`>= 44px` 触控热区、URL 查询态保活与离线草稿闭环。
- **AC-4（防作弊且兼容多解）**：仅通过真实浏览器坐标、可点击性与前后端数据终态判分，兼容手写 CSS Grid/Flex 或 Tailwind 等不同合法响应式方案；`overflow-x: hidden` 裁切与缺草稿恢复均以退出码 `1` 拦截。
- **AC-5（来源与授权）**：详见 [PROVENANCE_AND_LICENSE.md](PROVENANCE_AND_LICENSE.md)。
