# 运维与扩展 SOP 手册 (`OPERATIONS_RUNBOOK.md`)

本文档提供接手 Agent 日常维护与功能扩展的标准作业流程（SOP），按步骤执行即可完成常见变更。

---

## SOP 1：新增 AI 厂商或云平台

**适用场景**：需要新增主流模型厂商或云平台（例如 Mistral 官方、Cohere 官方、腾讯混元、百度千帆等）。

1. **确认上游映射键**：检查 `https://models.dev/api.json` 中的提供商键名（如 `mistral`）。
2. **更新同步脚本 [`scripts/sync-pricing.mjs`](../scripts/sync-pricing.mjs)**：
   - 将厂商 ID 加入 `DIRECT_VENDORS`（或 `CLOUD_VENDORS`）。
   - 在 `VENDOR_DISPLAY` 中补充 `{ name, nameZh, region, nativeCurrency }`。
   - 若该厂商提供 5 折异步 Batch API，将其加入 `BATCH_50_VENDORS`；在 `FEATURED_SLUGS` 中补充其主力型号 ID；如有峰谷或特殊规则，在 `applyVendorSpecificRules` 补充处理。
3. **补充收费机制校准 [`src/data/curated/vendor-mechanics.json`](../src/data/curated/vendor-mechanics.json)**：
   - 新增同 `id` 的对象，完整填写 6 个 `mechanics` 维度与 `officialPricingUrl`。
4. **更新数据校验断言 [`scripts/verify-data.mjs`](../scripts/verify-data.mjs)**：
   - 将新厂商 ID 加入 `requiredVendors` 数组，同步更新断言提示。
5. **运行全量门禁**：`npm run sync && npm run check-sources && npm run verify:data && npm run build && npm run lint`。

---

## SOP 2：更新主力模型 (`isFeatured`) 与模拟器默认对比清单

1. **更新看板默认展示的主力模型**：
   - 编辑 [`scripts/sync-pricing.mjs`](../scripts/sync-pricing.mjs) 顶部的 `FEATURED_SLUGS` 集合，增删新发布的旗舰或高性价比型号 ID。
   - 同步检查是否有对应的云平台/国内托管命名需要一起加入。
2. **更新成本模拟器默认勾选模型**：
   - 编辑 [`src/App.tsx`](../src/App.tsx) 顶部的 `DEFAULT_SIM_IDS` 数组（建议保持 12–16 款，覆盖海内外主要厂商的旗舰与 Flash/Lite 档位）。
   - 确认所有新增 ID 均以 `${vendorId}:${modelId}` 形式真实存在于 `pricing-catalog.json` 中。
3. **验证**：运行 `npm run sync && npm run verify:data && npm run build`。

---

## SOP 3：新增或调整专项模态模型（图像 / 视频 / 语音 / 向量 / 重排）

专项模态模型主要由 [`scripts/sync-pricing.mjs`](../scripts/sync-pricing.mjs) 中的 `buildSpecializedCatalogEntries()` 从 LiteLLM `model_prices_and_context_window.json` 精选提取：

1. 先用节点命令查询 LiteLLM 中目标模型的精确键名与计费字段：
   ```bash
   node -e "fetch('https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json').then(r=>r.json()).then(d=>{ for (const [k,v] of Object.entries(d)) if (k.includes('关键词')) console.log(k, v.mode, v); })"
   ```
2. 在 `curatedSpecs` 数组中新增 `{ key, vendorId, name, category, subCategory, featured, note }`。
3. 确认 `category` 属于 `'image' | 'video' | 'audio' | 'embedding'`，且对应字段能正确映射为 `perImage` / `perSecond` / `per1MChars` / `perMinute` / `per1KQueries` / `inputAudio`。
4. 运行 `npm run sync && npm run verify:data` 验证。

---

## SOP 4：处理官方定价页指纹变动警报 (`contentChanged: true`)

当 `check-sources.mjs` 检测到某厂商官方定价页正文哈希发生变化（`contentChanged: true`）：

1. 运行 `node -e "console.log(require('./src/data/generated/source-health.json').vendors.filter(v => v.contentChanged))"` 查看变动的厂商与 URL。
2. 人工访问或检索该厂商最新官方定价页，核对以下内容是否调整：
   - Prompt Caching 写入倍率、读取折扣、TTL 与每小时存储费；
   - Batch 折扣或能否与缓存叠加；
   - 长上下文阶梯阈值（如 32K / 100K / 128K / 200K / 272K）；
   - 订阅或 Coding Plan 的月费、积分规则、高峰系数或工具外 API 调用限制。
3. 按需更新 [`src/data/curated/vendor-mechanics.json`](../src/data/curated/vendor-mechanics.json)、[`src/data/curated/subscriptions.json`](../src/data/curated/subscriptions.json) 与 [`src/data/curated/regional-promos.json`](../src/data/curated/regional-promos.json)，并将对应项的 `verifiedDate` 更新为当天日期。
4. 若属于重要事件或订阅改版，在 [`src/data/curated/seed-changelog.json`](../src/data/curated/seed-changelog.json) 补充一条记录。

---

## SOP 5：到期调价节点清理（示例：2027-01-01 Gemini 3.8/3.6 Flash 翻倍）

**目标**：当预设的未来调价日期正式生效后，移除过期的“即将生效预警”并确认线上数据已切为新价。

1. 运行 `npm run sync` 确认 `models.dev` 中 `gemini-3.8-flash` / `gemini-3.7-flash` / `gemini-3.6-flash` 已更新为 `$1.50 / $7.50`。
   - 若上游 `models.dev` 尚未同步新价，可临时在 `applyVendorSpecificRules` 中覆盖或提 PR 至 `models.dev`。
2. 编辑 [`scripts/sync-pricing.mjs`](../scripts/sync-pricing.mjs) 的 `applyVendorSpecificRules`：
   - 移除 `scheduledAlert = '2027-01-01 起价格翻倍至 $1.50 / $7.50'`；
   - 将 `cacheStoragePerHour` 从 `0.5` 更新为 `1.0`，同步更新 `billingNotes` 文案。
3. 编辑 [`src/data/curated/vendor-mechanics.json`](../src/data/curated/vendor-mechanics.json) 中 `google` 的 `caching` 与 `peakAndSpeed` 描述，移除“将于 2027-01-01 翻倍”未来时态表述并刷新 `verifiedDate`。
4. 编辑 [`src/data/curated/seed-changelog.json`](../src/data/curated/seed-changelog.json)：将 `seed-2027-01-01-gemini-flash-double` 的 `eventType` 从 `'scheduled_alert'` 改为 `'price_increase'`（标题改为“已生效”），确保顶部预警横幅不再误报过期倒计时。
5. 运行全量门禁测试与构建并推送。

---

## SOP 6：GitHub Actions 运维与排查

- **查看最近运行状态**：
  ```bash
  gh run list --repo nothing248/ai-pricing-hub --limit 10
  ```
- **手动触发一次同步（将自动级联重部署 Pages）**：
  ```bash
  gh workflow run update-pricing.yml --repo nothing248/ai-pricing-hub
  ```
- **仅手动触发静态站点重部署**：
  ```bash
  gh workflow run deploy-pages.yml --repo nothing248/ai-pricing-hub
  ```
- **查看失败日志**：
  ```bash
  gh run view <run_id> --repo nothing248/ai-pricing-hub --log-failed
  ```
- **检查 GitHub Pages 配置状态**：
  ```bash
  gh api /repos/nothing248/ai-pricing-hub/pages
  ```

---

## SOP 7：上游数据源故障或 Schema 变更排障

- **部分源失败**：`sync-pricing.mjs` 采用局部容错设计。若仅 `open.er-api.com` 或 `OpenRouter` 单源超时，脚本会自动沿用历史汇率或降级而不中断同步；但在 `changelog` 页签「自动化上游数据源」会显示 `异常降级`。
- **全部主源失败**：`!modelsDevRaw && !litellmRaw && !openRouterRaw` 时脚本会直接抛出错误并保持原 JSON 不被覆盖（CI 报错但不会污染数据）。
- **Schema 破坏性变更**：若 `models.dev` 修改 `cost` 字段结构（如 `tiers` 或 `input`/`output` 改名），`verify-data.mjs` 会捕获分类缺失或无效数字；此时应检查 `parseTiers` 与 `DIRECT_VENDORS` 解析代码。

---

## SOP 8：前端改动后的视觉与交互验收清单

每次修改 `src/components/`、`src/styles/` 或新增表格列后，建议本地启动 `npm run preview -- --port 4173 --host 127.0.0.1` 并验证：
1. **控制台零报错**：Console 与 Uncaught Page Errors 为 0。
2. **桌面端 (`1440×900`)**：
   - 切换 `USD $` ↔ `CNY ¥` 与 `/ 1M` ↔ `/ 1K`，确认所有数字右对齐且无换行错位；
   - 逐一切换 5 个产品线标签（`llm` / `image` / `video` / `audio` / `embedding`），确认专项模态单位完整显示；
   - 点击任意行打开 `ModelDetailDrawer`，验证长上下文阶梯表与跨平台对比；
   - 依次访问 6 大一级页签（比价表、机制矩阵、订阅与套餐、区域限时优惠、成本模拟器、调价日志），确认导航栏无意外折行或溢出；
   - 在「区域限时优惠」页签验证 4 卡片 KPI、活动类型/风控等级筛选、关键词搜索、默认折叠的「已结束活动归档」展开/收起、卡片头无价格挤压重叠，以及与「订阅与套餐」内联优惠条的双向跳转。
3. **移动端 (`390×844`)**：
   - 检查页面级无横向滚动溢出（`document.documentElement.scrollWidth <= window.innerWidth`）；
   - 表格支持容器内局部横向滚动，卡片与模拟器滑块正常单列堆叠。
4. **单文件离线包验证**：运行 `npm run build:standalone`，确认 `dist-standalone/index.html` 生成无报错，且产物中不包含 `googletagmanager.com` 或 GA4 衡量 ID（避免离线打开时发起外部统计请求）。

---

## SOP 9：维护区域限时优惠 (`regional-promos.json`) 与过期/超期复核

**适用场景**：新增官方区域限时促销、核实即将截止活动、处置 `verify:data` 超 30 天未复核告警、或确认高知名度活动永久下线并转为避坑归档。

1. **渠道准入红线与标准价隔离**：
   - 仅收录 `official_first_party`（官方一线直出）与 `official_partner`（品牌硬件/运营商官方联名合作）渠道，严禁收录第三方灰产激活码、代充或合租链接。
   - 严禁将任何限时折扣/补贴价写入 [`src/data/curated/subscriptions.json`](../src/data/curated/subscriptions.json) 的标准 `priceMonthly` 字段；区域优惠统一维护在 [`src/data/curated/regional-promos.json`](../src/data/curated/regional-promos.json)。
2. **外键对齐与必填字段约束**：
   - `subscriptionId` 与 `vendorId` 必须与 `subscriptions.json` 中已有订阅档位严格一致。
   - `sourceUrl` 必须为 `https://` 官网活动页或官方帮助文档链接；`eligibility` 数组不能为空；如实标注 `riskLevel`（`'low' | 'medium' | 'high'`）与 `riskNote`。
3. **自动过期与已结束避坑归档维护**：
   - 若活动有明确截止日期，填写 `expiresAt: 'YYYY-MM-DD'`；[`src/utils/promos.ts`](../src/utils/promos.ts) 会在本地日期超过截止日后自动切换为 `'expired'`，将其折叠入「已结束活动归档」并从「订阅与套餐」内联徽章隐藏（无需改动前端代码）。
   - 若确认某高知名度活动已永久下线（例如媒体/社媒仍流传过时免费攻略或钓鱼仿冒站），请**保留**该条目并在 `expiresAt` 填写实际截止日期，同时更新 `title`、`expiryLabel`、`riskNote`、`caveats` 与 `verifiedDate`，使其作为「已结束避坑归档」提示用户勿踩坑。
4. **超 30 天未复核告警处置**：
   - 当 `npm run verify:data` 输出 `[verify] Warning: N live promo(s) verified >30 days ago` 时，逐条打开对应 `sourceUrl` 核查最新状态（重点关注 `expiresAt: null` 的土耳其区、新兴市场及中国大陆新客补贴活动），更新价格/条款并将 `verifiedDate` 刷新为当天日期（`YYYY-MM-DD`）。
5. **验证门禁**：执行 `npm run verify:data && npm run build && npm run build:standalone && npm run lint`（均须退出码 0 且无错误/警告）。

---

## SOP 10：维护 Google Analytics 4 (GA4) 访问统计与交互埋点

**适用场景**：更换或临时停用 GA4 衡量 ID、在本地联调 GA4 DebugView、或扩展新的交互埋点事件。

1. **衡量 ID 与开关配置**：
   - 默认生产衡量 ID 为 `G-CMLYFPT35J`，定义于 [`vite.config.ts`](../vite.config.ts)（`DEFAULT_GA_MEASUREMENT_ID`）及 [`.github/workflows/deploy-pages.yml`](../.github/workflows/deploy-pages.yml)（`VITE_GA_MEASUREMENT_ID: ${{ vars.VITE_GA_MEASUREMENT_ID || 'G-CMLYFPT35J' }}`）。
   - 如需在生产环境中更换衡量 ID，可在 GitHub 仓库 `Settings -> Secrets and variables -> Actions -> Variables` 新增或修改 `VITE_GA_MEASUREMENT_ID`；如需临时关闭统计，将其设为 `off`、`false`、`none` 或 `0` 即可（无需修改代码）。
2. **多环境隔离规则**：
   - **`npm run dev`**：默认不注入 GA4 脚本，避免本地开发产生脏数据；如需联调，执行 `VITE_GA_MEASUREMENT_ID=G-CMLYFPT35J npm run dev`。
   - **`npm run preview`**：构建产物在 `localhost` / `127.0.0.1` 访问时自动向 `gtag('config', ...)` 传入 `debug_mode: true`，可在 GA4 后台 `Admin -> DebugView` 实时验证上报。
   - **`npm run build:standalone`（`VITE_SINGLEFILE=1`）及 `file://` 协议**：构建期强制跳过 GA4 注入，运行时 [`isAnalyticsEnabled()`](../src/utils/analytics.ts) 也会校验 `http:` / `https:` 协议，确保离线 HTML 无外部网络请求。
3. **当前埋点事件字典与扩展规范**：
   - 所有埋点统一收口于 [`src/utils/analytics.ts`](../src/utils/analytics.ts)：
     - `page_view`：6 大一级页签虚拟浏览（携带 `tab_id`、`page_path`、`page_title`，内置 `<StrictMode>` 双重挂载去重；`gtag('config', ...)` 已设 `send_page_view: false` 防止首屏重复计数）。
     - `model_detail_view`：打开模型详情抽屉或跨平台切换模型（`model_id`、`model_name`、`vendor_id`、`vendor_name`、`category`）。
     - `export_catalog`：导出全量价目表（`file_format: 'csv' | 'json'`、`currency`、`model_count`）。
     - `preference_change`：顶部栏切换币种、Token 单位或深浅主题（`setting_name`、`setting_value`）。
     - `simulator_model_select`：在成本模拟器或模型抽屉中增删对比模型（`action`、`model_id`、`source`）。
     - `simulator_preset_select`：点击成本模拟器业务场景模板（`preset_id`、`preset_label`）。
     - `alert_banner_click`：点击顶部重要调价预警横幅跳转日志（`event_id`）。
   - **扩展约束**：严禁在组件中直接调用 `window.gtag`、严禁上报任何用户身份/敏感信息（PII），且不得向 [`src/utils/calculator.ts`](../src/utils/calculator.ts) 或 [`src/utils/promos.ts`](../src/utils/promos.ts) 引入任何埋点或浏览器 API 依赖。
4. **验证命令**：
   - 执行 `npm run build`，确认 `dist/index.html` 包含 `googletagmanager.com/gtag/js?id=G-CMLYFPT35J`。
   - 执行 `npm run build:standalone` 与 `VITE_GA_MEASUREMENT_ID=off npm run build`，确认输出 HTML 中 `googletagmanager.com` 出现次数为 `0`（完成后重跑 `npm run build` 恢复默认产物）。
   - 执行 `npm run verify:data && npm run lint`，确保校验与静态检查全部 0 警告通过。

---

## SOP 11：多模态 Token 换算规则漂移处置与新代际校准

**适用场景**：`sync-token-rules.mjs` 报告提取降级/参数漂移（`driftAlerts`），或 `verify:data` 告警新上线主力模型落入兜底规则（`fallbackFeatured`），或某 `curated_monitored` 规则超过 60 天未复核。

1. **策略 A 数值漂移确认与回写基线**：
   - `npm run sync` 已自动将通过合理性边界校验的纯数值变更写入 `token-rules-catalog.json` 并生成 `changelog.json` 记录。
   - 若上游文档永久调整了参数（如视觉 Patch 上限或 `multiplier`），查看 `token-rules-catalog.json` 的 `driftAlerts[]`，核对官方原页后同步更新 [`src/data/curated/tokenization-rules.json`](../src/data/curated/tokenization-rules.json) 对应数值并刷新 `verifiedDate`，以消除漂移告警。
2. **提取器降级 (`extractorStatus: 'degraded'`) 排障**：
   - 若 OpenAI / Anthropic / Google / DeepSeek / Qwen 官方文档改版导致正则未命中，运行 `npm run sync:tokens` 查看对应摘要，检查 [`scripts/sync-token-rules.mjs`](../scripts/sync-token-rules.mjs) 中 `extract*Params` 正则并更新匹配锚点。
3. **新代际模型落入兜底规则**：
   - 当厂商发布跨代新作（例如 `gpt-7`、`claude-6`、`gemini-5`）且新旧视觉算法不同时，在 [`src/data/curated/tokenization-rules.json`](../src/data/curated/tokenization-rules.json) 中更新 `matchModelPatterns` 或新增规则档案，严禁让新算法静默沿用旧代上限。
4. **验证**：执行 `npm run sync && npm run check-sources && npm run verify:data && npm run build && npm run build:standalone && npm run lint`。

