# 来源与开源许可声明（Provenance and MIT License）

## 1. 源码与资产来源追溯（Provenance）

本交付包 `ch_b5_rails_fieldops_20982/`（《FieldOps Portal》外勤设备巡检 Rails 7.2 全栈跨端适配基准题，对应任务 `#20982` / `#11969`）为交付方 100% 独立原创设计并本地实测构建的合成工程基准题，具体溯源如下：

| 目录 / 文件 | 来源性质 | 数据隐私与凭证合规说明 |
|---|---|---|
| `workspace/app/**`, `workspace/config/**`, `workspace/db/**`, `workspace/lib/fieldops_seeder.rb` | 原创 Rails 7.2 单体工程源码、原生 CSS3/JS 视图与确定性种子生成器 | 基于标准 `rails new` 骨架原创编写；仅含虚构站点编号（`SITE-N01` 等）、虚构设备巡检工单（`FO-2026-0001`–`FO-2026-0030`）与虚构人员代称，零真实生产巡检数据、外部商业模板或个人隐私。 |
| `workspace/test/integration/inspections_regression_test.rb` | 原创后端与静态资源回归测试 | 验证工单列表、筛选、新建入库与 Propshaft 资源服务；基线与适配态均通过。 |
| `verifier/verify_responsive.mjs`, `verifier/verify_controls.mjs` | 独立 Playwright 三视口几何/离线交互验收套件与 5 组反作弊对照脚本 | 仅通过真实无头浏览器 DOM 坐标、`elementFromPoint`、路由查询态、离线恢复及 JSON 接口判分，兼容多种合法响应式前端方案。 |
| `solution/fix.patch`, `solution/NOTES.md`, `solution/verify_solution.mjs` | 原创参考跨端适配补丁、设计说明与沙箱复核脚本 | 以最小化统一 diff 修复 `R1–R4` 四项全栈跨端问题。 |
| `docs/responsive_spec.md`, `docs/trajectory_rounds.md`, `README.md` | 原创跨端规范、多轮反馈轨迹与复现手册 | 完整记录三断点几何约束、交互契约与自动化复现命令。 |
| `evidence/*`, `evidence/screenshots/*`, `SHA256SUMS.txt` | 本机无头浏览器实跑日志、三视口截图与哈希校验清单 | 由真实 Chromium/Rails 环境执行采集生成，严禁手工伪造输出。 |

### 运行时第三方开源依赖说明

运行本工程所需的 RubyGems 生态库（Rails `~> 7.2.0`、SQLite3 `>= 2.1`、Puma、Propshaft、TZInfo-Data、Minitest）及验证脚本依赖的 `playwright` npm 包（MIT/Apache-2.0 等协议）均按各自上游开源协议通过 `Gemfile.lock` 与 `verifier/package.json` 按需安装，本仓库不直接提交 `node_modules/` 或闭源二进制。

---

## 2. 授权许可（MIT License — 明确覆盖 AI 训练、评测与改写）

本交付包全部原创代码、任务说明、夹具生成器、参考适配补丁、测试套件、文档及实测证据均依据 **MIT License** 授权发布，并**明确授予客户、平台及衍生研究机构将上述内容用于 AI 模型训练、微调、基准评测、对比实验及二次改写加工（commercial and non-commercial use, modification, redistribution, AI training, benchmarking, and evaluation）的永久、全球、免版税、不可撤销许可**：

```text
MIT License

Copyright (c) 2026 antigravity-solver

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

1. The rights granted above explicitly include permission to use, reproduce,
   modify, adapt, curate, distribute, and evaluate the Software and accompanying
   artifacts for machine learning and AI model training, fine-tuning, automated
   grading, benchmarking, and derivative dataset construction.

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
