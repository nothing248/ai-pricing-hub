import type {
  ChangelogEvent,
  PricingCatalog,
  RegionalPromo,
  SourceHealthReport,
  SubscriptionPlan,
  TokenRulesCatalog,
  TokenizationRuleProfile,
  VendorMechanics,
} from '../types/pricing.ts';
import vendorMechanicsRaw from './curated/vendor-mechanics.json';
import subscriptionsRaw from './curated/subscriptions.json';
import regionalPromosRaw from './curated/regional-promos.json';
import pricingCatalogRaw from './generated/pricing-catalog.json';
import tokenRulesCatalogRaw from './generated/token-rules-catalog.json';
import changelogRaw from './generated/changelog.json';
import sourceHealthRaw from './generated/source-health.json';

export const pricingCatalog = pricingCatalogRaw as unknown as PricingCatalog;
export const tokenRulesCatalog = tokenRulesCatalogRaw as unknown as TokenRulesCatalog;
export const tokenizationRules: TokenizationRuleProfile[] = tokenRulesCatalog.profiles;
export const vendorMechanics = vendorMechanicsRaw as unknown as VendorMechanics[];
export const subscriptions = subscriptionsRaw as unknown as SubscriptionPlan[];
export const regionalPromos = regionalPromosRaw as unknown as RegionalPromo[];
export const changelog = changelogRaw as unknown as ChangelogEvent[];
export const sourceHealth = sourceHealthRaw as unknown as SourceHealthReport;

export const mechanicsByVendorId = new Map<string, VendorMechanics>(
  vendorMechanics.map((v) => [v.id, v]),
);

export const tokenizationRuleById = new Map<string, TokenizationRuleProfile>(
  tokenizationRules.map((r) => [r.id, r]),
);

export const promosBySubscriptionId = new Map<string, RegionalPromo[]>();
for (const promo of regionalPromos) {
  const list = promosBySubscriptionId.get(promo.subscriptionId);
  if (list) {
    list.push(promo);
  } else {
    promosBySubscriptionId.set(promo.subscriptionId, [promo]);
  }
}


