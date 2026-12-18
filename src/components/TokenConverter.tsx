import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FileText,
  FileUp,
  Film,
  Image as ImageIcon,
  Mic,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type {
  CatalogModel,
  CurrencyMode,
  ImageDetailLevel,
  MultimodalInputPayload,
  PdfDensityLevel,
  PdfParseMode,
  TokenEstimateResult,
  TokenRulesCatalog,
  TokenizationRuleProfile,
} from '../types/pricing.ts';
import { trackTokenPreset } from '../utils/analytics.ts';
import { formatContextTokens, formatMoney } from '../utils/format.ts';
import { inspectImageFile, inspectMediaFile, inspectTextOrPdfFile } from '../utils/mediaInspector.ts';
import {
  ACCURACY_TIER_META,
  analyzeTextStats,
  evaluateModelMultimodalInput,
} from '../utils/tokenizer.ts';

interface TokenConverterProps {
  models: CatalogModel[];
  rulesCatalog: TokenRulesCatalog;
  currency: CurrencyMode;
  usdToCny: number;
  selectedModelIds: string[];
  onToggleModel: (modelId: string) => void;
  onSendToSimulator: (modelId: string, totalInputTokens: number, sourceLabel: string) => void;
  onOpenChangelog?: () => void;
}

type ResultViewMode = 'compare' | 'rules';
type SortMode = 'cost_asc' | 'tokens_asc' | 'vendor';

interface TokenPreset {
  id: string;
  label: string;
  desc: string;
  payload: MultimodalInputPayload;
}

const SAMPLE_MIXED_TEXT = `// 多模态 API 计费核对清单 (2026)
请对比以下三家接口的输入 Token 消耗：
1. OpenAI GPT-6.2 Sol：32×32 Patch 乘以 1.2×，超 272K 整单翻倍；
2. Anthropic Claude Sonnet 5.5：28×28 Patch 上限 4,784 tokens；
3. Google Gemini 4 Hydrogen：media_resolution 固定档位，视频 1 FPS。

async function calculateMonthlySpend(requestsPerDay: number, avgTokens: number) {
  return (requestsPerDay * 30 * avgTokens) / 1_000_000;
}`;

const IMAGE_SIZE_PRESETS: { label: string; width: number; height: number }[] = [
  { label: '512×512', width: 512, height: 512 },
  { label: '1024×1024', width: 1024, height: 1024 },
  { label: '1920×1080', width: 1920, height: 1080 },
  { label: '2560×1440', width: 2560, height: 1440 },
  { label: '4K (3840×2160)', width: 3840, height: 2160 },
  { label: 'A4 扫描', width: 1240, height: 1754 },
];

const TOKEN_PRESETS: TokenPreset[] = [
  {
    id: 'hires_screenshot',
    label: 'UI / 文档高清截图',
    desc: '3 张 1920×1080 (high) + 300 字提示词',
    payload: {
      text: { enabled: true, mode: 'counts', rawText: SAMPLE_MIXED_TEXT, cjkChars: 300, enWords: 40, codeChars: 0 },
      image: { enabled: true, count: 3, width: 1920, height: 1080, detail: 'high' },
      audio: { enabled: false, durationSec: 300, compareSttFallback: true },
      video: { enabled: false, durationSec: 60, fps: 1, detail: 'low', includeAudio: true, useAgenticMode: false },
      pdf: { enabled: false, pages: 10, density: 'standard', parseMode: 'multimodal', detail: 'medium' },
    },
  },
  {
    id: 'bilingual_long',
    label: '中英双语长文',
    desc: '5,000 汉字 + 1,000 英文词',
    payload: {
      text: { enabled: true, mode: 'counts', rawText: SAMPLE_MIXED_TEXT, cjkChars: 5000, enWords: 1000, codeChars: 400 },
      image: { enabled: false, count: 1, width: 1920, height: 1080, detail: 'high' },
      audio: { enabled: false, durationSec: 300, compareSttFallback: true },
      video: { enabled: false, durationSec: 60, fps: 1, detail: 'low', includeAudio: true, useAgenticMode: false },
      pdf: { enabled: false, pages: 10, density: 'standard', parseMode: 'multimodal', detail: 'medium' },
    },
  },
  {
    id: 'meeting_audio',
    label: '会议录音分析',
    desc: '30 分钟音频 + 500 字会议纪要指令',
    payload: {
      text: { enabled: true, mode: 'counts', rawText: SAMPLE_MIXED_TEXT, cjkChars: 500, enWords: 50, codeChars: 0 },
      image: { enabled: false, count: 1, width: 1920, height: 1080, detail: 'high' },
      audio: { enabled: true, durationSec: 1800, compareSttFallback: true },
      video: { enabled: false, durationSec: 60, fps: 1, detail: 'low', includeAudio: true, useAgenticMode: false },
      pdf: { enabled: false, pages: 10, density: 'standard', parseMode: 'multimodal', detail: 'medium' },
    },
  },
  {
    id: 'short_video',
    label: '短视频理解',
    desc: '3 分钟 1 FPS 视频含音轨 + 300 字提示词',
    payload: {
      text: { enabled: true, mode: 'counts', rawText: SAMPLE_MIXED_TEXT, cjkChars: 300, enWords: 30, codeChars: 0 },
      image: { enabled: false, count: 1, width: 1920, height: 1080, detail: 'high' },
      audio: { enabled: false, durationSec: 300, compareSttFallback: true },
      video: { enabled: true, durationSec: 180, fps: 1, detail: 'low', includeAudio: true, useAgenticMode: false },
      pdf: { enabled: false, pages: 10, density: 'standard', parseMode: 'multimodal', detail: 'medium' },
    },
  },
  {
    id: 'research_pdf',
    label: '研报 PDF 精读',
    desc: '30 页标准图文 PDF + 500 字分析指令',
    payload: {
      text: { enabled: true, mode: 'counts', rawText: SAMPLE_MIXED_TEXT, cjkChars: 500, enWords: 60, codeChars: 0 },
      image: { enabled: false, count: 1, width: 1920, height: 1080, detail: 'high' },
      audio: { enabled: false, durationSec: 300, compareSttFallback: true },
      video: { enabled: false, durationSec: 60, fps: 1, detail: 'low', includeAudio: true, useAgenticMode: false },
      pdf: { enabled: true, pages: 30, density: 'standard', parseMode: 'multimodal', detail: 'medium' },
    },
  },
];

function formatDurationMmSs(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}分${String(rem).padStart(2, '0')}秒`;
}

function summarizeImageRule(rule: TokenizationRuleProfile['image']): string {
  switch (rule.algorithm) {
    case 'openai_patch':
      return `${rule.patchSize}×${rule.patchSize} Patch × ${rule.multiplier}×（high 限 ${rule.highPatchBudget.toLocaleString()}，original 限 ${rule.originalPatchBudget.toLocaleString()}）`;
    case 'openai_tile':
      return `low 固定 ${rule.lowFixedTokens}；high 缩至短边 ${rule.shortSideTarget}px 后 ${rule.baseTokens} + ${rule.tileTokens}×(${rule.tileSize}px Tile)`;
    case 'anthropic_patch':
      return `${rule.patchSize}×${rule.patchSize} Patch，等比缩至长边 ≤${rule.maxEdge}px 且 ≤${rule.maxTokens.toLocaleString()} tok`;
    case 'gemini_resolution':
      return `media_resolution：low ${rule.low} / med ${rule.medium} / high ${rule.high} / ultra ${rule.ultraHigh}`;
    case 'gemini_legacy_tile':
      return `≤${rule.smallThreshold}px 固定 ${rule.tokensPerTile}；大图按 ${rule.tileSize}px Tile 每片 ${rule.tokensPerTile}`;
    case 'qwen_patch':
      return `${rule.patchSize}×${rule.patchSize} Patch，像素区间自适应缩放（+${rule.overheadTokens} 起）`;
  }
}

export function TokenConverter({
  models,
  rulesCatalog,
  currency,
  usdToCny,
  selectedModelIds,
  onToggleModel,
  onSendToSimulator,
  onOpenChangelog,
}: TokenConverterProps) {
  const [payload, setPayload] = useState<MultimodalInputPayload>(TOKEN_PRESETS[0].payload);
  const [activePreset, setActivePreset] = useState<string>(TOKEN_PRESETS[0].id);
  const [viewMode, setViewMode] = useState<ResultViewMode>('compare');
  const [sortMode, setSortMode] = useState<SortMode>('cost_asc');
  const [onlyNativeSupported, setOnlyNativeSupported] = useState(false);
  const [modelSearch, setModelSearch] = useState('');
  const [inspectNotice, setInspectNotice] = useState<Record<string, string>>({});

  const textFileRef = useRef<HTMLInputElement>(null);
  const imageFileRef = useRef<HTMLInputElement>(null);
  const audioFileRef = useRef<HTMLInputElement>(null);
  const videoFileRef = useRef<HTMLInputElement>(null);
  const pdfFileRef = useRef<HTMLInputElement>(null);

  const llmModels = useMemo(
    () => models.filter((m) => m.category === 'llm' && (m.pricing.input ?? 0) >= 0),
    [models],
  );

  const selectedModels = useMemo(() => {
    const idSet = new Set(selectedModelIds);
    return llmModels.filter((m) => idSet.has(m.id));
  }, [llmModels, selectedModelIds]);

  const pastedStats = useMemo(
    () => analyzeTextStats(payload.text.rawText),
    [payload.text.rawText],
  );

  const evaluatedRows = useMemo(() => {
    const items = selectedModels.map((model) => ({
      model,
      result: evaluateModelMultimodalInput(model, payload, rulesCatalog.profiles),
    }));

    const filtered = onlyNativeSupported
      ? items.filter((item) => item.result.nativeAllModalitiesSupported)
      : items;

    filtered.sort((a, b) => {
      if (sortMode === 'tokens_asc') {
        return a.result.totalInputTokens - b.result.totalInputTokens;
      }
      if (sortMode === 'vendor') {
        const cmp = a.model.vendorName.localeCompare(b.model.vendorName, 'zh-CN');
        if (cmp !== 0) return cmp;
        return a.result.singleRequestUsd - b.result.singleRequestUsd;
      }
      return a.result.singleRequestUsd - b.result.singleRequestUsd;
    });

    return filtered;
  }, [selectedModels, payload, rulesCatalog.profiles, onlyNativeSupported, sortMode]);

  const kpiStats = useMemo(() => {
    const valid = evaluatedRows.filter((r) => r.result.totalInputTokens > 0);
    if (valid.length === 0) {
      return {
        minTokens: 0,
        maxTokens: 0,
        spreadRatio: 1,
        minCost: 0,
        maxCost: 0,
        warningTotal: 0,
        nativeCount: evaluatedRows.filter((r) => r.result.nativeAllModalitiesSupported).length,
      };
    }
    const tokenCounts = valid.map((r) => r.result.totalInputTokens);
    const costs = valid.map((r) => r.result.singleRequestUsd);
    const minTokens = Math.min(...tokenCounts);
    const maxTokens = Math.max(...tokenCounts);
    const minCost = Math.min(...costs);
    const maxCost = Math.max(...costs);
    const warningTotal = valid.reduce((acc, r) => acc + r.result.warnings.length, 0);
    const nativeCount = valid.filter((r) => r.result.nativeAllModalitiesSupported).length;
    return {
      minTokens,
      maxTokens,
      spreadRatio: minTokens > 0 ? maxTokens / minTokens : 1,
      minCost,
      maxCost,
      warningTotal,
      nativeCount,
    };
  }, [evaluatedRows]);

  const activeModalityLabels = useMemo(() => {
    const tags: string[] = [];
    if (payload.text.enabled) {
      tags.push(
        payload.text.mode === 'paste'
          ? `文本 ${pastedStats.totalChars} 字`
          : `文本 ${payload.text.cjkChars}中+${payload.text.enWords}词`,
      );
    }
    if (payload.image.enabled) {
      tags.push(`${payload.image.count}图 ${payload.image.width}×${payload.image.height}`);
    }
    if (payload.audio.enabled) {
      tags.push(`音频 ${formatDurationMmSs(payload.audio.durationSec)}`);
    }
    if (payload.video.enabled) {
      tags.push(`视频 ${formatDurationMmSs(payload.video.durationSec)}@${payload.video.fps}fps`);
    }
    if (payload.pdf.enabled) {
      tags.push(`PDF ${payload.pdf.pages}页`);
    }
    return tags;
  }, [payload, pastedStats.totalChars]);

  const insightData = useMemo(() => {
    const active = evaluatedRows.filter((r) => r.result.totalInputTokens > 0);
    if (active.length === 0) return null;
    const byCost = [...active].sort((a, b) => a.result.singleRequestUsd - b.result.singleRequestUsd);
    const byTokens = [...active].sort((a, b) => a.result.totalInputTokens - b.result.totalInputTokens);
    return {
      cheapest: byCost[0],
      leanest: byTokens[0],
    };
  }, [evaluatedRows]);

  const pickerModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    return llmModels
      .filter((m) => {
        if (!q) return m.isFeatured || selectedModelIds.includes(m.id);
        return `${m.name} ${m.vendorName} ${m.modelId}`.toLowerCase().includes(q);
      })
      .slice(0, 42);
  }, [llmModels, modelSearch, selectedModelIds]);

  const maxTokensBar = Math.max(1, ...evaluatedRows.map((r) => r.result.totalInputTokens));
  const autoSyncedCount = rulesCatalog.profiles.filter((p) => p.syncMode === 'auto_synced').length;
  const monitoredCount = rulesCatalog.profiles.length - autoSyncedCount;

  const applyPreset = (preset: TokenPreset) => {
    setActivePreset(preset.id);
    setPayload(preset.payload);
    setInspectNotice({});
    trackTokenPreset(preset.id, preset.label);
  };

  const handleInspectFile = async (kind: 'text' | 'image' | 'audio' | 'video' | 'pdf', file: File | undefined) => {
    if (!file) return;
    setActivePreset('custom');
    try {
      if (kind === 'image') {
        const res = await inspectImageFile(file);
        setPayload((prev) => ({
          ...prev,
          image: { ...prev.image, enabled: true, width: res.width, height: res.height },
        }));
        setInspectNotice((prev) => ({
          ...prev,
          image: `已本地读取 ${res.fileName}：${res.width}×${res.height} px`,
        }));
      } else if (kind === 'audio') {
        const res = await inspectMediaFile(file, 'audio');
        setPayload((prev) => ({
          ...prev,
          audio: { ...prev.audio, enabled: true, durationSec: Math.max(1, res.durationSec) },
        }));
        setInspectNotice((prev) => ({
          ...prev,
          audio: `已本地读取 ${res.fileName}：时长 ${formatDurationMmSs(res.durationSec)}`,
        }));
      } else if (kind === 'video') {
        const res = await inspectMediaFile(file, 'video');
        setPayload((prev) => ({
          ...prev,
          video: { ...prev.video, enabled: true, durationSec: Math.max(1, res.durationSec) },
        }));
        setInspectNotice((prev) => ({
          ...prev,
          video: `已本地读取 ${res.fileName}：时长 ${formatDurationMmSs(res.durationSec)}${res.width && res.height ? ` (${res.width}×${res.height})` : ''}`,
        }));
      } else if (kind === 'text') {
        const res = await inspectTextOrPdfFile(file);
        if (res.kind === 'text' && res.textContent !== undefined) {
          setPayload((prev) => ({
            ...prev,
            text: { ...prev.text, enabled: true, mode: 'paste', rawText: res.textContent ?? '' },
          }));
          setInspectNotice((prev) => ({
            ...prev,
            text: res.note || `已本地载入 ${res.fileName}（${(res.textContent ?? '').length.toLocaleString()} 字符）`,
          }));
        }
      } else if (kind === 'pdf') {
        const res = await inspectTextOrPdfFile(file);
        if (res.kind === 'pdf') {
          if (res.estimatedPages) {
            setPayload((prev) => ({
              ...prev,
              pdf: { ...prev.pdf, enabled: true, pages: res.estimatedPages ?? prev.pdf.pages },
            }));
          }
          setInspectNotice((prev) => ({
            ...prev,
            pdf: res.note || `已扫描 ${res.fileName}`,
          }));
        }
      }
    } catch (err) {
      setInspectNotice((prev) => ({
        ...prev,
        [kind]: err instanceof Error ? err.message : '本地读取失败，请手动填写参数',
      }));
    }
  };

  return (
    <section aria-label="多模态输入 Token 换算与跨厂商计费标准对照">
      {/* KPI Strip */}
      <div className="kpi-strip">
        <div className="kpi-card">
          <div className="kpi-label">当前输入载荷</div>
          <div className="kpi-value" style={{ fontSize: '15px' }}>
            {activeModalityLabels.length > 0 ? activeModalityLabels.join(' + ') : '未启用任何模态'}
          </div>
          <div className="kpi-sub">
            覆盖 {rulesCatalog.profiles.length} 套规则（{autoSyncedCount} 自动同步 · {monitoredCount} 监控）
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Token 跨厂极值倍数</div>
          <div className="kpi-value">{kpiStats.spreadRatio.toFixed(2)}×</div>
          <div className="kpi-sub mono">
            {kpiStats.minTokens.toLocaleString()} ~ {kpiStats.maxTokens.toLocaleString()} tokens
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">单次输入成本跨度</div>
          <div className="kpi-value" style={{ color: 'var(--accent)' }}>
            {formatMoney(kpiStats.minCost, currency, usdToCny)} ~ {formatMoney(kpiStats.maxCost, currency, usdToCny)}
          </div>
          <div className="kpi-sub mono">
            每千次 {formatMoney(kpiStats.minCost * 1000, currency, usdToCny)} 起
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">隐性计费 / 超限告警</div>
          <div
            className="kpi-value"
            style={kpiStats.warningTotal > 0 ? { color: 'var(--warn)' } : { color: 'var(--good)' }}
          >
            {kpiStats.warningTotal} 项提示
          </div>
          <div className="kpi-sub">
            {kpiStats.nativeCount}/{evaluatedRows.length} 款模型原生支持全部所选模态
          </div>
        </div>
      </div>

      {/* Drift Alert Banner */}
      {rulesCatalog.driftAlerts.length > 0 && (
        <div className="alert-banner" role="region" aria-label="Token 规则漂移提醒">
          <div className="alert-banner-left">
            <AlertTriangle size={16} />
            <span>
              <strong>上游文档参数漂移（已自动按策略 A 同步）：</strong>
              {rulesCatalog.driftAlerts
                .map((d) => `${d.profileId}.${d.field} (${d.curatedValue} → ${d.upstreamValue})`)
                .join('；')}
            </span>
          </div>
          {onOpenChangelog && (
            <button
              id="btn-token-drift-changelog"
              type="button"
              className="alert-link-btn"
              onClick={onOpenChangelog}
            >
              查看同步监控 →
            </button>
          )}
        </div>
      )}

      {/* Preset Bar */}
      <div className="panel" style={{ padding: '12px 16px', marginBottom: '16px' }}>
        <div className="toolbar-row">
          <div className="chip-group">
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--ink-muted)' }}>
              典型输入组合模板：
            </span>
            {TOKEN_PRESETS.map((p) => (
              <button
                key={p.id}
                id={`tok-preset-${p.id}`}
                type="button"
                className={`chip ${activePreset === p.id ? 'active' : ''}`}
                onClick={() => applyPreset(p)}
                title={p.desc}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
            规则同步时间：{rulesCatalog.generatedAt.slice(0, 16).replace('T', ' ')} UTC
          </div>
        </div>
      </div>

      <div className="tok-layout">
        {/* Left: Multimodal Payload Controls + Model Picker */}
        <div className="panel tok-controls">
          <div className="toolbar-row" style={{ marginBottom: '2px' }}>
            <h2 style={{ margin: 0, fontSize: '15px' }}>输入素材配置</h2>
            <span style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>本地读取·零上传</span>
          </div>

          {/* 1. Text Modality */}
          <div className={`tok-mod-card ${payload.text.enabled ? 'enabled' : ''}`}>
            <div className="tok-mod-head">
              <label className="tok-mod-toggle">
                <input
                  id="tok-toggle-text"
                  type="checkbox"
                  checked={payload.text.enabled}
                  onChange={(e) => {
                    setActivePreset('custom');
                    setPayload({ ...payload, text: { ...payload.text, enabled: e.target.checked } });
                  }}
                />
                <FileText size={14} />
                <span>文本（中 / 英 / 代码）</span>
              </label>

              <button
                type="button"
                className="tok-file-btn"
                onClick={() => textFileRef.current?.click()}
                title="仅在浏览器本地读取文本字数，绝不上传"
              >
                <FileUp size={12} /> 读取文本文件
              </button>
              <input
                ref={textFileRef}
                type="file"
                accept=".txt,.md,.json,.csv,.ts,.tsx,.js,.py,.html,.yaml,.yml"
                hidden
                onChange={(e) => {
                  handleInspectFile('text', e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>

            {payload.text.enabled && (
              <div className="tok-mod-body">
                <div className="toolbar-row">
                  <div className="segmented">
                    <button
                      id="tok-text-mode-counts"
                      type="button"
                      className={payload.text.mode === 'counts' ? 'active' : ''}
                      onClick={() => {
                        setActivePreset('custom');
                        setPayload({ ...payload, text: { ...payload.text, mode: 'counts' } });
                      }}
                    >
                      按字数估算
                    </button>
                    <button
                      id="tok-text-mode-paste"
                      type="button"
                      className={payload.text.mode === 'paste' ? 'active' : ''}
                      onClick={() => {
                        setActivePreset('custom');
                        setPayload({ ...payload, text: { ...payload.text, mode: 'paste' } });
                      }}
                    >
                      直接粘贴原文
                    </button>
                  </div>

                  {payload.text.mode === 'paste' && (
                    <button
                      type="button"
                      className="chip"
                      style={{ fontSize: '11px', padding: '3px 8px' }}
                      onClick={() => {
                        setActivePreset('custom');
                        setPayload({ ...payload, text: { ...payload.text, rawText: SAMPLE_MIXED_TEXT } });
                      }}
                    >
                      填入示例
                    </button>
                  )}
                </div>

                {payload.text.mode === 'paste' ? (
                  <div>
                    <textarea
                      id="tok-text-paste-area"
                      className="tok-textarea"
                      rows={4}
                      value={payload.text.rawText}
                      placeholder="在此粘贴中英文段落、Prompt 或代码（完全本地计算）..."
                      onChange={(e) => {
                        setActivePreset('custom');
                        setPayload({ ...payload, text: { ...payload.text, rawText: e.target.value } });
                      }}
                    />
                    <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)', marginTop: '4px' }}>
                      汉字 {pastedStats.cjkChars.toLocaleString()} · 英文词 {pastedStats.enWords.toLocaleString()} · 符号 {pastedStats.codeSymbols.toLocaleString()} · 总字符 {pastedStats.totalChars.toLocaleString()}
                    </div>
                  </div>
                ) : (
                  <div className="tok-num-grid">
                    <div className="sim-field">
                      <label htmlFor="tok-cjk-chars">
                        <span>中文汉字</span>
                      </label>
                      <input
                        id="tok-cjk-chars"
                        type="number"
                        min={0}
                        max={2000000}
                        step={100}
                        className="sim-num-input"
                        value={payload.text.cjkChars}
                        onChange={(e) => {
                          setActivePreset('custom');
                          setPayload({
                            ...payload,
                            text: { ...payload.text, cjkChars: Math.max(0, Number(e.target.value) || 0) },
                          });
                        }}
                      />
                    </div>
                    <div className="sim-field">
                      <label htmlFor="tok-en-words">
                        <span>英文单词</span>
                      </label>
                      <input
                        id="tok-en-words"
                        type="number"
                        min={0}
                        max={1000000}
                        step={50}
                        className="sim-num-input"
                        value={payload.text.enWords}
                        onChange={(e) => {
                          setActivePreset('custom');
                          setPayload({
                            ...payload,
                            text: { ...payload.text, enWords: Math.max(0, Number(e.target.value) || 0) },
                          });
                        }}
                      />
                    </div>
                    <div className="sim-field">
                      <label htmlFor="tok-code-chars">
                        <span>代码字符</span>
                      </label>
                      <input
                        id="tok-code-chars"
                        type="number"
                        min={0}
                        max={1000000}
                        step={100}
                        className="sim-num-input"
                        value={payload.text.codeChars}
                        onChange={(e) => {
                          setActivePreset('custom');
                          setPayload({
                            ...payload,
                            text: { ...payload.text, codeChars: Math.max(0, Number(e.target.value) || 0) },
                          });
                        }}
                      />
                    </div>
                  </div>
                )}

                {inspectNotice.text && <div className="tok-inspect-note">{inspectNotice.text}</div>}
              </div>
            )}
          </div>

          {/* 2. Image Modality */}
          <div className={`tok-mod-card ${payload.image.enabled ? 'enabled' : ''}`}>
            <div className="tok-mod-head">
              <label className="tok-mod-toggle">
                <input
                  id="tok-toggle-image"
                  type="checkbox"
                  checked={payload.image.enabled}
                  onChange={(e) => {
                    setActivePreset('custom');
                    setPayload({ ...payload, image: { ...payload.image, enabled: e.target.checked } });
                  }}
                />
                <ImageIcon size={14} />
                <span>图片（分辨率 × 张数）</span>
              </label>

              <button
                type="button"
                className="tok-file-btn"
                onClick={() => imageFileRef.current?.click()}
                title="仅读取图片本地宽高像素，不上传"
              >
                <FileUp size={12} /> 读取图片尺寸
              </button>
              <input
                ref={imageFileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  handleInspectFile('image', e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>

            {payload.image.enabled && (
              <div className="tok-mod-body">
                <div className="chip-group">
                  {IMAGE_SIZE_PRESETS.map((sz) => (
                    <button
                      key={sz.label}
                      type="button"
                      className={`chip ${payload.image.width === sz.width && payload.image.height === sz.height ? 'active' : ''}`}
                      style={{ fontSize: '11px', padding: '3px 7px' }}
                      onClick={() => {
                        setActivePreset('custom');
                        setPayload({
                          ...payload,
                          image: { ...payload.image, width: sz.width, height: sz.height },
                        });
                      }}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>

                <div className="tok-num-grid">
                  <div className="sim-field">
                    <label htmlFor="tok-img-w">
                      <span>宽 (px)</span>
                    </label>
                    <input
                      id="tok-img-w"
                      type="number"
                      min={1}
                      max={20000}
                      className="sim-num-input"
                      value={payload.image.width}
                      onChange={(e) => {
                        setActivePreset('custom');
                        setPayload({
                          ...payload,
                          image: { ...payload.image, width: Math.max(1, Number(e.target.value) || 1) },
                        });
                      }}
                    />
                  </div>
                  <div className="sim-field">
                    <label htmlFor="tok-img-h">
                      <span>高 (px)</span>
                    </label>
                    <input
                      id="tok-img-h"
                      type="number"
                      min={1}
                      max={20000}
                      className="sim-num-input"
                      value={payload.image.height}
                      onChange={(e) => {
                        setActivePreset('custom');
                        setPayload({
                          ...payload,
                          image: { ...payload.image, height: Math.max(1, Number(e.target.value) || 1) },
                        });
                      }}
                    />
                  </div>
                  <div className="sim-field">
                    <label htmlFor="tok-img-count">
                      <span>张数</span>
                    </label>
                    <input
                      id="tok-img-count"
                      type="number"
                      min={1}
                      max={600}
                      className="sim-num-input"
                      value={payload.image.count}
                      onChange={(e) => {
                        setActivePreset('custom');
                        setPayload({
                          ...payload,
                          image: { ...payload.image, count: Math.max(1, Number(e.target.value) || 1) },
                        });
                      }}
                    />
                  </div>
                </div>

                <div className="sim-field">
                  <label>
                    <span>detail / media_resolution 档位</span>
                  </label>
                  <div className="segmented" style={{ width: '100%' }}>
                    {(
                      [
                        { id: 'low', label: 'low' },
                        { id: 'medium', label: 'medium' },
                        { id: 'high', label: 'high' },
                        { id: 'original', label: 'original/ultra' },
                      ] as { id: ImageDetailLevel; label: string }[]
                    ).map((d) => (
                      <button
                        key={d.id}
                        id={`tok-img-detail-${d.id}`}
                        type="button"
                        style={{ flex: 1 }}
                        className={payload.image.detail === d.id ? 'active' : ''}
                        onClick={() => {
                          setActivePreset('custom');
                          setPayload({ ...payload, image: { ...payload.image, detail: d.id } });
                        }}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                {inspectNotice.image && <div className="tok-inspect-note">{inspectNotice.image}</div>}
              </div>
            )}
          </div>

          {/* 3. Audio Modality */}
          <div className={`tok-mod-card ${payload.audio.enabled ? 'enabled' : ''}`}>
            <div className="tok-mod-head">
              <label className="tok-mod-toggle">
                <input
                  id="tok-toggle-audio"
                  type="checkbox"
                  checked={payload.audio.enabled}
                  onChange={(e) => {
                    setActivePreset('custom');
                    setPayload({ ...payload, audio: { ...payload.audio, enabled: e.target.checked } });
                  }}
                />
                <Mic size={14} />
                <span>音频（时长与 STT 对照）</span>
              </label>

              <button
                type="button"
                className="tok-file-btn"
                onClick={() => audioFileRef.current?.click()}
                title="仅读取音频本地时长，不上传"
              >
                <FileUp size={12} /> 读取音频时长
              </button>
              <input
                ref={audioFileRef}
                type="file"
                accept="audio/*"
                hidden
                onChange={(e) => {
                  handleInspectFile('audio', e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>

            {payload.audio.enabled && (
              <div className="tok-mod-body">
                <div className="chip-group">
                  {[
                    { label: '30秒', sec: 30 },
                    { label: '3分钟', sec: 180 },
                    { label: '10分钟', sec: 600 },
                    { label: '30分钟', sec: 1800 },
                    { label: '60分钟', sec: 3600 },
                  ].map((d) => (
                    <button
                      key={d.sec}
                      type="button"
                      className={`chip ${payload.audio.durationSec === d.sec ? 'active' : ''}`}
                      style={{ fontSize: '11px', padding: '3px 7px' }}
                      onClick={() => {
                        setActivePreset('custom');
                        setPayload({ ...payload, audio: { ...payload.audio, durationSec: d.sec } });
                      }}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>

                <div className="sim-field">
                  <label htmlFor="tok-audio-sec">
                    <span>音频时长（秒）</span>
                    <span className="mono">{formatDurationMmSs(payload.audio.durationSec)}</span>
                  </label>
                  <input
                    id="tok-audio-sec"
                    type="number"
                    min={1}
                    max={43200}
                    step={10}
                    className="sim-num-input"
                    value={payload.audio.durationSec}
                    onChange={(e) => {
                      setActivePreset('custom');
                      setPayload({
                        ...payload,
                        audio: { ...payload.audio, durationSec: Math.max(1, Number(e.target.value) || 1) },
                      });
                    }}
                  />
                </div>

                <label className="tok-check-row">
                  <input
                    type="checkbox"
                    checked={payload.audio.compareSttFallback}
                    onChange={(e) => {
                      setActivePreset('custom');
                      setPayload({
                        ...payload,
                        audio: { ...payload.audio, compareSttFallback: e.target.checked },
                      });
                    }}
                  />
                  <span>非原生音频模型按 STT ($0.006/分) + 转写文本等效对照</span>
                </label>

                {inspectNotice.audio && <div className="tok-inspect-note">{inspectNotice.audio}</div>}
              </div>
            )}
          </div>

          {/* 4. Video Modality */}
          <div className={`tok-mod-card ${payload.video.enabled ? 'enabled' : ''}`}>
            <div className="tok-mod-head">
              <label className="tok-mod-toggle">
                <input
                  id="tok-toggle-video"
                  type="checkbox"
                  checked={payload.video.enabled}
                  onChange={(e) => {
                    setActivePreset('custom');
                    setPayload({ ...payload, video: { ...payload.video, enabled: e.target.checked } });
                  }}
                />
                <Film size={14} />
                <span>视频（时长 / 帧率 / 清晰度）</span>
              </label>

              <button
                type="button"
                className="tok-file-btn"
                onClick={() => videoFileRef.current?.click()}
                title="仅读取视频本地时长与分辨率，不上传"
              >
                <FileUp size={12} /> 读取视频时长
              </button>
              <input
                ref={videoFileRef}
                type="file"
                accept="video/*"
                hidden
                onChange={(e) => {
                  handleInspectFile('video', e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>

            {payload.video.enabled && (
              <div className="tok-mod-body">
                <div className="tok-num-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <div className="sim-field">
                    <label htmlFor="tok-video-sec">
                      <span>视频时长（秒）</span>
                      <span className="mono">{formatDurationMmSs(payload.video.durationSec)}</span>
                    </label>
                    <input
                      id="tok-video-sec"
                      type="number"
                      min={1}
                      max={10800}
                      step={5}
                      className="sim-num-input"
                      value={payload.video.durationSec}
                      onChange={(e) => {
                        setActivePreset('custom');
                        setPayload({
                          ...payload,
                          video: { ...payload.video, durationSec: Math.max(1, Number(e.target.value) || 1) },
                        });
                      }}
                    />
                  </div>
                  <div className="sim-field">
                    <label htmlFor="tok-video-fps">
                      <span>抽帧率 (FPS)</span>
                    </label>
                    <select
                      id="tok-video-fps"
                      className="sim-num-input"
                      value={payload.video.fps}
                      onChange={(e) => {
                        setActivePreset('custom');
                        setPayload({ ...payload, video: { ...payload.video, fps: Number(e.target.value) } });
                      }}
                    >
                      <option value={0.5}>0.5 FPS（每2秒1帧）</option>
                      <option value={1}>1 FPS（官方默认）</option>
                      <option value={2}>2 FPS（高频动作）</option>
                    </select>
                  </div>
                </div>

                <div className="segmented" style={{ width: '100%' }}>
                  <button
                    type="button"
                    style={{ flex: 1 }}
                    className={payload.video.detail === 'low' ? 'active' : ''}
                    onClick={() => {
                      setActivePreset('custom');
                      setPayload({ ...payload, video: { ...payload.video, detail: 'low' } });
                    }}
                  >
                    常规动作 (low/med)
                  </button>
                  <button
                    type="button"
                    style={{ flex: 1 }}
                    className={payload.video.detail === 'high' ? 'active' : ''}
                    onClick={() => {
                      setActivePreset('custom');
                      setPayload({ ...payload, video: { ...payload.video, detail: 'high' } });
                    }}
                  >
                    密集文字 OCR (high)
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label className="tok-check-row">
                    <input
                      type="checkbox"
                      checked={payload.video.includeAudio}
                      onChange={(e) => {
                        setActivePreset('custom');
                        setPayload({
                          ...payload,
                          video: { ...payload.video, includeAudio: e.target.checked },
                        });
                      }}
                    />
                    <span>含同步音轨</span>
                  </label>
                  <label className="tok-check-row">
                    <input
                      type="checkbox"
                      checked={payload.video.useAgenticMode}
                      onChange={(e) => {
                        setActivePreset('custom');
                        setPayload({
                          ...payload,
                          video: { ...payload.video, useAgenticMode: e.target.checked },
                        });
                      }}
                    />
                    <span>模拟 Gemini Agentic 动态按需加载（长视频省 ~88%）</span>
                  </label>
                </div>

                {inspectNotice.video && <div className="tok-inspect-note">{inspectNotice.video}</div>}
              </div>
            )}
          </div>

          {/* 5. PDF / Document Modality */}
          <div className={`tok-mod-card ${payload.pdf.enabled ? 'enabled' : ''}`}>
            <div className="tok-mod-head">
              <label className="tok-mod-toggle">
                <input
                  id="tok-toggle-pdf"
                  type="checkbox"
                  checked={payload.pdf.enabled}
                  onChange={(e) => {
                    setActivePreset('custom');
                    setPayload({ ...payload, pdf: { ...payload.pdf, enabled: e.target.checked } });
                  }}
                />
                <FileText size={14} />
                <span>PDF / 文档（页数与解析模式）</span>
              </label>

              <button
                type="button"
                className="tok-file-btn"
                onClick={() => pdfFileRef.current?.click()}
                title="仅在本地扫描 PDF 页数字典，不上传文件"
              >
                <FileUp size={12} /> 读取 PDF 页数
              </button>
              <input
                ref={pdfFileRef}
                type="file"
                accept=".pdf,application/pdf"
                hidden
                onChange={(e) => {
                  handleInspectFile('pdf', e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>

            {payload.pdf.enabled && (
              <div className="tok-mod-body">
                <div className="tok-num-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <div className="sim-field">
                    <label htmlFor="tok-pdf-pages">
                      <span>总页数</span>
                    </label>
                    <input
                      id="tok-pdf-pages"
                      type="number"
                      min={1}
                      max={600}
                      className="sim-num-input"
                      value={payload.pdf.pages}
                      onChange={(e) => {
                        setActivePreset('custom');
                        setPayload({
                          ...payload,
                          pdf: { ...payload.pdf, pages: Math.max(1, Number(e.target.value) || 1) },
                        });
                      }}
                    />
                  </div>
                  <div className="sim-field">
                    <label htmlFor="tok-pdf-density">
                      <span>版面文字密度</span>
                    </label>
                    <select
                      id="tok-pdf-density"
                      className="sim-num-input"
                      value={payload.pdf.density}
                      onChange={(e) => {
                        setActivePreset('custom');
                        setPayload({
                          ...payload,
                          pdf: { ...payload.pdf, density: e.target.value as PdfDensityLevel },
                        });
                      }}
                    >
                      <option value="sparse">稀疏 PPT/海报 (~350字/页)</option>
                      <option value="standard">标准文档/论文 (~800字/页)</option>
                      <option value="dense">密集财报/法规 (~1,500字/页)</option>
                    </select>
                  </div>
                </div>

                <div className="segmented" style={{ width: '100%' }}>
                  {(
                    [
                      { id: 'multimodal', label: '图文双轨解析' },
                      { id: 'text_only', label: '仅提取纯文本' },
                    ] as { id: PdfParseMode; label: string }[]
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      style={{ flex: 1 }}
                      className={payload.pdf.parseMode === m.id ? 'active' : ''}
                      onClick={() => {
                        setActivePreset('custom');
                        setPayload({ ...payload, pdf: { ...payload.pdf, parseMode: m.id } });
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {payload.pdf.parseMode === 'multimodal' && (
                  <div className="segmented" style={{ width: '100%' }}>
                    {(['low', 'medium', 'high'] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        style={{ flex: 1 }}
                        className={payload.pdf.detail === lvl ? 'active' : ''}
                        onClick={() => {
                          setActivePreset('custom');
                          setPayload({ ...payload, pdf: { ...payload.pdf, detail: lvl } });
                        }}
                      >
                        页图精度: {lvl}
                      </button>
                    ))}
                  </div>
                )}

                {inspectNotice.pdf && <div className="tok-inspect-note">{inspectNotice.pdf}</div>}
              </div>
            )}
          </div>

          {/* Model Selection Pool */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '12px' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '8px' }}>
              对比模型勾选 ({selectedModels.length} 款已选)
            </div>
            <input
              id="tok-model-search"
              type="search"
              className="sim-num-input"
              style={{ marginBottom: '8px', fontFamily: 'var(--font-sans)' }}
              placeholder="搜索加入更多模型（支持云托管与开源路线）..."
              value={modelSearch}
              onChange={(e) => setModelSearch(e.target.value)}
            />
            <div className="chip-group" style={{ maxHeight: '200px', overflowY: 'auto' }}>
              {pickerModels.map((m) => {
                const active = selectedModelIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`chip ${active ? 'active' : ''}`}
                    style={{ fontSize: '11px', padding: '4px 8px' }}
                    onClick={() => onToggleModel(m.id)}
                  >
                    {active ? '✓ ' : '+ '}
                    {m.name} ({m.vendorName})
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Sub-views (Comparison Results vs Official Rules Reference Table) */}
        <div className="panel tok-results">
          <div className="toolbar-row">
            <div className="segmented">
              <button
                id="tok-view-compare"
                type="button"
                className={viewMode === 'compare' ? 'active' : ''}
                onClick={() => setViewMode('compare')}
              >
                跨模型 Token 与成本横评
              </button>
              <button
                id="tok-view-rules"
                type="button"
                className={viewMode === 'rules' ? 'active' : ''}
                onClick={() => setViewMode('rules')}
              >
                官方换算规则对照表 ({rulesCatalog.profiles.length})
              </button>
            </div>

            {viewMode === 'compare' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div className="segmented">
                  <button
                    id="tok-sort-cost"
                    type="button"
                    className={sortMode === 'cost_asc' ? 'active' : ''}
                    onClick={() => setSortMode('cost_asc')}
                  >
                    按单次成本
                  </button>
                  <button
                    id="tok-sort-tokens"
                    type="button"
                    className={sortMode === 'tokens_asc' ? 'active' : ''}
                    onClick={() => setSortMode('tokens_asc')}
                  >
                    按总 Token
                  </button>
                  <button
                    id="tok-sort-vendor"
                    type="button"
                    className={sortMode === 'vendor' ? 'active' : ''}
                    onClick={() => setSortMode('vendor')}
                  >
                    按厂商
                  </button>
                </div>

                <button
                  id="tok-filter-native"
                  type="button"
                  className={`toggle-chip ${onlyNativeSupported ? 'active' : ''}`}
                  onClick={() => setOnlyNativeSupported(!onlyNativeSupported)}
                >
                  仅看原生支持当前全部模态
                </button>
              </div>
            )}
          </div>

          {viewMode === 'compare' ? (
            <>
              <div className="toolbar-row">
                <div className="legend-row">
                  <span>
                    <i className="legend-dot" style={{ background: 'var(--chart-base)' }} />
                    文本
                  </span>
                  <span>
                    <i className="legend-dot" style={{ background: 'var(--chart-cache)' }} />
                    图片
                  </span>
                  <span>
                    <i className="legend-dot" style={{ background: 'var(--chart-write)' }} />
                    音频
                  </span>
                  <span>
                    <i className="legend-dot" style={{ background: 'var(--info)' }} />
                    视频
                  </span>
                  <span>
                    <i className="legend-dot" style={{ background: 'var(--chart-extra)' }} />
                    PDF/文档
                  </span>
                </div>
                <span style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                  单价实时联动 catalog · 仅计单次输入侧（输出测算可点击右侧带入模拟器）
                </span>
              </div>

              {evaluatedRows.length === 0 ? (
                <div className="empty-state">
                  当前筛选条件下暂无匹配模型，请关闭「仅看原生支持」或从左侧勾选模型。
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {evaluatedRows.map(({ model, result }) => {
                    const widthPct = (val: number) =>
                      `${Math.max(0, (val / maxTokensBar) * 100).toFixed(2)}%`;
                    const accMeta = ACCURACY_TIER_META[result.accuracyTier];

                    return (
                      <div key={model.id} className="tok-bar-row">
                        {/* Model + Badges */}
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 700, fontSize: '13px' }}>{model.name}</span>
                            <span className={`badge ${accMeta.badgeClass}`}>{accMeta.label}</span>
                            {result.syncMode === 'auto_synced' ? (
                              <span
                                className={`badge ${result.extractorStatus === 'ok' ? 'badge-info' : 'badge-warn'}`}
                                title="每日自动从官方 .md / 文档同步校验关键参数"
                              >
                                <RefreshCw size={10} />
                                {result.extractorStatus === 'ok' ? '自动同步' : '降级兜底'}
                              </span>
                            ) : (
                              <span className="badge badge-neutral">人工+指纹</span>
                            )}
                          </div>

                          <div style={{ fontSize: '11px', color: 'var(--ink-muted)', marginTop: '3px' }}>
                            {model.vendorName} · 上下文 {formatContextTokens(model.contextWindow)} · 文本{' '}
                            {formatMoney(result.effectiveTextRateUsdPer1M, currency, usdToCny)}/1M
                            {result.audioUsesDedicatedRate && (
                              <span style={{ color: 'var(--warn)', fontWeight: 600 }}>
                                {' '}
                                · 音频 {formatMoney(result.effectiveAudioRateUsdPer1M, currency, usdToCny)}/1M
                              </span>
                            )}
                          </div>

                          {(result.warnings.length > 0 || result.fallbackNotes.length > 0 || result.imageResizedLabel) && (
                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '4px' }}>
                              {result.imageResizedLabel && (
                                <span className="badge badge-neutral mono">缩至 {result.imageResizedLabel}</span>
                              )}
                              {result.warnings.map((w) => (
                                <span key={w} className="badge badge-warn">
                                  {w}
                                </span>
                              ))}
                              {result.fallbackNotes.map((n) => (
                                <span key={n} className="badge badge-neutral">
                                  {n}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Stacked Modality Bar */}
                        <div>
                          <div
                            className="bar-track"
                            title={`总计 ${result.totalInputTokens.toLocaleString()} input tokens`}
                          >
                            <div
                              className="bar-seg"
                              style={{ width: widthPct(result.breakdown.text), background: 'var(--chart-base)' }}
                            />
                            <div
                              className="bar-seg"
                              style={{ width: widthPct(result.breakdown.image), background: 'var(--chart-cache)' }}
                            />
                            <div
                              className="bar-seg"
                              style={{ width: widthPct(result.breakdown.audio), background: 'var(--chart-write)' }}
                            />
                            <div
                              className="bar-seg"
                              style={{ width: widthPct(result.breakdown.video), background: 'var(--info)' }}
                            />
                            <div
                              className="bar-seg"
                              style={{ width: widthPct(result.breakdown.pdf), background: 'var(--chart-extra)' }}
                            />
                          </div>
                          <div className="mono" style={{ marginTop: '4px', fontSize: '11px', color: 'var(--ink-muted)' }}>
                            {formatBreakdownLine(result)}
                          </div>
                        </div>

                        {/* Totals + Simulator Handoff */}
                        <div className="tok-row-right">
                          <div className="price-main" style={{ fontSize: '14px' }}>
                            {result.totalInputTokens.toLocaleString()} tok
                          </div>
                          <div className="price-sub mono">
                            <strong style={{ color: 'var(--ink-primary)' }}>
                              {formatMoney(result.singleRequestUsd, currency, usdToCny)}
                            </strong>
                            /次 · {formatMoney(result.per1KRequestsUsd, currency, usdToCny)}/1K次
                          </div>
                          <button
                            id={`btn-tok-to-sim-${model.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`}
                            type="button"
                            className="tok-sim-btn"
                            onClick={() =>
                              onSendToSimulator(
                                model.id,
                                Math.max(100, result.totalInputTokens),
                                `${model.name}（${activeModalityLabels.join(' + ') || '自定义输入'}）`,
                              )
                            }
                          >
                            带入模拟器 <ArrowRight size={11} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Advisory Insight Box */}
              {insightData && (
                <div className="drawer-section">
                  <h3 style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Sparkles size={13} /> 跨厂商选型与降本建议
                  </h3>
                  <div style={{ fontSize: '13px', color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                    <div>
                      当前输入组合下，单次输入最省钱的是{' '}
                      <strong>{insightData.cheapest.model.name}</strong>（
                      <span className="mono">
                        {formatMoney(insightData.cheapest.result.singleRequestUsd, currency, usdToCny)}/次
                      </span>
                      ，消耗{' '}
                      <span className="mono">
                        {insightData.cheapest.result.totalInputTokens.toLocaleString()} tok
                      </span>
                      ）
                      {insightData.leanest.model.id !== insightData.cheapest.model.id ? (
                        <>
                          ；而消耗 Token 最少的是{' '}
                          <strong>{insightData.leanest.model.name}</strong>（
                          <span className="mono">
                            {insightData.leanest.result.totalInputTokens.toLocaleString()} tok
                          </span>
                          ），说明「Token 数少 ≠ 单次账单最便宜」，选型必须把{' '}
                          <strong>换算膨胀倍数 × 单价</strong> 联合测算。
                        </>
                      ) : (
                        <>，同时也是当前消耗 Token 最少的方案。</>
                      )}
                    </div>
                    {payload.image.enabled && payload.image.detail === 'original' && (
                      <div style={{ marginTop: '4px', color: 'var(--warn)' }}>
                        提示：OpenAI GPT-5.5 / 6 在未显式指定 <code className="mono">detail</code> 时默认走{' '}
                        <code className="mono">original</code>，建议在生产代码显式传入{' '}
                        <code className="mono">detail: "high"</code> 或改用 Gemini{' '}
                        <code className="mono">media_resolution: medium/high</code>。
                      </div>
                    )}
                    {payload.audio.enabled && (
                      <div style={{ marginTop: '4px' }}>
                        提示：若使用豆包 Seed / Qwen-Omni 等带有 <strong>7.5×–15× 音频独立单价</strong>{' '}
                        的模型处理长音频，建议与「Whisper/STT ($0.006/分) + 廉价纯文本模型」做对比；若只需理解而非端到端情感识别，STT 路线往往可省 60%–85%。
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Sub-view B: Official Tokenization Rules Reference Matrix */
            <div className="table-wrap">
              <table className="matrix-table" id="token-rules-reference-table">
                <thead>
                  <tr>
                    <th className="matrix-sticky-col">规则档案 / 同步来源</th>
                    <th>1. 文本分词系数</th>
                    <th>2. 图像 Token 公式</th>
                    <th>3. 音频与视频规则</th>
                    <th>4. PDF / 文档规则</th>
                    <th>5. 避坑红线</th>
                  </tr>
                </thead>
                <tbody>
                  {rulesCatalog.profiles.map((prof) => {
                    const acc = ACCURACY_TIER_META[prof.accuracyTier];
                    return (
                      <tr key={prof.id}>
                        <td className="matrix-sticky-col">
                          <div style={{ fontWeight: 700, fontSize: '13px' }}>{prof.profileName}</div>
                          <div style={{ fontSize: '11px', color: 'var(--ink-muted)', marginTop: '2px' }}>
                            {prof.vendorName}
                          </div>
                          <div style={{ marginTop: '6px', display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                            <span className={`badge ${acc.badgeClass}`}>{acc.label}</span>
                            {prof.syncMode === 'auto_synced' ? (
                              <span
                                className={`badge ${prof.extractorStatus === 'ok' ? 'badge-info' : 'badge-warn'}`}
                              >
                                {prof.extractorStatus === 'ok' ? (
                                  <>
                                    <CheckCircle2 size={10} /> 自动同步
                                  </>
                                ) : (
                                  <>
                                    <ShieldAlert size={10} /> 降级兜底
                                  </>
                                )}
                              </span>
                            ) : (
                              <span className="badge badge-neutral">核验 {prof.verifiedDate}</span>
                            )}
                          </div>
                          <div style={{ marginTop: '6px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            <a
                              href={prof.officialDocsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="badge badge-info"
                            >
                              官方文档 <ExternalLink size={10} />
                            </a>
                            {prof.officialTokenizerUrl && (
                              <a
                                href={prof.officialTokenizerUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="badge badge-neutral"
                              >
                                官方计算器 <ExternalLink size={10} />
                              </a>
                            )}
                          </div>
                        </td>

                        <td style={{ minWidth: '175px' }}>
                          <div className="matrix-cell-title mono">
                            中 ≈ {prof.text.cjkTokensPerChar} · 英 ≈ {prof.text.enTokensPerWord}/词
                          </div>
                          <div className="matrix-cell-detail">{prof.text.notes}</div>
                        </td>

                        <td style={{ minWidth: '215px' }}>
                          <div className="matrix-cell-title">{summarizeImageRule(prof.image)}</div>
                          <div className="matrix-cell-detail">{prof.image.notes}</div>
                        </td>

                        <td style={{ minWidth: '210px' }}>
                          <div className="matrix-cell-detail">
                            <div>
                              <strong>音频：</strong>
                              {prof.audio.nativeSupported
                                ? `${prof.audio.tokensPerSecond} tok/s`
                                : '不支持原生（STT 转写）'}
                              {' — '}
                              {prof.audio.notes}
                            </div>
                            <div style={{ marginTop: '4px' }}>
                              <strong>视频：</strong>
                              {prof.video.nativeSupported
                                ? `${prof.video.tokensPerFrameLow}~${prof.video.tokensPerFrameHigh} tok/帧`
                                : '不支持原生（抽帧多图）'}
                              {' — '}
                              {prof.video.notes}
                            </div>
                          </div>
                        </td>

                        <td style={{ minWidth: '190px' }}>
                          <div className="matrix-cell-title">
                            {prof.pdf.mode === 'text_only_default'
                              ? '纯文本抽取（无页图开销）'
                              : `图文双轨 (${prof.pdf.visualTokensPerPage.medium} 视觉/页)`}
                          </div>
                          <div className="matrix-cell-detail">{prof.pdf.notes}</div>
                        </td>

                        <td style={{ minWidth: '220px' }}>
                          <ul className="tok-pitfall-list">
                            {prof.pitfallHighlights.map((tip) => (
                              <li key={tip}>{tip}</li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function formatBreakdownLine(result: TokenEstimateResult): string {
  const parts: string[] = [];
  if (result.breakdown.text > 0) parts.push(`文 ${result.breakdown.text.toLocaleString()}`);
  if (result.breakdown.image > 0) parts.push(`图 ${result.breakdown.image.toLocaleString()}`);
  if (result.breakdown.audio > 0) parts.push(`音 ${result.breakdown.audio.toLocaleString()}`);
  if (result.breakdown.video > 0) parts.push(`视 ${result.breakdown.video.toLocaleString()}`);
  if (result.breakdown.pdf > 0) parts.push(`PDF ${result.breakdown.pdf.toLocaleString()}`);
  return parts.length > 0 ? parts.join(' · ') : '0 tokens';
}
