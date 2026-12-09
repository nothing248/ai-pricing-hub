import { Check, ExternalLink, Pin } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { RegionType, VendorMechanics } from '../types/pricing.ts';

interface MechanicsMatrixProps {
  vendors: VendorMechanics[];
}

type RegionFilter = 'all' | RegionType;

export function MechanicsMatrix({ vendors }: MechanicsMatrixProps) {
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('all');
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [onlyPinned, setOnlyPinned] = useState<boolean>(false);

  const togglePin = (id: string) => {
    setPinnedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const visibleVendors = useMemo(() => {
    return vendors.filter((v) => {
      if (onlyPinned && pinnedIds.length > 0) return pinnedIds.includes(v.id);
      if (regionFilter !== 'all' && v.region !== regionFilter) return false;
      return true;
    });
  }, [vendors, regionFilter, onlyPinned, pinnedIds]);

  return (
    <section aria-label="厂商收费机制对比矩阵" className="panel">
      <div className="toolbar">
        <div className="toolbar-row">
          <div className="chip-group">
            {[
              { id: 'all' as const, label: '全部平台' },
              { id: 'global' as const, label: '海外官方' },
              { id: 'china' as const, label: '国内官方' },
              { id: 'cloud' as const, label: '云与聚合平台' },
            ].map((r) => (
              <button
                key={r.id}
                id={`mech-region-${r.id}`}
                type="button"
                className={`chip ${regionFilter === r.id ? 'active' : ''}`}
                onClick={() => {
                  setRegionFilter(r.id);
                  setOnlyPinned(false);
                }}
              >
                {r.label}
              </button>
            ))}
          </div>

          <div className="chip-group">
            <button
              id="btn-mech-only-pinned"
              type="button"
              className={`toggle-chip ${onlyPinned ? 'active' : ''}`}
              onClick={() => setOnlyPinned(!onlyPinned)}
              disabled={pinnedIds.length === 0}
              title="勾选下方厂商右侧的图钉按钮，可挑选 2–4 家做并排深比"
            >
              <Pin size={12} />
              仅看固定对比 ({pinnedIds.length}/4)
            </button>
            {pinnedIds.length > 0 && (
              <button
                id="btn-mech-clear-pins"
                type="button"
                className="icon-btn"
                onClick={() => {
                  setPinnedIds([]);
                  setOnlyPinned(false);
                }}
              >
                清空固定
              </button>
            )}
          </div>
        </div>

        <div className="chip-group">
          {vendors.map((v) => {
            const isPinned = pinnedIds.includes(v.id);
            return (
              <button
                key={v.id}
                id={`pin-vendor-${v.id}`}
                type="button"
                className={`chip ${isPinned ? 'active' : ''}`}
                onClick={() => togglePin(v.id)}
              >
                {isPinned ? <Check size={12} /> : <Pin size={12} />}
                <span>{v.nameZh}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="table-wrap">
        <table className="matrix-table" id="mechanics-comparison-table">
          <thead>
            <tr>
              <th className="matrix-sticky-col">平台 / 计费机制维度</th>
              <th>1. Prompt 缓存机制</th>
              <th>2. Batch 批处理折扣</th>
              <th>3. 长上下文阶梯计价</th>
              <th>4. 峰谷时段 / 加速档</th>
              <th>5. 推理 / 搜索 / 数据驻留</th>
              <th>6. 结算方式与免费额度</th>
            </tr>
          </thead>
          <tbody>
            {visibleVendors.map((v) => (
              <tr key={v.id}>
                <td className="matrix-sticky-col">
                  <div style={{ fontWeight: 700, fontSize: '13px' }}>{v.nameZh}</div>
                  <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)', marginTop: '2px' }}>
                    {v.name} · {v.nativeCurrency}
                  </div>
                  <div style={{ marginTop: '6px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    <a
                      href={v.officialPricingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="badge badge-info"
                    >
                      定价页 <ExternalLink size={10} />
                    </a>
                    <span className="badge badge-neutral">核验 {v.verifiedDate}</span>
                  </div>
                </td>

                <td style={{ minWidth: '230px' }}>
                  <div className="matrix-cell-title">{v.mechanics.caching.mode}</div>
                  <div className="matrix-cell-detail">
                    <div>写入：{v.mechanics.caching.writeMultiplier}</div>
                    <div>
                      读取：<strong style={{ color: 'var(--good)' }}>{v.mechanics.caching.readDiscount}</strong>
                    </div>
                    <div>驻留：{v.mechanics.caching.ttlOrStorage}</div>
                    <div style={{ marginTop: '4px', color: 'var(--ink-muted)' }}>{v.mechanics.caching.notes}</div>
                  </div>
                </td>

                <td style={{ minWidth: '200px' }}>
                  <div className="matrix-cell-title">
                    <span className={`badge ${v.mechanics.batch.supported ? 'badge-good' : 'badge-neutral'}`}>
                      {v.mechanics.batch.supported ? v.mechanics.batch.discount : '不支持标准 Batch'}
                    </span>
                    {v.mechanics.batch.stacksWithCache && (
                      <span className="badge badge-info" style={{ marginLeft: '4px' }}>
                        可与缓存叠加
                      </span>
                    )}
                  </div>
                  <div className="matrix-cell-detail">
                    <div>SLA：{v.mechanics.batch.sla}</div>
                    <div style={{ marginTop: '4px', color: 'var(--ink-muted)' }}>{v.mechanics.batch.notes}</div>
                  </div>
                </td>

                <td style={{ minWidth: '220px' }}>
                  <div className="matrix-cell-title">
                    <span className={`badge ${v.mechanics.contextTiers.hasTiers ? 'badge-warn' : 'badge-good'}`}>
                      {v.mechanics.contextTiers.hasTiers ? '存在阶梯跳档' : '全上下文平坦计价'}
                    </span>
                  </div>
                  <div className="matrix-cell-detail">
                    <div>阈值：{v.mechanics.contextTiers.thresholds}</div>
                    <div>口径：{v.mechanics.contextTiers.billingRule}</div>
                    <div style={{ marginTop: '4px', color: 'var(--ink-muted)' }}>{v.mechanics.contextTiers.notes}</div>
                  </div>
                </td>

                <td style={{ minWidth: '220px' }}>
                  <div className="matrix-cell-title">
                    {v.mechanics.peakAndSpeed.hasPeakPricing ? (
                      <span className="badge badge-danger">峰谷双轨计价</span>
                    ) : (
                      <span>全天候基准价</span>
                    )}
                  </div>
                  <div className="matrix-cell-detail">
                    <div>时段：{v.mechanics.peakAndSpeed.peakSchedule}</div>
                    <div>加速：{v.mechanics.peakAndSpeed.fastModeMultiplier}</div>
                    <div style={{ marginTop: '4px', color: 'var(--ink-muted)' }}>{v.mechanics.peakAndSpeed.notes}</div>
                  </div>
                </td>

                <td style={{ minWidth: '230px' }}>
                  <div className="matrix-cell-detail">
                    <div>
                      <strong>推理：</strong>
                      {v.mechanics.reasoningAndTools.reasoningBilling}
                    </div>
                    <div style={{ marginTop: '4px' }}>
                      <strong>搜索：</strong>
                      {v.mechanics.reasoningAndTools.webSearchFee}
                    </div>
                    <div style={{ marginTop: '4px' }}>
                      <strong>驻留：</strong>
                      {v.mechanics.reasoningAndTools.dataResidency}
                    </div>
                  </div>
                </td>

                <td style={{ minWidth: '210px' }}>
                  <div className="matrix-cell-detail">
                    <div>
                      <strong>结算：</strong>
                      {v.mechanics.billingAndFreeTier.paymentModel}
                    </div>
                    <div style={{ marginTop: '4px' }}>
                      <strong>免费额度：</strong>
                      {v.mechanics.billingAndFreeTier.freeTier}
                    </div>
                    <div style={{ marginTop: '4px', color: 'var(--ink-muted)' }}>
                      {v.mechanics.billingAndFreeTier.rateLimitNotes}
                    </div>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
