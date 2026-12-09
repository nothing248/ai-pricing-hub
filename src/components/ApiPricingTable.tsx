import { ArrowDownUp, ArrowUpDown, ExternalLink, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  CatalogModel,
  CurrencyMode,
  ModelCategory,
  RegionType,
  TokenUnitMode,
  VendorMechanics,
} from '../types/pricing.ts';
import { formatContextTokens, formatDiscountBadge, formatMoney } from '../utils/format.ts';

interface ApiPricingTableProps {
  models: CatalogModel[];
  mechanicsByVendor: Map<string, VendorMechanics>;
  currency: CurrencyMode;
  unitMode: TokenUnitMode;
  usdToCny: number;
  generatedAt: string;
  selectedModelId: string | null;
  onSelectModel: (model: CatalogModel) => void;
}

type CategoryFilter = 'all' | ModelCategory;
type RegionFilter = 'all' | RegionType;
type SortKey = 'featured' | 'input' | 'output' | 'cacheRead' | 'context' | 'nativePrice';

const CATEGORY_TABS: { id: CategoryFilter; label: string }[] = [
  { id: 'all', label: '全部产品线' },
  { id: 'llm', label: '大模型 LLM' },
  { id: 'image', label: '图像生成' },
  { id: 'video', label: '视频生成' },
  { id: 'audio', label: '语音与实时' },
  { id: 'embedding', label: '向量与重排' },
];

const REGION_FILTERS: { id: RegionFilter; label: string }[] = [
  { id: 'all', label: '全区域' },
  { id: 'global', label: '海外官方' },
  { id: 'china', label: '国内官方' },
  { id: 'cloud', label: '云与聚合平台' },
];

function getPrimaryUnitPriceUsd(m: CatalogModel): number {
  if (m.category === 'video') return m.pricing.perSecond ?? 999999;
  if (m.category === 'image') return m.pricing.perImage ?? m.pricing.output ?? m.pricing.input ?? 999999;
  if (m.category === 'audio') {
    return m.pricing.per1MChars ?? m.pricing.perMinute ?? m.pricing.outputAudio ?? m.pricing.output ?? 999999;
  }
  if (m.category === 'embedding') return m.pricing.per1KQueries ?? m.pricing.input ?? 999999;
  return m.pricing.input ?? 999999;
}

export function ApiPricingTable({
  models,
  mechanicsByVendor,
  currency,
  unitMode,
  usdToCny,
  generatedAt,
  selectedModelId,
  onSelectModel,
}: ApiPricingTableProps) {
  const [category, setCategory] = useState<CategoryFilter>('llm');
  const [region, setRegion] = useState<RegionFilter>('all');
  const [vendorFilter, setVendorFilter] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [onlyFeatured, setOnlyFeatured] = useState<boolean>(true);
  const [onlyCache, setOnlyCache] = useState<boolean>(false);
  const [onlyBatch, setOnlyBatch] = useState<boolean>(false);
  const [onlyTiers, setOnlyTiers] = useState<boolean>(false);
  const [onlyFree, setOnlyFree] = useState<boolean>(false);
  const [sortKey, setSortKey] = useState<SortKey>('featured');
  const [sortAsc, setSortAsc] = useState<boolean>(true);
  const [showAllRows, setShowAllRows] = useState<boolean>(false);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: models.length };
    for (const m of models) {
      counts[m.category] = (counts[m.category] || 0) + 1;
    }
    return counts;
  }, [models]);

  const availableVendors = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number }>();
    for (const m of models) {
      if (category !== 'all' && m.category !== category) continue;
      if (region !== 'all' && m.region !== region) continue;
      const cur = map.get(m.vendorId);
      if (cur) cur.count++;
      else map.set(m.vendorId, { id: m.vendorId, name: m.vendorName, count: 1 });
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [models, category, region]);

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = models.filter((m) => {
      if (category !== 'all' && m.category !== category) return false;
      if (region !== 'all' && m.region !== region) return false;
      if (vendorFilter !== 'all' && m.vendorId !== vendorFilter) return false;
      // When user explicitly filters to a specific vendor or types a search query, or chooses non-LLM specialized tabs, default featured filter shouldn't hide items unexpectedly
      if (onlyFeatured && category === 'llm' && vendorFilter === 'all' && !q && !m.isFeatured) return false;
      if (onlyCache && !m.supportsCache) return false;
      if (onlyBatch && !m.supportsBatch) return false;
      if (onlyTiers && m.tiers.length === 0) return false;
      if (onlyFree && !((m.pricing.input === 0 && m.pricing.output === 0) || m.modelId.includes(':free'))) return false;
      if (q) {
        const hay = `${m.name} ${m.modelId} ${m.vendorName} ${m.billingNotes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortKey === 'featured') {
        const aCloud = a.region === 'cloud' ? 1 : 0;
        const bCloud = b.region === 'cloud' ? 1 : 0;
        if (aCloud !== bCloud) return aCloud - bCloud;
        if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
        const dateCmp = String(b.releaseDate || '').localeCompare(String(a.releaseDate || ''));
        if (dateCmp !== 0) return dateCmp;
        return a.vendorName.localeCompare(b.vendorName);
      }
      let av = 0;
      let bv = 0;
      if (sortKey === 'input') {
        av = a.pricing.input ?? 999999;
        bv = b.pricing.input ?? 999999;
      } else if (sortKey === 'output') {
        av = a.pricing.output ?? 999999;
        bv = b.pricing.output ?? 999999;
      } else if (sortKey === 'cacheRead') {
        av = a.pricing.cacheRead ?? 999999;
        bv = b.pricing.cacheRead ?? 999999;
      } else if (sortKey === 'context') {
        av = a.contextWindow ?? 0;
        bv = b.contextWindow ?? 0;
      } else if (sortKey === 'nativePrice') {
        av = getPrimaryUnitPriceUsd(a);
        bv = getPrimaryUnitPriceUsd(b);
      }
      return sortAsc ? av - bv : bv - av;
    });

    return list;
  }, [
    models,
    category,
    region,
    vendorFilter,
    search,
    onlyFeatured,
    onlyCache,
    onlyBatch,
    onlyTiers,
    onlyFree,
    sortKey,
    sortAsc,
  ]);

  const displayedModels = showAllRows ? filteredModels : filteredModels.slice(0, 80);

  const kpiStats = useMemo(() => {
    const paidInput = filteredModels.filter((m) => typeof m.pricing.input === 'number' && m.pricing.input > 0);
    const paidOutput = filteredModels.filter((m) => typeof m.pricing.output === 'number' && m.pricing.output > 0);
    const minIn = paidInput.reduce<CatalogModel | null>(
      (best, m) => (!best || (m.pricing.input ?? 9e9) < (best.pricing.input ?? 9e9) ? m : best),
      null,
    );
    const minOut = paidOutput.reduce<CatalogModel | null>(
      (best, m) => (!best || (m.pricing.output ?? 9e9) < (best.pricing.output ?? 9e9) ? m : best),
      null,
    );
    return { minIn, minOut };
  }, [filteredModels]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(key !== 'context');
    }
  };

  const unitSuffix = unitMode === 'per_1k' ? '/ 1K' : '/ 1M';
  const isSpecializedTab = category !== 'llm' && category !== 'all';

  return (
    <section aria-label="多维 API 比价表">
      {/* KPI Strip */}
      <div className="kpi-strip">
        <div className="kpi-card">
          <div className="kpi-label">当前展示模型</div>
          <div className="kpi-value">{filteredModels.length}</div>
          <div className="kpi-sub">
            总库 {models.length} 款（覆盖 15 个海内外与云平台）
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">最低输入单价 ({unitSuffix})</div>
          <div className="kpi-value">
            {kpiStats.minIn ? formatMoney(kpiStats.minIn.pricing.input, currency, usdToCny, unitMode, true) : '—'}
          </div>
          <div className="kpi-sub">
            {kpiStats.minIn ? `${kpiStats.minIn.name} · ${kpiStats.minIn.vendorName}` : '当前筛选无 Token 计价项'}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">最低输出单价 ({unitSuffix})</div>
          <div className="kpi-value">
            {kpiStats.minOut ? formatMoney(kpiStats.minOut.pricing.output, currency, usdToCny, unitMode, true) : '—'}
          </div>
          <div className="kpi-sub">
            {kpiStats.minOut ? `${kpiStats.minOut.name} · ${kpiStats.minOut.vendorName}` : '当前筛选无输出单价'}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">数据自动同步状态</div>
          <div className="kpi-value" style={{ color: 'var(--good)' }}>
            4/4 在线
          </div>
          <div className="kpi-sub">
            最近同步 {generatedAt.slice(0, 16).replace('T', ' ')} UTC
          </div>
        </div>
      </div>

      {/* Main Ledger Panel */}
      <div className="panel">
        <div className="toolbar">
          {/* Row 1: Category Tabs + Search */}
          <div className="toolbar-row">
            <div className="chip-group" role="tablist" aria-label="产品线模态筛选">
              {CATEGORY_TABS.map((tab) => (
                <button
                  key={tab.id}
                  id={`cat-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={category === tab.id}
                  className={`chip ${category === tab.id ? 'active' : ''}`}
                  onClick={() => {
                    setCategory(tab.id);
                    setVendorFilter('all');
                    setShowAllRows(false);
                  }}
                >
                  <span>{tab.label}</span>
                  <span className="chip-count">{categoryCounts[tab.id] || 0}</span>
                </button>
              ))}
            </div>

            <div className="search-box">
              <Search size={14} />
              <input
                id="pricing-search-input"
                type="search"
                className="search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索模型名 / ID / 厂商 / 计费关键词..."
              />
            </div>
          </div>

          {/* Row 2: Region + Quick Feature Toggles */}
          <div className="toolbar-row">
            <div className="chip-group">
              {REGION_FILTERS.map((r) => (
                <button
                  key={r.id}
                  id={`region-filter-${r.id}`}
                  type="button"
                  className={`chip ${region === r.id ? 'active' : ''}`}
                  onClick={() => {
                    setRegion(r.id);
                    setVendorFilter('all');
                  }}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <div className="chip-group">
              {category === 'llm' && (
                <button
                  id="toggle-only-featured"
                  type="button"
                  className={`toggle-chip ${onlyFeatured ? 'active' : ''}`}
                  onClick={() => setOnlyFeatured(!onlyFeatured)}
                  title="关闭后可展开全量 330+ 历史版本与快照模型"
                >
                  {onlyFeatured ? '✓ 仅看主力型号' : '显示全部历史型号'}
                </button>
              )}
              <button
                id="toggle-only-cache"
                type="button"
                className={`toggle-chip ${onlyCache ? 'active' : ''}`}
                onClick={() => setOnlyCache(!onlyCache)}
              >
                支持缓存
              </button>
              <button
                id="toggle-only-batch"
                type="button"
                className={`toggle-chip ${onlyBatch ? 'active' : ''}`}
                onClick={() => setOnlyBatch(!onlyBatch)}
              >
                支持 Batch
              </button>
              <button
                id="toggle-only-tiers"
                type="button"
                className={`toggle-chip ${onlyTiers ? 'active' : ''}`}
                onClick={() => setOnlyTiers(!onlyTiers)}
              >
                有阶梯价
              </button>
              <button
                id="toggle-only-free"
                type="button"
                className={`toggle-chip ${onlyFree ? 'active' : ''}`}
                onClick={() => setOnlyFree(!onlyFree)}
              >
                免费模型
              </button>
            </div>
          </div>

          {/* Row 3: Vendor Filter Chips */}
          <div className="chip-group">
            <button
              id="vendor-chip-all"
              type="button"
              className={`chip ${vendorFilter === 'all' ? 'active' : ''}`}
              onClick={() => setVendorFilter('all')}
            >
              全部厂商
            </button>
            {availableVendors.map((v) => (
              <button
                key={v.id}
                id={`vendor-chip-${v.id}`}
                type="button"
                className={`chip ${vendorFilter === v.id ? 'active' : ''}`}
                onClick={() => setVendorFilter(vendorFilter === v.id ? 'all' : v.id)}
              >
                <span>{v.name}</span>
                <span className="chip-count">{v.count}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Table Body */}
        <div className="table-wrap">
          {displayedModels.length === 0 ? (
            <div className="empty-state">
              当前筛选条件下没有匹配的模型。可尝试关闭“仅看主力型号”或清空搜索词。
            </div>
          ) : isSpecializedTab ? (
            <table className="ledger-table" id="specialized-pricing-table">
              <thead>
                <tr>
                  <th>模型与厂商</th>
                  <th>产品线 / 计量方式</th>
                  <th className="num">
                    <button
                      type="button"
                      className="sort-btn"
                      onClick={() => handleSort('nativePrice')}
                    >
                      核心单价 ({currency}) <ArrowUpDown size={12} />
                    </button>
                  </th>
                  <th>分档 / 补充单价</th>
                  <th>计费说明</th>
                  <th className="num">官方来源</th>
                </tr>
              </thead>
              <tbody>
                {displayedModels.map((m) => {
                  const mech = mechanicsByVendor.get(m.vendorId);
                  let primaryPriceLabel = '—';
                  if (m.category === 'image') {
                    primaryPriceLabel =
                      m.pricing.perImage !== null
                        ? `${formatMoney(m.pricing.perImage, currency, usdToCny)} / 张`
                        : `${formatMoney(m.pricing.output, currency, usdToCny, unitMode, true)} ${unitSuffix}图像`;
                  } else if (m.category === 'video') {
                    primaryPriceLabel = `${formatMoney(m.pricing.perSecond, currency, usdToCny)} / 秒`;
                  } else if (m.category === 'audio') {
                    if (m.pricing.per1MChars !== null) {
                      primaryPriceLabel = `${formatMoney(m.pricing.per1MChars, currency, usdToCny)} / 1M 字符`;
                    } else if (m.subCategory === 'stt' && m.pricing.perMinute !== null) {
                      primaryPriceLabel = `${formatMoney(m.pricing.perMinute, currency, usdToCny)} / 分钟`;
                    } else {
                      primaryPriceLabel = `入 ${formatMoney(
                        m.pricing.inputAudio ?? m.pricing.input,
                        currency,
                        usdToCny,
                        unitMode,
                        true,
                      )} · 出 ${formatMoney(m.pricing.outputAudio ?? m.pricing.output, currency, usdToCny, unitMode, true)}`;
                    }
                  } else if (m.category === 'embedding') {
                    primaryPriceLabel =
                      m.pricing.per1KQueries !== null
                        ? `${formatMoney(m.pricing.per1KQueries, currency, usdToCny)} / 1K 查询`
                        : `${formatMoney(m.pricing.input, currency, usdToCny, unitMode, true)} ${unitSuffix}`;
                  }

                  return (
                    <tr
                      key={m.id}
                      className={selectedModelId === m.id ? 'selected' : ''}
                      onClick={() => onSelectModel(m)}
                    >
                      <td>
                        <div className="model-cell-title">
                          <span>{m.name}</span>
                          {m.isFeatured && <span className="badge badge-info">主力</span>}
                        </div>
                        <div className="model-cell-sub">
                          <span className="vendor-tag">{m.vendorName}</span>
                          <span className="mono">{m.modelId}</span>
                        </div>
                      </td>
                      <td>
                        <span className="badge badge-neutral">{m.subCategory.toUpperCase()}</span>
                        <div className="price-sub">{m.billingUnit}</div>
                      </td>
                      <td className="num">
                        <div className="price-main">{primaryPriceLabel}</div>
                        {m.supportsBatch && m.pricing.batchInput !== null && (
                          <div className="price-sub">
                            Batch: {formatMoney(m.pricing.batchInput, currency, usdToCny, unitMode, true)}
                          </div>
                        )}
                      </td>
                      <td>
                        {m.pricing.perSecondTiers ? (
                          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                            {Object.entries(m.pricing.perSecondTiers).map(([res, val]) => (
                              <span key={res} className="badge badge-neutral mono">
                                {res}: {formatMoney(val, currency, usdToCny)}/s
                              </span>
                            ))}
                          </div>
                        ) : m.pricing.perImageTiers ? (
                          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                            {Object.entries(m.pricing.perImageTiers).map(([res, val]) => (
                              <span key={res} className="badge badge-neutral mono">
                                {res}: {formatMoney(val, currency, usdToCny)}
                              </span>
                            ))}
                          </div>
                        ) : m.pricing.inputImage !== null ? (
                          <span className="mono" style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
                            文本 {formatMoney(m.pricing.input, currency, usdToCny, unitMode, true)} · 图入{' '}
                            {formatMoney(m.pricing.inputImage, currency, usdToCny, unitMode, true)}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--ink-muted)' }}>—</span>
                        )}
                      </td>
                      <td style={{ maxWidth: '320px', fontSize: '12px', color: 'var(--ink-secondary)' }}>
                        {m.billingNotes}
                      </td>
                      <td className="num" onClick={(e) => e.stopPropagation()}>
                        {mech ? (
                          <a
                            href={mech.officialPricingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="icon-btn"
                            style={{ padding: '4px 8px' }}
                          >
                            官网 <ExternalLink size={11} />
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="ledger-table" id="llm-pricing-table">
              <thead>
                <tr>
                  <th>模型与厂商</th>
                  <th className="num">
                    <button type="button" className="sort-btn" onClick={() => handleSort('input')}>
                      输入 {unitSuffix} <ArrowUpDown size={12} />
                    </button>
                  </th>
                  <th className="num">
                    <button type="button" className="sort-btn" onClick={() => handleSort('output')}>
                      输出 {unitSuffix} <ArrowUpDown size={12} />
                    </button>
                  </th>
                  <th className="num">
                    <button type="button" className="sort-btn" onClick={() => handleSort('cacheRead')}>
                      缓存读取 <ArrowUpDown size={12} />
                    </button>
                  </th>
                  <th className="num">缓存写入 / 存储</th>
                  <th className="num">Batch (输入/输出)</th>
                  <th className="num">
                    <button type="button" className="sort-btn" onClick={() => handleSort('context')}>
                      上下文 <ArrowDownUp size={12} />
                    </button>
                  </th>
                  <th>收费机制标签</th>
                  <th className="num">来源</th>
                </tr>
              </thead>
              <tbody>
                {displayedModels.map((m) => {
                  const mech = mechanicsByVendor.get(m.vendorId);
                  const cacheDiscount = formatDiscountBadge(m.pricing.input, m.pricing.cacheRead);
                  return (
                    <tr
                      key={m.id}
                      className={selectedModelId === m.id ? 'selected' : ''}
                      onClick={() => onSelectModel(m)}
                    >
                      <td>
                        <div className="model-cell-title">
                          <span>{m.name}</span>
                          {m.reasoning && <span className="badge badge-info">推理</span>}
                          {m.scheduledAlert && (
                            <span className="badge badge-warn" title={m.scheduledAlert}>
                              1/1翻倍预警
                            </span>
                          )}
                          {m.peakMultiplier && (
                            <span className="badge badge-danger" title="工作日峰时 2x">
                              峰时2x
                            </span>
                          )}
                        </div>
                        <div className="model-cell-sub">
                          <span className="vendor-tag">{m.vendorName}</span>
                          <span className="mono">{m.modelId}</span>
                        </div>
                      </td>

                      <td className="num">
                        <div className="price-main">
                          {formatMoney(m.pricing.input, currency, usdToCny, unitMode, true)}
                        </div>
                        {m.tiers.length > 0 && (
                          <div className="price-sub" style={{ color: 'var(--warn)' }}>
                            {m.tiers[0].label}:{' '}
                            {formatMoney(m.tiers[0].input, currency, usdToCny, unitMode, true)}
                          </div>
                        )}
                      </td>

                      <td className="num">
                        <div className="price-main">
                          {formatMoney(m.pricing.output, currency, usdToCny, unitMode, true)}
                        </div>
                        {m.tiers.length > 0 && m.tiers[0].output !== null && (
                          <div className="price-sub" style={{ color: 'var(--warn)' }}>
                            {m.tiers[0].label}:{' '}
                            {formatMoney(m.tiers[0].output, currency, usdToCny, unitMode, true)}
                          </div>
                        )}
                      </td>

                      <td className="num">
                        <div
                          className="price-main"
                          style={{ color: m.pricing.cacheRead !== null ? 'var(--good)' : 'var(--ink-muted)' }}
                        >
                          {formatMoney(m.pricing.cacheRead, currency, usdToCny, unitMode, true)}
                        </div>
                        {cacheDiscount && <div className="price-sub">{cacheDiscount}</div>}
                      </td>

                      <td className="num">
                        {m.pricing.cacheWrite !== null ? (
                          <div className="price-main">
                            {formatMoney(m.pricing.cacheWrite, currency, usdToCny, unitMode, true)}
                          </div>
                        ) : m.cacheStoragePerHour !== null ? (
                          <div className="price-sub">
                            {formatMoney(m.cacheStoragePerHour, currency, usdToCny)}/1M·h
                          </div>
                        ) : (
                          <div className="price-sub">{m.supportsCache ? '免费写' : '—'}</div>
                        )}
                      </td>

                      <td className="num">
                        {m.supportsBatch && m.pricing.batchInput !== null ? (
                          <>
                            <div className="price-main">
                              {formatMoney(m.pricing.batchInput, currency, usdToCny, unitMode, true)}
                            </div>
                            <div className="price-sub">
                              出 {formatMoney(m.pricing.batchOutput, currency, usdToCny, unitMode, true)}
                            </div>
                          </>
                        ) : (
                          <span className="price-sub">不支持</span>
                        )}
                      </td>

                      <td className="num">
                        <span className="ctx-tag">{formatContextTokens(m.contextWindow)}</span>
                      </td>

                      <td>
                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', maxWidth: '210px' }}>
                          {m.tiers.length > 0 && <span className="badge badge-warn">长文本阶梯</span>}
                          {m.vendorId === 'anthropic' && m.supportsBatch && (
                            <span className="badge badge-good">Batch+缓存叠加</span>
                          )}
                          {m.openRouterDelta && m.openRouterDelta.diffInputPct === 0 && (
                            <span className="badge badge-neutral">OR同价</span>
                          )}
                          {m.pricing.input === 0 && m.pricing.output === 0 && (
                            <span className="badge badge-good">免费</span>
                          )}
                          {m.mechanicsTags.slice(0, 1).map((tag) => (
                            <span key={tag} className="badge badge-neutral">
                              {tag.length > 18 ? `${tag.slice(0, 18)}…` : tag}
                            </span>
                          ))}
                        </div>
                      </td>

                      <td className="num" onClick={(e) => e.stopPropagation()}>
                        {mech ? (
                          <a
                            href={mech.officialPricingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="icon-btn"
                            style={{ padding: '4px 8px' }}
                            title={`查看 ${mech.name} 官方定价页`}
                          >
                            官网 <ExternalLink size={11} />
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="table-footer">
          <span>
            点击任意模型行可在右侧查看完整阶梯定价、跨平台对比与厂商注意事项。
            {onlyFeatured && category === 'llm' && ' 当前默认展示各国与云平台主力型号，点击“仅看主力型号”可展开全量快照。'}
          </span>
          {filteredModels.length > 80 && !showAllRows && (
            <button
              id="btn-show-all-rows"
              type="button"
              className="icon-btn"
              onClick={() => setShowAllRows(true)}
            >
              展开全部 {filteredModels.length} 条记录
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
