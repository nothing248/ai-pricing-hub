import { useMemo, useState } from 'react';
import type { CatalogModel, CurrencyMode, SimulationScenario } from '../types/pricing.ts';
import { trackSimulatorPreset } from '../utils/analytics.ts';
import { calculateModelMonthlyCost } from '../utils/calculator.ts';
import { formatContextTokens, formatMoney } from '../utils/format.ts';

interface CostSimulatorProps {
  models: CatalogModel[];
  currency: CurrencyMode;
  usdToCny: number;
  selectedSimIds: string[];
  onToggleSimModel: (modelId: string) => void;
  importedInput?: { tokens: number; sourceLabel: string; revision: number } | null;
  onClearImportedInput?: () => void;
}

interface PresetScenario {
  id: string;
  label: string;
  desc: string;
  scenario: SimulationScenario;
}

const PRESET_SCENARIOS: PresetScenario[] = [
  {
    id: 'support',
    label: '高频客服对话',
    desc: '日均 5,000 次 · 入 3K / 出 400 · 50% 缓存',
    scenario: {
      requestsPerDay: 5000,
      avgInputTokens: 3000,
      avgOutputTokens: 400,
      cacheHitRatio: 0.5,
      cacheWriteRatio: 0.05,
      batchRatio: 0,
      peakHourRatio: 0.4,
      searchesPerRequest: 0,
    },
  },
  {
    id: 'coding_agent',
    label: 'AI 编程 Agent (90%缓存)',
    desc: '日均 600 次 · 入 45K / 出 1.5K · 90% 缓存命中',
    scenario: {
      requestsPerDay: 600,
      avgInputTokens: 45000,
      avgOutputTokens: 1500,
      cacheHitRatio: 0.9,
      cacheWriteRatio: 0.05,
      batchRatio: 0,
      peakHourRatio: 0.6,
      searchesPerRequest: 0,
    },
  },
  {
    id: 'long_doc',
    label: '长文档分析 (300K 阶梯)',
    desc: '日均 150 次 · 入 300K / 出 2K · 触发长上下文阶梯',
    scenario: {
      requestsPerDay: 150,
      avgInputTokens: 300000,
      avgOutputTokens: 2000,
      cacheHitRatio: 0.4,
      cacheWriteRatio: 0.1,
      batchRatio: 0,
      peakHourRatio: 0.5,
      searchesPerRequest: 0,
    },
  },
  {
    id: 'batch_eval',
    label: '离线批处理标注 (Batch)',
    desc: '日均 10,000 次 · 100% 异步 Batch + 60% 缓存',
    scenario: {
      requestsPerDay: 10000,
      avgInputTokens: 6000,
      avgOutputTokens: 600,
      cacheHitRatio: 0.6,
      cacheWriteRatio: 0.05,
      batchRatio: 1.0,
      peakHourRatio: 0,
      searchesPerRequest: 0,
    },
  },
  {
    id: 'light_research',
    label: '轻度个人研究',
    desc: '日均 40 次 · 入 8K / 出 1.2K · 对比 $20 月租拐点',
    scenario: {
      requestsPerDay: 40,
      avgInputTokens: 8000,
      avgOutputTokens: 1200,
      cacheHitRatio: 0.3,
      cacheWriteRatio: 0.1,
      batchRatio: 0,
      peakHourRatio: 0.5,
      searchesPerRequest: 0,
    },
  },
];

export function CostSimulator({
  models,
  currency,
  usdToCny,
  selectedSimIds,
  onToggleSimModel,
  importedInput,
  onClearImportedInput,
}: CostSimulatorProps) {
  const [scenario, setScenario] = useState<SimulationScenario>(() =>
    importedInput
      ? {
          ...PRESET_SCENARIOS[1].scenario,
          avgInputTokens: Math.max(100, Math.min(1_000_000, Math.round(importedInput.tokens))),
        }
      : PRESET_SCENARIOS[1].scenario,
  );
  const [activePreset, setActivePreset] = useState<string>(() => (importedInput ? 'custom' : 'coding_agent'));
  const [appliedRevision, setAppliedRevision] = useState<number>(() => importedInput?.revision ?? 0);
  const [modelSearch, setModelSearch] = useState<string>('');

  if (importedInput && importedInput.revision !== appliedRevision) {
    setAppliedRevision(importedInput.revision);
    setActivePreset('custom');
    setScenario((prev) => ({
      ...prev,
      avgInputTokens: Math.max(100, Math.min(1_000_000, Math.round(importedInput.tokens))),
    }));
  }

  const llmModels = useMemo(() => {
    return models.filter((m) => m.category === 'llm' && (m.pricing.input ?? 0) >= 0);
  }, [models]);

  const selectedModels = useMemo(() => {
    const idSet = new Set(selectedSimIds);
    return llmModels.filter((m) => idSet.has(m.id));
  }, [llmModels, selectedSimIds]);

  const simulationRows = useMemo(() => {
    const rows = selectedModels.map((m) => ({
      model: m,
      breakdown: calculateModelMonthlyCost(m, scenario),
    }));
    rows.sort((a, b) => a.breakdown.totalMonthlyUsd - b.breakdown.totalMonthlyUsd);
    return rows;
  }, [selectedModels, scenario]);

  const maxCost = Math.max(1, ...simulationRows.map((r) => r.breakdown.totalMonthlyUsd));
  const monthlyReqs = scenario.requestsPerDay * 30;
  const monthlyInputTokensM = (monthlyReqs * scenario.avgInputTokens) / 1_000_000;
  const monthlyOutputTokensM = (monthlyReqs * scenario.avgOutputTokens) / 1_000_000;

  const pickerModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    return llmModels
      .filter((m) => {
        if (!q) return m.isFeatured || selectedSimIds.includes(m.id);
        return `${m.name} ${m.vendorName} ${m.modelId}`.toLowerCase().includes(q);
      })
      .slice(0, 40);
  }, [llmModels, modelSearch, selectedSimIds]);

  const applyPreset = (preset: PresetScenario) => {
    setActivePreset(preset.id);
    setScenario(preset.scenario);
    trackSimulatorPreset(preset.id, preset.label);
  };

  return (
    <section aria-label="场景化月度成本模拟器">
      {/* Preset bar */}
      <div className="panel" style={{ padding: '12px 16px', marginBottom: '16px' }}>
        <div className="toolbar-row">
          <div className="chip-group">
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--ink-muted)' }}>
              典型业务场景模板：
            </span>
            {PRESET_SCENARIOS.map((p) => (
              <button
                key={p.id}
                id={`sim-preset-${p.id}`}
                type="button"
                className={`chip ${activePreset === p.id ? 'active' : ''}`}
                onClick={() => applyPreset(p)}
                title={p.desc}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="mono" style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
            月规模：{monthlyReqs.toLocaleString()} 次 · 入 {monthlyInputTokensM.toFixed(1)}M · 出{' '}
            {monthlyOutputTokensM.toFixed(1)}M Tokens
          </div>
        </div>
      </div>

      <div className="sim-layout">
        {/* Left Controls */}
        <div className="panel sim-controls">
          <h2 style={{ margin: 0, fontSize: '15px' }}>工作负载参数配置</h2>

          {importedInput && (
            <div className="sim-import-banner" role="status">
              <div style={{ fontSize: '12px', lineHeight: 1.45 }}>
                已从 <strong>Token 换算器</strong> 导入单次输入{' '}
                <strong className="mono">{importedInput.tokens.toLocaleString()} Tokens</strong>
                <div style={{ color: 'var(--ink-muted)', marginTop: '2px' }}>
                  测算基准：{importedInput.sourceLabel}
                </div>
              </div>
              {onClearImportedInput && (
                <button
                  id="btn-clear-sim-import"
                  type="button"
                  className="icon-btn"
                  style={{ padding: '3px 8px', fontSize: '11px' }}
                  onClick={onClearImportedInput}
                >
                  清除标记
                </button>
              )}
            </div>
          )}

          <div className="sim-field">
            <label htmlFor="sim-req-day">
              <span>每日请求量</span>
              <span className="mono">{scenario.requestsPerDay.toLocaleString()} 次/天</span>
            </label>
            <input
              id="sim-req-day"
              type="number"
              min={1}
              max={1000000}
              className="sim-num-input"
              value={scenario.requestsPerDay}
              onChange={(e) => {
                setActivePreset('custom');
                setScenario({ ...scenario, requestsPerDay: Math.max(0, Number(e.target.value) || 0) });
              }}
            />
          </div>

          <div className="sim-field">
            <label htmlFor="sim-input-tokens">
              <span>单次输入长度 (触发 100K/200K/272K 阶梯检测)</span>
              <span className="mono">{formatContextTokens(scenario.avgInputTokens)}</span>
            </label>
            <input
              id="sim-input-tokens"
              type="range"
              min={500}
              max={400000}
              step={500}
              value={scenario.avgInputTokens}
              onChange={(e) => {
                setActivePreset('custom');
                setScenario({ ...scenario, avgInputTokens: Number(e.target.value) });
              }}
            />
            <input
              type="number"
              min={100}
              max={1000000}
              step={500}
              className="sim-num-input"
              style={{ marginTop: '4px' }}
              value={scenario.avgInputTokens}
              onChange={(e) => {
                setActivePreset('custom');
                setScenario({ ...scenario, avgInputTokens: Math.max(0, Number(e.target.value) || 0) });
              }}
            />
          </div>

          <div className="sim-field">
            <label htmlFor="sim-output-tokens">
              <span>单次输出 Tokens (含思考推理)</span>
              <span className="mono">{scenario.avgOutputTokens.toLocaleString()}</span>
            </label>
            <input
              id="sim-output-tokens"
              type="range"
              min={100}
              max={16000}
              step={100}
              value={scenario.avgOutputTokens}
              onChange={(e) => {
                setActivePreset('custom');
                setScenario({ ...scenario, avgOutputTokens: Number(e.target.value) });
              }}
            />
          </div>

          <div className="sim-field">
            <label htmlFor="sim-cache-hit">
              <span>Prompt 缓存命中率</span>
              <span className="mono">{Math.round(scenario.cacheHitRatio * 100)}%</span>
            </label>
            <input
              id="sim-cache-hit"
              type="range"
              min={0}
              max={0.95}
              step={0.05}
              value={scenario.cacheHitRatio}
              onChange={(e) => {
                setActivePreset('custom');
                setScenario({ ...scenario, cacheHitRatio: Number(e.target.value) });
              }}
            />
          </div>

          <div className="sim-field">
            <label htmlFor="sim-cache-write">
              <span>显式缓存写入比例 (如 Anthropic 1.25x)</span>
              <span className="mono">{Math.round(scenario.cacheWriteRatio * 100)}%</span>
            </label>
            <input
              id="sim-cache-write"
              type="range"
              min={0}
              max={0.5}
              step={0.05}
              value={scenario.cacheWriteRatio}
              onChange={(e) => {
                setActivePreset('custom');
                setScenario({ ...scenario, cacheWriteRatio: Number(e.target.value) });
              }}
            />
          </div>

          <div className="sim-field">
            <label htmlFor="sim-batch-ratio">
              <span>离线 Batch 异步调用比例 (5折)</span>
              <span className="mono">{Math.round(scenario.batchRatio * 100)}%</span>
            </label>
            <input
              id="sim-batch-ratio"
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={scenario.batchRatio}
              onChange={(e) => {
                setActivePreset('custom');
                setScenario({ ...scenario, batchRatio: Number(e.target.value) });
              }}
            />
          </div>

          <div className="sim-field">
            <label htmlFor="sim-peak-ratio">
              <span>峰时调用占比 (专测 DeepSeek 工作日 2x 峰时)</span>
              <span className="mono">{Math.round(scenario.peakHourRatio * 100)}%</span>
            </label>
            <input
              id="sim-peak-ratio"
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={scenario.peakHourRatio}
              onChange={(e) => {
                setActivePreset('custom');
                setScenario({ ...scenario, peakHourRatio: Number(e.target.value) });
              }}
            />
          </div>

          {/* Model Selection Chips */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '12px' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '8px' }}>
              对比模型勾选 ({selectedModels.length} 款已选)
            </div>
            <input
              id="sim-model-search"
              type="search"
              className="sim-num-input"
              style={{ marginBottom: '8px', fontFamily: 'var(--font-sans)' }}
              placeholder="筛选加入更多模型..."
              value={modelSearch}
              onChange={(e) => setModelSearch(e.target.value)}
            />
            <div className="chip-group" style={{ maxHeight: '210px', overflowY: 'auto' }}>
              {pickerModels.map((m) => {
                const active = selectedSimIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`chip ${active ? 'active' : ''}`}
                    style={{ fontSize: '11px', padding: '4px 8px' }}
                    onClick={() => onToggleSimModel(m.id)}
                  >
                    {active ? '✓ ' : '+ '}
                    {m.name} ({m.vendorName})
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Visualization & Breakdown */}
        <div className="panel sim-results">
          <div className="toolbar-row">
            <div>
              <h2 style={{ margin: 0, fontSize: '16px' }}>月度预估费用横向对比（按总费用升序）</h2>
              <p style={{ margin: '3px 0 0', fontSize: '12px', color: 'var(--ink-muted)' }}>
                已自动计算长上下文阶梯跳档、Anthropic Batch+缓存叠加与 DeepSeek 峰谷加权
              </p>
            </div>

            <div className="legend-row">
              <span>
                <i className="legend-dot" style={{ background: 'var(--chart-base)' }} />
                未命中输入
              </span>
              <span>
                <i className="legend-dot" style={{ background: 'var(--chart-cache)' }} />
                缓存读取
              </span>
              <span>
                <i className="legend-dot" style={{ background: 'var(--chart-write)' }} />
                缓存写入
              </span>
              <span>
                <i className="legend-dot" style={{ background: 'var(--chart-output)' }} />
                输出推理
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {simulationRows.map(({ model, breakdown }) => {
              const total = breakdown.totalMonthlyUsd;
              const widthPct = (v: number) => `${Math.max(0, (v / maxCost) * 100).toFixed(2)}%`;

              return (
                <div key={model.id} className="bar-row">
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span>{model.name}</span>
                      {breakdown.appliedTierLabel && (
                        <span className="badge badge-warn">{breakdown.appliedTierLabel}</span>
                      )}
                      {breakdown.peakMultiplierApplied > 1 && (
                        <span className="badge badge-danger">
                          峰谷均摊 {breakdown.peakMultiplierApplied.toFixed(2)}x
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                      {model.vendorName} · 折合入 {formatMoney(breakdown.effectiveInputPer1MUsd, currency, usdToCny)}/1M
                    </div>
                  </div>

                  <div>
                    <div className="bar-track" title={`总计 ${formatMoney(total, currency, usdToCny)}/月`}>
                      <div className="bar-seg" style={{ width: widthPct(breakdown.baseInputUsd), background: 'var(--chart-base)' }} />
                      <div className="bar-seg" style={{ width: widthPct(breakdown.cacheReadUsd), background: 'var(--chart-cache)' }} />
                      <div className="bar-seg" style={{ width: widthPct(breakdown.cacheWriteUsd), background: 'var(--chart-write)' }} />
                      <div className="bar-seg" style={{ width: widthPct(breakdown.outputUsd), background: 'var(--chart-output)' }} />
                    </div>
                    <div className="mono" style={{ marginTop: '4px', fontSize: '11px', color: 'var(--ink-muted)' }}>
                      入 {formatMoney(breakdown.baseInputUsd + breakdown.cacheReadUsd + breakdown.cacheWriteUsd, currency, usdToCny)}{' '}
                      · 出 {formatMoney(breakdown.outputUsd, currency, usdToCny)}
                    </div>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div className="price-main" style={{ fontSize: '15px' }}>
                      {formatMoney(total, currency, usdToCny)}/月
                    </div>
                    <div className="price-sub mono">
                      {formatMoney(breakdown.perRequestUsd, currency, usdToCny)}/次
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Breakeven / Subscription vs API Advisory */}
          {simulationRows.length > 0 && (
            <div className="drawer-section" style={{ marginTop: '4px' }}>
              <h3>按量 API vs 订阅套餐拐点建议</h3>
              <div style={{ fontSize: '13px', color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                {simulationRows[0].breakdown.totalMonthlyUsd < 15 ? (
                  <div>
                    在当前轻中度用量下，最经济模型（<strong>{simulationRows[0].model.name}</strong>）按量 API 仅约{' '}
                    <strong className="mono">
                      {formatMoney(simulationRows[0].breakdown.totalMonthlyUsd, currency, usdToCny)}/月
                    </strong>
                    ，显著低于主流 $20（~¥134）或国内 ¥118–¥200 的 Coding Plan 月费，直接走按量 API 更划算且不受 5 小时限流窗约束。
                  </div>
                ) : (
                  <div>
                    当前工况月度 API 支出跨度为{' '}
                    <strong className="mono">
                      {formatMoney(simulationRows[0].breakdown.totalMonthlyUsd, currency, usdToCny)}
                    </strong>{' '}
                    ~{' '}
                    <strong className="mono">
                      {formatMoney(
                        simulationRows[simulationRows.length - 1].breakdown.totalMonthlyUsd,
                        currency,
                        usdToCny,
                      )}
                    </strong>
                    。若是<strong>个人交互式编码</strong>且每天持续使用，可对比「订阅与套餐」中的 Claude Max ($100)、ChatGPT Pro ($200) 或国内火山方舟/阿里云百炼/智谱 Coding Plan（需注意百炼与方舟套餐严禁用于外部脚本或 CI 流水线）。
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
