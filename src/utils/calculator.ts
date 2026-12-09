import type { CatalogModel, SimulationBreakdown, SimulationScenario } from '../types/pricing.ts';

export function resolveActiveRates(model: CatalogModel, avgInputTokens: number) {
  let inputRate = model.pricing.input ?? 0;
  let outputRate = model.pricing.output ?? 0;
  let cacheReadRate = model.pricing.cacheRead;
  let cacheWriteRate = model.pricing.cacheWrite;
  let appliedTierLabel: string | null = null;

  if (Array.isArray(model.tiers) && model.tiers.length > 0) {
    // Pick highest threshold strictly exceeded by avgInputTokens
    const sortedTiers = [...model.tiers].sort((a, b) => a.thresholdTokens - b.thresholdTokens);
    for (const tier of sortedTiers) {
      if (avgInputTokens > tier.thresholdTokens) {
        if (tier.input !== null) inputRate = tier.input;
        if (tier.output !== null) outputRate = tier.output;
        if (tier.cacheRead !== null) cacheReadRate = tier.cacheRead;
        if (tier.cacheWrite !== null) cacheWriteRate = tier.cacheWrite;
        appliedTierLabel = `触发 ${tier.label} 阶梯价`;
      }
    }
  }

  return {
    inputRate,
    outputRate,
    cacheReadRate,
    cacheWriteRate,
    appliedTierLabel,
  };
}

export function calculateModelMonthlyCost(
  model: CatalogModel,
  scenario: SimulationScenario,
): SimulationBreakdown {
  const daysPerMonth = 30;
  const totalMonthlyRequests = Math.max(0, scenario.requestsPerDay) * daysPerMonth;
  const totalInputMillions = (totalMonthlyRequests * Math.max(0, scenario.avgInputTokens)) / 1_000_000;
  const totalOutputMillions = (totalMonthlyRequests * Math.max(0, scenario.avgOutputTokens)) / 1_000_000;

  const { inputRate, outputRate, cacheReadRate, cacheWriteRate, appliedTierLabel } = resolveActiveRates(
    model,
    scenario.avgInputTokens,
  );

  // Peak hour weighting (e.g., DeepSeek 2x during peak hours)
  const peakMultiplierApplied =
    model.peakMultiplier && model.peakMultiplier > 1
      ? 1 + Math.max(0, Math.min(1, scenario.peakHourRatio)) * (model.peakMultiplier - 1)
      : 1;

  const hitRatio = model.supportsCache && cacheReadRate !== null ? Math.max(0, Math.min(0.95, scenario.cacheHitRatio)) : 0;
  const writeRatio =
    model.supportsCache && cacheWriteRate !== null && cacheWriteRate > inputRate
      ? Math.max(0, Math.min(1 - hitRatio, scenario.cacheWriteRatio))
      : 0;
  const uncachedRatio = Math.max(0, 1 - hitRatio - writeRatio);

  // Batch discount handling:
  // Anthropic allows Batch (0.5x) to stack with Prompt Caching!
  // Other batch-supporting vendors apply 0.5x on standard non-cached batch traffic.
  const batchShare = model.supportsBatch ? Math.max(0, Math.min(1, scenario.batchRatio)) : 0;
  const realtimeShare = 1 - batchShare;

  let batchDiscountFactor = 1;
  if (model.supportsBatch && model.pricing.input && model.pricing.input > 0 && model.pricing.batchInput !== null) {
    batchDiscountFactor = model.pricing.batchInput / model.pricing.input;
  } else if (model.supportsBatch) {
    batchDiscountFactor = 0.5;
  }

  const stacksCacheWithBatch = model.vendorId === 'anthropic';

  const baseInputRaw = totalInputMillions * uncachedRatio * inputRate;
  const cacheReadRaw = totalInputMillions * hitRatio * (cacheReadRate ?? inputRate);
  const cacheWriteRaw = totalInputMillions * writeRatio * (cacheWriteRate ?? inputRate);
  const outputRaw = totalOutputMillions * outputRate;

  let baseInputUsd = 0;
  let cacheReadUsd = 0;
  let cacheWriteUsd = 0;
  let outputUsd = 0;

  if (stacksCacheWithBatch) {
    const blendedBatchMultiplier = realtimeShare + batchShare * batchDiscountFactor;
    baseInputUsd = baseInputRaw * blendedBatchMultiplier;
    cacheReadUsd = cacheReadRaw * blendedBatchMultiplier;
    cacheWriteUsd = cacheWriteRaw * blendedBatchMultiplier;
    outputUsd = outputRaw * blendedBatchMultiplier;
  } else {
    // Non-stacking: realtime portion uses cache pricing; batch portion uses standard rate * batchDiscountFactor
    const batchOnlyInputCost = totalInputMillions * inputRate * batchDiscountFactor;

    baseInputUsd = baseInputRaw * realtimeShare + batchOnlyInputCost * batchShare;
    cacheReadUsd = cacheReadRaw * realtimeShare;
    cacheWriteUsd = cacheWriteRaw * realtimeShare;
    outputUsd = outputRaw * (realtimeShare + batchShare * batchDiscountFactor);
  }

  baseInputUsd *= peakMultiplierApplied;
  cacheReadUsd *= peakMultiplierApplied;
  cacheWriteUsd *= peakMultiplierApplied;
  outputUsd *= peakMultiplierApplied;

  const searchPer1K = model.pricing.searchPer1K ?? 0;
  const searchUsd =
    searchPer1K > 0 && scenario.searchesPerRequest > 0
      ? ((totalMonthlyRequests * scenario.searchesPerRequest) / 1000) * searchPer1K
      : 0;

  const totalMonthlyUsd = baseInputUsd + cacheReadUsd + cacheWriteUsd + outputUsd + searchUsd;
  const perRequestUsd = totalMonthlyRequests > 0 ? totalMonthlyUsd / totalMonthlyRequests : 0;
  const effectiveInputPer1MUsd =
    totalInputMillions > 0 ? (baseInputUsd + cacheReadUsd + cacheWriteUsd) / totalInputMillions : inputRate;

  return {
    modelId: model.id,
    vendorId: model.vendorId,
    baseInputUsd,
    cacheReadUsd,
    cacheWriteUsd,
    outputUsd,
    searchUsd,
    totalMonthlyUsd,
    perRequestUsd,
    effectiveInputPer1MUsd,
    appliedTierLabel,
    peakMultiplierApplied,
  };
}
