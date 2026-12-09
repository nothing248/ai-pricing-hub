import type { CatalogModel, CurrencyMode, TokenUnitMode } from '../types/pricing.ts';

export function convertUsd(amountUsd: number, currency: CurrencyMode, usdToCny: number): number {
  return currency === 'CNY' ? amountUsd * usdToCny : amountUsd;
}

export function formatMoney(
  amountUsd: number | null | undefined,
  currency: CurrencyMode,
  usdToCny: number,
  unitMode: TokenUnitMode = 'per_1m',
  scaleWithTokenUnit = false,
): string {
  if (amountUsd === null || amountUsd === undefined || !Number.isFinite(amountUsd)) {
    return '—';
  }
  const symbol = currency === 'CNY' ? '¥' : '$';
  let value = convertUsd(amountUsd, currency, usdToCny);
  if (scaleWithTokenUnit && unitMode === 'per_1k') {
    value = value / 1000;
  }
  if (value === 0) return `${symbol}0`;

  const abs = Math.abs(value);
  let decimals = 2;
  if (abs < 0.0001) decimals = 6;
  else if (abs < 0.001) decimals = 5;
  else if (abs < 0.01) decimals = 4;
  else if (abs < 0.1) decimals = 3;
  else if (abs < 10) decimals = 2;
  else if (abs < 1000) decimals = 2;
  else decimals = 0;

  return `${symbol}${value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatNativeMoney(amount: number, currency: CurrencyMode): string {
  const symbol = currency === 'CNY' ? '¥' : '$';
  if (amount === 0) return `${symbol}0`;
  const decimals = Number.isInteger(amount) ? 0 : 2;
  return `${symbol}${amount.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatContextTokens(tokens: number | null | undefined): string {
  if (!tokens || !Number.isFinite(tokens)) return '—';
  if (tokens >= 1_000_000) {
    const m = tokens / 1_000_000;
    return Number.isInteger(m) ? `${m}M` : `${m.toFixed(1)}M`;
  }
  if (tokens >= 1000) {
    return `${Math.round(tokens / 1000)}K`;
  }
  return String(tokens);
}

export function formatDiscountBadge(base: number | null, discounted: number | null): string | null {
  if (base === null || discounted === null || base <= 0) return null;
  const pct = Math.round((1 - discounted / base) * 100);
  if (pct <= 0) return null;
  return `-${pct}%`;
}

export function formatDateShort(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '—';
  return isoOrDate.slice(0, 10);
}

export function exportCatalogCsv(
  models: CatalogModel[],
  currency: CurrencyMode,
  usdToCny: number,
): void {
  const headers = [
    'Vendor',
    'Region',
    'Category',
    'Model Name',
    'Model ID',
    'Context',
    'Billing Unit',
    `Input (${currency})`,
    `Output (${currency})`,
    `Cache Read (${currency})`,
    `Cache Write (${currency})`,
    `Batch Input (${currency})`,
    `Batch Output (${currency})`,
    'Tiers',
    'Billing Notes',
  ];

  const rows = models.map((m) => [
    m.vendorName,
    m.region,
    m.category,
    m.name,
    m.modelId,
    m.contextWindow ?? '',
    m.billingUnit,
    m.pricing.input !== null ? convertUsd(m.pricing.input, currency, usdToCny).toFixed(5) : '',
    m.pricing.output !== null ? convertUsd(m.pricing.output, currency, usdToCny).toFixed(5) : '',
    m.pricing.cacheRead !== null ? convertUsd(m.pricing.cacheRead, currency, usdToCny).toFixed(5) : '',
    m.pricing.cacheWrite !== null ? convertUsd(m.pricing.cacheWrite, currency, usdToCny).toFixed(5) : '',
    m.pricing.batchInput !== null ? convertUsd(m.pricing.batchInput, currency, usdToCny).toFixed(5) : '',
    m.pricing.batchOutput !== null ? convertUsd(m.pricing.batchOutput, currency, usdToCny).toFixed(5) : '',
    m.tiers.map((t) => `${t.label}: $${t.input}/$${t.output}`).join(' | '),
    m.billingNotes,
  ]);

  const escapeCsv = (cell: unknown) => {
    const s = String(cell ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const csvContent =
    '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ai-pricing-catalog-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportCatalogJson(models: CatalogModel[]): void {
  const jsonContent = JSON.stringify(models, null, 2);
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ai-pricing-catalog-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
