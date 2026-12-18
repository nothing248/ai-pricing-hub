# 系统架构与代码地图 (`ARCHITECTURE.md`)

## 1. 整体数据流与自动化闭环

```text
+-------------------------------------------------------------------------+
| 上游实时数据源 (25s/12s 超时 + 失败局部降级)                            |
|  1. models.dev / LiteLLM / OpenRouter / ER-API  (397+ 模型价目与汇率)   |
|  2. 5 大官方可机读 Token 规则文档 (.md / HTML)                           |
|     OpenAI · Anthropic · Google Gemini · DeepSeek · 阿里云百炼 Qwen     |
+------------------------------------+------------------------------------+
                                     |
+------------------------------------v------------------------------------+
| 人工核验校准层 (src/data/curated/*.json)                                 |
|  - vendor-mechanics.json   (15 平台缓存/Batch/阶梯/峰谷/驻留/免费额度)    |
|  - subscriptions.json      (24 档海内外订阅与国内 Coding/Token Plan)    |
|  - regional-promos.json    (12 条官方区域限时优惠与过期避坑归档)          |
|  - tokenization-rules.json (13 套多模态 Token 换算算法基线与监控文档)    |
|  - seed-changelog.json     (人工基准调价里程碑与未来定时调价预警)        |
+------------------------------------+------------------------------------+
                                     | npm run sync (sync-pricing + sync-token-rules)
                                     v
+-------------------------------------------------------------------------+
| 同步产物 (双写至 src/data/generated/ 与 public/data/)                    |
|  - pricing-catalog.json      (标准化 390+ 模型、汇率、上游状态元数据)     |
|  - token-rules-catalog.json  (策略 A 混合自动同步后的 13 套换算规则)      |
|  - changelog.json            (seed + 累计价目/Token 规则 auto_diff)       |
+------------------------------------+------------------------------------+
                                     | npm run check-sources
                                     v
|  - source-health.json (15 官方定价页 + 14 Token 规则文档探活/指纹/漂移)  |
+------------------------------------+------------------------------------+
                                     | npm run verify:data
                                     v
| 校验门禁: 5 模态 + 15 平台 + 区域优惠 + Token 规则 + 4+6 组算法单测    |
+------------------------------------+------------------------------------+
                                     |
          +--------------------------+--------------------------+
          v                                                     v
  vite build (dist/)                              VITE_SINGLEFILE=1 (dist-standalone/)
  部署至 GitHub Pages（含 GA4 gtag.js）            单文件离线交互 HTML（自动禁用 GA4）
```

### GitHub Actions 级联触发机制
- [`update-pricing.yml`](../.github/workflows/update-pricing.yml)：每日 **UTC 02:00（北京时间 10:00）** 执行 `sync -> check-sources -> verify:data`，仅当 `src/data/generated` 或 `public/data` 有实际变更时提交并推送至 `main`。
- [`deploy-pages.yml`](../.github/workflows/deploy-pages.yml)：由于 GitHub Actions 默认 `GITHUB_TOKEN` 的 `git push` **不会**自动触发另一个工作流的 `on: push`，因此在 `deploy-pages.yml` 中配置了 `workflow_run`（监听 `"Sync AI Pricing Data"` `completed` 且 `conclusion == 'success'`），并在 `actions/checkout@v4` 显式指定 `ref: main` 拉取最新提交构建发布至 GitHub Pages。

---

## 2. 目录与核心模块职责

| 路径 | 职责与核心导出 |
| :--- | :--- |
| [`scripts/sync-pricing.mjs`](../scripts/sync-pricing.mjs) | 多源抓取、模型分类、去重、OpenRouter 价差匹配、LiteLLM 专项模态构建、官方规则注入与幂等 Diff |
| [`scripts/sync-token-rules.mjs`](../scripts/sync-token-rules.mjs) | 策略 A 混合同步：拉取 5 家官方 `.md`/HTML 文档提取并校验 Token 换算数值，生成 `token-rules-catalog.json` 并在参数变化时自动追加 `changelog.json` |
| [`scripts/check-sources.mjs`](../scripts/check-sources.mjs) | 15 个官方定价页 + 14 份官方 Token/多模态规则文档 HTTP 探活（10s 超时）、SHA-256 指纹比对与规则漂移汇总 |
| [`scripts/verify-data.mjs`](../scripts/verify-data.mjs) | 校验生成目录与校准层结构约束（含 `regional-promos.json` 与 `token-rules-catalog.json`），并调用 `calculator.ts`、`promos.ts`、`tokenizer.ts` 运行回归单测 |
| [`src/types/pricing.ts`](../src/types/pricing.ts) | 全量领域 TypeScript 接口（`CatalogModel`、`VendorMechanics`、`SubscriptionPlan`、`RegionalPromo`、`TokenizationRuleProfile`、`TokenEstimateResult`、`ChangelogEvent` 等） |
| [`src/data/index.ts`](../src/data/index.ts) | 静态打包导入 `curated/` 与 `generated/` JSON，导出 `mechanicsByVendorId`、`tokenRulesCatalog`、`tokenizationRules` 与 `promosBySubscriptionId` |
| [`src/utils/format.ts`](../src/utils/format.ts) | `convertUsd`、`formatMoney`（自适应小数位精度）、`formatContextTokens`、`formatDiscountBadge`、`exportCatalogCsv`（含 UTF-8 BOM）、`exportCatalogJson` |
| [`src/utils/calculator.ts`](../src/utils/calculator.ts) | `resolveActiveRates`（长上下文阶梯匹配）、`calculateModelMonthlyCost`（月度成本分项引擎） |
| [`src/utils/tokenizer.ts`](../src/utils/tokenizer.ts) | 多模态 Token 换算引擎（Node 22 兼容，零 DOM）：6 种官方图像算法、中英代码分词、音频独立计价/STT 对照、视频/PDF 计算及全库模型规则匹配 |
| [`src/utils/mediaInspector.ts`](../src/utils/mediaInspector.ts) | 纯浏览器端本地文件元信息提取（零上传）：读取图片像素宽高、音视频时长、文本字数及 PDF 轻量页数扫描 |
| [`src/utils/promos.ts`](../src/utils/promos.ts) | 区域限时优惠运行时引擎（Node 22 兼容）：`getPromoRuntimeStatus`、`partitionPromos`、`getStaleLivePromos` |
| [`vite.config.ts`](../vite.config.ts) & [`src/vite-env.d.ts`](../src/vite-env.d.ts) | 双模式构建配置（`VITE_BASE` 子路径与 `VITE_SINGLEFILE=1` 离线单文件）与 GA4 构建期 `transformIndexHtml` 标签注入 |
| [`src/utils/analytics.ts`](../src/utils/analytics.ts) | GA4 访问统计与 SPA 交互事件封装（7 大页签虚拟 `page_view`、`token_preset_select`、`token_to_simulator` 等；单文件离线包与非 HTTP(S) 环境自动禁用） |
| [`src/App.tsx`](../src/App.tsx) | 全局状态管理（7 大一级页签、`livePromosCount` 动态角标、USD/CNY、/1M vs /1K、浅/深主题、Token 换算器与成本模拟器联动） |
| [`src/components/TopBar.tsx`](../src/components/TopBar.tsx) | 顶部栏：实时汇率胶囊、币种/单位切换、CSV/JSON 导出、主题切换 |
| [`src/components/Navigation.tsx`](../src/components/Navigation.tsx) | 7 个一级功能页签切换及动态角标计数 |
| [`src/components/ApiPricingTable.tsx`](../src/components/ApiPricingTable.tsx) | 多维比价表（产品线/区域/厂商/特征筛选、动态 KPI 卡、LLM 列与专项模态自适应列、排序、默认 80 行折叠展开） |
| [`src/components/ModelDetailDrawer.tsx`](../src/components/ModelDetailDrawer.tsx) | 右侧抽屉：完整分档单价、长上下文阶梯表、OpenRouter/同款跨平台对比、厂商机制摘要、一键加入模拟器 |
| [`src/components/MechanicsMatrix.tsx`](../src/components/MechanicsMatrix.tsx) | 15 平台 × 6 维度收费机制横向矩阵，支持区域过滤与固定 2–4 家并排对比 |
| [`src/components/SubscriptionCatalog.tsx`](../src/components/SubscriptionCatalog.tsx) | 24 档海内外订阅与国内 Coding Plan，支持卡片/表格双视图与内联优惠展开 |
| [`src/components/RegionalPromoRadar.tsx`](../src/components/RegionalPromoRadar.tsx) | 「区域限时优惠」一级页签：4 卡片 KPI、活动类型/风控筛选与自动过期避坑归档 |
| [`src/components/TokenConverter.tsx`](../src/components/TokenConverter.tsx) | 「Token 换算器」一级页签：5 模态本地素材测算、跨厂堆叠条成本横评、13 套官方规则对照表及一键带入成本模拟器 |
| [`src/components/CostSimulator.tsx`](../src/components/CostSimulator.tsx) | 5 套预设负载模板 + 滑块输入 + 支持接收换算器导入单次 Token + 水平堆叠条与按量 vs 订阅拐点建议 |
| [`src/components/ChangelogAndSources.tsx`](../src/components/ChangelogAndSources.tsx) | 调价/规则变更时间线 + 4 大上游数据源状态 + 15 定价页与 14 份 Token 规则文档探活/漂移监控面板 |

---

## 3. 同步脚本核心处理逻辑 (`scripts/sync-pricing.mjs`)

1. **厂商划分**：
   - `DIRECT_VENDORS`（10 家官方直连）：`openai`, `anthropic`, `google`, `xai`, `deepseek`, `alibaba-cn`, `volcengine`, `zhipuai`, `moonshotai-cn`, `minimax-cn`（全量纳入带有效 `cost` 的模型）。
   - `CLOUD_VENDORS`（3 家企业云）：`amazon-bedrock`, `google-vertex`, `azure`。为防止几百个区域前缀重复项淹没表格，跳过 `jp.`/`eu.`/`apac.`/`au.` 开头条目，按 `normalizeSlug` 去重并按 `release_date` 降序保留每家最新前 28 款代表模型。
   - `openrouter`：从 OpenRouter 拉取 12 个主流前缀的最新模型（每前缀最多 4 款、总上限 36 款）。对 `output_modalities` 含 `image` 或 ID 含 `nano-banana` / `-image` 的条目归类至 `category: 'image'`，避免图像生成模型混入 LLM 主表。
2. **跨平台去重与专项模态优先权**：
   - 先运行 `buildSpecializedCatalogEntries(litellmRaw)` 构建 30+ 精选专项模态条目（覆盖图像按张/Token、视频分分辨率按秒、语音 TTS 按字符/Token、STT 按分钟、Realtime、Embedding/Rerank）。
   - 处理 `models.dev` 时若 `(vendorId, modelId)` 已存在对应的 LiteLLM 专项条目（如 `gemini-3.1-flash-image`、`text-embedding-3-large`），跳过 `models.dev` 精简条目而采用信息更丰富的 LiteLLM 专项版本。
3. **OpenRouter 交叉比价 (`openRouterDelta`)**：
   - 基于 `normalizeSlug` 建立全量 OpenRouter 模型索引，为直连厂商模型自动计算输入/输出与 OpenRouter 的百分比价差。
4. **首屏排序权重（`ApiPricingTable.tsx`）**：
   - 默认 `sortKey === 'featured'` 时排序优先级为：`官方直连 (region !== 'cloud') > 云与聚合 (region === 'cloud')` → `isFeatured` → `releaseDate` 降序 → `vendorName` 升序。
   - 同时保留「仅看主力型号」默认开关（在 `llm` 且未选定单个厂商/未输入搜索词时过滤 `FEATURED_SLUGS`），既让首屏聚焦约 80 款核心主力，又可通过开关一键展开全量 330+ 历史快照。

---

## 4. 成本模拟器数学模型 (`src/utils/calculator.ts`)

`calculateModelMonthlyCost(model, scenario)` 按以下顺序确定月度（固定按 `30 天`）分项费用（单位均为 USD）：

1. **长上下文阶梯跳档 (`resolveActiveRates`)**：
   - 将 `model.tiers` 按 `thresholdTokens` 升序排列；取 `scenario.avgInputTokens > tier.thresholdTokens` 的**最高适用档位**整单替换 `inputRate`、`outputRate`、`cacheReadRate`、`cacheWriteRate`（符合 OpenAI >272K、Google >200K、Anthropic Haiku >100K、阿里云百炼/火山方舟整单阶梯规则）。
2. **输入 Token 比例拆解**：
   - `hitRatio`（仅当模型支持缓存且存在 `cacheReadRate` 时生效，上限 `0.95`）
   - `writeRatio`（仅当存在显式写入溢价 `cacheWriteRate > inputRate` 时生效，上限 `1 - hitRatio`）
   - `uncachedRatio = max(0, 1 - hitRatio - writeRatio)`
3. **Batch 5 折与 Prompt Caching 叠加规则**：
   - **Anthropic (`vendorId === 'anthropic'`)**：官方支持 Batch 与缓存直接叠加，故使用混合乘数 `blendedBatchMultiplier = realtimeShare + batchShare * batchDiscountFactor` 同步作用于未命中输入、缓存读、缓存写和输出。
   - **其他支持 Batch 的厂商**：非叠加模式。`realtimeShare` 享受缓存读/写折扣；`batchShare` 按标准输入/输出价格乘 `batchDiscountFactor`（默认为 `0.5`）结算。
4. **峰谷时段加权 (`peakMultiplierApplied`)**：
   - 若模型含 `peakMultiplier > 1`（如 DeepSeek 峰时 `2.0x`），乘以 `1 + peakHourRatio * (peakMultiplier - 1)`。
5. **工具附加费**：
   - 若 `searchesPerRequest > 0` 且模型存在 `pricing.searchPer1K`，叠加 `(totalMonthlyRequests * searchesPerRequest / 1000) * searchPer1K`。
