import { Download, Moon, Sun } from 'lucide-react';
import type { CurrencyMode, ThemeMode, TokenUnitMode } from '../types/pricing.ts';

interface TopBarProps {
  currency: CurrencyMode;
  onCurrencyChange: (c: CurrencyMode) => void;
  unitMode: TokenUnitMode;
  onUnitModeChange: (u: TokenUnitMode) => void;
  theme: ThemeMode;
  onThemeToggle: () => void;
  usdToCny: number;
  generatedAt: string;
  onExportCsv: () => void;
  onExportJson: () => void;
}

export function TopBar({
  currency,
  onCurrencyChange,
  unitMode,
  onUnitModeChange,
  theme,
  onThemeToggle,
  usdToCny,
  generatedAt,
  onExportCsv,
  onExportJson,
}: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand-block">
          <div className="brand-mark" aria-hidden="true">
            ¥/$
          </div>
          <div className="brand-titles">
            <h1>AI 模型全平台定价与计费机制看板</h1>
            <p className="brand-subtitle">
              <span>海内外主流厂商 · 多模态 API · 订阅与 Coding Plan</span>
              <span className="fx-pill" title="实时汇率来源 open.er-api.com">
                1 USD = ¥{usdToCny.toFixed(4)}
              </span>
              <span className="fx-pill">同步于 {generatedAt.slice(0, 10)}</span>
            </p>
          </div>
        </div>

        <div className="topbar-controls">
          <div className="segmented" role="group" aria-label="币种切换">
            <button
              id="btn-currency-usd"
              type="button"
              className={currency === 'USD' ? 'active' : ''}
              onClick={() => onCurrencyChange('USD')}
            >
              USD $
            </button>
            <button
              id="btn-currency-cny"
              type="button"
              className={currency === 'CNY' ? 'active' : ''}
              onClick={() => onCurrencyChange('CNY')}
            >
              CNY ¥
            </button>
          </div>

          <div className="segmented" role="group" aria-label="Token 计价单位">
            <button
              id="btn-unit-1m"
              type="button"
              className={unitMode === 'per_1m' ? 'active' : ''}
              onClick={() => onUnitModeChange('per_1m')}
            >
              / 1M Tokens
            </button>
            <button
              id="btn-unit-1k"
              type="button"
              className={unitMode === 'per_1k' ? 'active' : ''}
              onClick={() => onUnitModeChange('per_1k')}
            >
              / 1K Tokens
            </button>
          </div>

          <button
            id="btn-export-csv"
            type="button"
            className="icon-btn"
            onClick={onExportCsv}
            title="导出全量 390+ 模型价目表为 CSV（支持 Excel 直接打开）"
          >
            <Download size={14} />
            CSV
          </button>

          <button
            id="btn-export-json"
            type="button"
            className="icon-btn"
            onClick={onExportJson}
            title="导出全量 390+ 模型价目表为 JSON"
          >
            <Download size={14} />
            JSON
          </button>

          <button
            id="btn-toggle-theme"
            type="button"
            className="icon-btn"
            onClick={onThemeToggle}
            aria-label={theme === 'light' ? '切换到深色模式' : '切换到浅色模式'}
            title={theme === 'light' ? '切换到深色模式' : '切换到浅色模式'}
          >
            {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
          </button>
        </div>
      </div>
    </header>
  );
}
