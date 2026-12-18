# 数据契约与字段规范 (`DATA_SCHEMA.md`)

所有 JSON 结构与 TypeScript 接口定义以 [`src/types/pricing.ts`](../src/types/pricing.ts) 为准。本文档说明各数据源文件的字段语义、合法枚举及同步生成逻辑。

---

## 1. 人工核验校准层 (`src/data/curated/`)

### 1.1 `vendor-mechanics.json` (`VendorMechanics[]`)
记录 **15 个平台** 的收费机制细节与官方溯源链接：
- **核心识别字段**：
  - `id`: 必须与 `sync-pricing.mjs` 中的 `vendorId` 严格一致（如 `openai`, `anthropic`, `google`, `xai`, `deepseek`, `alibaba-cn`, `volcengine`, `zhipuai`, `moonshotai-cn`, `minimax-cn`, `amazon-bedrock`, `google-vertex`, `azure`, `openrouter`, `specialized`）。
  - `region`: `'global' | 'china' | 'cloud'`
  - `nativeCurrency`: `'USD' | 'CNY'`
  - `officialPricingUrl`: 用于 [`check-sources.mjs`](../scripts/check-sources.mjs) 每日探活及前端「官网」外链。
  - `verifiedDate`: 最近人工复核日期（`YYYY-MM-DD`）。
- **`mechanics` 六大维度**：
  - `caching`: `{ mode, writeMultiplier, readDiscount, ttlOrStorage, notes }`
  - `batch`: `{ supported: boolean, discount, sla, stacksWithCache: boolean, notes }`
  - `contextTiers`: `{ hasTiers: boolean, thresholds, billingRule, notes }`
  - `peakAndSpeed`: `{ hasPeakPricing: boolean, peakSchedule, fastModeMultiplier, notes }`
  - `reasoningAndTools`: `{ reasoningBilling, webSearchFee, codeExecOrOther, dataResidency }`
  - `billingAndFreeTier`: `{ paymentModel, freeTier, rateLimitNotes }`

### 1.2 `subscriptions.json` (`SubscriptionPlan[]`)
记录海内外订阅制会员与国内 Coding / Token Plan（当前共 **24 档**）：
- `id`: 全局唯一标识（如 `claude-max`, `aliyun-token-plan`）
- `vendorId`: 对应厂商 ID（须与 `vendor-mechanics.json` 对齐）
- `region`: `'global' | 'china'`
- `category`: `'consumer_chat' | 'coding_plan' | 'team_enterprise'`
- `priceMonthly`: 原币种月费数字；`currency`: `'USD' | 'CNY'`；`annualPriceMonthly`: 年付折合月价（不支持年付则 `null`）
- `quotaUnit` & `quotaSummary`: 额度计量单位（5h 滚动窗 / 积分 / AFP 燃料值 / 请求次数 / AI Credits）
- `includedApiCreditsUsd`: 订阅附赠的可用于官方 API 的美元额度（无则为 `0`）
- `allowsApiOrCiAutomation`: `boolean` — **核心避坑红线**，标明是否允许脱机脚本/CI/自建后端调用
- `peakPenalty`: 高峰倍扣或加速倍率消耗说明
- `caveats`: 限购、补货时间、条款限制或站点口径差异提示

### 1.3 `seed-changelog.json` (`ChangelogEvent[]`)
人工维护的行业重大调价与定时调价预警基线：
- `eventType`: `'scheduled_alert' | 'price_drop' | 'price_increase' | 'new_model' | 'mechanics_update'`
  - 注：前端顶部预警横幅（`src/App.tsx`）默认自动抓取第一条 `eventType === 'scheduled_alert'` 进行醒目提示。
- `sourceType`: `'curated'`（手工基线固定为 `'curated'`，自动对比事件为 `'auto_diff'`）

### 1.4 `regional-promos.json` (`RegionalPromo[]`)
记录海内外个人订阅制与 Coding Plan 的**官方区域限时优惠**（当前共 **12 条**：9 条在期/临期 + 3 条已结束避坑归档，与 `subscriptions.json` 标准挂牌价严格隔离，防止混淆）：
- **渠道准入原则**：仅收录官方一线直出（`official_first_party`）与品牌官方硬件/运营商联名合作（`official_partner`），严禁收录第三方灰产激活码/合租链接。
- **核心识别与关联字段**：
  - `id`: 全局唯一标识
  - `subscriptionId` & `vendorId`: 必须严格引用 `subscriptions.json` 中已存在的 `id` 与对应 `vendorId`（由 [`verify-data.mjs`](../scripts/verify-data.mjs) 强校验）
  - `promoType`: `'regional_intro' | 'student' | 'regional_pricing' | 'hardware_partner' | 'first_purchase'`
  - `regionScope`: `'global' | 'china' | 'emerging' | 'turkey' | 'multi_region'`
  - `riskLevel`: `'low' | 'medium' | 'high'` — 提示跨区支付、封号风控、功能缩水或频繁涨价风险
  - `eligibility`: `string[]` — 领取前置门槛标签列表
- **运行时自动过期与时效校验**：
  - `expiresAt`: `'YYYY-MM-DD' | null`（`null` 表示长期区域定价或无固定截止日的动态活动）。当浏览器本地日期超过 `expiresAt` 时，[`src/utils/promos.ts`](../src/utils/promos.ts) 自动将其判定为 `'expired'`；独立一级页签「区域限时优惠」将其移出有效列表并统一折叠归档至「已结束活动归档」供避坑参考，同时从「订阅与套餐」页签的卡片/表格内联优惠徽章中移除；距截止 `<= 30` 天自动标记 `'expiring_soon'` 倒计时。
  - `verifiedDate`: 最近人工核验日期（`YYYY-MM-DD`）；[`verify-data.mjs`](../scripts/verify-data.mjs) 会对超过 30 天未复核的在期活动发出告警。
  - `sourceUrl`: 必须为 `https://` 官方活动页或官方帮助文档地址。

### 1.5 `tokenization-rules.json` (`TokenizationRuleProfile[]`)
定义 **13 套** 多模态输入 → Token 换算规则基线（覆盖 10 大直连厂商及新旧视觉代际，**严禁在规则内硬编码 USD/CNY 单价**）：
- **核心识别与匹配**：
  - `id`: 全局唯一规则档案 ID（如 `openai-patch`、`anthropic-hires`、`google-gemini-3-4`）
  - `vendorId`: 须与 `vendor-mechanics.json` 对齐
  - `matchModelPatterns`: 按 `modelId` 正则匹配的具体型号/代际（如 `^claude-.*-(4\.[7-9]|[5-9])`）
  - `isDefaultForVendor`: 同厂商兜底默认规则标志
  - `accuracyTier`: `'exact_formula' | 'official_estimate' | 'heuristic_estimate'`
  - `syncMode`: `'auto_synced' | 'curated_monitored'`（区分 5 大可机读自动同步源与人工监控源）
- **5 大模态规则结构**：
  - `text`: `{ cjkTokensPerChar, enTokensPerWord, enTokensPerChar, codeTokensPerChar, notes }`
  - `image`: 按 `algorithm` 区分 `'openai_patch' | 'openai_tile' | 'anthropic_patch' | 'gemini_resolution' | 'gemini_legacy_tile' | 'qwen_patch'`
  - `audio`: `{ nativeSupported, tokensPerSecond, contextTokensPerSecond?, billingMultiplier?, billingBasis, notes }`
  - `video`: `{ nativeSupported, tokensPerFrameLow, tokensPerFrameHigh, audioTokensPerSecond, defaultFps, temporalMergeFactor?, agenticDiscountFactor?, notes }`
  - `pdf`: `{ mode, visualTokensPerPage: { low, medium, high }, includesExtractedText, notes }`
- **溯源与同步监测字段**：`officialDocsUrl`、`officialTokenizerUrl`、`monitorDocs: [{ id, label, url, format }]`、`verifiedDate`。

---

## 2. 自动生成数据层 (`src/data/generated/` 与 `public/data/`)

### 2.1 `pricing-catalog.json` (`PricingCatalog`)
- **顶层元数据**：
  - `generatedAt`: ISO 时间戳
  - `fx`: `{ base: 'USD', usdToCny: number, source: string, updatedAt: string }`（汇率拉取失败时回退上一份快照汇率或 `6.685`）
  - `stats`: `{ totalModels, countsByCategory, countsByVendor }`
  - `sources`: 4 个上游数据源本次抓取的状态、延迟毫秒数与记录数
- **`models[]` (`CatalogModel`)**：
  - `id`: 稳定主键 `${vendorId}:${modelId}`（全库唯一）
  - `category`: `'llm' | 'image' | 'video' | 'audio' | 'embedding'`
  - `billingUnit`: `'per_1m_tokens' | 'per_image' | 'per_second' | 'per_1m_chars' | 'per_minute' | 'per_1k_queries'`
  - `pricing` (**全字段统一为 USD**)：
    - Token 计量（每 1M tokens）：`input`, `output`, `cacheRead`, `cacheWrite`, `batchInput`, `batchOutput`, `inputAudio`, `outputAudio`, `inputImage`, `outputImage`
    - 专项计量：`perImage`（$/张）、`perImageTiers`（如 `{ "1K": 0.04, "2K": 0.06 }`）、`perSecond`（$/秒）、`perSecondTiers`（如 `{ "480p": ..., "720p": ..., "1080p": ..., "4k": ... }`）、`per1MChars`（$/1M 字符）、`perMinute`（$/分钟）、`per1KQueries`（$/1K 查询）、`searchPer1K`（$/1K 搜索）
  - `tiers[]`: `PriceTier[]` 长上下文阶梯（每项含 `thresholdTokens`, `label`, `input`, `output`, `cacheRead`, `cacheWrite`）
  - `openRouterDelta`: 直连与 OpenRouter 的价格对照 `{ openRouterId, input, output, diffInputPct, diffOutputPct }`
  - `peakMultiplier`: 峰时倍率（DeepSeek 为 `2`，其余为 `null`）
  - `scheduledAlert`: 模型级定时调价预警文案（如 Gemini 3.8/3.7/3.6 Flash 2027-01-01 翻倍预警）
  - `cacheStoragePerHour`: 显式缓存每百万 tokens 每小时存储费（USD）

### 2.2 `changelog.json` (`ChangelogEvent[]`) & 自动 Diff 规则
由 `generateChangelogDiff` 合并 `seed-changelog.json` + 历史 `auto_diff` 事件 + 本次比对新生成的 `auto_diff` 事件（以及 `sync-token-rules.mjs` 检测到的 Token 换算参数自动变更事件）：
- **幂等键设计**：
  - 新增模型：`auto-${today}-new-${next.id}`
  - 价格变动：`auto-${today}-${direction}-${next.id}-${oldIn}-${newIn}-${oldOut}-${newOut}`
  - 主力模型下线：`auto-${today}-removed-${prev.id}`（仅当 `prev.isFeatured === true` 时告警，避免海量冷门快照下线刷屏）
  - Token 换算规则变动：`auto-${today}-token-rule-${profileId}-${safeField}-${prevVal}-${nextVal}`（`eventType: 'mechanics_update'`）
- **噪音抑制阈值**：
  - 通用浮点容差 `> 1e-6` 且变动比例 `>= 0.5%` 才记为调价。
  - 对于 `nativeCurrency === 'CNY'` 的国内厂商（阿里云、火山、智谱、Kimi、MiniMax），上游按每日汇率折算 USD 时常有微小波动，因此额外过滤 `< 2.5%` 的变动，防止因汇率小幅波动每天产生虚假调价日志。

### 2.3 `source-health.json` (`SourceHealthReport`)
记录 [`check-sources.mjs`](../scripts/check-sources.mjs) 对 15 个官网定价页（`vendors[]`）与 14 份官方 Token 规则文档（`tokenDocs[]`）的探活结果：
- `status`:
  - `'reachable'`: HTTP 2xx/3xx
  - `'bot_protected'`: HTTP 403 / 429（页面存在但触发了 Cloudflare 等防爬拦截，非死链）
  - `'unreachable'`: HTTP >= 400（除 403/429 外）或请求超时（10s）/网络异常
- `fingerprint`: 去除 `<script>` 标签并归一化空白后前 40,000 字符的 SHA-256 摘要前 12 位。
- `contentChanged`: 本次 `fingerprint` 与上次记录的 `fingerprint` 不一致时置为 `true`。
- `tokenDocs[]` 额外包含 `syncMode`、`extractorStatus`（`'ok' | 'degraded' | 'not_applicable'`）、`ruleDriftDetected` 与 `driftSummary`。

### 2.4 `token-rules-catalog.json` (`TokenRulesCatalog`)
由 [`scripts/sync-token-rules.mjs`](../scripts/sync-token-rules.mjs) 按 **策略 A（混合自动同步）** 双写生成至 `src/data/generated/` 与 `public/data/`：
- `generatedAt`: ISO 同步时间戳
- `autoSyncedSources[]`: 5 大可机读官方规则源本次提取状态（`'ok' | 'degraded' | 'error'`）、延迟、提取摘要
- `driftAlerts[]`: 当官方提取数值偏离 `curated/tokenization-rules.json` 基线时记录 `{ profileId, field, curatedValue, upstreamValue, sourceUrl }`
- `profiles[]`: 同步更新数值后的全量 `TokenizationRuleProfile[]`（附带 `lastSyncedAt`、`extractorStatus`、`syncedFields`、`driftFromCurated`）

