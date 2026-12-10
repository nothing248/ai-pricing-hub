import {
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Globe,
  Search,
  ShieldAlert,
  Tag,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { PromoRiskLevel, RegionalPromo } from '../types/pricing.ts';
import {
  PROMO_TYPE_LABELS,
  RISK_LEVEL_META,
  daysUntilExpiry,
  getPromoRuntimeStatus,
  getTodayIsoDate,
  partitionPromos,
} from '../utils/promos.ts';

interface RegionalPromoRadarProps {
  promos: RegionalPromo[];
  onOpenSubscriptions?: () => void;
}

type PromoFilter = 'all' | 'regional_intro' | 'student' | 'regional_pricing' | 'other';
type RiskFilter = 'all' | PromoRiskLevel;

export function RegionalPromoRadar({ promos, onOpenSubscriptions }: RegionalPromoRadarProps) {
  const [typeFilter, setTypeFilter] = useState<PromoFilter>('all');
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('all');
  const [search, setSearch] = useState('');
  const [showArchive, setShowArchive] = useState(false);

  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const partitioned = useMemo(() => partitionPromos(promos, todayIso), [promos, todayIso]);

  const kpiStats = useMemo(() => {
    const uniqueVendors = new Set(partitioned.live.map((p) => p.vendorId)).size;
    const lowRiskCount = partitioned.live.filter((p) => p.riskLevel === 'low').length;
    const medRiskCount = partitioned.live.filter((p) => p.riskLevel === 'medium').length;
    const highRiskCount = partitioned.live.filter((p) => p.riskLevel === 'high').length;
    const nextExpiring = partitioned.expiringSoon[0] ?? null;
    return { uniqueVendors, lowRiskCount, medRiskCount, highRiskCount, nextExpiring };
  }, [partitioned]);

  const filteredLivePromos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return partitioned.live.filter((p) => {
      if (typeFilter === 'other') {
        if (p.promoType !== 'first_purchase' && p.promoType !== 'hardware_partner') return false;
      } else if (typeFilter !== 'all' && p.promoType !== typeFilter) {
        return false;
      }
      if (riskFilter !== 'all' && p.riskLevel !== riskFilter) {
        return false;
      }
      if (q) {
        const hay = `${p.planDisplayName} ${p.vendorName} ${p.title} ${p.regionLabel} ${p.promoPriceLabel} ${p.savingsHighlight} ${p.eligibility.join(' ')} ${p.caveats}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [partitioned.live, typeFilter, riskFilter, search]);

  const filterOptions: { id: PromoFilter; label: string; count: number }[] = [
    { id: 'all', label: '全部有效', count: partitioned.live.length },
    {
      id: 'regional_intro',
      label: PROMO_TYPE_LABELS.regional_intro,
      count: partitioned.live.filter((p) => p.promoType === 'regional_intro').length,
    },
    {
      id: 'student',
      label: PROMO_TYPE_LABELS.student,
      count: partitioned.live.filter((p) => p.promoType === 'student').length,
    },
    {
      id: 'regional_pricing',
      label: PROMO_TYPE_LABELS.regional_pricing,
      count: partitioned.live.filter((p) => p.promoType === 'regional_pricing').length,
    },
    {
      id: 'other',
      label: '首购 / 硬件赠礼',
      count: partitioned.live.filter(
        (p) => p.promoType === 'first_purchase' || p.promoType === 'hardware_partner',
      ).length,
    },
  ];

  const riskOptions: { id: RiskFilter; label: string; count: number }[] = [
    { id: 'all', label: '全部风险', count: partitioned.live.length },
    { id: 'low', label: '仅低风险', count: kpiStats.lowRiskCount },
    { id: 'medium', label: '中风险', count: kpiStats.medRiskCount },
    { id: 'high', label: '高风险', count: kpiStats.highRiskCount },
  ];

  return (
    <div>
      <div className="kpi-strip">
        <div className="kpi-card">
          <div className="kpi-label">当前有效区域优惠</div>
          <div className="kpi-value">{partitioned.live.length}</div>
          <div className="kpi-sub">
            覆盖 {kpiStats.uniqueVendors} 家厂商 · 仅官方/合作渠道
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">30天内即将截止</div>
          <div
            className="kpi-value"
            style={partitioned.expiringSoon.length > 0 ? { color: 'var(--warn)' } : undefined}
          >
            {partitioned.expiringSoon.length}
          </div>
          <div className="kpi-sub">
            {kpiStats.nextExpiring
              ? `最近：${kpiStats.nextExpiring.planDisplayName} (${kpiStats.nextExpiring.expiresAt})`
              : '暂无临期活动'}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">低风险官方直购</div>
          <div className="kpi-value" style={{ color: 'var(--good)' }}>
            {kpiStats.lowRiskCount}
          </div>
          <div className="kpi-sub">
            中风险 {kpiStats.medRiskCount} 项 · 高风险 {kpiStats.highRiskCount} 项
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">已结束避坑归档</div>
          <div className="kpi-value">{partitioned.expired.length}</div>
          <div className="kpi-sub">按 {todayIso} 自动折叠防过时误导</div>
        </div>
      </div>

      <section aria-label="区域限时优惠雷达" className="panel" id="regional-promo-radar">
        <div className="promo-radar-head">
          <div>
            <div className="promo-radar-title-row">
              <Tag size={15} style={{ color: 'var(--accent)', flexShrink: 0 }} />
              <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>区域限时优惠雷达</h2>
              <span className="badge badge-good mono">进行中 {partitioned.live.length} 项</span>
              {partitioned.expiringSoon.length > 0 && (
                <span className="badge badge-warn mono">
                  30天内截止 {partitioned.expiringSoon.length} 项
                </span>
              )}
            </div>
            <p className="promo-disclaimer">
              仅收录官方一线与品牌合作渠道，不收录第三方激活码；已过期条目按本地日期自动折叠归档。
            </p>
          </div>

          {onOpenSubscriptions && (
            <button
              id="btn-promo-to-subscriptions"
              type="button"
              className="icon-btn"
              onClick={onOpenSubscriptions}
            >
              查看标准订阅价 →
            </button>
          )}
        </div>

        <div className="toolbar">
          <div className="toolbar-row">
            <div className="chip-group">
              {filterOptions.map((opt) => (
                <button
                  key={opt.id}
                  id={`promo-filter-${opt.id}`}
                  type="button"
                  className={`chip ${typeFilter === opt.id ? 'active' : ''}`}
                  onClick={() => setTypeFilter(opt.id)}
                >
                  <span>{opt.label}</span>
                  <span className="chip-count">{opt.count}</span>
                </button>
              ))}
            </div>

            <div className="search-box">
              <Search size={14} />
              <input
                id="promo-search-input"
                type="search"
                className="search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索地区（土耳其/印度/北京）、厂商、套餐或门槛..."
              />
            </div>
          </div>

          <div className="toolbar-row">
            <div className="chip-group">
              {riskOptions.map((opt) => (
                <button
                  key={opt.id}
                  id={`promo-risk-filter-${opt.id}`}
                  type="button"
                  className={`chip ${riskFilter === opt.id ? 'active' : ''}`}
                  onClick={() => setRiskFilter(opt.id)}
                >
                  <span>{opt.label}</span>
                  <span className="chip-count">{opt.count}</span>
                </button>
              ))}
            </div>

            <span className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
              当前匹配 {filteredLivePromos.length} / {partitioned.live.length} 项 · 判定基准 {todayIso}
            </span>
          </div>
        </div>

        {filteredLivePromos.length > 0 ? (
          <div className="promo-grid">
              {filteredLivePromos.map((promo) => {
                const status = getPromoRuntimeStatus(promo, todayIso);
                const daysLeft = daysUntilExpiry(promo.expiresAt, todayIso);
                const riskMeta = RISK_LEVEL_META[promo.riskLevel];
                const isSoon = status === 'expiring_soon';

                return (
                  <article
                    key={promo.id}
                    className={`promo-card ${isSoon ? 'promo-card-soon' : ''}`}
                  >
                    <div className="promo-card-head">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span className="badge badge-info">
                          <Globe size={11} />
                          {promo.regionLabel}
                        </span>
                        <span className="badge badge-neutral">
                          {PROMO_TYPE_LABELS[promo.promoType]}
                        </span>
                        {isSoon && daysLeft !== null ? (
                          <span className="badge badge-warn mono">
                            <Clock size={11} />
                            {daysLeft === 0 ? '今日截止' : `剩 ${daysLeft} 天截止`}
                          </span>
                        ) : (
                          <span className="badge badge-good">进行中</span>
                        )}
                      </div>
                      <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 700, lineHeight: 1.35 }}>
                        {promo.planDisplayName} · {promo.title}
                      </h3>
                    </div>

                    <div className="promo-price-band mono">
                      <div className="promo-price-band-main">
                        <span className="promo-price-regular">{promo.regularPriceLabel}</span>
                        <span className="promo-price-arrow">→</span>
                        <span className="promo-price-deal">{promo.promoPriceLabel}</span>
                      </div>
                      <div className="promo-price-band-meta">
                        <span className="badge badge-good">{promo.savingsHighlight}</span>
                        <span style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                          {promo.durationLabel}
                        </span>
                      </div>
                    </div>

                    <div className="promo-elig-list">
                      <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--ink-muted)' }}>
                        门槛：
                      </span>
                      {promo.eligibility.map((item) => (
                        <span key={item} className="badge badge-neutral">
                          {item}
                        </span>
                      ))}
                    </div>

                    <div className="promo-risk-row">
                      <span className={`badge ${riskMeta.badgeClass}`}>
                        <ShieldAlert size={11} />
                        {riskMeta.label}
                      </span>
                      <span style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
                        {promo.riskNote}
                      </span>
                    </div>

                    <p style={{ margin: 0, fontSize: '12px', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                      {promo.caveats}
                    </p>

                    <div className="promo-card-footer">
                      <span className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                        核验 {promo.verifiedDate} · {promo.expiryLabel}
                      </span>
                      <a
                        href={promo.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="icon-btn"
                        style={{ padding: '4px 8px', flexShrink: 0 }}
                      >
                        官方活动页 <ExternalLink size={11} />
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="empty-state">当前分类暂无有效优惠条目</div>
          )}

          {partitioned.expired.length > 0 && (
            <div className="promo-archive-section">
              <button
                id="btn-promo-archive-toggle"
                type="button"
                className="promo-archive-toggle"
                onClick={() => setShowArchive((prev) => !prev)}
                aria-expanded={showArchive}
              >
                <span>
                  已结束 / 过期活动归档（{partitioned.expired.length}）— 避坑参考，防过时攻略误导
                </span>
                {showArchive ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>

              {showArchive && (
                <div className="promo-grid">
                  {partitioned.expired.map((promo) => (
                    <article key={promo.id} className="promo-card promo-card-expired">
                      <div className="promo-card-head">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span className="badge badge-neutral">已结束</span>
                          <span className="badge badge-info">
                            <Globe size={11} />
                            {promo.regionLabel}
                          </span>
                          <span className="badge badge-neutral">
                            {PROMO_TYPE_LABELS[promo.promoType]}
                          </span>
                        </div>
                        <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 700, lineHeight: 1.35 }}>
                          {promo.planDisplayName} · {promo.title}
                        </h3>
                      </div>

                      <div className="promo-price-band mono">
                        <div className="promo-price-band-main">
                          <span className="promo-price-regular">{promo.regularPriceLabel}</span>
                          <span className="promo-price-arrow">→</span>
                          <span className="promo-price-deal" style={{ color: 'var(--ink-muted)' }}>
                            {promo.promoPriceLabel}
                          </span>
                        </div>
                        <div className="promo-price-band-meta">
                          <span className="badge badge-neutral">{promo.savingsHighlight}</span>
                        </div>
                      </div>

                      <div className="promo-risk-row">
                        <span className={`badge ${RISK_LEVEL_META[promo.riskLevel].badgeClass}`}>
                          <ShieldAlert size={11} />
                          {RISK_LEVEL_META[promo.riskLevel].label}
                        </span>
                        <span style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
                          {promo.riskNote}
                        </span>
                      </div>

                      <p style={{ margin: 0, fontSize: '12px', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                        {promo.caveats}
                      </p>

                      <div className="promo-card-footer">
                        <span className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                          核验 {promo.verifiedDate} · {promo.expiryLabel}
                        </span>
                        <a
                          href={promo.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="icon-btn"
                          style={{ padding: '4px 8px', flexShrink: 0 }}
                        >
                          官方公告/说明 <ExternalLink size={11} />
                        </a>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
      </section>
    </div>
  );
}
