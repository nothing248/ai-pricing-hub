import type {
  ChangelogEvent,
  PricingCatalog,
  SourceHealthReport,
  SubscriptionPlan,
  VendorMechanics,
} from '../types/pricing.ts';
import vendorMechanicsRaw from './curated/vendor-mechanics.json';
import subscriptionsRaw from './curated/subscriptions.json';
import pricingCatalogRaw from './generated/pricing-catalog.json';
import changelogRaw from './generated/changelog.json';
import sourceHealthRaw from './generated/source-health.json';

export const pricingCatalog = pricingCatalogRaw as unknown as PricingCatalog;
export const vendorMechanics = vendorMechanicsRaw as unknown as VendorMechanics[];
export const subscriptions = subscriptionsRaw as unknown as SubscriptionPlan[];
export const changelog = changelogRaw as unknown as ChangelogEvent[];
export const sourceHealth = sourceHealthRaw as unknown as SourceHealthReport;

export const mechanicsByVendorId = new Map<string, VendorMechanics>(
  vendorMechanics.map((v) => [v.id, v]),
);
