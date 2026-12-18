import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CURATED_DIR = path.join(ROOT, 'src/data/curated');
const GENERATED_DIR = path.join(ROOT, 'src/data/generated');
const PUBLIC_DATA_DIR = path.join(ROOT, 'public/data');

const FETCH_TIMEOUT_MS = 12000;

function parseNumber(raw) {
  if (raw === undefined || raw === null) return null;
  const n = Number(String(raw).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
}

function inBounds(val, min, max) {
  return typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max;
}

async function fetchText(url) {
  const startedAt = Date.now();
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ai-pricing-hub-token-sync/1.0)',
        Accept: 'text/markdown,text/plain,text/html;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        fetchedAt: new Date().toISOString(),
        text: '',
        error: `HTTP ${res.status}`,
      };
    }
    const text = await res.text();
    return {
      ok: true,
      latencyMs: Date.now() - startedAt,
      fetchedAt: new Date().toISOString(),
      text,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      fetchedAt: new Date().toISOString(),
      text: '',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function readJsonSafe(filePath, fallback = null) {
  try {
    const text = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function stripHtml(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ');
}

function extractOpenAiParams(visionMd, audioMd) {
  const patchSize = parseNumber(visionMd.match(/(\d+)px\s*x\s*\1px\s*patches/i)?.[1]);
  const multiplier = parseNumber(
    visionMd.match(/\|\s*`gpt-6-astra`\s*\|\s*([0-9.]+)\s*\|/i)?.[1] ??
      visionMd.match(/\|\s*`gpt-5\.6-sol`\s*\|\s*([0-9.]+)\s*\|/i)?.[1],
  );
  const highPatchBudget = parseNumber(
    visionMd.match(/gpt-6-astra[\s\S]{0,220}?([\d,]+)-patch\s*budget/i)?.[1],
  );
  const tileMatch = visionMd.match(/\|\s*`gpt-4o`,\s*`gpt-4\.1`\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|/i);
  const baseTokens = parseNumber(tileMatch?.[1]);
  const tileTokens = parseNumber(tileMatch?.[2]);

  const audioPerMin = parseNumber(
    audioMd.match(/count\s+\*{0,2}([\d,]+)\s+input tokens per minute/i)?.[1],
  );
  const audioContextPerMin = parseNumber(
    audioMd.match(/takes up about\s+\*{0,2}([\d,]+)\s+tokens\*{0,2}\s+in the context window/i)?.[1],
  );
  const audioMultiplier = parseNumber(audioMd.match(/([0-9.]+)[×x]\s*audio multiplier/i)?.[1]);

  const valid = {
    patchSize: inBounds(patchSize, 14, 64) ? patchSize : null,
    multiplier: inBounds(multiplier, 0.5, 4) ? multiplier : null,
    highPatchBudget: inBounds(highPatchBudget, 500, 10000) ? highPatchBudget : null,
    baseTokens: inBounds(baseTokens, 20, 300) ? baseTokens : null,
    tileTokens: inBounds(tileTokens, 40, 500) ? tileTokens : null,
    audioTokensPerSecond:
      inBounds(audioPerMin, 300, 6000) ? Math.round((audioPerMin / 60) * 100) / 100 : null,
    audioContextTokensPerSecond:
      inBounds(audioContextPerMin, 120, 3600)
        ? Math.round((audioContextPerMin / 60) * 100) / 100
        : null,
    audioMultiplier: inBounds(audioMultiplier, 1, 5) ? audioMultiplier : null,
  };

  const allCoreOk =
    valid.patchSize !== null &&
    valid.multiplier !== null &&
    valid.highPatchBudget !== null &&
    valid.baseTokens !== null &&
    valid.tileTokens !== null &&
    valid.audioTokensPerSecond !== null;

  return { valid, allCoreOk };
}

function extractAnthropicParams(visionMd, pdfMd) {
  const patchSize = parseNumber(visionMd.match(/(\d+)[×x]\1-pixel/i)?.[1]);
  const hiresMatch = visionMd.match(
    /\|\s*High-resolution\s*\|\s*[^|]+\|\s*([\d,]+)\s*px\s*\|\s*([\d,]+)\s*\|/i,
  );
  const stdMatch = visionMd.match(
    /\|\s*Standard\s*\|\s*[^|]+\|\s*([\d,]+)\s*px\s*\|\s*([\d,]+)\s*\|/i,
  );
  const hiresMaxEdge = parseNumber(hiresMatch?.[1]);
  const hiresMaxTokens = parseNumber(hiresMatch?.[2]);
  const stdMaxEdge = parseNumber(stdMatch?.[1]);
  const stdMaxTokens = parseNumber(stdMatch?.[2]);
  const pdfMaxVisual = parseNumber(pdfMd.match(/at most\s*([\d,]+)\s*visual tokens/i)?.[1]);

  const valid = {
    patchSize: inBounds(patchSize, 14, 64) ? patchSize : null,
    hiresMaxEdge: inBounds(hiresMaxEdge, 512, 8000) ? hiresMaxEdge : null,
    hiresMaxTokens: inBounds(hiresMaxTokens, 500, 15000) ? hiresMaxTokens : null,
    stdMaxEdge: inBounds(stdMaxEdge, 512, 8000) ? stdMaxEdge : null,
    stdMaxTokens: inBounds(stdMaxTokens, 500, 15000) ? stdMaxTokens : null,
    pdfMaxVisual: inBounds(pdfMaxVisual, 200, 10000) ? pdfMaxVisual : null,
  };

  const allCoreOk =
    valid.patchSize !== null &&
    valid.hiresMaxEdge !== null &&
    valid.hiresMaxTokens !== null &&
    valid.stdMaxEdge !== null &&
    valid.stdMaxTokens !== null &&
    valid.pdfMaxVisual !== null;

  return { valid, allCoreOk };
}

function extractGeminiParams(mediaResMd, tokensMd) {
  const rows = new Map();
  const rowRe = /^\|\s*`?(low|medium|high|ultra_high)`?\s*\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|/gm;
  for (const m of mediaResMd.matchAll(rowRe)) {
    const level = m[1];
    rows.set(level, {
      image: parseNumber(m[2].match(/\d+/)?.[0]),
      video: parseNumber(m[3].match(/\d+/)?.[0]),
      audio: parseNumber(m[4].match(/\d+/)?.[0]),
      pdf: parseNumber(m[5].match(/\d+/)?.[0]),
    });
  }

  const low = rows.get('low');
  const med = rows.get('medium');
  const high = rows.get('high');
  const ultra = rows.get('ultra_high');

  const legacySmallEdge = parseNumber(tokensMd.match(/Images\s*[≤<=]+\s*(\d+)\s*pixels/i)?.[1]);
  const legacyTileSize = parseNumber(tokensMd.match(/(\d+)x\1\s*pixel tiles/i)?.[1]);
  const legacyImgTokens = parseNumber(tokensMd.match(/count as\s*(\d+)\s*tokens/i)?.[1]);
  const legacyAudioPerSec = parseNumber(tokensMd.match(/\*\*Audio\*\*:\s*(\d+)\s*tokens per second/i)?.[1]);

  const valid = {
    imageLow: inBounds(low?.image, 10, 5000) ? low.image : null,
    imageMedium: inBounds(med?.image, 10, 5000) ? med.image : null,
    imageHigh: inBounds(high?.image, 10, 5000) ? high.image : null,
    imageUltraHigh: inBounds(ultra?.image, 10, 5000) ? ultra.image : null,
    videoLow: inBounds(low?.video, 10, 5000) ? low.video : null,
    videoHigh: inBounds(high?.video, 10, 5000) ? high.video : null,
    audioPerSec: inBounds(high?.audio, 5, 200) ? high.audio : null,
    pdfLow: inBounds(low?.pdf, 10, 5000) ? low.pdf : null,
    pdfMedium: inBounds(med?.pdf, 10, 5000) ? med.pdf : null,
    pdfHigh: inBounds(high?.pdf, 10, 5000) ? high.pdf : null,
    legacySmallEdge: inBounds(legacySmallEdge, 128, 1024) ? legacySmallEdge : null,
    legacyTileSize: inBounds(legacyTileSize, 256, 2048) ? legacyTileSize : null,
    legacyImgTokens: inBounds(legacyImgTokens, 50, 2000) ? legacyImgTokens : null,
    legacyAudioPerSec: inBounds(legacyAudioPerSec, 5, 200) ? legacyAudioPerSec : null,
  };

  const allCoreOk =
    valid.imageLow !== null &&
    valid.imageMedium !== null &&
    valid.imageHigh !== null &&
    valid.imageUltraHigh !== null &&
    valid.videoLow !== null &&
    valid.videoHigh !== null &&
    valid.audioPerSec !== null &&
    valid.pdfMedium !== null &&
    valid.legacyImgTokens !== null &&
    valid.legacyAudioPerSec !== null;

  return { valid, allCoreOk };
}

function extractDeepSeekParams(html) {
  const clean = stripHtml(html);
  const en = parseNumber(clean.match(/1\s*English\s*character[^0-9]{1,20}([0-9.]+)\s*token/i)?.[1]);
  const zh = parseNumber(clean.match(/1\s*Chinese\s*character[^0-9]{1,20}([0-9.]+)\s*token/i)?.[1]);

  const valid = {
    enTokensPerChar: inBounds(en, 0.1, 1.0) ? en : null,
    cjkTokensPerChar: inBounds(zh, 0.2, 3.0) ? zh : null,
  };
  return {
    valid,
    allCoreOk: valid.enTokensPerChar !== null && valid.cjkTokensPerChar !== null,
  };
}

function extractQwenParams(html) {
  const clean = stripHtml(html);
  const patchSize = parseNumber(clean.match(/Qwen4[^。；\n]{0,160}?(\d+)x\1\s*像素/i)?.[1]);
  const valid = {
    patchSize: inBounds(patchSize, 14, 64) ? patchSize : null,
  };
  return {
    valid,
    allCoreOk: valid.patchSize !== null,
  };
}

function getFieldByPath(obj, dotPath) {
  const parts = dotPath.split('.');
  let cur = obj;
  for (const p of parts) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[p];
  }
  return cur;
}

function setFieldByPath(obj, dotPath, value) {
  const parts = dotPath.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

function applyFieldUpdate(profile, curatedProfile, prevProfile, dotPath, nextValue, sourceUrl, driftAlerts, changelogUpdates, today) {
  if (nextValue === null || nextValue === undefined) return false;
  const curatedVal = getFieldByPath(curatedProfile, dotPath);
  const prevVal = prevProfile ? getFieldByPath(prevProfile, dotPath) : undefined;

  setFieldByPath(profile, dotPath, nextValue);
  profile.syncedFields.push(dotPath);

  if (typeof curatedVal === 'number' && Math.abs(nextValue - curatedVal) > 1e-6) {
    profile.driftFromCurated.push(`${dotPath}: ${curatedVal} -> ${nextValue}`);
    driftAlerts.push({
      profileId: profile.id,
      field: dotPath,
      curatedValue: curatedVal,
      upstreamValue: nextValue,
      sourceUrl,
    });
  }

  if (typeof prevVal === 'number' && Math.abs(nextValue - prevVal) > 1e-6) {
    const safeField = dotPath.replace(/[^a-zA-Z0-9]+/g, '-');
    const id = `auto-${today}-token-rule-${profile.id}-${safeField}-${prevVal}-${nextValue}`;
    changelogUpdates.push({
      id,
      date: today,
      vendorId: profile.vendorId,
      vendorName: profile.vendorName,
      modelId: profile.id,
      modelName: profile.profileName,
      eventType: 'mechanics_update',
      title: `[自动监测] ${profile.profileName} Token 换算参数变更`,
      summary: `上游官方文档同步检测到参数 ${dotPath} 从 ${prevVal} 更新为 ${nextValue}，已自动刷新换算引擎规则。`,
      oldPrice: `${dotPath}: ${prevVal}`,
      newPrice: `${dotPath}: ${nextValue}`,
      sourceUrl,
      sourceType: 'auto_diff',
    });
  }
  return true;
}

async function main() {
  console.log('[sync-tokens] Syncing official multimodal tokenization rules (Strategy A)...');
  const curatedProfiles = await readJsonSafe(path.join(CURATED_DIR, 'tokenization-rules.json'));
  if (!Array.isArray(curatedProfiles) || curatedProfiles.length === 0) {
    throw new Error('Missing or empty src/data/curated/tokenization-rules.json');
  }

  const prevCatalog = await readJsonSafe(path.join(GENERATED_DIR, 'token-rules-catalog.json'));
  const prevProfileById = new Map((prevCatalog?.profiles || []).map((p) => [p.id, p]));
  const existingChangelog = await readJsonSafe(path.join(GENERATED_DIR, 'changelog.json'), []);

  const [oaiVisRes, oaiAudRes, claudeVisRes, claudePdfRes, gemMedRes, gemTokRes, dsRes, qwenRes] =
    await Promise.all([
      fetchText('https://developers.openai.com/api/docs/guides/images-vision.md'),
      fetchText('https://developers.openai.com/api/docs/guides/audio-understanding.md'),
      fetchText('https://platform.claude.com/docs/en/build-with-claude/vision.md'),
      fetchText('https://platform.claude.com/docs/en/build-with-claude/pdf-support.md'),
      fetchText('https://ai.google.dev/gemini-api/docs/media-resolution.md.txt'),
      fetchText('https://ai.google.dev/gemini-api/docs/tokens.md.txt'),
      fetchText('https://api-docs.deepseek.com/quick_start/token_usage'),
      fetchText('https://help.aliyun.com/zh/model-studio/vision'),
    ]);

  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);

  const oaiExtracted = oaiVisRes.ok && oaiAudRes.ok ? extractOpenAiParams(oaiVisRes.text, oaiAudRes.text) : { valid: {}, allCoreOk: false };
  const claudeExtracted = claudeVisRes.ok && claudePdfRes.ok ? extractAnthropicParams(claudeVisRes.text, claudePdfRes.text) : { valid: {}, allCoreOk: false };
  const gemExtracted = gemMedRes.ok && gemTokRes.ok ? extractGeminiParams(gemMedRes.text, gemTokRes.text) : { valid: {}, allCoreOk: false };
  const dsExtracted = dsRes.ok ? extractDeepSeekParams(dsRes.text) : { valid: {}, allCoreOk: false };
  const qwenExtracted = qwenRes.ok ? extractQwenParams(qwenRes.text) : { valid: {}, allCoreOk: false };

  const autoSyncedSources = [
    {
      id: 'openai-vision-audio',
      vendorId: 'openai',
      label: 'OpenAI Vision & Audio (.md)',
      url: 'https://developers.openai.com/api/docs/guides/images-vision.md',
      status: !oaiVisRes.ok || !oaiAudRes.ok ? 'error' : oaiExtracted.allCoreOk ? 'ok' : 'degraded',
      latencyMs: Math.max(oaiVisRes.latencyMs, oaiAudRes.latencyMs),
      fetchedAt: oaiVisRes.fetchedAt,
      extractedSummary: oaiExtracted.allCoreOk
        ? `patch=${oaiExtracted.valid.patchSize}px, budget=${oaiExtracted.valid.highPatchBudget}, mult=${oaiExtracted.valid.multiplier}x, tile=${oaiExtracted.valid.baseTokens}+${oaiExtracted.valid.tileTokens}, audio=${oaiExtracted.valid.audioTokensPerSecond} tok/s`
        : '部分字段未命中，已保留人工校准兜底值',
      error: oaiVisRes.error || oaiAudRes.error,
    },
    {
      id: 'anthropic-vision-pdf',
      vendorId: 'anthropic',
      label: 'Anthropic Vision & PDF (.md)',
      url: 'https://platform.claude.com/docs/en/build-with-claude/vision.md',
      status: !claudeVisRes.ok || !claudePdfRes.ok ? 'error' : claudeExtracted.allCoreOk ? 'ok' : 'degraded',
      latencyMs: Math.max(claudeVisRes.latencyMs, claudePdfRes.latencyMs),
      fetchedAt: claudeVisRes.fetchedAt,
      extractedSummary: claudeExtracted.allCoreOk
        ? `patch=${claudeExtracted.valid.patchSize}px, hires=${claudeExtracted.valid.hiresMaxEdge}px/${claudeExtracted.valid.hiresMaxTokens}, std=${claudeExtracted.valid.stdMaxEdge}px/${claudeExtracted.valid.stdMaxTokens}, pdf<=${claudeExtracted.valid.pdfMaxVisual}`
        : '部分字段未命中，已保留人工校准兜底值',
      error: claudeVisRes.error || claudePdfRes.error,
    },
    {
      id: 'google-gemini-media',
      vendorId: 'google',
      label: 'Google Gemini MediaResolution & Tokens (.md.txt)',
      url: 'https://ai.google.dev/gemini-api/docs/media-resolution.md.txt',
      status: !gemMedRes.ok || !gemTokRes.ok ? 'error' : gemExtracted.allCoreOk ? 'ok' : 'degraded',
      latencyMs: Math.max(gemMedRes.latencyMs, gemTokRes.latencyMs),
      fetchedAt: gemMedRes.fetchedAt,
      extractedSummary: gemExtracted.allCoreOk
        ? `img=${gemExtracted.valid.imageLow}/${gemExtracted.valid.imageMedium}/${gemExtracted.valid.imageHigh}/${gemExtracted.valid.imageUltraHigh}, vid=${gemExtracted.valid.videoLow}/${gemExtracted.valid.videoHigh}, audio=${gemExtracted.valid.audioPerSec}/s, legacy=${gemExtracted.valid.legacyImgTokens}/${gemExtracted.valid.legacyAudioPerSec}s`
        : '部分字段未命中，已保留人工校准兜底值',
      error: gemMedRes.error || gemTokRes.error,
    },
    {
      id: 'deepseek-token-usage',
      vendorId: 'deepseek',
      label: 'DeepSeek Token & Usage',
      url: 'https://api-docs.deepseek.com/quick_start/token_usage',
      status: !dsRes.ok ? 'error' : dsExtracted.allCoreOk ? 'ok' : 'degraded',
      latencyMs: dsRes.latencyMs,
      fetchedAt: dsRes.fetchedAt,
      extractedSummary: dsExtracted.allCoreOk
        ? `1 中文≈${dsExtracted.valid.cjkTokensPerChar} tok, 1 英文字符≈${dsExtracted.valid.enTokensPerChar} tok`
        : '未提取到中英文比例，已保留人工校准兜底值',
      error: dsRes.error,
    },
    {
      id: 'alibaba-qwen-vision',
      vendorId: 'alibaba-cn',
      label: '阿里云百炼 图像与视频理解',
      url: 'https://help.aliyun.com/zh/model-studio/vision',
      status: !qwenRes.ok ? 'error' : qwenExtracted.allCoreOk ? 'ok' : 'degraded',
      latencyMs: qwenRes.latencyMs,
      fetchedAt: qwenRes.fetchedAt,
      extractedSummary: qwenExtracted.allCoreOk
        ? `Qwen4/3.5+ patch=${qwenExtracted.valid.patchSize}x${qwenExtracted.valid.patchSize} px`
        : '未提取到像素缩放因子，已保留人工校准兜底值',
      error: qwenRes.error,
    },
  ];

  const sourceMetaByVendor = new Map(autoSyncedSources.map((s) => [s.vendorId, s]));
  const driftAlerts = [];
  const changelogUpdates = [];
  const profiles = [];

  for (const curated of curatedProfiles) {
    const profile = JSON.parse(JSON.stringify(curated));
    const prev = prevProfileById.get(profile.id);
    profile.syncedFields = [];
    profile.driftFromCurated = [];
    profile.lastSyncedAt = nowIso;

    if (profile.syncMode === 'curated_monitored') {
      profile.extractorStatus = 'not_applicable';
      profiles.push(profile);
      continue;
    }

    const meta = sourceMetaByVendor.get(profile.vendorId);
    profile.extractorStatus = meta?.status === 'ok' ? 'ok' : 'degraded';

    if (profile.id === 'openai-patch') {
      const v = oaiExtracted.valid;
      applyFieldUpdate(profile, curated, prev, 'image.patchSize', v.patchSize, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'image.highPatchBudget', v.highPatchBudget, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'image.multiplier', v.multiplier, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'audio.tokensPerSecond', v.audioTokensPerSecond, 'https://developers.openai.com/api/docs/guides/audio-understanding.md', driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'audio.contextTokensPerSecond', v.audioContextTokensPerSecond, 'https://developers.openai.com/api/docs/guides/audio-understanding.md', driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'audio.billingMultiplier', v.audioMultiplier, 'https://developers.openai.com/api/docs/guides/audio-understanding.md', driftAlerts, changelogUpdates, today);
    } else if (profile.id === 'openai-legacy-tile') {
      const v = oaiExtracted.valid;
      applyFieldUpdate(profile, curated, prev, 'image.lowFixedTokens', v.baseTokens, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'image.baseTokens', v.baseTokens, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'image.tileTokens', v.tileTokens, meta.url, driftAlerts, changelogUpdates, today);
    } else if (profile.id === 'anthropic-hires') {
      const v = claudeExtracted.valid;
      applyFieldUpdate(profile, curated, prev, 'image.patchSize', v.patchSize, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'image.maxEdge', v.hiresMaxEdge, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'image.maxTokens', v.hiresMaxTokens, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'pdf.visualTokensPerPage.medium', v.pdfMaxVisual, 'https://platform.claude.com/docs/en/build-with-claude/pdf-support.md', driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'pdf.visualTokensPerPage.high', v.pdfMaxVisual, 'https://platform.claude.com/docs/en/build-with-claude/pdf-support.md', driftAlerts, changelogUpdates, today);
    } else if (profile.id === 'anthropic-standard') {
      const v = claudeExtracted.valid;
      applyFieldUpdate(profile, curated, prev, 'image.patchSize', v.patchSize, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'image.maxEdge', v.stdMaxEdge, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'image.maxTokens', v.stdMaxTokens, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'pdf.visualTokensPerPage.medium', v.pdfMaxVisual, 'https://platform.claude.com/docs/en/build-with-claude/pdf-support.md', driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'pdf.visualTokensPerPage.high', v.pdfMaxVisual, 'https://platform.claude.com/docs/en/build-with-claude/pdf-support.md', driftAlerts, changelogUpdates, today);
    } else if (profile.id === 'google-gemini-3-4') {
      const v = gemExtracted.valid;
      applyFieldUpdate(profile, curated, prev, 'image.low', v.imageLow, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'image.medium', v.imageMedium, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'image.high', v.imageHigh, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'image.ultraHigh', v.imageUltraHigh, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'video.tokensPerFrameLow', v.videoLow, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'video.tokensPerFrameHigh', v.videoHigh, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'video.audioTokensPerSecond', v.audioPerSec, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'audio.tokensPerSecond', v.audioPerSec, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'pdf.visualTokensPerPage.low', v.pdfLow, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'pdf.visualTokensPerPage.medium', v.pdfMedium, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'pdf.visualTokensPerPage.high', v.pdfHigh, meta.url, driftAlerts, changelogUpdates, today);
    } else if (profile.id === 'google-gemini-2.5') {
      const v = gemExtracted.valid;
      const tokUrl = 'https://ai.google.dev/gemini-api/docs/tokens.md.txt';
      applyFieldUpdate(profile, curated, prev, 'image.smallThreshold', v.legacySmallEdge, tokUrl, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'image.tileSize', v.legacyTileSize, tokUrl, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'image.tokensPerTile', v.legacyImgTokens, tokUrl, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'audio.tokensPerSecond', v.legacyAudioPerSec, tokUrl, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'video.audioTokensPerSecond', v.legacyAudioPerSec, tokUrl, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'pdf.visualTokensPerPage.low', v.legacyImgTokens, tokUrl, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'pdf.visualTokensPerPage.medium', v.legacyImgTokens, tokUrl, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'pdf.visualTokensPerPage.high', v.legacyImgTokens, tokUrl, driftAlerts, changelogUpdates, today);
    } else if (profile.id === 'deepseek-v4') {
      const v = dsExtracted.valid;
      applyFieldUpdate(profile, curated, prev, 'text.cjkTokensPerChar', v.cjkTokensPerChar, meta.url, driftAlerts, changelogUpdates, today);
      applyFieldUpdate(profile, curated, prev, 'text.enTokensPerChar', v.enTokensPerChar, meta.url, driftAlerts, changelogUpdates, today);
    } else if (profile.id === 'alibaba-qwen-32') {
      const v = qwenExtracted.valid;
      applyFieldUpdate(profile, curated, prev, 'image.patchSize', v.patchSize, meta.url, driftAlerts, changelogUpdates, today);
    }

    profiles.push(profile);
  }

  for (const s of autoSyncedSources) {
    console.log(`  - ${s.label}: ${s.status} (${s.latencyMs}ms) -> ${s.extractedSummary}${s.error ? ` [${s.error}]` : ''}`);
  }

  const catalog = {
    generatedAt: nowIso,
    autoSyncedSources,
    driftAlerts,
    profiles,
  };

  await fs.mkdir(GENERATED_DIR, { recursive: true });
  await fs.mkdir(PUBLIC_DATA_DIR, { recursive: true });

  const catalogPayload = JSON.stringify(catalog, null, 2) + '\n';
  const writes = [
    fs.writeFile(path.join(GENERATED_DIR, 'token-rules-catalog.json'), catalogPayload, 'utf-8'),
    fs.writeFile(path.join(PUBLIC_DATA_DIR, 'token-rules-catalog.json'), catalogPayload, 'utf-8'),
  ];

  if (changelogUpdates.length > 0 && Array.isArray(existingChangelog)) {
    const byId = new Map(existingChangelog.map((e) => [e.id, e]));
    for (const ev of changelogUpdates) {
      byId.set(ev.id, ev);
    }
    const mergedChangelog = Array.from(byId.values()).sort((a, b) => b.date.localeCompare(a.date));
    const changelogPayload = JSON.stringify(mergedChangelog, null, 2) + '\n';
    writes.push(
      fs.writeFile(path.join(GENERATED_DIR, 'changelog.json'), changelogPayload, 'utf-8'),
      fs.writeFile(path.join(PUBLIC_DATA_DIR, 'changelog.json'), changelogPayload, 'utf-8'),
    );
    console.log(`[sync-tokens] Appended ${changelogUpdates.length} token-rule change event(s) to changelog.json.`);
  }

  await Promise.all(writes);
  console.log(
    `[sync-tokens] Complete! ${profiles.length} rule profiles generated (${driftAlerts.length} drift alert(s) vs curated baseline).`,
  );
}

main().catch((err) => {
  console.error('[sync-tokens] Fatal error:', err);
  process.exit(1);
});
