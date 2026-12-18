# 交接基线状态、时间敏感待办与演进路线 (`HANDOVER_STATUS.md`)

## 1. 当前上线基线快照（截至 `2026-12-18` UTC）

- **GitHub 仓库**：`https://github.com/nothing248/ai-pricing-hub`（`main` 分支）
- **在线站点**：`https://nothing248.github.io/ai-pricing-hub/`（GitHub Pages `workflow` 模式，强制 HTTPS）
- **最新功能基线**：已新增 **「Token 换算器」**（多模态输入 → Token → 单次输入成本横评 + 策略 A 上游规则混合自动同步 + 一键带入成本模拟器），同步更新全部校验门禁与文档
- **数据集规模快照**：
  - 模型总数：**390+ 款**（覆盖 `llm`, `audio`, `embedding`, `image`, `video` 5 大模态）
  - 覆盖平台：**15 个**（10 家官方直连 + 3 家企业云 + OpenRouter 聚合 + 专项模态厂商）
  - 多模态 Token 换算规则：**13 套**（8 套支持 5 大机读官方文档自动同步 + 5 套人工核验与指纹监控；每日探活 14 份官方规则文档）
  - 订阅与 Coding Plan：**24 档**
  - 区域限时优惠：**12 条**（9 条在期/临期 + 3 条已结束避坑归档，独立一级页签展示并与「订阅与套餐」双向联动，按本地日期自动过期折叠）
  - 一级功能模块：**7 大页签**（API 比价表 / 计费机制矩阵 / 订阅与套餐 / 区域限时优惠 / Token 换算器 / 成本模拟器 / 调价日志与更新源）
  - 调价与规则日志：含人工基准 + 价目与 Token 换算规则自动 Diff
  - 实时汇率：每日自 `open.er-api.com` 自动同步
- **自动化运维状态**：
  - `Sync AI Pricing Data` (`update-pricing.yml`)：`active`，每日 UTC 02:00（北京时间 10:00）定时运行（含 `sync-pricing` + `sync-token-rules` + `check-sources` + `verify:data`）
  - `Deploy Pricing Dashboard to GitHub Pages` (`deploy-pages.yml`)：`active`，支持 `push` 与 `workflow_run` 自动级联重部署
  - 官方文档探活：同步覆盖 15 个官方定价页与 14 份官方 Token/多模态规则文档
- **访问统计（GA4）**：
  - 已集成 Google Analytics 4（默认生产衡量 ID `G-CMLYFPT35J`，经 `vite.config.ts` 构建期注入并由 `.github/workflows/deploy-pages.yml` 支持 `vars.VITE_GA_MEASUREMENT_ID` 覆盖/关闭）
  - 覆盖基础 PV/UV、7 大页签虚拟 `page_view` 及 8 类核心交互事件；`npm run dev` 与 `build:standalone` 单文件离线包默认自动禁用（详见 `OPERATIONS_RUNBOOK.md` 的 **SOP 10**）

---

## 2. 时间敏感待办清单（重要！）

以下日期节点对应各厂商已公布的政策变化，临近或到期后请按 [`OPERATIONS_RUNBOOK.md`](OPERATIONS_RUNBOOK.md) 进行核对与更新：

| 目标日期 | 涉及厂商与项目 | 待办事项与受影响文件 |
| :--- | :--- | :--- |
| **`2026-12-15`** | Google Gemini 4 Argon | 核实 Argon 是否已正式停止直调并全量路由至 Carbon；检查 `models.dev` 与 `vendor-mechanics.json` 描述。 |
| **`2026-12-24`** | 智谱 GLM-5.3-Flash (Coding Plan) | 11/24–12/24 期间 Flash 按原积分系数 50% 抵扣活动结束，核对官方是否公布新系数并更新 `subscriptions.json`；`regional-promos.json` 中的 `zhipu-glm-flash-50pct-promo` 将于次日自动折叠归档，需同步刷新状态。 |
| **`2026-12-31`** | OpenAI ChatGPT Business | Business 席位 Fast 模式按标准倍率计费的优惠期截止，核对新一年费率并更新 `subscriptions.json` 与 `regional-promos.json`（`chatgpt-business-fast-promo` 次日自动折叠归档）。 |
| **`2026-12-31`** | Google AI Pro 高校学生免费 1 年 | `regional-promos.json` 中 `google-ai-pro-student-1y` 申领截止（到期后前端自动归档），请按 `OPERATIONS_RUNBOOK.md` 的 **SOP 9** 核实 2027 年是否延期或上线新教育活动并刷新 `verifiedDate`。 |
| **`2027-01-01`** | **Google Gemini 3.8 / 3.7 / 3.6 Flash（高优）** | **过渡优惠结束，标准/Batch/缓存全面翻倍（$0.75/$3.75 → $1.50/$7.50，显式缓存存储 $0.50 → $1.00/1M/hr）**。请严格按 `OPERATIONS_RUNBOOK.md` 的 **SOP 5** 更新 `sync-pricing.mjs`、`vendor-mechanics.json` 与 `seed-changelog.json`。 |
| **`每 30 天（下次 2027-01-08）`** | **区域动态优惠定期复核** | `verify:data` 会对 `verifiedDate` 超过 30 天的在期活动（如土耳其区 Google AI Pro/Ultra、印度/东南亚 ChatGPT Go、阿里云百炼大陆新客补贴、GitHub Copilot Student 等 `expiresAt: null` 动态条目）发出告警；按 **SOP 9** 核验官网页并刷新 `verifiedDate`。 |

---

## 3. 已知非阻塞告警与说明

1. **GitHub Actions Runner Node 20 弃用提示**：
   - 部署日志会出现 `actions/checkout@v4`、`actions/setup-node@v4`、`actions/upload-artifact@v4` 基于 Node 20 被强制运行在 Node 24 上的非阻塞提示（当前全绿通过）。后续维护时可将 workflow 中的 action 升级至支持 Node 24 的最新版本（如 `v5`/`v6`）。
2. **Vite 构建 Chunk 体积提示**：
   - 由于 `src/data/generated/pricing-catalog.json`（397 款模型约 640 KB）直接静态导入打包以便离线单文件构建，常规 `vite build` 会提示主 JS bundle 超过 500 kB（实际 gzip 约 135 KB，加载很快，属于预期行为）。如需进一步极致优化，可改为常规构建动态 `fetch('./data/pricing-catalog.json')`（但需注意保留对 `VITE_SINGLEFILE=1` 内联模式的支持）。
3. **国内人民币原厂 API 折算精度**：
   - `models.dev` 与 `LiteLLM` 收录的阿里云百炼、火山方舟、智谱、Kimi、MiniMax 单价已按历史汇率折算为 USD；因此当实时人民币汇率波动时，页面换算成 CNY 与官方人民币标价可能存在 ±1% 左右微差。若未来需要 100% 精确人民币原价，可在校准层引入 `nativeInputCny` / `nativeOutputCny` 覆盖字段。

---

## 4. 后续推荐演进方向

- **历史价格趋势曲线**：在 `update-pricing.yml` 每日同步时追加轻量化快照（例如仅保留主流 30 款模型的每日输入/输出价格序列），在 `ModelDetailDrawer` 中绘制 90 天调价折线图。
- **Webhook 调价推送**：在 `update-pricing.yml` 检测到 `auto_diff` 新增或调价事件或 `source-health.json` 出现 `contentChanged: true` 时，通过 GitHub Secrets 配置 Feishu / Slack / Telegram Webhook 发送实时提醒。
- **国内垂直官网直采器**：针对阿里云百炼、火山方舟、智谱文档站增加轻量级专用解析脚本（Playwright 或 API JSON 抓取），减少对第三方聚合库收录延迟的依赖。
- **API 数据驻留溢价与国内双站对照**：在 [`src/utils/calculator.ts`](../src/utils/calculator.ts) 中增加可选的数据驻留（如欧盟/美国推理端点 `+10%`）溢价开关，并补充阿里云百炼、智谱（`bigmodel.cn` vs `z.ai`）、火山引擎（方舟 vs BytePlus）国内站与国际站 API 价差对照。
