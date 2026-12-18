import type {
  CatalogModel,
  ImageDetailLevel,
  ImageTokenRule,
  MultimodalInputPayload,
  PdfDensityLevel,
  TextStats,
  TokenAccuracyTier,
  TokenEstimateResult,
  TokenizationRuleProfile,
  UnsupportedModalityKind,
} from '../types/pricing.ts';
import { resolveActiveRates } from './calculator.ts';
import { parseIsoDateUtcMs } from './promos.ts';

const MS_PER_DAY = 86_400_000;
const STT_USD_PER_MINUTE = 0.006;
const STT_CJK_CHARS_PER_MINUTE = 180;

const CJK_CHAR_RE = /[\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF]/g;
const EN_WORD_RE = /[A-Za-z0-9]+(?:'[A-Za-z0-9]+)?/g;
const LATIN_ALNUM_RE = /[A-Za-z0-9]/g;
const CODE_SYMBOL_RE = /[{}[\]();=<>+\-*/_\\|&^%$#@!~`:"',.?]/g;

const PDF_CJK_CHARS_PER_PAGE: Record<PdfDensityLevel, number> = {
  sparse: 350,
  standard: 800,
  dense: 1500,
};

export const DEFAULT_TOKEN_MODEL_IDS = [
  'openai:gpt-6.3-astra',
  'openai:gpt-6.2-sol',
  'openai:gpt-4o',
  'anthropic:claude-sonnet-5-5',
  'anthropic:claude-sonnet-4-6',
  'google:gemini-4-hydrogen',
  'google:gemini-3.8-flash',
  'google:gemini-2.5-flash-lite',
  'deepseek:deepseek-flash',
  'alibaba-cn:qwen4-max',
  'alibaba-cn:qwen3.8-omni-flash',
  'volcengine:doubao-seed-2-2-turbo-261215',
  'zhipuai:glm-5.4',
  'moonshotai-cn:kimi-k3.1-pro',
  'minimax-cn:MiniMax-M4',
  'xai:grok-4.7',
];

export const ACCURACY_TIER_META: Record<TokenAccuracyTier, { label: string; badgeClass: string }> = {
  exact_formula: { label: '精确公式', badgeClass: 'badge-good' },
  official_estimate: { label: '官方近似', badgeClass: 'badge-info' },
  heuristic_estimate: { label: '经验估算', badgeClass: 'badge-neutral' },
};

export function resolveDefaultTokenModels(models: CatalogModel[]): string[] {
  const byId = new Map(models.map((m) => [m.id, m]));
  const picked: string[] = [];

  for (const id of DEFAULT_TOKEN_MODEL_IDS) {
    if (byId.has(id)) {
      picked.push(id);
      continue;
    }
    // Graceful fallback if dated slug (e.g., doubao-seed-2-*) rolls forward
    const prefix = id.replace(/-\d{6}$/, '');
    const fallback = models.find((m) => m.category === 'llm' && m.id.startsWith(prefix));
    if (fallback && !picked.includes(fallback.id)) {
      picked.push(fallback.id);
    }
  }
  return picked;
}

export function analyzeTextStats(rawText: string): TextStats {
  if (!rawText) {
    return {
      cjkChars: 0,
      enWords: 0,
      latinChars: 0,
      codeSymbols: 0,
      totalChars: 0,
    };
  }
  const cjkChars = rawText.match(CJK_CHAR_RE)?.length ?? 0;
  const enWords = rawText.match(EN_WORD_RE)?.length ?? 0;
  const latinChars = rawText.match(LATIN_ALNUM_RE)?.length ?? 0;
  const codeSymbols = rawText.match(CODE_SYMBOL_RE)?.length ?? 0;
  return {
    cjkChars,
    enWords,
    latinChars,
    codeSymbols,
    totalChars: rawText.length,
  };
}

export function estimateTextTokens(
  input: MultimodalInputPayload['text'],
  rule: TokenizationRuleProfile,
): number {
  if (!input.enabled) return 0;
  if (input.mode === 'paste') {
    const stats = analyzeTextStats(input.rawText);
    if (stats.totalChars === 0) return 0;
    const raw =
      stats.cjkChars * rule.text.cjkTokensPerChar +
      stats.latinChars * rule.text.enTokensPerChar +
      stats.codeSymbols * rule.text.codeTokensPerChar;
    return Math.max(1, Math.round(raw));
  }

  const raw =
    Math.max(0, input.cjkChars) * rule.text.cjkTokensPerChar +
    Math.max(0, input.enWords) * rule.text.enTokensPerWord +
    Math.max(0, input.codeChars) * rule.text.codeTokensPerChar;
  return Math.max(0, Math.round(raw));
}

function fitWithinSquare(w: number, h: number, maxEdge: number): { rw: number; rh: number } {
  const longSide = Math.max(w, h);
  if (longSide <= maxEdge) return { rw: w, rh: h };
  const scale = maxEdge / longSide;
  return {
    rw: Math.max(1, Math.floor(w * scale)),
    rh: Math.max(1, Math.floor(h * scale)),
  };
}

export function estimateImageTokens(
  width: number,
  height: number,
  detail: ImageDetailLevel,
  rule: ImageTokenRule,
): { tokensPerImage: number; resizedWidth: number; resizedHeight: number; note: string | null } {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));

  switch (rule.algorithm) {
    case 'anthropic_patch': {
      const patches = (rw: number, rh: number) =>
        Math.ceil(rw / rule.patchSize) * Math.ceil(rh / rule.patchSize);
      const longOrig = Math.max(w, h);
      if (longOrig <= rule.maxEdge && patches(w, h) <= rule.maxTokens) {
        return { tokensPerImage: patches(w, h), resizedWidth: w, resizedHeight: h, note: null };
      }
      const isWide = w >= h;
      let lo = 1;
      let hi = Math.min(rule.maxEdge, longOrig);
      let best = { rw: 1, rh: 1, tokens: 1 };
      while (lo <= hi) {
        const mid = Math.floor((lo + hi) / 2);
        const rw = isWide ? mid : Math.max(1, Math.round((w * mid) / h));
        const rh = isWide ? Math.max(1, Math.round((h * mid) / w)) : mid;
        const t = patches(rw, rh);
        if (t <= rule.maxTokens) {
          best = { rw, rh, tokens: t };
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      return {
        tokensPerImage: best.tokens,
        resizedWidth: best.rw,
        resizedHeight: best.rh,
        note: `按 28×28 Patch 等比缩放至 ${best.rw}×${best.rh}`,
      };
    }

    case 'openai_patch': {
      if (detail === 'low') {
        const { rw, rh } = fitWithinSquare(w, h, rule.lowMaxEdge);
        const patches = Math.ceil(rw / rule.patchSize) * Math.ceil(rh / rule.patchSize);
        return {
          tokensPerImage: Math.ceil(patches * rule.multiplier),
          resizedWidth: rw,
          resizedHeight: rh,
          note: rw !== w || rh !== h ? `low 档缩入 ${rw}×${rh}` : null,
        };
      }

      const maxEdge = detail === 'original' ? rule.originalMaxEdge : rule.highMaxEdge;
      const budget = detail === 'original' ? rule.originalPatchBudget : rule.highPatchBudget;
      let { rw, rh } = fitWithinSquare(w, h, maxEdge);
      let patches = Math.ceil(rw / rule.patchSize) * Math.ceil(rh / rule.patchSize);

      if (patches > budget) {
        const shrinkFactor = Math.sqrt((rule.patchSize * rule.patchSize * budget) / (rw * rh));
        const wScaled = rw * shrinkFactor;
        const hScaled = rh * shrinkFactor;
        const wRatio = wScaled > 0 ? Math.floor(wScaled / rule.patchSize) / (wScaled / rule.patchSize) : 1;
        const hRatio = hScaled > 0 ? Math.floor(hScaled / rule.patchSize) / (hScaled / rule.patchSize) : 1;
        const adjustedShrink = shrinkFactor * Math.min(wRatio || 1, hRatio || 1);
        rw = Math.max(1, Math.floor(rw * adjustedShrink));
        rh = Math.max(1, Math.floor(rh * adjustedShrink));
        patches = Math.ceil(rw / rule.patchSize) * Math.ceil(rh / rule.patchSize);
      }

      return {
        tokensPerImage: Math.ceil(patches * rule.multiplier),
        resizedWidth: rw,
        resizedHeight: rh,
        note: rw !== w || rh !== h ? `缩入 ${rw}×${rh} (${patches} patches × ${rule.multiplier})` : null,
      };
    }

    case 'openai_tile': {
      if (detail === 'low') {
        return {
          tokensPerImage: rule.lowFixedTokens,
          resizedWidth: w,
          resizedHeight: h,
          note: `detail:low 固定 ${rule.lowFixedTokens} tokens`,
        };
      }
      let { rw, rh } = fitWithinSquare(w, h, rule.maxEdge);
      const shortest = Math.min(rw, rh);
      if (shortest > rule.shortSideTarget) {
        const scale = rule.shortSideTarget / shortest;
        rw = Math.max(1, Math.floor(rw * scale));
        rh = Math.max(1, Math.floor(rh * scale));
      }
      const tiles = Math.ceil(rw / rule.tileSize) * Math.ceil(rh / rule.tileSize);
      return {
        tokensPerImage: rule.baseTokens + rule.tileTokens * tiles,
        resizedWidth: rw,
        resizedHeight: rh,
        note: `${rw}×${rh} (${tiles} 块 ${rule.tileSize}px Tile)`,
      };
    }

    case 'gemini_resolution': {
      const tokens =
        detail === 'low'
          ? rule.low
          : detail === 'medium'
          ? rule.medium
          : detail === 'original'
          ? rule.ultraHigh
          : rule.high;
      return {
        tokensPerImage: tokens,
        resizedWidth: w,
        resizedHeight: h,
        note: `media_resolution=${detail === 'original' ? 'ultra_high' : detail} 固定档`,
      };
    }

    case 'gemini_legacy_tile': {
      if (w <= rule.smallThreshold && h <= rule.smallThreshold) {
        return {
          tokensPerImage: rule.tokensPerTile,
          resizedWidth: w,
          resizedHeight: h,
          note: `≤${rule.smallThreshold}px 固定 ${rule.tokensPerTile} tokens`,
        };
      }
      const tiles = Math.ceil(w / rule.tileSize) * Math.ceil(h / rule.tileSize);
      return {
        tokensPerImage: tiles * rule.tokensPerTile,
        resizedWidth: w,
        resizedHeight: h,
        note: `${tiles} 块 ${rule.tileSize}px Tile`,
      };
    }

    case 'qwen_patch': {
      const p = rule.patchSize;
      const maxPixels =
        detail === 'low'
          ? rule.maxPixelsLow
          : detail === 'original'
          ? Math.round(rule.maxPixelsHigh * 1.5)
          : rule.maxPixelsHigh;

      let hBar = Math.max(p, Math.round(h / p) * p);
      let wBar = Math.max(p, Math.round(w / p) * p);
      if (hBar * wBar > maxPixels) {
        const beta = Math.sqrt((h * w) / maxPixels);
        hBar = Math.max(p, Math.floor(h / beta / p) * p);
        wBar = Math.max(p, Math.floor(w / beta / p) * p);
      } else if (hBar * wBar < rule.minPixels) {
        const beta = Math.sqrt(rule.minPixels / (h * w));
        hBar = Math.ceil((h * beta) / p) * p;
        wBar = Math.ceil((w * beta) / p) * p;
      }
      const patches = (hBar / p) * (wBar / p);
      return {
        tokensPerImage: patches + rule.overheadTokens,
        resizedWidth: wBar,
        resizedHeight: hBar,
        note: `${wBar}×${hBar} (${p}px Patch)`,
      };
    }
  }
}

function inferUpstreamVendorFromModelId(bareModelId: string): string | null {
  const id = bareModelId.toLowerCase();
  if (/^(gpt-|o1|o3|o4|chatgpt)/.test(id) || id.includes('openai/')) return 'openai';
  if (/^claude/.test(id) || id.includes('anthropic.claude')) return 'anthropic';
  if (/^gemini/.test(id)) return 'google';
  if (/^deepseek/.test(id)) return 'deepseek';
  if (/^qwen/.test(id)) return 'alibaba-cn';
  if (/^doubao/.test(id)) return 'volcengine';
  if (/^(glm|chatglm)/.test(id)) return 'zhipuai';
  if (/^(kimi|moonshot)/.test(id)) return 'moonshotai-cn';
  if (/^minimax/.test(id)) return 'minimax-cn';
  if (/^grok/.test(id)) return 'xai';
  return null;
}

function matchProfileInVendorList(
  bareModelId: string,
  candidates: TokenizationRuleProfile[],
): TokenizationRuleProfile | null {
  for (const prof of candidates) {
    for (const pattern of prof.matchModelPatterns) {
      try {
        if (new RegExp(pattern, 'i').test(bareModelId)) {
          return prof;
        }
      } catch {
        // Ignore invalid regex in curated/generated file
      }
    }
  }
  return null;
}

export function resolveTokenizationProfile(
  model: Pick<CatalogModel, 'vendorId' | 'modelId'>,
  profiles: TokenizationRuleProfile[],
): { profile: TokenizationRuleProfile; matchedByFallback: boolean } {
  const bareId = model.modelId
    .replace(/^[^/]+\//, '')
    .replace(/^(us|eu|jp|apac|au|global)\./i, '')
    .replace(/^(anthropic|openai|google|deepseek|qwen|x-ai)\./i, '');

  const sameVendor = profiles.filter((p) => p.vendorId === model.vendorId);
  const directMatch = matchProfileInVendorList(bareId, sameVendor);
  if (directMatch) {
    return { profile: directMatch, matchedByFallback: false };
  }

  const inferredVendor = inferUpstreamVendorFromModelId(bareId);
  if (inferredVendor) {
    const inferredProfiles = profiles.filter((p) => p.vendorId === inferredVendor);
    const inferredMatch = matchProfileInVendorList(bareId, inferredProfiles);
    if (inferredMatch) {
      return { profile: inferredMatch, matchedByFallback: false };
    }
    const inferredDefault = inferredProfiles.find((p) => p.isDefaultForVendor) ?? inferredProfiles[0];
    if (inferredDefault) {
      return { profile: inferredDefault, matchedByFallback: true };
    }
  }

  const vendorDefault = sameVendor.find((p) => p.isDefaultForVendor) ?? sameVendor[0];
  if (vendorDefault) {
    return { profile: vendorDefault, matchedByFallback: true };
  }

  const globalFallback = profiles.find((p) => p.isDefaultForVendor) ?? profiles[0];
  return { profile: globalFallback, matchedByFallback: true };
}

export function evaluateModelMultimodalInput(
  model: CatalogModel,
  payload: MultimodalInputPayload,
  profiles: TokenizationRuleProfile[],
): TokenEstimateResult {
  const { profile, matchedByFallback } = resolveTokenizationProfile(model, profiles);
  const mods = new Set((model.modalities?.input || ['text']).map((m) => m.toLowerCase()));
  const supportsImage = mods.has('image') || mods.has('vision');
  const supportsAudio = mods.has('audio') && profile.audio.nativeSupported;
  const supportsVideo = mods.has('video') && profile.video.nativeSupported;

  const unsupportedModalities: UnsupportedModalityKind[] = [];
  const warnings: string[] = [];
  const fallbackNotes: string[] = [];

  // 1. Text
  const textTokens = estimateTextTokens(payload.text, profile);

  // 2. Image
  let imageTokens = 0;
  let imageResizedLabel: string | null = null;
  if (payload.image.enabled && payload.image.count > 0) {
    const imgEst = estimateImageTokens(
      payload.image.width,
      payload.image.height,
      payload.image.detail,
      profile.image,
    );
    imageTokens = imgEst.tokensPerImage * payload.image.count;
    if (imgEst.resizedWidth !== payload.image.width || imgEst.resizedHeight !== payload.image.height) {
      imageResizedLabel = `${imgEst.resizedWidth}×${imgEst.resizedHeight}`;
    }
    if (!supportsImage) {
      unsupportedModalities.push('image');
      fallbackNotes.push('无原生图像输入，按视觉公式等效估算');
    }
    if (
      payload.image.detail === 'original' &&
      profile.image.algorithm === 'openai_patch' &&
      imgEst.tokensPerImage >= 4000
    ) {
      warnings.push('original/auto 档高分原图显著膨胀，建议显式设 high');
    }
    if (profile.id === 'anthropic-hires' && imgEst.tokensPerImage > 1568) {
      warnings.push('Claude 4.7+/5.5 高清视觉上限 (4,784)');
    }
  }

  // 3. Audio
  let audioBreakdownTokens = 0;
  let nativeAudioTokens = 0;
  let sttFallbackCostUsd = 0;
  if (payload.audio.enabled && payload.audio.durationSec > 0) {
    if (supportsAudio) {
      nativeAudioTokens = Math.ceil(payload.audio.durationSec * profile.audio.tokensPerSecond);
      audioBreakdownTokens = nativeAudioTokens;
      if (profile.audio.billingMultiplier && profile.audio.billingMultiplier > 1) {
        warnings.push(`含 ${profile.audio.billingMultiplier}× 音频计费乘数`);
      }
    } else {
      unsupportedModalities.push('audio');
      if (payload.audio.compareSttFallback) {
        const minutes = payload.audio.durationSec / 60;
        sttFallbackCostUsd = minutes * STT_USD_PER_MINUTE;
        audioBreakdownTokens = Math.ceil(minutes * STT_CJK_CHARS_PER_MINUTE * profile.text.cjkTokensPerChar);
        fallbackNotes.push('无原生音频直传，按 STT ($0.006/分) + 转写文本等效');
      } else {
        fallbackNotes.push('不支持原生音频直传');
      }
    }
  }

  // 4. Video
  let videoBreakdownTokens = 0;
  let videoNativeAudioTokens = 0;
  if (payload.video.enabled && payload.video.durationSec > 0) {
    const frames = Math.max(1, Math.ceil(payload.video.durationSec * Math.max(0.1, payload.video.fps)));
    if (supportsVideo) {
      const perFrame =
        payload.video.detail === 'high' ? profile.video.tokensPerFrameHigh : profile.video.tokensPerFrameLow;
      const mergeFactor = profile.video.temporalMergeFactor ?? 1;
      const agenticFactor =
        payload.video.useAgenticMode && profile.video.agenticDiscountFactor
          ? profile.video.agenticDiscountFactor
          : 1;
      const visualTokens = Math.ceil(frames * perFrame * mergeFactor * agenticFactor);
      const trackAudioTokens =
        payload.video.includeAudio && profile.video.audioTokensPerSecond > 0
          ? Math.ceil(payload.video.durationSec * profile.video.audioTokensPerSecond * agenticFactor)
          : 0;
      videoBreakdownTokens = visualTokens + trackAudioTokens;
      if (supportsAudio && trackAudioTokens > 0) {
        videoNativeAudioTokens = trackAudioTokens;
      }
      if (
        profile.image.algorithm === 'gemini_resolution' &&
        payload.video.detail === 'high' &&
        !payload.video.useAgenticMode
      ) {
        warnings.push('视频 high 清晰度为默认 low/med 的 4× 帧消耗');
      }
    } else {
      unsupportedModalities.push('video');
      const frameImgEst = estimateImageTokens(
        1280,
        720,
        payload.video.detail === 'high' ? 'high' : 'low',
        profile.image,
      );
      videoBreakdownTokens = frameImgEst.tokensPerImage * frames;
      fallbackNotes.push(`无原生视频接口，按 ${frames} 帧 720p 抽帧图像估算`);
    }
  }

  // 5. PDF / Document
  let pdfTokens = 0;
  if (payload.pdf.enabled && payload.pdf.pages > 0) {
    const cjkPerPage = PDF_CJK_CHARS_PER_PAGE[payload.pdf.density];
    const extractedTextTokens = Math.round(payload.pdf.pages * cjkPerPage * profile.text.cjkTokensPerChar);
    const canProcessVisualPdf =
      payload.pdf.parseMode === 'multimodal' &&
      profile.pdf.mode !== 'text_only_default' &&
      supportsImage;

    const visualPageTokens = canProcessVisualPdf
      ? payload.pdf.pages * profile.pdf.visualTokensPerPage[payload.pdf.detail]
      : 0;

    if (payload.pdf.parseMode === 'multimodal' && !canProcessVisualPdf) {
      if (!mods.has('pdf') && !supportsImage) {
        unsupportedModalities.push('pdf');
      }
      fallbackNotes.push('文档按纯文本抽取入模（无每页页图视觉开销）');
    }
    pdfTokens = extractedTextTokens + visualPageTokens;
  }

  const breakdown = {
    text: textTokens,
    image: imageTokens,
    audio: audioBreakdownTokens,
    video: videoBreakdownTokens,
    pdf: pdfTokens,
  };

  const totalInputTokens =
    breakdown.text + breakdown.image + breakdown.audio + breakdown.video + breakdown.pdf;

  const { inputRate, appliedTierLabel } = resolveActiveRates(model, totalInputTokens);
  const effectiveTextRateUsdPer1M = inputRate;

  const billedAudioTokens = nativeAudioTokens + videoNativeAudioTokens;
  const effectiveAudioRateUsdPer1M =
    billedAudioTokens > 0 && model.pricing.inputAudio !== null
      ? model.pricing.inputAudio
      : effectiveTextRateUsdPer1M;

  const audioUsesDedicatedRate =
    billedAudioTokens > 0 &&
    model.pricing.inputAudio !== null &&
    model.pricing.inputAudio > effectiveTextRateUsdPer1M * 1.2;

  if (audioUsesDedicatedRate) {
    const ratio = effectiveTextRateUsdPer1M > 0 ? effectiveAudioRateUsdPer1M / effectiveTextRateUsdPer1M : 0;
    warnings.push(`音频输入独立高价 (${ratio.toFixed(1)}× 文本单价)`);
  }

  if (appliedTierLabel) {
    warnings.push(appliedTierLabel);
  }

  const exceedsContextWindow = Boolean(model.contextWindow && totalInputTokens > model.contextWindow);
  if (exceedsContextWindow && model.contextWindow) {
    warnings.push(`超出 ${Math.round(model.contextWindow / 1000)}K 上下文上限`);
  }

  if (model.peakMultiplier && model.peakMultiplier > 1) {
    warnings.push(`工作日峰时 ${model.peakMultiplier}×`);
  }

  const textLikeTokens = Math.max(0, totalInputTokens - billedAudioTokens);
  const singleRequestUsd =
    (textLikeTokens / 1_000_000) * effectiveTextRateUsdPer1M +
    (billedAudioTokens / 1_000_000) * effectiveAudioRateUsdPer1M +
    sttFallbackCostUsd;

  return {
    modelId: model.id,
    vendorId: model.vendorId,
    profileId: profile.id,
    profileName: profile.profileName,
    accuracyTier: profile.accuracyTier,
    syncMode: profile.syncMode,
    extractorStatus: profile.extractorStatus ?? (profile.syncMode === 'auto_synced' ? 'ok' : 'not_applicable'),
    matchedByFallback,
    breakdown,
    totalInputTokens,
    textLikeTokens,
    audioTokens: billedAudioTokens,
    effectiveTextRateUsdPer1M,
    effectiveAudioRateUsdPer1M,
    audioUsesDedicatedRate,
    sttFallbackCostUsd,
    singleRequestUsd,
    per1KRequestsUsd: singleRequestUsd * 1000,
    appliedTierLabel,
    exceedsContextWindow,
    nativeAllModalitiesSupported: unsupportedModalities.length === 0,
    unsupportedModalities,
    warnings,
    fallbackNotes,
    imageResizedLabel,
  };
}

export function getStaleCuratedTokenRules(
  profiles: TokenizationRuleProfile[],
  todayIso: string,
  maxAgeDays = 60,
): TokenizationRuleProfile[] {
  const todayMs = parseIsoDateUtcMs(todayIso);
  if (!Number.isFinite(todayMs)) return [];
  return profiles.filter((p) => {
    if (p.syncMode !== 'curated_monitored') return false;
    const verifiedMs = parseIsoDateUtcMs(p.verifiedDate);
    if (!Number.isFinite(verifiedMs)) return false;
    return (todayMs - verifiedMs) / MS_PER_DAY > maxAgeDays;
  });
}
