import { ChevronDown, ChevronUp, ExternalLink, LayoutGrid, List, Tag } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { CurrencyMode, RegionalPromo, SubscriptionPlan } from '../types/pricing.ts';
import { formatMoney, formatNativeMoney } from '../utils/format.ts';
import { RISK_LEVEL_META, getTodayIsoDate, partitionPromos } from '../utils/promos.ts';

interface SubscriptionCatalogProps {
  plans: SubscriptionPlan[];
  promos: RegionalPromo[];
  currency: CurrencyMode;
  usdToCny: number;
  onOpenPromos?: () => void;
}

type SubFilter = 'all' | 'global' | 'china' | 'coding_plan' | 'api_allowed' | 'has_promo';

export function SubscriptionCatalog({
  plans,
  promos,
  currency,
  usdToCny,
  onOpenPromos,
}: SubscriptionCatalogProps) {
  const [filter, setFilter] = useState<SubFilter>('all');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [expandedPromoPlanIds, setExpandedPromoPlanIds] = useState<Record<string, boolean>>({});

  const livePromosBySubId = useMemo(() => {
    const todayIso = getTodayIsoDate();
    const { live } = partitionPromos(promos, todayIso);
    const map = new Map<string, RegionalPromo[]>();
    for (const promo of live) {
      const existing = map.get(promo.subscriptionId);
      if (existing) {
        existing.push(promo);
      } else {
        map.set(promo.subscriptionId, [promo]);
      }
    }
    return map;
  }, [promos]);

  const filteredPlans = useMemo(() => {
    return plans.filter((p) => {
      if (filter === 'global') return p.region === 'global';
      if (filter === 'china') return p.region === 'china';
      if (filter === 'coding_plan') return p.category === 'coding_plan';
      if (filter === 'api_allowed') return p.allowsApiOrCiAutomation;
      if (filter === 'has_promo') return (livePromosBySubId.get(p.id)?.length ?? 0) > 0;
      return true;
    });
  }, [plans, filter, livePromosBySubId]);

  const togglePlanPromos = (planId: string) => {
    setExpandedPromoPlanIds((prev) => ({
      ...prev,
      [planId]: !prev[planId],
    }));
  };

  const toDisplayMoney = (amount: number, nativeCurrency: CurrencyMode) => {
    if (amount === 0) return nativeCurrency === 'CNY' ? '¥0' : '$0';
    const usdEquiv = nativeCurrency === 'CNY' ? amount / usdToCny : amount;
    return formatMoney(usdEquiv, currency, usdToCny);
  };

  return (
    <section aria-label="海内外订阅制与 Coding Plan 套餐目录" className="panel">
        <div className="toolbar">
          <div className="toolbar-row">
            <div className="chip-group">
              {[
                { id: 'all' as const, label: '全部套餐', count: plans.length },
                {
                  id: 'global' as const,
                  label: '海外个人与团队订阅',
                  count: plans.filter((p) => p.region === 'global').length,
                },
                {
                  id: 'china' as const,
                  label: '国内 Coding / Token Plan',
                  count: plans.filter((p) => p.region === 'china').length,
                },
                {
                  id: 'coding_plan' as const,
                  label: '编程开发专属套餐',
                  count: plans.filter((p) => p.category === 'coding_plan').length,
                },
                {
                  id: 'api_allowed' as const,
                  label: '含 API 赠金 / 允许外部 API 调用',
                  count: plans.filter((p) => p.allowsApiOrCiAutomation).length,
                },
                {
                  id: 'has_promo' as const,
                  label: '含区域限时优惠',
                  count: plans.filter((p) => (livePromosBySubId.get(p.id)?.length ?? 0) > 0).length,
                },
              ].map((f) => (
                <button
                  key={f.id}
                  id={`sub-filter-${f.id}`}
                  type="button"
                  className={`chip ${filter === f.id ? 'active' : ''}`}
                  onClick={() => setFilter(f.id)}
                >
                  <span>{f.label}</span>
                  <span className="chip-count">{f.count}</span>
                </button>
              ))}
            </div>

            <div className="segmented" role="group" aria-label="展示形式切换">
              <button
                id="btn-sub-view-cards"
                type="button"
                className={viewMode === 'cards' ? 'active' : ''}
                onClick={() => setViewMode('cards')}
              >
                <LayoutGrid size={12} style={{ marginRight: '4px', verticalAlign: '-1px' }} />
                卡片视图
              </button>
              <button
                id="btn-sub-view-table"
                type="button"
                className={viewMode === 'table' ? 'active' : ''}
                onClick={() => setViewMode('table')}
              >
                <List size={12} style={{ marginRight: '4px', verticalAlign: '-1px' }} />
                对比表
              </button>
            </div>
          </div>
        </div>

        {viewMode === 'cards' ? (
          <div className="sub-grid">
            {filteredPlans.map((p) => {
              const planLivePromos = livePromosBySubId.get(p.id) ?? [];
              const isPromoExpanded = Boolean(expandedPromoPlanIds[p.id]);

              return (
                <article key={p.id} className="sub-card">
                  <div className="sub-card-head">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span className="badge badge-neutral">{p.vendorName}</span>
                        <span className="badge badge-info">{p.region === 'global' ? '海外' : '国内'}</span>
                      </div>
                      <h3 style={{ margin: '6px 0 2px', fontSize: '15px' }}>
                        {p.productName} · {p.planName}
                      </h3>
                    </div>

                    <div className="sub-price">
                      <div>
                        {formatNativeMoney(p.priceMonthly, p.currency)}
                        <span style={{ fontSize: '12px', fontWeight: 500 }}>/月</span>
                      </div>
                      {p.currency !== currency && p.priceMonthly > 0 && (
                        <div className="sub-price-sub">≈ {toDisplayMoney(p.priceMonthly, p.currency)}/月</div>
                      )}
                      {p.annualPriceMonthly !== null && p.annualPriceMonthly > 0 && (
                        <div className="sub-price-sub">
                          年付折合 {formatNativeMoney(p.annualPriceMonthly, p.currency)}/月
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {p.allowsApiOrCiAutomation ? (
                      <span className="badge badge-good">允许 API / 自动化</span>
                    ) : (
                      <span className="badge badge-danger">禁止脱机脚本 / CI</span>
                    )}
                    {p.includedApiCreditsUsd > 0 && (
                      <span className="badge badge-info mono">
                        含 {formatMoney(p.includedApiCreditsUsd, currency, usdToCny)} API 额度
                      </span>
                    )}
                  </div>

                  {planLivePromos.length > 0 && (
                    <div className="promo-inline-strip">
                      <button
                        type="button"
                        className="promo-inline-toggle"
                        onClick={() => togglePlanPromos(p.id)}
                        aria-expanded={isPromoExpanded}
                      >
                        <span className="promo-inline-toggle-left">
                          <Tag size={12} style={{ flexShrink: 0 }} />
                          <span className="promo-inline-label">区域限时优惠 ({planLivePromos.length})</span>
                          <span className="promo-inline-preview">
                            {planLivePromos.map((item) => `${item.regionLabel} · ${item.savingsHighlight}`).join(' / ')}
                          </span>
                        </span>
                        {isPromoExpanded ? (
                          <ChevronUp size={13} style={{ flexShrink: 0 }} />
                        ) : (
                          <ChevronDown size={13} style={{ flexShrink: 0 }} />
                        )}
                      </button>

                      {isPromoExpanded && (
                        <div className="promo-inline-list">
                          {planLivePromos.map((item) => {
                            const riskMeta = RISK_LEVEL_META[item.riskLevel];
                            return (
                              <div key={item.id} className="promo-inline-item">
                                <div className="promo-inline-item-head">
                                  <span className="badge badge-info">{item.regionLabel}</span>
                                  <span className="badge badge-good mono">{item.savingsHighlight}</span>
                                  <span className={`badge ${riskMeta.badgeClass}`}>{riskMeta.label}</span>
                                </div>
                                <div className="mono" style={{ fontWeight: 700, fontSize: '12px', color: 'var(--ink-primary)' }}>
                                  {item.promoPriceLabel}
                                </div>
                                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                                  {item.eligibility.map((cond) => (
                                    <span key={cond} className="badge badge-neutral">
                                      {cond}
                                    </span>
                                  ))}
                                </div>
                                <div className="promo-inline-item-foot">
                                  <span className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                                    {item.expiryLabel}
                                  </span>
                                  <a
                                    href={item.sourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{ fontSize: '11px', fontWeight: 600 }}
                                  >
                                    官方活动页 <ExternalLink size={10} style={{ verticalAlign: '-1px' }} />
                                  </a>
                                </div>
                                </div>
                              );
                            })}
                          {onOpenPromos && (
                            <button
                              type="button"
                              className="promo-inline-jump"
                              onClick={onOpenPromos}
                            >
                              前往「区域限时优惠」查看完整雷达与避坑归档 →
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="sub-meta-row">
                    <strong>计量与窗口：</strong>
                    {p.quotaUnit}
                    <div style={{ marginTop: '3px' }}>{p.quotaSummary}</div>
                  </div>

                  <div className="sub-meta-row">
                    <strong>包含模型：</strong>
                    <span>{p.includedModels.join(' · ')}</span>
                  </div>

                  <div className="sub-meta-row">
                    <strong>高峰 / 倍率规则：</strong>
                    <span>{p.peakPenalty}</span>
                  </div>

                  <div className="sub-meta-row">
                    <strong>API 与自动化红线：</strong>
                    <span>{p.automationNote}</span>
                  </div>

                  <div
                    style={{
                      marginTop: 'auto',
                      paddingTop: '8px',
                      borderTop: '1px solid var(--border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      fontSize: '11px',
                      color: 'var(--ink-muted)',
                    }}
                  >
                    <span style={{ flex: 1 }}>{p.caveats}</span>
                    <a
                      href={p.officialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="icon-btn"
                      style={{ padding: '4px 8px', flexShrink: 0 }}
                    >
                      官网 <ExternalLink size={11} />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="ledger-table" id="subscriptions-table">
              <thead>
                <tr>
                  <th>产品线与档位</th>
                  <th className="num">月费（原币种 / 折算）</th>
                  <th>额度口径与周期窗口</th>
                  <th>API 赠金 / 脚本合规</th>
                  <th>高峰倍率与注意点</th>
                  <th className="num">官网</th>
                </tr>
              </thead>
              <tbody>
                {filteredPlans.map((p) => {
                  const planLivePromos = livePromosBySubId.get(p.id) ?? [];
                  return (
                    <tr key={p.id}>
                      <td>
                        <div className="model-cell-title">
                          <span>
                            {p.productName} · {p.planName}
                          </span>
                        </div>
                        <div className="model-cell-sub">
                          <span className="vendor-tag">{p.vendorName}</span>
                          <span>{p.includedModels.slice(0, 3).join(', ')}</span>
                          {planLivePromos.length > 0 && (
                            <span
                              className="badge badge-warn"
                              title={planLivePromos
                                .map((item) => `${item.regionLabel}: ${item.promoPriceLabel} (${item.expiryLabel})`)
                                .join(' | ')}
                            >
                              含 {planLivePromos.length} 项区域优惠
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="num">
                        <div className="price-main">{formatNativeMoney(p.priceMonthly, p.currency)}/月</div>
                        {p.currency !== currency && p.priceMonthly > 0 && (
                          <div className="price-sub">≈ {toDisplayMoney(p.priceMonthly, p.currency)}</div>
                        )}
                      </td>
                      <td style={{ maxWidth: '280px', fontSize: '12px' }}>
                        <div style={{ fontWeight: 600 }}>{p.quotaUnit}</div>
                        <div style={{ color: 'var(--ink-secondary)', marginTop: '2px' }}>{p.quotaSummary}</div>
                      </td>
                      <td style={{ maxWidth: '240px', fontSize: '12px' }}>
                        <div>
                          <span className={`badge ${p.allowsApiOrCiAutomation ? 'badge-good' : 'badge-danger'}`}>
                            {p.allowsApiOrCiAutomation ? '允许 API / 自动化' : '禁止脚本 / CI'}
                          </span>
                        </div>
                        <div style={{ color: 'var(--ink-secondary)', marginTop: '4px' }}>{p.automationNote}</div>
                      </td>
                      <td style={{ maxWidth: '260px', fontSize: '12px', color: 'var(--ink-secondary)' }}>
                        <div>{p.peakPenalty}</div>
                        <div style={{ marginTop: '2px', color: 'var(--ink-muted)' }}>{p.caveats}</div>
                      </td>
                      <td className="num">
                        <a
                          href={p.officialUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="icon-btn"
                          style={{ padding: '4px 8px' }}
                        >
                          官网 <ExternalLink size={11} />
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
    </section>
  );
}

