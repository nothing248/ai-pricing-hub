import { AlertTriangle, CheckCircle2, ExternalLink, RefreshCw, ShieldAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ChangelogEvent, PricingCatalog, SourceHealthReport } from '../types/pricing.ts';

interface ChangelogAndSourcesProps {
  events: ChangelogEvent[];
  catalog: PricingCatalog;
  sourceHealth: SourceHealthReport;
}

type EventFilter = 'all' | ChangelogEvent['eventType'];

const EVENT_TYPE_LABELS: Record<ChangelogEvent['eventType'], { label: string; badgeClass: string }> = {
  scheduled_alert: { label: '即将生效预警', badgeClass: 'badge-warn' },
  price_drop: { label: '降价', badgeClass: 'badge-good' },
  price_increase: { label: '涨价', badgeClass: 'badge-danger' },
  new_model: { label: '新模型上线', badgeClass: 'badge-info' },
  mechanics_update: { label: '计费机制变更', badgeClass: 'badge-neutral' },
};

export function ChangelogAndSources({ events, catalog, sourceHealth }: ChangelogAndSourcesProps) {
  const [eventFilter, setEventFilter] = useState<EventFilter>('all');

  const filteredEvents = useMemo(() => {
    return events.filter((e) => eventFilter === 'all' || e.eventType === eventFilter);
  }, [events, eventFilter]);

  return (
    <section aria-label="调价日志与自动数据源健康监控" className="split-grid">
      {/* Left: Changelog Timeline */}
      <div className="panel">
        <div className="toolbar">
          <div className="toolbar-row">
            <h2 style={{ margin: 0, fontSize: '16px' }}>调价历史与机制变更日志</h2>
            <span className="mono" style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
              共 {filteredEvents.length} 条记录
            </span>
          </div>
          <div className="chip-group">
            {[
              { id: 'all' as const, label: '全部' },
              { id: 'scheduled_alert' as const, label: '即将生效预警' },
              { id: 'price_drop' as const, label: '降价' },
              { id: 'price_increase' as const, label: '涨价' },
              { id: 'new_model' as const, label: '新模型' },
              { id: 'mechanics_update' as const, label: '机制变更' },
            ].map((f) => (
              <button
                key={f.id}
                id={`changelog-filter-${f.id}`}
                type="button"
                className={`chip ${eventFilter === f.id ? 'active' : ''}`}
                onClick={() => setEventFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="timeline-list">
          {filteredEvents.map((ev) => {
            const meta = EVENT_TYPE_LABELS[ev.eventType];
            return (
              <article
                key={ev.id}
                className={`timeline-item ${ev.eventType === 'scheduled_alert' ? 'alert' : ''}`}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span className="mono" style={{ fontSize: '12px', fontWeight: 700 }}>
                      {ev.date}
                    </span>
                    <span className={`badge ${meta.badgeClass}`}>{meta.label}</span>
                    <span className="badge badge-neutral">{ev.vendorName}</span>
                    {ev.sourceType === 'auto_diff' && <span className="badge badge-info">自动 Diff</span>}
                  </div>
                  {ev.sourceUrl && (
                    <a
                      href={ev.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    >
                      依据 <ExternalLink size={11} />
                    </a>
                  )}
                </div>

                <h3 style={{ margin: '6px 0 4px', fontSize: '14px' }}>{ev.title}</h3>
                <p style={{ margin: 0, fontSize: '12px', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                  {ev.summary}
                </p>

                {(ev.oldPrice || ev.newPrice) && (
                  <div
                    className="mono"
                    style={{
                      marginTop: '8px',
                      paddingTop: '6px',
                      borderTop: '1px solid var(--border)',
                      fontSize: '12px',
                      display: 'flex',
                      gap: '10px',
                      flexWrap: 'wrap',
                    }}
                  >
                    {ev.oldPrice && <span style={{ color: 'var(--ink-muted)' }}>旧：{ev.oldPrice}</span>}
                    {ev.oldPrice && ev.newPrice && <span>→</span>}
                    {ev.newPrice && <span style={{ fontWeight: 600 }}>新：{ev.newPrice}</span>}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>

      {/* Right: Sync Pipeline & Official Source Health */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div className="panel">
          <div className="toolbar">
            <div className="toolbar-row">
              <h2 style={{ margin: 0, fontSize: '15px' }}>自动化上游数据源</h2>
              <span className="badge badge-good">
                <RefreshCw size={11} /> 每日 UTC 02:00 自动同步
              </span>
            </div>
            <div style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
              GitHub Actions 定时运行 <code className="mono">npm run sync && npm run check-sources</code>，自动比对价目 Diff 并重新部署看板。
            </div>
          </div>

          <div className="source-list">
            {catalog.sources.map((s) => (
              <div key={s.name} className="source-item">
                <div>
                  <div style={{ fontWeight: 600, fontSize: '13px' }}>{s.name}</div>
                  <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                    耗时 {s.latencyMs}ms · 抓取条目 {s.recordCount}
                  </div>
                </div>
                <span className={`badge ${s.status === 'ok' ? 'badge-good' : 'badge-danger'}`}>
                  {s.status === 'ok' ? '同步正常' : '异常降级'}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <div className="toolbar">
            <div className="toolbar-row">
              <h2 style={{ margin: 0, fontSize: '15px' }}>15 大官方定价页探活与指纹</h2>
              <span className="mono" style={{ fontSize: '12px', color: 'var(--good)' }}>
                {sourceHealth.reachable}/{sourceHealth.total} 可直达
              </span>
            </div>
            <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
              最近探测时间：{sourceHealth.checkedAt.slice(0, 16).replace('T', ' ')} UTC
            </div>
          </div>

          <div className="source-list">
            {sourceHealth.vendors.map((v) => (
              <div key={v.vendorId} className="source-item">
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontWeight: 600, fontSize: '13px' }}>{v.vendorName}</span>
                    {v.contentChanged && <span className="badge badge-warn">页面指纹有变动</span>}
                  </div>
                  <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                    HTTP {v.httpCode ?? 'ERR'} · {v.latencyMs}ms · SHA:{v.fingerprint ?? '—'}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                  {v.status === 'reachable' ? (
                    <span className="badge badge-good">
                      <CheckCircle2 size={11} /> 正常
                    </span>
                  ) : v.status === 'bot_protected' ? (
                    <span className="badge badge-warn">
                      <ShieldAlert size={11} /> 反爬保护
                    </span>
                  ) : (
                    <span className="badge badge-danger">
                      <AlertTriangle size={11} /> 不可达
                    </span>
                  )}
                  <a
                    href={v.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="icon-btn"
                    style={{ padding: '4px 7px' }}
                    aria-label={`访问 ${v.vendorName} 官方定价页`}
                  >
                    <ExternalLink size={11} />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>

        {sourceHealth.tokenDocs && sourceHealth.tokenDocs.length > 0 && (
          <div className="panel">
            <div className="toolbar">
              <div className="toolbar-row">
                <h2 style={{ margin: 0, fontSize: '15px' }}>官方 Token 规则文档探活与漂移监控</h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  {sourceHealth.tokenDocsSummary && sourceHealth.tokenDocsSummary.driftCount > 0 && (
                    <span className="badge badge-warn mono">
                      {sourceHealth.tokenDocsSummary.driftCount} 处参数漂移
                    </span>
                  )}
                  <span className="mono" style={{ fontSize: '12px', color: 'var(--good)' }}>
                    {sourceHealth.tokenDocsSummary?.reachable ??
                      sourceHealth.tokenDocs.filter((d) => d.status === 'reachable').length}
                    /{sourceHealth.tokenDocs.length} 可直达
                  </span>
                </div>
              </div>
              <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                每日自动提取 5 家机读文档（OpenAI / Anthropic / Google / DeepSeek / Qwen）并监测全部规则页指纹
              </div>
            </div>

            <div className="source-list">
              {sourceHealth.tokenDocs.map((doc) => (
                <div key={doc.id} className="source-item">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 600, fontSize: '13px' }}>{doc.label}</span>
                      {doc.syncMode === 'auto_synced' ? (
                        <span
                          className={`badge ${
                            doc.extractorStatus === 'ok' ? 'badge-info' : 'badge-warn'
                          }`}
                        >
                          {doc.extractorStatus === 'ok' ? '自动解析正常' : '提取降级'}
                        </span>
                      ) : (
                        <span className="badge badge-neutral">指纹监控</span>
                      )}
                      {doc.ruleDriftDetected && (
                        <span className="badge badge-warn" title={doc.driftSummary ?? undefined}>
                          参数漂移
                        </span>
                      )}
                      {doc.contentChanged && <span className="badge badge-warn">文档内容有变动</span>}
                    </div>
                    <div className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                      HTTP {doc.httpCode ?? 'ERR'} · {doc.latencyMs}ms · SHA:{doc.fingerprint ?? '—'}
                    </div>
                    {doc.driftSummary && (
                      <div className="mono" style={{ fontSize: '11px', color: 'var(--warn)', marginTop: '2px' }}>
                        {doc.driftSummary}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                    {doc.status === 'reachable' ? (
                      <span className="badge badge-good">
                        <CheckCircle2 size={11} /> 正常
                      </span>
                    ) : doc.status === 'bot_protected' ? (
                      <span className="badge badge-warn">
                        <ShieldAlert size={11} /> 反爬保护
                      </span>
                    ) : (
                      <span className="badge badge-danger">
                        <AlertTriangle size={11} /> 不可达
                      </span>
                    )}
                    <a
                      href={doc.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="icon-btn"
                      style={{ padding: '4px 7px' }}
                      aria-label={`访问 ${doc.label}`}
                    >
                      <ExternalLink size={11} />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
