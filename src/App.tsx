import { AlertTriangle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ApiPricingTable } from './components/ApiPricingTable.tsx';
import { ChangelogAndSources } from './components/ChangelogAndSources.tsx';
import { CostSimulator } from './components/CostSimulator.tsx';
import { MechanicsMatrix } from './components/MechanicsMatrix.tsx';
import { ModelDetailDrawer } from './components/ModelDetailDrawer.tsx';
import { Navigation, type ActiveTab } from './components/Navigation.tsx';
import { RegionalPromoRadar } from './components/RegionalPromoRadar.tsx';
import { SubscriptionCatalog } from './components/SubscriptionCatalog.tsx';
import { TokenConverter } from './components/TokenConverter.tsx';
import { TopBar } from './components/TopBar.tsx';
import {
  changelog,
  mechanicsByVendorId,
  pricingCatalog,
  regionalPromos,
  sourceHealth,
  subscriptions,
  tokenRulesCatalog,
  vendorMechanics,
} from './data/index.ts';
import type { CatalogModel, CurrencyMode, ThemeMode, TokenUnitMode } from './types/pricing.ts';
import {
  trackBannerClick,
  trackCatalogExport,
  trackModelDetailView,
  trackPreferenceChange,
  trackSimulatorModelAction,
  trackTabView,
  trackTokenToSimulator,
} from './utils/analytics.ts';
import { exportCatalogCsv, exportCatalogJson } from './utils/format.ts';
import { getTodayIsoDate, partitionPromos } from './utils/promos.ts';
import { resolveDefaultTokenModels } from './utils/tokenizer.ts';

const DEFAULT_SIM_IDS = [
  'openai:gpt-6.2-sol',
  'openai:gpt-6.2-astra',
  'anthropic:claude-sonnet-5-5',
  'anthropic:claude-haiku-5-5',
  'google:gemini-4-carbon',
  'google:gemini-3.8-flash',
  'xai:grok-4.7',
  'deepseek:deepseek-v4-pro',
  'deepseek:deepseek-flash',
  'alibaba-cn:qwen4-max',
  'zhipuai:glm-5.4',
  'moonshotai-cn:kimi-k3.1-pro',
  'minimax-cn:MiniMax-M4',
  'volcengine:doubao-seed-2-1-lite-260915',
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('pricing');
  const [currency, setCurrency] = useState<CurrencyMode>('USD');
  const [unitMode, setUnitMode] = useState<TokenUnitMode>('per_1m');
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [selectedModel, setSelectedModel] = useState<CatalogModel | null>(null);
  const [selectedSimIds, setSelectedSimIds] = useState<string[]>(DEFAULT_SIM_IDS);
  const [selectedTokenModelIds, setSelectedTokenModelIds] = useState<string[]>(() =>
    resolveDefaultTokenModels(pricingCatalog.models),
  );
  const [importedSimInput, setImportedSimInput] = useState<{
    tokens: number;
    sourceLabel: string;
    revision: number;
  } | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    trackTabView(activeTab);
  }, [activeTab]);

  const usdToCny = pricingCatalog.fx.usdToCny || 6.685;
  const scheduledAlert = changelog.find((e) => e.eventType === 'scheduled_alert');
  const livePromosCount = useMemo(
    () => partitionPromos(regionalPromos, getTodayIsoDate()).live.length,
    [],
  );

  const handleCurrencyChange = (next: CurrencyMode) => {
    if (next === currency) return;
    setCurrency(next);
    trackPreferenceChange('currency', next);
  };

  const handleUnitModeChange = (next: TokenUnitMode) => {
    if (next === unitMode) return;
    setUnitMode(next);
    trackPreferenceChange('unit_mode', next);
  };

  const handleThemeToggle = () => {
    const next: ThemeMode = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    trackPreferenceChange('theme', next);
  };

  const handleSelectModel = (model: CatalogModel) => {
    setSelectedModel(model);
    trackModelDetailView(model);
  };

  const handleExportCsv = () => {
    exportCatalogCsv(pricingCatalog.models, currency, usdToCny);
    trackCatalogExport('csv', currency, pricingCatalog.models.length);
  };

  const handleExportJson = () => {
    exportCatalogJson(pricingCatalog.models);
    trackCatalogExport('json', currency, pricingCatalog.models.length);
  };

  const handleToggleSimModel = (modelId: string) => {
    const isRemoving = selectedSimIds.includes(modelId);
    setSelectedSimIds((prev) =>
      prev.includes(modelId) ? prev.filter((id) => id !== modelId) : [...prev, modelId],
    );
    trackSimulatorModelAction(isRemoving ? 'remove' : 'add', modelId, 'simulator');
  };

  const handleToggleTokenModel = (modelId: string) => {
    setSelectedTokenModelIds((prev) =>
      prev.includes(modelId) ? prev.filter((id) => id !== modelId) : [...prev, modelId],
    );
  };

  const handleSendTokensToSimulator = (
    modelId: string,
    totalInputTokens: number,
    sourceLabel: string,
  ) => {
    setSelectedSimIds((prev) => (prev.includes(modelId) ? prev : [...prev, modelId]));
    setImportedSimInput((prev) => ({
      tokens: totalInputTokens,
      sourceLabel,
      revision: (prev?.revision ?? 0) + 1,
    }));
    trackTokenToSimulator(modelId, totalInputTokens);
    setActiveTab('simulator');
  };

  const handleSimulateFromDrawer = (modelId: string) => {
    const alreadyInSim = selectedSimIds.includes(modelId);
    setSelectedSimIds((prev) => (prev.includes(modelId) ? prev : [...prev, modelId]));
    if (!alreadyInSim) {
      trackSimulatorModelAction('add', modelId, 'drawer');
    }
    setSelectedModel(null);
    setActiveTab('simulator');
  };

  return (
    <div className="app-shell">
      <TopBar
        currency={currency}
        onCurrencyChange={handleCurrencyChange}
        unitMode={unitMode}
        onUnitModeChange={handleUnitModeChange}
        theme={theme}
        onThemeToggle={handleThemeToggle}
        usdToCny={usdToCny}
        generatedAt={pricingCatalog.generatedAt}
        onExportCsv={handleExportCsv}
        onExportJson={handleExportJson}
      />

      <Navigation
        activeTab={activeTab}
        onTabChange={setActiveTab}
        counts={{
          models: pricingCatalog.models.length,
          vendors: vendorMechanics.length,
          subscriptions: subscriptions.length,
          promos: livePromosCount,
          tokenRules: tokenRulesCatalog.profiles.length,
          changelog: changelog.length,
        }}
      />

      <main className="main-container">
        {scheduledAlert && (
          <div className="alert-banner" role="region" aria-label="重要调价预警">
            <div className="alert-banner-left">
              <AlertTriangle size={16} />
              <span>
                <strong>{scheduledAlert.date} 预警：</strong>
                {scheduledAlert.title} — {scheduledAlert.oldPrice} → {scheduledAlert.newPrice}
              </span>
            </div>
            <button
              id="btn-banner-view-changelog"
              type="button"
              className="alert-link-btn"
              onClick={() => {
                trackBannerClick(scheduledAlert.id);
                setActiveTab('changelog');
              }}
            >
              查看调价明细 →
            </button>
          </div>
        )}

        {activeTab === 'pricing' && (
          <ApiPricingTable
            models={pricingCatalog.models}
            mechanicsByVendor={mechanicsByVendorId}
            currency={currency}
            unitMode={unitMode}
            usdToCny={usdToCny}
            generatedAt={pricingCatalog.generatedAt}
            selectedModelId={selectedModel?.id ?? null}
            onSelectModel={handleSelectModel}
          />
        )}

        {activeTab === 'mechanics' && <MechanicsMatrix vendors={vendorMechanics} />}

        {activeTab === 'subscriptions' && (
          <SubscriptionCatalog
            plans={subscriptions}
            promos={regionalPromos}
            currency={currency}
            usdToCny={usdToCny}
            onOpenPromos={() => setActiveTab('promos')}
          />
        )}

        {activeTab === 'promos' && (
          <RegionalPromoRadar
            promos={regionalPromos}
            onOpenSubscriptions={() => setActiveTab('subscriptions')}
          />
        )}

        {activeTab === 'tokens' && (
          <TokenConverter
            models={pricingCatalog.models}
            rulesCatalog={tokenRulesCatalog}
            currency={currency}
            usdToCny={usdToCny}
            selectedModelIds={selectedTokenModelIds}
            onToggleModel={handleToggleTokenModel}
            onSendToSimulator={handleSendTokensToSimulator}
            onOpenChangelog={() => setActiveTab('changelog')}
          />
        )}

        {activeTab === 'simulator' && (
          <CostSimulator
            models={pricingCatalog.models}
            currency={currency}
            usdToCny={usdToCny}
            selectedSimIds={selectedSimIds}
            onToggleSimModel={handleToggleSimModel}
            importedInput={importedSimInput}
            onClearImportedInput={() => setImportedSimInput(null)}
          />
        )}

        {activeTab === 'changelog' && (
          <ChangelogAndSources
            events={changelog}
            catalog={pricingCatalog}
            sourceHealth={sourceHealth}
          />
        )}
      </main>

      <ModelDetailDrawer
        model={selectedModel}
        allModels={pricingCatalog.models}
        mechanics={selectedModel ? mechanicsByVendorId.get(selectedModel.vendorId) : undefined}
        currency={currency}
        unitMode={unitMode}
        usdToCny={usdToCny}
        onClose={() => setSelectedModel(null)}
        onSelectModel={handleSelectModel}
        onSimulateModel={handleSimulateFromDrawer}
      />
    </div>
  );
}

