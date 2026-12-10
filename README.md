# AI 模型全平台定价与计费机制集成看板 (`ai-pricing-hub`)

一站式集成海外与国内主流大模型及云/聚合平台的 **API 实时价格、收费机制拆解、订阅/Coding Plan 套餐、区域限时优惠雷达、月度成本模拟器与自动更新监测流水线**。

- **在线看板**：[https://nothing248.github.io/ai-pricing-hub/](https://nothing248.github.io/ai-pricing-hub/)
- **公开数据源（JSON API）**：
  - 全量价格目录：[pricing-catalog.json](https://nothing248.github.io/ai-pricing-hub/data/pricing-catalog.json)
  - 调价日志与预警：[changelog.json](https://nothing248.github.io/ai-pricing-hub/data/changelog.json)
  - 官网探活指纹：[source-health.json](https://nothing248.github.io/ai-pricing-hub/data/source-health.json)

---

## 覆盖范围

- **海外官方 API**：OpenAI (GPT-6.2/6.1/Sora/Image/Realtime)、Anthropic (Claude Fable/Opus/Sonnet/Haiku)、Google Gemini API (Gemini 4/3.8/Veo/TTS/Embedding)、xAI (Grok 4.7/Imagine)
- **国内官方 API**：DeepSeek (V4 Pro/Flash 峰谷双轨)、阿里云百炼 (Qwen4-Max/35B/Wan3.0/HappyHorse)、火山引擎方舟 (Doubao Seed 2.1)、智谱 BigModel (GLM-5.4/Flash)、月之暗面 Kimi (K3.1 Pro)、MiniMax (M4/M3.1)
- **云与聚合平台**：AWS Bedrock、GCP Vertex AI、Azure AI Foundry、OpenRouter（含直连 vs OpenRouter 价差对比）
- **专项模态厂商**：ElevenLabs (TTS/STT)、Cohere (Embed/Rerank)、Voyage AI、Jina AI
- **订阅与 Coding Plan**：ChatGPT Go/Plus/Pro/Business、Claude Pro/Max/Ultra、Google AI Plus/Pro/Ultra、Grok Build (原 Cursor)、GitHub Copilot、百炼 Token Plan / Coding Plan、火山方舟 Agent Plan、智谱 GLM Coding Plan、Kimi Code、MiniMax Token Plan
- **区域限时优惠（独立模块）**：跟踪海外与国内官方一线直出及品牌硬件/运营商联名区域活动（如 Google AI Pro/Ultra 土耳其区新户折扣、高校学生免 1 年、ChatGPT Go 印度/东南亚新兴市场低价档、阿里云百炼大陆新客补贴、智谱 GLM 限时积分抵扣等），提供风控分级、按本地日期自动过期与默认折叠的「已结束活动避坑归档」

---

## Agent 交接与维护文档

如果本项目交由其他 AI Agent 或工程人员接手维护，请**优先阅读以下文档**：

| 文档 | 内容摘要 |
| :--- | :--- |
| [`AGENTS.md`](AGENTS.md) | **接手必读总入口**：技术栈约束、核心不变量、提交前验证门禁 |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | 数据流水线、目录地图、多源去重策略与成本模拟器数学公式 |
| [`docs/DATA_SCHEMA.md`](docs/DATA_SCHEMA.md) | `curated/` 与 `generated/` 全部 JSON Schema、字段枚举及 Diff 降噪阈值 |
| [`docs/OPERATIONS_RUNBOOK.md`](docs/OPERATIONS_RUNBOOK.md) | 新增厂商/模型/模态、页面指纹变更处置、2027-01-01 到期清理、区域限时优惠维护等 10 大 SOP |
| [`docs/HANDOVER_STATUS.md`](docs/HANDOVER_STATUS.md) | 当前线上基线快照、时间敏感调价日历、已知告警及演进路线 |

---

## 数据分层与自动更新机制

```text
上游实时源 (models.dev + LiteLLM + OpenRouter + open.er-api.com)
        │
        ▼  [npm run sync]
src/data/generated/pricing-catalog.json   (标准化多模态价格与汇率)
src/data/generated/changelog.json         (历史调价 Diff + 即将生效预警)
        │
官方定价页探活 (15 个厂商官方 URL + SHA-256 指纹)
        │
        ▼  [npm run check-sources]
src/data/generated/source-health.json     (HTTP 状态与页面变动信号)
        │
        +  src/data/curated/              (人工核验的缓存/Batch/阶梯/订阅与区域限时优惠校准层)
```

---

## 本地开发与维护命令

```bash
# 1. 安装依赖
npm install

# 2. 同步最新上游价格与实时汇率，并生成幂等 Diff 日志
npm run sync

# 3. 探测 15 个官方定价页可用性与页面内容指纹变化
npm run check-sources

# 4. 运行数据完整性校验、区域优惠过期校验与成本模拟器公式单元测试
npm run verify:data

# 5. 启动本地开发预览
npm run dev

# 6. 构建常规静态站点 (dist/) 或单文件离线 HTML (dist-standalone/)
npm run build
npm run build:standalone

# 7. 运行代码规范检查
npm run lint
```

---

## 自动更新与 GitHub Pages 部署说明

- 仓库：`https://github.com/nothing248/ai-pricing-hub`
- `.github/workflows/update-pricing.yml`：每日 **UTC 02:00（北京时间 10:00）** 自动运行同步、官网探活与校验，若检测到数据或页面指纹更新将自动提交回 `main`。
- `.github/workflows/deploy-pages.yml`：监听 `main` 分支推送以及 `Sync AI Pricing Data` 工作流完成事件（`workflow_run`），自动构建并部署到 GitHub Pages。
- 手动即时同步更新：
  ```bash
  gh workflow run update-pricing.yml --repo nothing248/ai-pricing-hub
  ```
