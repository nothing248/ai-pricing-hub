import { AlertTriangle, ExternalLink, X } from 'lucide-react';
import { useEffect } from 'react';
import type { CatalogModel, CurrencyMode, TokenUnitMode, VendorMechanics } from '../types/pricing.ts';
import { formatContextTokens, formatDiscountBadge, formatMoney } from '../utils/format.ts';

interface ModelDetailDrawerProps {
  model: CatalogModel | null;
  allModels: CatalogModel[];
  mechanics: VendorMechanics | undefined;
  currency: CurrencyMode;
  unitMode: TokenUnitMode;
  usdToCny: number;
  onClose: () => void;
  onSelectModel: (model: CatalogModel) => void;
  onSimulateModel: (modelId: string) => void;
}

function normalizeModelToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^[^/]+\//, '')
    .replace(/^(us|eu|jp|apac|au|global)\./, '')
    .replace(/@(default|\d{8})$/, '')
    .replace(/-\d{4}-\d{2}-\d{2}$/, '')
    .replace(/-\d{6}$/, '')
    .replace(/[^a-z0-9]+/g, '');
}

export function ModelDetailDrawer({
  model,
  allModels,
  mechanics,
  currency,
  unitMode,
  usdToCny,
  onClose,
  onSelectModel,
  onSimulateModel,
}: ModelDetailDrawerProps) {
  useEffect(() => {
    if (!model) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [model, onClose]);

  if (!model) return null;

  const unitSuffix = unitMode === 'per_1k' ? '/ 1K' : '/ 1M';
  const targetSlug = normalizeModelToken(model.modelId);
  const crossPlatformMatches = allModels.filter(
    (m) => m.id !== model.id && targetSlug.length >= 5 && normalizeModelToken(m.modelId) === targetSlug,
  );

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-model-title"
      onClick={onClose}
    >
      <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="badge badge-neutral">{model.vendorName}</span>
              <span className="badge badge-info">{model.category.toUpperCase()}</span>
              {model.reasoning && <span className="badge badge-good">深度推理</span>}
            </div>
            <h2 id="drawer-model-title" style={{ margin: '6px 0 2px', fontSize: '18px' }}>
              {model.name}
            </h2>
            <div className="mono" style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
              {model.modelId} · 上下文 {formatContextTokens(model.contextWindow)} · 最大输出{' '}
              {formatContextTokens(model.maxOutput)}
            </div>
          </div>

          <button
            id="btn-close-drawer"
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="关闭详情"
          >
            <X size={16} />
          </button>
        </div>

        <div className="drawer-body">
          {model.scheduledAlert && (
            <div className="alert-banner" style={{ marginBottom: 0 }}>
              <div className="alert-banner-left">
                <AlertTriangle size={16} />
                <span>
                  <strong>调价预警：</strong>
                  {model.scheduledAlert}
                </span>
              </div>
            </div>
          )}

          {/* Core Pricing Breakdown */}
          <section className="drawer-section">
            <h3>计费单价详情 ({currency})</h3>
            {model.category === 'llm' || model.billingUnit === 'per_1m_tokens' ? (
              <div className="kv-grid">
                <div>
                  <div className="kv-item-label">标准输入 ({unitSuffix})</div>
                  <div className="kv-item-value">
                    {formatMoney(model.pricing.input, currency, usdToCny, unitMode, true)}
                  </div>
                </div>
                <div>
                  <div className="kv-item-label">标准输出 ({unitSuffix})</div>
                  <div className="kv-item-value">
                    {formatMoney(model.pricing.output, currency, usdToCny, unitMode, true)}
                  </div>
                </div>
                <div>
                  <div className="kv-item-label">
                    缓存读取 {formatDiscountBadge(model.pricing.input, model.pricing.cacheRead) || ''}
                  </div>
                  <div className="kv-item-value" style={{ color: 'var(--good)' }}>
                    {formatMoney(model.pricing.cacheRead, currency, usdToCny, unitMode, true)}
                  </div>
                </div>
                <div>
                  <div className="kv-item-label">缓存写入 / 存储</div>
                  <div className="kv-item-value">
                    {model.pricing.cacheWrite !== null
                      ? formatMoney(model.pricing.cacheWrite, currency, usdToCny, unitMode, true)
                      : model.cacheStoragePerHour !== null
                      ? `${formatMoney(model.cacheStoragePerHour, currency, usdToCny)}/1M·hr`
                      : '免费 / 隐式'}
                  </div>
                </div>
                <div>
                  <div className="kv-item-label">Batch 输入 ({unitSuffix})</div>
                  <div className="kv-item-value">
                    {formatMoney(model.pricing.batchInput, currency, usdToCny, unitMode, true)}
                  </div>
                </div>
                <div>
                  <div className="kv-item-label">Batch 输出 ({unitSuffix})</div>
                  <div className="kv-item-value">
                    {formatMoney(model.pricing.batchOutput, currency, usdToCny, unitMode, true)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="kv-grid">
                {model.pricing.perImage !== null && (
                  <div>
                    <div className="kv-item-label">单张生成价</div>
                    <div className="kv-item-value">
                      {formatMoney(model.pricing.perImage, currency, usdToCny)} / 张
                    </div>
                  </div>
                )}
                {model.pricing.perSecond !== null && (
                  <div>
                    <div className="kv-item-label">基准每秒费用</div>
                    <div className="kv-item-value">
                      {formatMoney(model.pricing.perSecond, currency, usdToCny)} / 秒
                    </div>
                  </div>
                )}
                {model.pricing.per1MChars !== null && (
                  <div>
                    <div className="kv-item-label">按字符输入价</div>
                    <div className="kv-item-value">
                      {formatMoney(model.pricing.per1MChars, currency, usdToCny)} / 1M 字符
                    </div>
                  </div>
                )}
                {model.pricing.perMinute !== null && (
                  <div>
                    <div className="kv-item-label">按音频时长</div>
                    <div className="kv-item-value">
                      {formatMoney(model.pricing.perMinute, currency, usdToCny)} / 分钟
                    </div>
                  </div>
                )}
                {model.pricing.per1KQueries !== null && (
                  <div>
                    <div className="kv-item-label">按查询次数</div>
                    <div className="kv-item-value">
                      {formatMoney(model.pricing.per1KQueries, currency, usdToCny)} / 1K 查询
                    </div>
                  </div>
                )}
                {model.pricing.inputAudio !== null && (
                  <div>
                    <div className="kv-item-label">音频输入 ({unitSuffix})</div>
                    <div className="kv-item-value">
                      {formatMoney(model.pricing.inputAudio, currency, usdToCny, unitMode, true)}
                    </div>
                  </div>
                )}
                {model.pricing.outputAudio !== null && (
                  <div>
                    <div className="kv-item-label">音频输出 ({unitSuffix})</div>
                    <div className="kv-item-value">
                      {formatMoney(model.pricing.outputAudio, currency, usdToCny, unitMode, true)}
                    </div>
                  </div>
                )}
              </div>
            )}

            {model.pricing.perSecondTiers && (
              <div style={{ marginTop: '12px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {Object.entries(model.pricing.perSecondTiers).map(([res, price]) => (
                  <span key={res} className="badge badge-neutral mono">
                    {res}: {formatMoney(price, currency, usdToCny)}/s
                  </span>
                ))}
              </div>
            )}

            {model.pricing.perImageTiers && (
              <div style={{ marginTop: '12px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {Object.entries(model.pricing.perImageTiers).map(([res, price]) => (
                  <span key={res} className="badge badge-neutral mono">
                    {res}: {formatMoney(price, currency, usdToCny)}/张
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Context Tiers */}
          {model.tiers.length > 0 && (
            <section className="drawer-section">
              <h3>长上下文阶梯定价</h3>
              <table className="ledger-table" style={{ fontSize: '12px' }}>
                <thead>
                  <tr>
                    <th>输入长度区间</th>
                    <th className="num">输入 ({unitSuffix})</th>
                    <th className="num">输出 ({unitSuffix})</th>
                    <th className="num">缓存读</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>默认基础档</td>
                    <td className="num mono">
                      {formatMoney(model.pricing.input, currency, usdToCny, unitMode, true)}
                    </td>
                    <td className="num mono">
                      {formatMoney(model.pricing.output, currency, usdToCny, unitMode, true)}
                    </td>
                    <td className="num mono">
                      {formatMoney(model.pricing.cacheRead, currency, usdToCny, unitMode, true)}
                    </td>
                  </tr>
                  {model.tiers.map((t) => (
                    <tr key={t.label}>
                      <td style={{ color: 'var(--warn)', fontWeight: 600 }}>{t.label}</td>
                      <td className="num mono">
                        {formatMoney(t.input, currency, usdToCny, unitMode, true)}
                      </td>
                      <td className="num mono">
                        {formatMoney(t.output, currency, usdToCny, unitMode, true)}
                      </td>
                      <td className="num mono">
                        {formatMoney(t.cacheRead, currency, usdToCny, unitMode, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {/* Cross-platform comparison */}
          {(model.openRouterDelta || crossPlatformMatches.length > 0) && (
            <section className="drawer-section">
              <h3>跨平台路由与云厂商同款对比</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {model.openRouterDelta && (
                  <div className="source-item">
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '13px' }}>
                        OpenRouter 聚合 ({model.openRouterDelta.openRouterId})
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                        输入 {formatMoney(model.openRouterDelta.input, currency, usdToCny, unitMode, true)} · 输出{' '}
                        {formatMoney(model.openRouterDelta.output, currency, usdToCny, unitMode, true)}
                      </div>
                    </div>
                    <span
                      className={`badge mono ${
                        (model.openRouterDelta.diffInputPct || 0) <= 0 ? 'badge-good' : 'badge-warn'
                      }`}
                    >
                      {model.openRouterDelta.diffInputPct === 0
                        ? '与直连同价'
                        : `输入 ${(model.openRouterDelta.diffInputPct || 0) > 0 ? '+' : ''}${model.openRouterDelta.diffInputPct}%`}
                    </span>
                  </div>
                )}

                {crossPlatformMatches.slice(0, 5).map((alt) => (
                  <div
                    key={alt.id}
                    className="source-item"
                    style={{ cursor: 'pointer' }}
                    onClick={() => onSelectModel(alt)}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '13px' }}>{alt.vendorName}</div>
                      <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                        {alt.modelId}
                      </div>
                    </div>
                    <div className="mono" style={{ fontSize: '12px', textAlign: 'right' }}>
                      <div>
                        入 {formatMoney(alt.pricing.input, currency, usdToCny, unitMode, true)}
                      </div>
                      <div style={{ color: 'var(--ink-muted)' }}>
                        出 {formatMoney(alt.pricing.output, currency, usdToCny, unitMode, true)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Billing Mechanics & Vendor Caveats */}
          <section className="drawer-section">
            <h3>收费机制与计费注意事项</h3>
            <p style={{ margin: '0 0 10px', fontSize: '13px', color: 'var(--ink-secondary)' }}>
              {model.billingNotes || '遵循所属厂商标准按量计费规则。'}
            </p>
            {mechanics && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
                <div>
                  <strong>缓存规则：</strong>
                  <span style={{ color: 'var(--ink-secondary)' }}>{mechanics.mechanics.caching.notes}</span>
                </div>
                <div>
                  <strong>批处理 Batch：</strong>
                  <span style={{ color: 'var(--ink-secondary)' }}>{mechanics.mechanics.batch.notes}</span>
                </div>
                <div>
                  <strong>长上下文阶梯：</strong>
                  <span style={{ color: 'var(--ink-secondary)' }}>{mechanics.mechanics.contextTiers.notes}</span>
                </div>
                <div>
                  <strong>推理与附加费：</strong>
                  <span style={{ color: 'var(--ink-secondary)' }}>
                    {mechanics.mechanics.reasoningAndTools.reasoningBilling}
                  </span>
                </div>
              </div>
            )}
          </section>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {model.category === 'llm' && (
              <button
                id="btn-drawer-simulate"
                type="button"
                className="icon-btn primary"
                onClick={() => onSimulateModel(model.id)}
              >
                加入成本模拟器对比
              </button>
            )}
            {mechanics && (
              <a
                href={mechanics.officialPricingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="icon-btn"
              >
                官方定价页 <ExternalLink size={13} />
              </a>
            )}
            {mechanics && (
              <a
                href={mechanics.officialDocsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="icon-btn"
              >
                缓存/计费文档 <ExternalLink size={13} />
              </a>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
