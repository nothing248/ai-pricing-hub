import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateModelMonthlyCost } from '../src/utils/calculator.ts';
import {
  daysUntilExpiry,
  getPromoRuntimeStatus,
  getStaleLivePromos,
  getTodayIsoDate,
  parseIsoDateUtcMs,
  partitionPromos,
} from '../src/utils/promos.ts';
import {
  analyzeTextStats,
  estimateImageTokens,
  estimateTextTokens,
  evaluateModelMultimodalInput,
  getStaleCuratedTokenRules,
  resolveDefaultTokenModels,
  resolveTokenizationProfile,
} from '../src/utils/tokenizer.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

async function main() {
  const catalog = JSON.parse(await fs.readFile(path.join(ROOT, 'src/data/generated/pricing-catalog.json'), 'utf-8'));
  const mechanics = JSON.parse(await fs.readFile(path.join(ROOT, 'src/data/curated/vendor-mechanics.json'), 'utf-8'));
  const subscriptions = JSON.parse(await fs.readFile(path.join(ROOT, 'src/data/curated/subscriptions.json'), 'utf-8'));
  const regionalPromos = JSON.parse(
    await fs.readFile(path.join(ROOT, 'src/data/curated/regional-promos.json'), 'utf-8'),
  );
  const curatedTokenRules = JSON.parse(
    await fs.readFile(path.join(ROOT, 'src/data/curated/tokenization-rules.json'), 'utf-8'),
  );
  const tokenCatalogRaw = await fs.readFile(path.join(ROOT, 'src/data/generated/token-rules-catalog.json'), 'utf-8');
  const tokenCatalogPublicRaw = await fs.readFile(path.join(ROOT, 'public/data/token-rules-catalog.json'), 'utf-8');
  const tokenRulesCatalog = JSON.parse(tokenCatalogRaw);
  const changelog = JSON.parse(await fs.readFile(path.join(ROOT, 'src/data/generated/changelog.json'), 'utf-8'));
  const sourceHealthRaw = await fs.readFile(path.join(ROOT, 'src/data/generated/source-health.json'), 'utf-8');
  const sourceHealthPublicRaw = await fs.readFile(path.join(ROOT, 'public/data/source-health.json'), 'utf-8');
  const sourceHealth = JSON.parse(sourceHealthRaw);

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

  // 4b. Validate regional-promos.json schema & referential integrity
  assert.ok(
    Array.isArray(regionalPromos) && regionalPromos.length >= 8,
    'Expected at least 8 regional promo records',
  );
  const subscriptionById = new Map(subscriptions.map((s) => [s.id, s]));
  const validPromoTypes = new Set([
    'regional_intro',
    'student',
    'regional_pricing',
    'hardware_partner',
    'first_purchase',
  ]);
  const validRiskLevels = new Set(['low', 'medium', 'high']);
  const validChannelTypes = new Set(['official_first_party', 'official_partner']);
  const validRegionScopes = new Set(['global', 'china', 'emerging', 'turkey', 'multi_region']);
  const seenPromoIds = new Set();

  for (const promo of regionalPromos) {
    assert.ok(promo.id && !seenPromoIds.has(promo.id), `Duplicate or empty promo id: ${promo.id}`);
    seenPromoIds.add(promo.id);

    const parentSub = subscriptionById.get(promo.subscriptionId);
    assert.ok(parentSub, `Promo ${promo.id} references unknown subscriptionId: ${promo.subscriptionId}`);
    assert.equal(
      parentSub.vendorId,
      promo.vendorId,
      `Promo ${promo.id} vendorId (${promo.vendorId}) mismatches subscription vendorId (${parentSub.vendorId})`,
    );

    assert.ok(validPromoTypes.has(promo.promoType), `Invalid promoType on ${promo.id}: ${promo.promoType}`);
    assert.ok(validRiskLevels.has(promo.riskLevel), `Invalid riskLevel on ${promo.id}: ${promo.riskLevel}`);
    assert.ok(validChannelTypes.has(promo.channelType), `Invalid channelType on ${promo.id}: ${promo.channelType}`);
    assert.ok(validRegionScopes.has(promo.regionScope), `Invalid regionScope on ${promo.id}: ${promo.regionScope}`);
    assert.ok(
      Number.isFinite(parseIsoDateUtcMs(promo.verifiedDate)),
      `Invalid verifiedDate on ${promo.id}: ${promo.verifiedDate}`,
    );
    if (promo.expiresAt !== null) {
      assert.ok(
        Number.isFinite(parseIsoDateUtcMs(promo.expiresAt)),
        `Invalid expiresAt on ${promo.id}: ${promo.expiresAt}`,
      );
    }
    assert.ok(
      typeof promo.sourceUrl === 'string' && promo.sourceUrl.startsWith('https://'),
      `Promo ${promo.id} sourceUrl must use https://`,
    );
    assert.ok(
      Array.isArray(promo.eligibility) &&
        promo.eligibility.length > 0 &&
        promo.eligibility.every((item) => typeof item === 'string' && item.trim().length > 0),
      `Promo ${promo.id} must have a non-empty eligibility string array`,
    );
  }

  // 4c. Unit tests for regional promo expiry & staleness logic
  const studentPromo = regionalPromos.find((p) => p.id === 'google-ai-pro-student-1y');
  const zhipuPromo = regionalPromos.find((p) => p.id === 'zhipu-glm-flash-50pct-promo');
  const turkeyProPromo = regionalPromos.find((p) => p.id === 'google-ai-pro-turkey-3m');
  const expiredIndiaPromo = regionalPromos.find((p) => p.id === 'expired-chatgpt-go-india-1y');
  assert.ok(studentPromo && zhipuPromo && turkeyProPromo && expiredIndiaPromo);

  assert.equal(getPromoRuntimeStatus(studentPromo, '2026-12-09'), 'expiring_soon');
  assert.equal(daysUntilExpiry(studentPromo.expiresAt, '2026-12-09'), 22);
  assert.equal(getPromoRuntimeStatus(zhipuPromo, '2026-12-09'), 'expiring_soon');
  assert.equal(daysUntilExpiry(zhipuPromo.expiresAt, '2026-12-09'), 15);
  assert.equal(getPromoRuntimeStatus(turkeyProPromo, '2026-12-09'), 'active');
  assert.equal(getPromoRuntimeStatus(expiredIndiaPromo, '2026-12-09'), 'expired');

  const partDec09 = partitionPromos(regionalPromos, '2026-12-09');
  assert.equal(partDec09.live.length, 9, 'Expected 9 live promos on 2026-12-09');
  assert.equal(partDec09.expired.length, 3, 'Expected 3 expired promos on 2026-12-09');
  assert.equal(
    partDec09.expiringSoon[0]?.id,
    'zhipu-glm-flash-50pct-promo',
    'Expected soonest-expiring promo first',
  );

  // Rollover check on 2027-01-01
  assert.equal(getPromoRuntimeStatus(studentPromo, '2027-01-01'), 'expired');
  const partJan01 = partitionPromos(regionalPromos, '2027-01-01');
  assert.ok(partJan01.expired.some((p) => p.id === 'google-ai-pro-student-1y'));
  assert.ok(!partJan01.live.some((p) => p.id === 'google-ai-pro-student-1y'));

  // Staleness helper test
  assert.ok(
    getStaleLivePromos(regionalPromos, '2027-02-01', 30).length > 0,
    'Expected stale live promos when verifiedDate is >30 days old',
  );

  const staleNow = getStaleLivePromos(regionalPromos, getTodayIsoDate(), 30);
  if (staleNow.length > 0) {
    console.warn(
      `[verify] Warning: ${staleNow.length} live promo(s) verified >30 days ago: ${staleNow.map((p) => p.id).join(', ')}`,
    );
  }

  // 4d. Validate tokenization rules, generated token-rules-catalog & sourceHealth.tokenDocs
  assert.equal(
    tokenCatalogRaw,
    tokenCatalogPublicRaw,
    'src/data/generated/token-rules-catalog.json and public/data/token-rules-catalog.json must match byte-for-byte',
  );
  assert.equal(
    sourceHealthRaw,
    sourceHealthPublicRaw,
    'src/data/generated/source-health.json and public/data/source-health.json must match byte-for-byte',
  );
  assert.ok(Array.isArray(curatedTokenRules) && curatedTokenRules.length >= 12, 'Expected >=12 curated token rules');
  assert.ok(
    Array.isArray(tokenRulesCatalog?.profiles) && tokenRulesCatalog.profiles.length >= 12,
    'Expected >=12 generated token rule profiles',
  );
  const vendorIdsSet = new Set(mechanics.map((m) => m.id));
  const seenRuleIds = new Set();
  for (const prof of tokenRulesCatalog.profiles) {
    assert.ok(prof.id && !seenRuleIds.has(prof.id), `Duplicate or empty token rule id: ${prof.id}`);
    seenRuleIds.add(prof.id);
    assert.ok(vendorIdsSet.has(prof.vendorId), `Token rule ${prof.id} unknown vendorId: ${prof.vendorId}`);
    assert.ok(prof.officialDocsUrl?.startsWith('https://'), `Token rule ${prof.id} officialDocsUrl must be https://`);
    assert.ok(Number.isFinite(parseIsoDateUtcMs(prof.verifiedDate)), `Invalid verifiedDate on ${prof.id}`);
    assert.ok(Array.isArray(prof.monitorDocs) && prof.monitorDocs.length > 0, `Missing monitorDocs on ${prof.id}`);
    for (const doc of prof.monitorDocs) {
      assert.ok(doc.url?.startsWith('https://'), `Monitor doc ${doc.id} must use https://`);
    }
    assert.ok(Number.isFinite(prof.text.cjkTokensPerChar) && prof.text.cjkTokensPerChar > 0);
    assert.ok(Number.isFinite(prof.text.enTokensPerWord) && prof.text.enTokensPerWord > 0);
    assert.ok(Number.isFinite(prof.audio.tokensPerSecond) && prof.audio.tokensPerSecond >= 0);
  }
  assert.ok(
    Array.isArray(sourceHealth.tokenDocs) && sourceHealth.tokenDocs.length >= 10,
    'Expected >=10 tokenDocs entries in source-health.json',
  );

  const defaultTokenModels = resolveDefaultTokenModels(catalog.models);
  assert.ok(defaultTokenModels.length >= 14, `Expected >=14 default token models, got ${defaultTokenModels.length}`);
  for (const id of defaultTokenModels) {
    const m = catalog.models.find((x) => x.id === id);
    assert.ok(m, `Default token model ${id} missing from catalog`);
    const resolved = resolveTokenizationProfile(m, tokenRulesCatalog.profiles);
    assert.ok(!resolved.matchedByFallback, `Default token model ${id} unexpectedly fell back without pattern match`);
  }

  // Non-blocking checks for new featured models hitting fallback & stale curated token rules
  const fallbackFeatured = catalog.models.filter((m) => {
    if (m.category !== 'llm' || !m.isFeatured || m.region === 'cloud') return false;
    if (m.modelId.includes('/')) return false;
    return resolveTokenizationProfile(m, tokenRulesCatalog.profiles).matchedByFallback;
  });
  if (fallbackFeatured.length > 0) {
    console.warn(
      `[verify] Warning: ${fallbackFeatured.length} featured model(s) fell back to default vendor token rule: ${fallbackFeatured.map((m) => m.id).join(', ')}`,
    );
  }
  const staleTokenRules = getStaleCuratedTokenRules(tokenRulesCatalog.profiles, getTodayIsoDate(), 60);
  if (staleTokenRules.length > 0) {
    console.warn(
      `[verify] Warning: ${staleTokenRules.length} curated token rule(s) verified >60 days ago: ${staleTokenRules.map((p) => p.id).join(', ')}`,
    );
  }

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

  // 6. Unit tests for multimodal tokenizer engine
  const profileMap = new Map(tokenRulesCatalog.profiles.map((p) => [p.id, p]));
  const oaiPatch = profileMap.get('openai-patch');
  const oaiTile = profileMap.get('openai-legacy-tile');
  const claudeHi = profileMap.get('anthropic-hires');
  const claudeStd = profileMap.get('anthropic-standard');
  const gemNew = profileMap.get('google-gemini-3-4');
  const gemLegacy = profileMap.get('google-gemini-2.5');
  const dsRule = profileMap.get('deepseek-v4');
  const qwenRule = profileMap.get('alibaba-qwen-32');
  assert.ok(oaiPatch && oaiTile && claudeHi && claudeStd && gemNew && gemLegacy && dsRule && qwenRule);

  // Test 6a: Text stats & Chinese tokenization ratio spread
  const pureZh = '人工智能计费标准'.repeat(125); // 1000 CJK chars
  const zhStats = analyzeTextStats(pureZh);
  assert.equal(zhStats.cjkChars, 1000);
  const pastePayload = {
    enabled: true,
    mode: 'paste',
    rawText: pureZh,
    cjkChars: 0,
    enWords: 0,
    codeChars: 0,
  };
  const dsZhTokens = estimateTextTokens(pastePayload, dsRule);
  const oaiZhTokens = estimateTextTokens(pastePayload, oaiPatch);
  const claudeZhTokens = estimateTextTokens(pastePayload, claudeHi);
  assert.equal(dsZhTokens, 600);
  assert.equal(oaiZhTokens, 1000);
  assert.equal(claudeZhTokens, 1500);
  assert.ok(dsZhTokens < oaiZhTokens && oaiZhTokens < claudeZhTokens);

  // Test 6b: Anthropic 28x28 official table exact match
  assert.equal(estimateImageTokens(200, 200, 'high', claudeStd.image).tokensPerImage, 64);
  assert.equal(estimateImageTokens(1000, 1000, 'high', claudeStd.image).tokensPerImage, 1296);
  assert.equal(estimateImageTokens(1920, 1080, 'high', claudeStd.image).tokensPerImage, 1560);
  assert.equal(estimateImageTokens(1920, 1080, 'high', claudeHi.image).tokensPerImage, 2691);
  assert.equal(estimateImageTokens(2000, 1500, 'high', claudeStd.image).tokensPerImage, 1564);
  assert.equal(estimateImageTokens(2000, 1500, 'high', claudeHi.image).tokensPerImage, 3888);
  assert.equal(estimateImageTokens(3840, 2160, 'high', claudeHi.image).tokensPerImage, 4784);

  // Test 6c: OpenAI Legacy Tile vs Patch
  assert.equal(estimateImageTokens(1024, 1024, 'low', oaiTile.image).tokensPerImage, 85);
  assert.equal(estimateImageTokens(1024, 1024, 'high', oaiTile.image).tokensPerImage, 765);
  assert.equal(estimateImageTokens(2048, 4096, 'high', oaiTile.image).tokensPerImage, 1105);
  assert.equal(estimateImageTokens(1024, 1024, 'high', oaiPatch.image).tokensPerImage, 1229);
  assert.equal(estimateImageTokens(1920, 1080, 'high', oaiPatch.image).tokensPerImage, 2448);
  assert.ok(
    estimateImageTokens(3840, 2160, 'original', oaiPatch.image).tokensPerImage >
      estimateImageTokens(3840, 2160, 'high', oaiPatch.image).tokensPerImage,
    'OpenAI 4K original detail must exceed high detail tokens',
  );

  // Test 6d: Google Gemini media_resolution vs 2.5 legacy
  assert.equal(estimateImageTokens(1920, 1080, 'low', gemNew.image).tokensPerImage, 280);
  assert.equal(estimateImageTokens(1920, 1080, 'medium', gemNew.image).tokensPerImage, 560);
  assert.equal(estimateImageTokens(1920, 1080, 'high', gemNew.image).tokensPerImage, 1120);
  assert.equal(estimateImageTokens(1920, 1080, 'original', gemNew.image).tokensPerImage, 2240);
  assert.equal(estimateImageTokens(300, 300, 'high', gemLegacy.image).tokensPerImage, 258);
  assert.equal(estimateImageTokens(1000, 1000, 'high', gemLegacy.image).tokensPerImage, 1032);

  // Test 6e: Qwen 32x32 patch
  assert.equal(estimateImageTokens(1024, 1024, 'high', qwenRule.image).tokensPerImage, 1026);

  // Test 6f: End-to-end multimodal cost, audio 15x surcharge, STT fallback & >272K tier jump
  const baseDisabledPayload = {
    text: { enabled: false, mode: 'counts', rawText: '', cjkChars: 0, enWords: 0, codeChars: 0 },
    image: { enabled: false, count: 1, width: 1920, height: 1080, detail: 'high' },
    audio: { enabled: false, durationSec: 600, compareSttFallback: true },
    video: { enabled: false, durationSec: 60, fps: 1, detail: 'low', includeAudio: true, useAgenticMode: false },
    pdf: { enabled: false, pages: 10, density: 'standard', parseMode: 'multimodal', detail: 'medium' },
  };

  const doubaoAudioModel =
    catalog.models.find((m) => m.id === 'volcengine:doubao-seed-2-2-turbo-261215') ||
    catalog.models.find((m) => m.vendorId === 'volcengine' && m.pricing.inputAudio !== null);
  assert.ok(doubaoAudioModel, 'Expected a Volcengine model with inputAudio pricing');

  const audioOnlyPayload = {
    ...baseDisabledPayload,
    audio: { enabled: true, durationSec: 600, compareSttFallback: true },
  };
  const doubaoAudioEst = evaluateModelMultimodalInput(doubaoAudioModel, audioOnlyPayload, tokenRulesCatalog.profiles);
  assert.ok(doubaoAudioEst.audioUsesDedicatedRate, 'Doubao audio must use dedicated inputAudio surcharge rate');
  assert.ok(doubaoAudioEst.nativeAllModalitiesSupported);
  assert.ok(doubaoAudioEst.warnings.some((w) => w.includes('音频')));

  const claudeAudioFallbackEst = evaluateModelMultimodalInput(sonnet55, audioOnlyPayload, tokenRulesCatalog.profiles);
  assert.ok(!claudeAudioFallbackEst.nativeAllModalitiesSupported);
  assert.ok(claudeAudioFallbackEst.unsupportedModalities.includes('audio'));
  assert.ok(claudeAudioFallbackEst.sttFallbackCostUsd > 0, 'Expected STT fallback cost on non-audio model');

  const gem4Hydro = catalog.models.find((m) => m.id === 'google:gemini-4-hydrogen');
  assert.ok(gem4Hydro, 'Expected google:gemini-4-hydrogen');
  const videoTestEst = evaluateModelMultimodalInput(
    gem4Hydro,
    {
      ...baseDisabledPayload,
      video: { enabled: true, durationSec: 10, fps: 1, detail: 'low', includeAudio: true, useAgenticMode: false },
    },
    tokenRulesCatalog.profiles,
  );
  assert.equal(videoTestEst.breakdown.video, 950); // 10s * (70 + 25)

  const hugeInputEst = evaluateModelMultimodalInput(
    gpt62,
    {
      ...baseDisabledPayload,
      text: { enabled: true, mode: 'counts', rawText: '', cjkChars: 300000, enWords: 0, codeChars: 0 },
    },
    tokenRulesCatalog.profiles,
  );
  assert.ok(hugeInputEst.appliedTierLabel && hugeInputEst.appliedTierLabel.includes('272K'));

  console.log(
    `[verify] All assertions passed! Verified ${catalog.models.length} models across ${presentVendors.size} platforms, ${regionalPromos.length} regional promos, ${tokenRulesCatalog.profiles.length} token rules (${sourceHealth.tokenDocs.length} token docs), 4 calculator scenarios, and 6 tokenizer unit test suites.`,
  );
}

main().catch((err) => {
  console.error('[verify] Assertion failed:', err);
  process.exit(1);
});


