import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateModelMonthlyCost } from '../src/utils/calculator.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

async function main() {
  const catalog = JSON.parse(await fs.readFile(path.join(ROOT, 'src/data/generated/pricing-catalog.json'), 'utf-8'));
  const mechanics = JSON.parse(await fs.readFile(path.join(ROOT, 'src/data/curated/vendor-mechanics.json'), 'utf-8'));
  const subscriptions = JSON.parse(await fs.readFile(path.join(ROOT, 'src/data/curated/subscriptions.json'), 'utf-8'));
  const changelog = JSON.parse(await fs.readFile(path.join(ROOT, 'src/data/generated/changelog.json'), 'utf-8'));
  const sourceHealth = JSON.parse(await fs.readFile(path.join(ROOT, 'src/data/generated/source-health.json'), 'utf-8'));

  // 1. Validate catalog structure and 5 modalities
  assert.ok(Array.isArray(catalog.models) && catalog.models.length >= 200, 'Expected at least 200 catalog models');
  const requiredCategories = ['llm', 'image', 'video', 'audio', 'embedding'];
  for (const cat of requiredCategories) {
    const count = catalog.models.filter((m) => m.category === cat).length;
    assert.ok(count > 0, `Category "${cat}" must have at least 1 model (found ${count})`);
  }

  // 2. Validate all 14+ core platforms present
  const requiredVendors = [
    'openai',
    'anthropic',
    'google',
    'xai',
    'deepseek',
    'alibaba-cn',
    'volcengine',
    'zhipuai',
    'moonshotai-cn',
    'minimax-cn',
    'amazon-bedrock',
    'google-vertex',
    'azure',
    'openrouter',
  ];
  const presentVendors = new Set(catalog.models.map((m) => m.vendorId));
  for (const v of requiredVendors) {
    assert.ok(presentVendors.has(v), `Required vendor "${v}" missing from catalog`);
  }

  // 3. Ensure unique model IDs and finite numeric pricing
  const seenIds = new Set();
  for (const m of catalog.models) {
    assert.ok(!seenIds.has(m.id), `Duplicate model id: ${m.id}`);
    seenIds.add(m.id);
    for (const [k, v] of Object.entries(m.pricing || {})) {
      if (typeof v === 'number') {
        assert.ok(Number.isFinite(v) && v >= 0, `Invalid pricing number for ${m.id}.${k}: ${v}`);
      }
    }
  }

  // 4. Verify curated files & source health
  assert.ok(mechanics.length >= 14, 'Expected at least 14 vendor mechanics records');
  assert.ok(subscriptions.length >= 15, 'Expected at least 15 subscription plans');
  assert.ok(changelog.length >= 10, 'Expected at least 10 changelog records');
  assert.ok(sourceHealth.total >= 14, 'Expected source health report for all vendors');
  assert.ok(catalog.fx?.usdToCny > 5 && catalog.fx?.usdToCny < 10, `Unexpected FX rate: ${catalog.fx?.usdToCny}`);

  // 5. Unit tests for calculator engine
  const gpt62 = catalog.models.find((m) => m.id === 'openai:gpt-6.2-sol');
  assert.ok(gpt62, 'Expected openai:gpt-6.2-sol in catalog');

  // Test 5a: Short context vs >272K tier jump
  const shortRes = calculateModelMonthlyCost(gpt62, {
    requestsPerDay: 100,
    avgInputTokens: 10000, // 30M input/mo
    avgOutputTokens: 1000, // 3M output/mo
    cacheHitRatio: 0,
    cacheWriteRatio: 0,
    batchRatio: 0,
    peakHourRatio: 0,
    searchesPerRequest: 0,
  });
  assert.equal(shortRes.appliedTierLabel, null);
  // 30 * 2 + 3 * 10 = 90 USD
  assert.ok(Math.abs(shortRes.totalMonthlyUsd - 90) < 0.01, `Expected ~$90, got ${shortRes.totalMonthlyUsd}`);

  const longRes = calculateModelMonthlyCost(gpt62, {
    requestsPerDay: 100,
    avgInputTokens: 300000, // triggers >272K tier -> $4 in / $15 out
    avgOutputTokens: 1000,
    cacheHitRatio: 0,
    cacheWriteRatio: 0,
    batchRatio: 0,
    peakHourRatio: 0,
    searchesPerRequest: 0,
  });
  assert.ok(longRes.appliedTierLabel && longRes.appliedTierLabel.includes('272K'), 'Should trigger >272K tier label');
  // 900M input * $4 + 3M output * $15 = 3600 + 45 = 3645 USD
  assert.ok(Math.abs(longRes.totalMonthlyUsd - 3645) < 0.01, `Expected ~$3645, got ${longRes.totalMonthlyUsd}`);

  // Test 5b: Anthropic Batch + Prompt Cache stacking
  const sonnet55 = catalog.models.find((m) => m.id === 'anthropic:claude-sonnet-5-5');
  assert.ok(sonnet55, 'Expected anthropic:claude-sonnet-5-5 in catalog');
  const anthropicStacked = calculateModelMonthlyCost(sonnet55, {
    requestsPerDay: 1000,
    avgInputTokens: 10000, // 300M input
    avgOutputTokens: 1000, // 30M output
    cacheHitRatio: 0.8,
    cacheWriteRatio: 0.1,
    batchRatio: 1.0,
    peakHourRatio: 0,
    searchesPerRequest: 0,
  });
  // Uncached: 300M * 0.1 * $2 * 0.5 = 30
  // Cache read: 300M * 0.8 * $0.1 * 0.5 = 12
  // Cache write: 300M * 0.1 * $2.5 * 0.5 = 37.5
  // Output: 30M * $10 * 0.5 = 150
  // Total = 229.5
  assert.ok(
    Math.abs(anthropicStacked.totalMonthlyUsd - 229.5) < 0.05,
    `Expected Anthropic batch+cache stacked ~$229.5, got ${anthropicStacked.totalMonthlyUsd}`,
  );

  // Test 5c: DeepSeek peak/off-peak weighting
  const dsPro = catalog.models.find((m) => m.id === 'deepseek:deepseek-v4-pro');
  assert.ok(dsPro, 'Expected deepseek:deepseek-v4-pro in catalog');
  const dsOffPeak = calculateModelMonthlyCost(dsPro, {
    requestsPerDay: 1000,
    avgInputTokens: 10000, // 300M input
    avgOutputTokens: 1000, // 30M output
    cacheHitRatio: 0.5,
    cacheWriteRatio: 0,
    batchRatio: 0,
    peakHourRatio: 0,
    searchesPerRequest: 0,
  });
  const dsHalfPeak = calculateModelMonthlyCost(dsPro, {
    requestsPerDay: 1000,
    avgInputTokens: 10000,
    avgOutputTokens: 1000,
    cacheHitRatio: 0.5,
    cacheWriteRatio: 0,
    batchRatio: 0,
    peakHourRatio: 0.5,
    searchesPerRequest: 0,
  });
  assert.ok(
    Math.abs(dsHalfPeak.totalMonthlyUsd / dsOffPeak.totalMonthlyUsd - 1.5) < 0.001,
    '50% peak ratio on DeepSeek (2x peak multiplier) must yield 1.5x total cost',
  );

  console.log(
    `[verify] All assertions passed! Verified ${catalog.models.length} models across ${presentVendors.size} platforms and 4 calculator scenarios.`,
  );
}

main().catch((err) => {
  console.error('[verify] Assertion failed:', err);
  process.exit(1);
});
