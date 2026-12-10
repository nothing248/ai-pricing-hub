import type {
  PromoRiskLevel,
  PromoRuntimeStatus,
  PromoType,
  RegionalPromo,
} from '../types/pricing.ts';

export const PROMO_TYPE_LABELS: Record<PromoType, string> = {
  regional_intro: '地区新户 / 限时折扣',
  student: '学生教育',
  regional_pricing: '低价区定价 / 双站差价',
  hardware_partner: '硬件 / 生态赠礼',
  first_purchase: '新客首购',
};

export const RISK_LEVEL_META: Record<PromoRiskLevel, { label: string; badgeClass: string }> = {
  low: { label: '低风险 · 官方直购', badgeClass: 'badge-good' },
  medium: { label: '中风险 · 需本地支付/认证', badgeClass: 'badge-warn' },
  high: { label: '高风险 · 易风控/频繁涨价', badgeClass: 'badge-danger' },
};

const MS_PER_DAY = 86_400_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function getTodayIsoDate(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDateUtcMs(dateStr: string): number {
  const match = ISO_DATE_RE.exec(dateStr);
  if (!match) return Number.NaN;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return Number.NaN;
  }
  return ms;
}

export function daysUntilExpiry(expiresAt: string | null, todayIso: string): number | null {
  if (expiresAt === null) return null;
  const expiryMs = parseIsoDateUtcMs(expiresAt);
  const todayMs = parseIsoDateUtcMs(todayIso);
  if (!Number.isFinite(expiryMs) || !Number.isFinite(todayMs)) {
    return null;
  }
  return Math.round((expiryMs - todayMs) / MS_PER_DAY);
}

export function getPromoRuntimeStatus(
  promo: Pick<RegionalPromo, 'expiresAt'>,
  todayIso: string,
  soonThresholdDays = 30,
): PromoRuntimeStatus {
  const days = daysUntilExpiry(promo.expiresAt, todayIso);
  if (days !== null && days < 0) {
    return 'expired';
  }
  if (days !== null && days <= soonThresholdDays) {
    return 'expiring_soon';
  }
  return 'active';
}

export function partitionPromos(
  promos: RegionalPromo[],
  todayIso: string,
  soonThresholdDays = 30,
): {
  expiringSoon: RegionalPromo[];
  active: RegionalPromo[];
  live: RegionalPromo[];
  expired: RegionalPromo[];
} {
  const expiringSoon: RegionalPromo[] = [];
  const active: RegionalPromo[] = [];
  const expired: RegionalPromo[] = [];

  for (const promo of promos) {
    const status = getPromoRuntimeStatus(promo, todayIso, soonThresholdDays);
    if (status === 'expired') {
      expired.push(promo);
    } else if (status === 'expiring_soon') {
      expiringSoon.push(promo);
    } else {
      active.push(promo);
    }
  }

  expiringSoon.sort((a, b) => (a.expiresAt ?? '').localeCompare(b.expiresAt ?? ''));
  expired.sort((a, b) => (b.expiresAt ?? '').localeCompare(a.expiresAt ?? ''));

  return {
    expiringSoon,
    active,
    live: [...expiringSoon, ...active],
    expired,
  };
}

export function getStaleLivePromos(
  promos: RegionalPromo[],
  todayIso: string,
  maxAgeDays = 30,
): RegionalPromo[] {
  const todayMs = parseIsoDateUtcMs(todayIso);
  if (!Number.isFinite(todayMs)) return [];
  const { live } = partitionPromos(promos, todayIso);
  return live.filter((promo) => {
    const verifiedMs = parseIsoDateUtcMs(promo.verifiedDate);
    if (!Number.isFinite(verifiedMs)) return false;
    return (todayMs - verifiedMs) / MS_PER_DAY > maxAgeDays;
  });
}
