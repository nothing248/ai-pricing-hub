# AI 模型全平台定价与计费机制集成看板 (`ai-pricing-hub`)

一站式集成海外与国内主流大模型及云/聚合平台的 **API 实时价格、收费机制拆解、订阅/Coding Plan 套餐、月度成本模拟器与自动更新监测流水线**。

## 覆盖范围

- **海外官方 API**：OpenAI (GPT-6.2/6.1/Sora/Image/Realtime)、Anthropic (Claude Fable/Opus/Sonnet/Haiku)、Google Gemini API (Gemini 4/3.8/Veo/TTS/Embedding)、xAI (Grok 4.7/Imagine)
- **国内官方 API**：DeepSeek (V4 Pro/Flash 峰谷双轨)、阿里云百炼 (Qwen4-Max/35B/Wan3.0/HappyHorse)、火山引擎方舟 (Doubao Seed 2.1)、智谱 BigModel (GLM-5.4/Flash)、月之暗面 Kimi (K3.1 Pro)、MiniMax (M4/M3.1)
- **云与聚合平台**：AWS Bedrock、GCP Vertex AI、Azure AI Foundry、OpenRouter（含直连 vs OpenRouter 价差对比）
- **专项模态厂商**：ElevenLabs (TTS/STT)、Cohere (Embed/Rerank)、Voyage AI、Jina AI
- **订阅与 Coding Plan**：ChatGPT Go/Plus/Pro/Business、Claude Pro/Max/Ultra、Google AI Plus/Pro/Ultra、Grok Build (原 Cursor)、GitHub Copilot、百炼 Token Plan / Coding Plan、火山方舟 Agent Plan、智谱 GLM Coding Plan、Kimi Code、MiniMax Token Plan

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
        +  src/data/curated/              (人工核验的缓存/Batch/阶梯/订阅机制校准层)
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

# 4. 运行数据完整性校验与成本模拟器公式单元测试
npm run verify:data

# 5. 启动本地开发预览
npm run dev

# 6. 构建常规静态站点 (dist/) 或单文件离线 HTML (dist-standalone/)
npm run build
npm run build:standalone
```

---

## 推送到 GitHub 并开启自动更新与在线托管

1. 将本仓库推送至 GitHub（默认主分支 `main`）：
   ```bash
   git remote add origin https://github.com/<你的账号>/ai-pricing-hub.git
   git push -u origin main
   ```
2. 在 GitHub 仓库的 **Settings → Pages → Source** 中选择 **GitHub Actions**。
3. `.github/workflows/update-pricing.yml` 将于每日 **UTC 02:00（北京时间 10:00）** 自动拉取最新价格、检测官方定价页指纹并提交更新到仓库；每次推送或数据提交都会自动触发 `.github/workflows/deploy-pages.yml` 重新部署在线看板。
4. 如需手动校准厂商最新订阅档位或新增计费细则，直接编辑 `src/data/curated/` 下的 JSON 文件并运行 `npm run verify:data` 即可。
