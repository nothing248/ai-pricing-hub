# AGENTS.md — AI Pricing Hub 接手 Agent 操作总则

本文档面向后续接手维护、扩展或调试本仓库的 AI Agent（及工程人员）。修改任何代码或数据前，请先通读本文件。

---

## 1. 项目定位与线上资产

- **项目名称**：`ai-pricing-hub`（AI 模型全平台定价与计费机制集成看板）
- **GitHub 仓库**：`https://github.com/nothing248/ai-pricing-hub`（默认主分支 `main`）
- **在线 GitHub Pages**：`https://nothing248.github.io/ai-pricing-hub/`
- **开放静态 JSON 端点**（由 `public/data/` 构建发布，可供外部脚本直接消费）：
  - `https://nothing248.github.io/ai-pricing-hub/data/pricing-catalog.json`
  - `https://nothing248.github.io/ai-pricing-hub/data/token-rules-catalog.json`
  - `https://nothing248.github.io/ai-pricing-hub/data/changelog.json`
  - `https://nothing248.github.io/ai-pricing-hub/data/source-health.json`

---

## 2. 技术栈与核心约束

- **运行时与包管理**：Node.js 22（原生 ESM `.mjs` + 原生 TypeScript 类型擦除）、`npm`
- **前端框架**：Vite 8 + React 19 + TypeScript（`verbatimModuleSyntax: true`、`erasableSyntaxOnly: true`、`noUnusedLocals: true`）
- **样式方案**：**纯原生 Vanilla CSS**（[`src/styles/tokens.css`](src/styles/tokens.css) 与 [`src/styles/global.css`](src/styles/global.css)）。**禁止引入 TailwindCSS**。
- **代码检查**：`oxlint`（`.oxlintrc.json`，启用 `react` / `typescript` / `oxc` 插件）
- **架构特性**：纯静态前端 + CI 数据同步流水线，**无后端服务器、无数据库、无需外部密钥**。

---

## 3. 不可破坏的核心不变量（Hard Invariants）

1. **禁止手工编辑生成目录**：
   - `src/data/generated/*` 与 `public/data/*` 是自动化脚本的构建产物（两处必须保持字节级一致）。
   - 任何模型价格、汇率、Token 换算规则或机制变更，只能通过编辑 `src/data/curated/*`、[`scripts/sync-pricing.mjs`](scripts/sync-pricing.mjs) 或 [`scripts/sync-token-rules.mjs`](scripts/sync-token-rules.mjs) 后重新执行 `npm run sync` / `npm run check-sources` 生成。
2. **内部货币基准统一为 USD**：
   - `pricing-catalog.json` 中 `models[].pricing` 与 `tiers[]` 内所有单价**必须统一以 USD 计价**（无论 `nativeCurrency` 为 `USD` 还是 `CNY`）。
   - 前端展示时由 [`src/utils/format.ts`](src/utils/format.ts) 依据 `pricingCatalog.fx.usdToCny` 统一换算；以下两类校准文件例外：
     - `subscriptions.json` 保留各自原币种 `currency`（`USD` / `CNY`）与 `priceMonthly`；
     - `regional-promos.json` 以原始地区币种展示文案独立维护官方区域限时优惠（与 `subscriptions.json` 标准挂牌价严格隔离，仅收录官方直出或官方品牌/运营商联名渠道，严禁灰产激活码或合租链接）。
3. **核心计算与状态引擎保持无浏览器依赖与 Node 22 兼容**：
   - [`src/utils/calculator.ts`](src/utils/calculator.ts)、[`src/utils/tokenizer.ts`](src/utils/tokenizer.ts) 与 [`src/utils/promos.ts`](src/utils/promos.ts) 同时被前端 Vite 与校验脚本 [`scripts/verify-data.mjs`](scripts/verify-data.mjs)（`node scripts/verify-data.mjs`）导入运行。
   - 严禁在 `calculator.ts`、`tokenizer.ts` 或 `promos.ts` 中使用 DOM/Window/Vite 专属 API（浏览器文件解析须隔离在 [`src/utils/mediaInspector.ts`](src/utils/mediaInspector.ts)），严禁使用非类型擦除语法（如 TypeScript `enum`、参数属性），类型导入必须写 `import type`。
4. **双模式 Vite 构建兼容与 GA4 隔离**：
   - [`vite.config.ts`](vite.config.ts) 必须保留对 `VITE_BASE`（GitHub Pages 子路径 `/ai-pricing-hub/`）和 `VITE_SINGLEFILE=1`（输出单文件离线包 `dist-standalone/index.html`）的支持；`index.html` 中严禁使用绝对根路径静态资源（如 `/favicon.svg`），以免子路径或单文件模式 404。
   - [`vite.config.ts`](vite.config.ts) 同时负责构建期 GA4（默认生产衡量 ID `G-CMLYFPT35J`，支持 `VITE_GA_MEASUREMENT_ID` 覆盖或设为 `off` 关闭）脚本注入，**必须确保** `VITE_SINGLEFILE=1` 单文件离线包完全剥离 GA4 标签与外链请求，`npm run dev` 默认禁用 GA4。
5. **视觉与信息密度规范（Editorial Pricing Ledger）**：
   - 保持温纸浅色主调（`#F6F5F0`）与深岩灰暗色模式（`#111418` + `#2AA1B7`），严禁在暗色模式下使用紫/紫罗兰渐变、霓虹边框、网格背景或标题装饰胶囊。
   - 表格与模拟器的所有数值列必须使用 `.mono`（`JetBrains Mono` + `tabular-nums`）并保持右对齐。

---

## 4. 提交前强制验证门禁

任何逻辑、样式、脚本或校准数据改动，在提交推送前必须顺序通过以下命令（全部退出码为 0）：

```bash
npm run sync            # 同步 4 大上游价目数据源 + 5 大官方 Token 规则文档并更新 Diff 日志
npm run check-sources   # 探测 15 个官方定价页与 14 份官方 Token/多模态规则文档可用性及指纹/漂移
npm run verify:data     # 校验 5 模态、15 平台、区域优惠、Token 换算规则与 4+6 组核心算法单元测试
npm run build           # TypeScript 类型检查 (tsc -b) + 生产站点构建 (dist/)
npm run build:standalone # 单文件离线包构建验证 (dist-standalone/)
npm run lint            # oxlint 静态检查（要求 0 errors, 0 warnings）
```

> 若仅修改 `docs/` 或 `README.md` 等纯文档文件，可跳过 `sync` 与 `check-sources`，但仍建议运行 `npm run verify:data && npm run build && npm run lint` 确保仓库无破损。

---

## 5. 文档导航索引

| 文档 | 用途与读者 | 路径 |
| :--- | :--- | :--- |
| 项目入口说明 | 人类使用者快速上手、本地命令与功能概览 | [`README.md`](README.md) |
| 系统架构与代码地图 | 模块职责、数据流图、同步去重算法、成本计算数学公式 | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| 数据契约与字段规范 | `curated/` 与 `generated/` 全部 JSON Schema、枚举与 Diff 阈值 | [`docs/DATA_SCHEMA.md`](docs/DATA_SCHEMA.md) |
| 运维与扩展 SOP 手册 | 新增厂商/模态/模型、指纹警报处置、2027-01-01 调价清理、区域限时优惠维护、GA4 埋点维护、CI 排障 | [`docs/OPERATIONS_RUNBOOK.md`](docs/OPERATIONS_RUNBOOK.md) |
| 交接基线与待办清单 | 当前线上状态快照、时间敏感调价日历、已知告警与后续演进方向 | [`docs/HANDOVER_STATUS.md`](docs/HANDOVER_STATUS.md) |
