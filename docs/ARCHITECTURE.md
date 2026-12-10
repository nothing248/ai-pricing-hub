# 系统架构与代码地图 (`ARCHITECTURE.md`)

## 1. 整体数据流与自动化闭环

```text
+-------------------------------------------------------------------------+
| 上游实时数据源 (scripts/sync-pricing.mjs, 25s 超时 + 失败局部降级)      |
|  1. models.dev/api.json                (海内外直连与云平台主流 LLM 价格)  |
|  2. BerriAI/litellm model_prices.json  (Batch 价、Search 费、专项模态)    |
|  3. openrouter.ai/api/v1/models        (聚合价、价差对照 openRouterDelta) |
|  4. open.er-api.com/v6/latest/USD      (USD -> CNY 实时汇率)             |
+------------------------------------+------------------------------------+
                                     |
+------------------------------------v------------------------------------+
| 人工核验校准层 (src/data/curated/*.json)                                 |
|  - vendor-mechanics.json  (15 平台缓存/Batch/阶梯/峰谷/驻留/免费额度)     |
|  - subscriptions.json     (24 档海内外订阅与国内 Coding/Token Plan)     |
|  - regional-promos.json   (12 条官方区域限时优惠与过期避坑归档，隔离标准价)|
|  - seed-changelog.json    (人工基准调价里程碑与未来定时调价预警)         |
+------------------------------------+------------------------------------+
                                     | npm run sync
                                     v
+-------------------------------------------------------------------------+
| 同步产物 (双写至 src/data/generated/ 与 public/data/)                    |
|  - pricing-catalog.json   (标准化 397 款模型、汇率、上游状态元数据)      |
|  - changelog.json         (seed + 累计 auto_diff，按日期降序幂等合并)    |
+------------------------------------+------------------------------------+
                                     | npm run check-sources
                                     v
|  - source-health.json     (15 个官方定价页 HTTP 状态与 SHA-256 内容指纹) |
+------------------------------------+------------------------------------+
                                     | npm run verify:data
                                     v
| 校验门禁: 5 模态 + 15 平台 + 区域优惠/promos.ts + calculator.ts 单元测试 |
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
| [`scripts/check-sources.mjs`](../scripts/check-sources.mjs) | 15 个官方定价页 HTTP 探活（10s 超时）与去脚本正文 SHA-256 指纹比对 |
| [`scripts/verify-data.mjs`](../scripts/verify-data.mjs) | 校验生成目录与校准层结构约束（含 `regional-promos.json` 外键/有效性/超期告警），并直接调用 `calculator.ts` 与 `promos.ts` 运行公式与自动过期单元测试 |
| [`src/types/pricing.ts`](../src/types/pricing.ts) | 全量领域 TypeScript 接口（`CatalogModel`、`VendorMechanics`、`SubscriptionPlan`、`RegionalPromo`、`ChangelogEvent`、`SimulationScenario` 等） |
| [`src/data/index.ts`](../src/data/index.ts) | 静态打包导入 `curated/` 与 `generated/` JSON，构建 `mechanicsByVendorId` 与 `promosBySubscriptionId` 查找表并导出 `regionalPromos` |
| [`src/utils/format.ts`](../src/utils/format.ts) | `convertUsd`、`formatMoney`（自适应小数位精度）、`formatContextTokens`、`formatDiscountBadge`、`exportCatalogCsv`（含 UTF-8 BOM）、`exportCatalogJson` |
| [`src/utils/calculator.ts`](../src/utils/calculator.ts) | `resolveActiveRates`（长上下文阶梯匹配）、`calculateModelMonthlyCost`（月度成本分项引擎） |
| [`src/utils/promos.ts`](../src/utils/promos.ts) | 区域限时优惠运行时引擎（Node 22 兼容）：`getPromoRuntimeStatus`、`partitionPromos`（按本地日期自动分区有效/临期/过期归档）、`getStaleLivePromos`（超 30 天未复核检测） |
| [`vite.config.ts`](../vite.config.ts) & [`src/vite-env.d.ts`](../src/vite-env.d.ts) | 双模式构建配置（`VITE_BASE` 子路径与 `VITE_SINGLEFILE=1` 离线单文件）与 GA4 构建期 `transformIndexHtml` 标签注入（通过 `VITE_GA_MEASUREMENT_ID` / CI `vars.VITE_GA_MEASUREMENT_ID` 控制开关并定义 `__GA_MEASUREMENT_ID__`） |
| [`src/utils/analytics.ts`](../src/utils/analytics.ts) | GA4 访问统计与 SPA 交互事件封装（`page_view` 6 页签虚拟浏览与 `<StrictMode>` 去重、`model_detail_view`、`export_catalog`、`preference_change`、`simulator_model_select`、`simulator_preset_select`、`alert_banner_click`；单文件离线包与非 HTTP(S) 环境自动禁用） |
| [`src/App.tsx`](../src/App.tsx) | 全局状态管理（6 大一级页签、`livePromosCount` 动态角标、USD/CNY、/1M vs /1K、浅/深主题、默认 14 款模拟模型、预警横幅、详情抽屉） |
| [`src/components/TopBar.tsx`](../src/components/TopBar.tsx) | 顶部栏：实时汇率胶囊、币种/单位切换、CSV/JSON 导出、主题切换 |
| [`src/components/Navigation.tsx`](../src/components/Navigation.tsx) | 6 个一级功能页签切换及动态角标计数（含与「订阅与套餐」同级的「区域限时优惠」页签） |
| [`src/components/ApiPricingTable.tsx`](../src/components/ApiPricingTable.tsx) | 多维比价表（产品线/区域/厂商/特征筛选、动态 KPI 卡、LLM 列与专项模态自适应列、排序、默认 80 行折叠展开） |
| [`src/components/ModelDetailDrawer.tsx`](../src/components/ModelDetailDrawer.tsx) | 右侧抽屉：完整分档单价、长上下文阶梯表、OpenRouter/同款跨平台对比、厂商机制摘要、一键加入模拟器 |
| [`src/components/MechanicsMatrix.tsx`](../src/components/MechanicsMatrix.tsx) | 15 平台 × 6 维度收费机制横向矩阵，支持区域过滤与固定 2–4 家并排对比 |
| [`src/components/SubscriptionCatalog.tsx`](../src/components/SubscriptionCatalog.tsx) | 24 档海内外订阅与国内 Coding Plan，支持卡片/表格双视图、API 自动化权限与「含区域限时优惠」筛选、内联优惠条展开及跳转「区域限时优惠」页签 |
| [`src/components/RegionalPromoRadar.tsx`](../src/components/RegionalPromoRadar.tsx) | 独立的「区域限时优惠」一级页签：4 卡片 KPI 概览、活动类型/风控等级筛选、关键词搜索、按本地日期自动过期与默认折叠的「已结束活动避坑归档」、以及与「订阅与套餐」的双向跳转 |
| [`src/components/CostSimulator.tsx`](../src/components/CostSimulator.tsx) | 5 套预设负载模板 + 滑块输入 + 水平堆叠条形图 + 按量 vs 订阅拐点建议 |
| [`src/components/ChangelogAndSources.tsx`](../src/components/ChangelogAndSources.tsx) | 调价历史/即将生效预警时间线 + 4 大上游数据源状态 + 15 大官方网页探活面板 |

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
