export type RegionType = 'global' | 'china' | 'cloud';
export type CurrencyMode = 'USD' | 'CNY';
export type TokenUnitMode = 'per_1m' | 'per_1k';
export type ModelCategory = 'llm' | 'image' | 'video' | 'audio' | 'embedding';
export type ThemeMode = 'light' | 'dark';

export interface PriceTier {
  type: string;
  thresholdTokens: number;
  label: string;
  input: number | null;
  output: number | null;
  cacheRead: number | null;
  cacheWrite: number | null;
}

export interface ModelPricing {
  input: number | null;
  output: number | null;
  cacheRead: number | null;
  cacheWrite: number | null;
  batchInput: number | null;
  batchOutput: number | null;
  inputAudio: number | null;
  outputAudio: number | null;
  inputImage: number | null;
  outputImage: number | null;
  perImage: number | null;
  perImageTiers: Record<string, number | null> | null;
  perSecond: number | null;
  perSecondTiers: Record<string, number | null> | null;
  per1MChars: number | null;
  perMinute: number | null;
  per1KQueries: number | null;
  searchPer1K: number | null;
}

export interface OpenRouterDelta {
  openRouterId: string;
  input: number;
  output: number;
  diffInputPct: number | null;
  diffOutputPct: number | null;
}

export interface CatalogModel {
  id: string;
  vendorId: string;
  vendorName: string;
  region: RegionType;
  nativeCurrency: CurrencyMode;
  modelId: string;
  name: string;
  category: ModelCategory;
  subCategory: string;
  billingUnit: string;
  contextWindow: number | null;
  maxOutput: number | null;
  modalities: {
    input: string[];
    output: string[];
  };
  reasoning: boolean;
  releaseDate: string | null;
  isFeatured: boolean;
  source: string;
  pricing: ModelPricing;
  tiers: PriceTier[];
  supportsBatch: boolean;
  supportsCache: boolean;
  openRouterDelta: OpenRouterDelta | null;
  mechanicsTags: string[];
  peakMultiplier: number | null;
  scheduledAlert: string | null;
  cacheStoragePerHour: number | null;
  billingNotes: string;
}

export interface UpstreamSourceMeta {
  name: string;
  url: string;
  status: 'ok' | 'error';
  error?: string;
  latencyMs: number;
  fetchedAt: string;
  recordCount: number;
}

export interface PricingCatalog {
  generatedAt: string;
  fx: {
    base: string;
    usdToCny: number;
    source: string;
    updatedAt: string;
  };
  stats: {
    totalModels: number;
    countsByCategory: Record<string, number>;
    countsByVendor: Record<string, number>;
  };
  sources: UpstreamSourceMeta[];
  models: CatalogModel[];
}

export interface VendorMechanics {
  id: string;
  name: string;
  nameZh: string;
  region: RegionType;
  nativeCurrency: CurrencyMode;
  officialPricingUrl: string;
  officialDocsUrl: string;
  verifiedDate: string;
  mechanics: {
    caching: {
      mode: string;
      writeMultiplier: string;
      readDiscount: string;
      ttlOrStorage: string;
      notes: string;
    };
    batch: {
      supported: boolean;
      discount: string;
      sla: string;
      stacksWithCache: boolean;
      notes: string;
    };
    contextTiers: {
      hasTiers: boolean;
      thresholds: string;
      billingRule: string;
      notes: string;
    };
    peakAndSpeed: {
      hasPeakPricing: boolean;
      peakSchedule: string;
      fastModeMultiplier: string;
      notes: string;
    };
    reasoningAndTools: {
      reasoningBilling: string;
      webSearchFee: string;
      codeExecOrOther: string;
      dataResidency: string;
    };
    billingAndFreeTier: {
      paymentModel: string;
      freeTier: string;
      rateLimitNotes: string;
    };
  };
}

export interface SubscriptionPlan {
  id: string;
  vendorId: string;
  vendorName: string;
  productName: string;
  planName: string;
  region: 'global' | 'china';
  category: 'consumer_chat' | 'coding_plan' | 'team_enterprise';
  priceMonthly: number;
  currency: CurrencyMode;
  annualPriceMonthly: number | null;
  quotaUnit: string;
  quotaSummary: string;
  includedModels: string[];
  includedApiCreditsUsd: number;
  allowsApiOrCiAutomation: boolean;
  automationNote: string;
  peakPenalty: string;
  caveats: string;
  officialUrl: string;
  verifiedDate: string;
}

export interface ChangelogEvent {
  id: string;
  date: string;
  vendorId: string;
  vendorName: string;
  modelId: string;
  modelName: string;
  eventType: 'scheduled_alert' | 'price_drop' | 'price_increase' | 'new_model' | 'mechanics_update';
  title: string;
  summary: string;
  oldPrice: string | null;
  newPrice: string | null;
  sourceUrl: string | null;
  sourceType: 'curated' | 'auto_diff';
}

export interface SourceHealthVendor {
  vendorId: string;
  vendorName: string;
  region: RegionType;
  url: string;
  verifiedDate: string;
  status: 'reachable' | 'bot_protected' | 'unreachable';
  httpCode: number | null;
  latencyMs: number;
  fingerprint: string | null;
  error?: string;
  checkedAt: string;
  contentChanged: boolean;
}

export interface SourceHealthReport {
  checkedAt: string;
  total: number;
  reachable: number;
  botProtected: number;
  unreachable: number;
  vendors: SourceHealthVendor[];
}

export interface SimulationScenario {
  requestsPerDay: number;
  avgInputTokens: number;
  avgOutputTokens: number;
  cacheHitRatio: number; // 0..0.95
  cacheWriteRatio: number; // 0..0.5
  batchRatio: number; // 0..1
  peakHourRatio: number; // 0..1
  searchesPerRequest: number; // 0..5
}

export interface SimulationBreakdown {
  modelId: string;
  vendorId: string;
  baseInputUsd: number;
  cacheReadUsd: number;
  cacheWriteUsd: number;
  outputUsd: number;
  searchUsd: number;
  totalMonthlyUsd: number;
  perRequestUsd: number;
  effectiveInputPer1MUsd: number;
  appliedTierLabel: string | null;
  peakMultiplierApplied: number;
}

export type PromoType =
  | 'regional_intro'
  | 'student'
  | 'regional_pricing'
  | 'hardware_partner'
  | 'first_purchase';

export type PromoRiskLevel = 'low' | 'medium' | 'high';
export type PromoChannelType = 'official_first_party' | 'official_partner';
export type PromoRuntimeStatus = 'active' | 'expiring_soon' | 'expired';

export interface RegionalPromo {
  id: string;
  subscriptionId: string;
  vendorId: string;
  vendorName: string;
  planDisplayName: string;
  title: string;
  regionLabel: string;
  regionScope: 'global' | 'china' | 'emerging' | 'turkey' | 'multi_region';
  promoType: PromoType;
  channelType: PromoChannelType;
  regularPriceLabel: string;
  promoPriceLabel: string;
  savingsHighlight: string;
  durationLabel: string;
  eligibility: string[];
  riskLevel: PromoRiskLevel;
  riskNote: string;
  caveats: string;
  verifiedDate: string;
  expiresAt: string | null;
  expiryLabel: string;
  sourceUrl: string;
}

