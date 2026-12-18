import type { ActiveTab } from '../components/Navigation.tsx';
import type { CatalogModel, CurrencyMode, ThemeMode, TokenUnitMode } from '../types/pricing.ts';

const GA_MEASUREMENT_ID = typeof __GA_MEASUREMENT_ID__ === 'string' ? __GA_MEASUREMENT_ID__ : '';

const TAB_TITLES: Record<ActiveTab, string> = {
  pricing: 'API 比价表',
  mechanics: '计费机制矩阵',
  subscriptions: '订阅与套餐',
  promos: '区域限时优惠',
  tokens: 'Token 换算器',
  simulator: '成本模拟器',
  changelog: '调价日志与更新源',
};

let lastTrackedTab: ActiveTab | null = null;

export function isAnalyticsEnabled(): boolean {
  if (!GA_MEASUREMENT_ID || typeof window === 'undefined') {
    return false;
  }
  const protocol = window.location.protocol;
  if (protocol !== 'http:' && protocol !== 'https:') {
    return false;
  }
  return typeof window.gtag === 'function';
}

function sendEvent(
  eventName: string,
  params: Record<string, string | number | boolean>,
): void {
  if (!isAnalyticsEnabled()) return;
  try {
    window.gtag?.('event', eventName, params);
  } catch {
    // Analytics should never interrupt UI interactions
  }
}

export function trackTabView(tab: ActiveTab): void {
  if (!isAnalyticsEnabled()) return;
  if (lastTrackedTab === tab) return;
  lastTrackedTab = tab;

  const rawPath = (window.location.pathname || '/').replace(/\/index\.html$/, '/');
  const basePath = rawPath.endsWith('/') ? rawPath : `${rawPath}/`;

  sendEvent('page_view', {
    page_title: `${TAB_TITLES[tab]} | AI Pricing Ledger`,
    page_path: `${basePath}${tab}`,
    page_location: `${window.location.origin}${rawPath}#${tab}`,
    tab_id: tab,
  });
}

export function trackModelDetailView(model: CatalogModel): void {
  sendEvent('model_detail_view', {
    model_id: model.id,
    model_name: model.name,
    vendor_id: model.vendorId,
    vendor_name: model.vendorName,
    category: model.category,
  });
}

export function trackCatalogExport(
  fileFormat: 'csv' | 'json',
  currency: CurrencyMode,
  modelCount: number,
): void {
  sendEvent('export_catalog', {
    file_format: fileFormat,
    currency,
    model_count: modelCount,
  });
}

export function trackPreferenceChange(
  settingName: 'currency' | 'unit_mode' | 'theme',
  settingValue: CurrencyMode | TokenUnitMode | ThemeMode,
): void {
  sendEvent('preference_change', {
    setting_name: settingName,
    setting_value: settingValue,
  });
}

export function trackSimulatorModelAction(
  action: 'add' | 'remove',
  modelId: string,
  source: 'simulator' | 'drawer',
): void {
  sendEvent('simulator_model_select', {
    action,
    model_id: modelId,
    source,
  });
}

export function trackSimulatorPreset(presetId: string, presetLabel: string): void {
  sendEvent('simulator_preset_select', {
    preset_id: presetId,
    preset_label: presetLabel,
  });
}

export function trackBannerClick(eventId: string): void {
  sendEvent('alert_banner_click', {
    event_id: eventId,
  });
}

export function trackTokenPreset(presetId: string, presetLabel: string): void {
  sendEvent('token_preset_select', {
    preset_id: presetId,
    preset_label: presetLabel,
  });
}

export function trackTokenToSimulator(modelId: string, totalInputTokens: number): void {
  sendEvent('token_to_simulator', {
    model_id: modelId,
    total_input_tokens: totalInputTokens,
  });
}

