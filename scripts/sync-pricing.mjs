import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CURATED_DIR = path.join(ROOT, 'src/data/curated');
const GENERATED_DIR = path.join(ROOT, 'src/data/generated');
const PUBLIC_DATA_DIR = path.join(ROOT, 'public/data');

const SOURCES = {
  modelsDev: 'https://models.dev/api.json',
  litellm: 'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json',
  openRouter: 'https://openrouter.ai/api/v1/models',
  fxRates: 'https://open.er-api.com/v6/latest/USD',
};

const DIRECT_VENDORS = [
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
];

const CLOUD_VENDORS = ['amazon-bedrock', 'google-vertex', 'azure'];

const VENDOR_DISPLAY = {
  openai: { name: 'OpenAI', nameZh: 'OpenAI 官方', region: 'global', nativeCurrency: 'USD' },
  anthropic: { name: 'Anthropic', nameZh: 'Anthropic Claude', region: 'global', nativeCurrency: 'USD' },
  google: { name: 'Google Gemini API', nameZh: 'Google Gemini', region: 'global', nativeCurrency: 'USD' },
  xai: { name: 'xAI', nameZh: 'xAI Grok', region: 'global', nativeCurrency: 'USD' },
  deepseek: { name: 'DeepSeek', nameZh: 'DeepSeek 官方', region: 'china', nativeCurrency: 'USD' },
  'alibaba-cn': { name: 'Alibaba Cloud Model Studio', nameZh: '阿里云百炼', region: 'china', nativeCurrency: 'CNY' },
  volcengine: { name: 'Volcengine Ark', nameZh: '火山引擎方舟', region: 'china', nativeCurrency: 'CNY' },
  zhipuai: { name: 'Zhipu AI (BigModel)', nameZh: '智谱开放平台', region: 'china', nativeCurrency: 'CNY' },
  'moonshotai-cn': { name: 'Moonshot AI (Kimi)', nameZh: '月之暗面 Kimi', region: 'china', nativeCurrency: 'CNY' },
  'minimax-cn': { name: 'MiniMax', nameZh: 'MiniMax 开放平台', region: 'china', nativeCurrency: 'CNY' },
  'amazon-bedrock': { name: 'AWS Bedrock', nameZh: 'AWS Bedrock', region: 'cloud', nativeCurrency: 'USD' },
  'google-vertex': { name: 'Google Cloud Vertex AI', nameZh: 'GCP Vertex AI', region: 'cloud', nativeCurrency: 'USD' },
  azure: { name: 'Azure AI Foundry', nameZh: 'Azure AI', region: 'cloud', nativeCurrency: 'USD' },
  openrouter: { name: 'OpenRouter', nameZh: 'OpenRouter 聚合', region: 'cloud', nativeCurrency: 'USD' },
  specialized: { name: 'Specialized APIs', nameZh: '专项模态厂商', region: 'global', nativeCurrency: 'USD' },
};

const BATCH_50_VENDORS = new Set([
  'openai',
  'anthropic',
  'google',
  'xai',
  'alibaba-cn',
  'volcengine',
  'zhipuai',
  'amazon-bedrock',
  'google-vertex',
  'azure',
]);

const FEATURED_SLUGS = new Set([
  // OpenAI
  'gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.1-terra', 'gpt-6-luna', 'gpt-5.5', 'gpt-5.4',
  // Anthropic
  'claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-4-6', 'claude-sonnet-4-6',
  // Google
  'gemini-4-carbon', 'gemini-4-neon', 'gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.1-pro-preview', 'gemini-2.5-flash-lite',
  // xAI
  'grok-4.7', 'grok-4.6', 'grok-4.5',
  // DeepSeek
  'deepseek-v4-pro', 'deepseek-flash', 'deepseek-v4-flash', 'deepseek-v4-flash-vision-exp',
  // Alibaba
  'qwen4-max', 'qwen4-35b-a3b', 'qwen3.8-max', 'qwen3.8-flash', 'qwen3.7-max', 'qwen-plus',
  // Volcengine
  'doubao-seed-2-1-pro-260915', 'doubao-seed-2-1-lite-260915', 'doubao-seed-2-0-mini-260428', 'doubao-seed-character-260628', 'glm-5-4-261123', 'deepseek-v4-pro-ga-260813',
  // Zhipu
  'glm-5.4', 'glm-5.3', 'glm-5.3-flash', 'glm-5.3-flashx', 'glm-4.7-flash',
  // Moonshot
  'kimi-k3.1-pro', 'kimi-k3.1-pro-highspeed', 'kimi-k3', 'kimi-k2.7-code',
  // MiniMax
  'MiniMax-M4', 'MiniMax-M3.1-Flash', 'MiniMax-M3', 'MiniMax-M2.7',
]);

function roundNum(val, decimals = 6) {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

function normalizeSlug(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/^[^/]+\//, '')
    .replace(/^(us|eu|jp|apac|au|global)\./, '')
    .replace(/@(default|\d{8})$/, '')
    .replace(/-\d{4}-\d{2}-\d{2}$/, '')
    .replace(/-\d{6}$/, '')
    .replace(/[^a-z0-9]+/g, '');
}

async function fetchJsonWithTimeout(name, url, timeoutMs = 25000) {
  const startedAt = Date.now();
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'ai-pricing-hub-sync/1.0' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    const data = await res.json();
    return {
      ok: true,
      data,
      meta: {
        name,
        url,
        status: 'ok',
        latencyMs: Date.now() - startedAt,
        fetchedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    return {
      ok: false,
      data: null,
      meta: {
        name,
        url,
        status: 'error',
        error: err instanceof Error ? err.message : String(err),
        latencyMs: Date.now() - startedAt,
        fetchedAt: new Date().toISOString(),
      },
    };
  }
}

function classifyModelsDevModel(model) {
  const idLower = (model.id || '').toLowerCase();
  const outMods = model.modalities?.output || ['text'];
  if (idLower.includes('embedding') || idLower.includes('embed-')) {
    return { category: 'embedding', subCategory: 'embedding' };
  }
  if (idLower.includes('rerank')) {
    return { category: 'embedding', subCategory: 'rerank' };
  }
  if (idLower.includes('sora') || idLower.includes('veo') || idLower.includes('imagine-video') || (outMods.includes('video') && !outMods.includes('text'))) {
    return { category: 'video', subCategory: 'video_gen' };
  }
  if (idLower.includes('image') && !outMods.includes('text')) {
    return { category: 'image', subCategory: 'image_gen' };
  }
  if (idLower.includes('gpt-image')) {
    return { category: 'image', subCategory: 'image_gen' };
  }
  if (idLower.includes('-tts') || (outMods.includes('audio') && !outMods.includes('text'))) {
    return { category: 'audio', subCategory: 'tts' };
  }
  if (idLower.includes('live') || idLower.includes('realtime')) {
    return { category: 'audio', subCategory: 'realtime' };
  }
  if (idLower.includes('transcribe') || idLower.includes('whisper')) {
    return { category: 'audio', subCategory: 'stt' };
  }
  return { category: 'llm', subCategory: model.reasoning ? 'reasoning' : 'chat' };
}

function parseTiers(costObj) {
  if (!costObj) return [];
  const tiers = [];
  if (Array.isArray(costObj.tiers)) {
    for (const t of costObj.tiers) {
      const size = t?.tier?.size;
      if (typeof size === 'number' && (typeof t.input === 'number' || typeof t.output === 'number')) {
        tiers.push({
          type: t.tier.type || 'context',
          thresholdTokens: size,
          label: `> ${size >= 1000 ? `${Math.round(size / 1000)}K` : size} tokens`,
          input: roundNum(t.input),
          output: roundNum(t.output),
          cacheRead: roundNum(t.cache_read),
          cacheWrite: roundNum(t.cache_write),
        });
      }
    }
  } else if (costObj.context_over_200k && typeof costObj.context_over_200k.input === 'number') {
    tiers.push({
      type: 'context',
      thresholdTokens: 200000,
      label: '> 200K tokens',
      input: roundNum(costObj.context_over_200k.input),
      output: roundNum(costObj.context_over_200k.output),
      cacheRead: roundNum(costObj.context_over_200k.cache_read),
      cacheWrite: roundNum(costObj.context_over_200k.cache_write),
    });
  }
  return tiers.sort((a, b) => a.thresholdTokens - b.thresholdTokens);
}

function buildLiteLLMIndex(litellmRaw) {
  const index = new Map();
  if (!litellmRaw || typeof litellmRaw !== 'object') return index;
  for (const [key, entry] of Object.entries(litellmRaw)) {
    if (!entry || typeof entry !== 'object' || key === 'sample_spec') continue;
    index.set(key.toLowerCase(), entry);
    const bare = key.toLowerCase().replace(/^[^/]+\//, '');
    if (!index.has(bare)) index.set(bare, entry);
  }
  return index;
}

function findLiteLLMEntry(index, vendorId, modelId) {
  const id = modelId.toLowerCase();
  const candidates = [
    `${vendorId}/${id}`,
    vendorId === 'google' ? `gemini/${id}` : null,
    vendorId === 'alibaba-cn' ? `dashscope/${id}` : null,
    vendorId === 'google-vertex' ? `vertex_ai/${id}` : null,
    vendorId === 'amazon-bedrock' ? `bedrock/${id}` : null,
    id,
  ].filter(Boolean);
  for (const c of candidates) {
    if (index.has(c)) return index.get(c);
  }
  return null;
}

function applyVendorSpecificRules(record) {
  const idLower = record.modelId.toLowerCase();
  const notes = [];
  let peakMultiplier = null;
  let scheduledAlert = null;
  let cacheStoragePerHour = null;
  let billingNotes = [];

  if (record.vendorId === 'deepseek') {
    peakMultiplier = 2;
    notes.push('峰值时段 2x（工作日 UTC 01:00–04:00 & 06:00–10:00，即北京时间 09:00–12:00 & 14:00–18:00）');
    billingNotes.push('谷时为基准价，工作日峰时输入/缓存/输出均按 2.0x 计费');
  }

  if (record.vendorId === 'google' && (idLower.includes('3.8-flash') || idLower.includes('3.7-flash') || idLower.includes('3.6-flash'))) {
    scheduledAlert = '2027-01-01 起价格翻倍至 $1.50 / $7.50';
    cacheStoragePerHour = 0.5;
    notes.push(scheduledAlert);
    billingNotes.push('显式缓存存储费 $0.50/1M/小时（2027-01-01 随基准价翻倍至 $1.00）');
  }

  if (record.vendorId === 'google' && idLower.includes('gemini-4')) {
    billingNotes.push('Gemini 4 使用隐式自动缓存（命中 0.05x），无存储费；尾部 ~2,050 tokens 不参与缓存');
    if (idLower.includes('carbon') || idLower.includes('argon')) {
      notes.push('2026-12-01 起由尝鲜价 $2/$10 调升至 $4/$20');
    }
  }

  if (record.vendorId === 'anthropic') {
    billingNotes.push('Batch 5折可与 Prompt Caching（读 0.05x–0.10x）直接叠加；US 区域驻留加收 1.1x');
    if (record.pricing.cacheRead != null) {
      notes.push('Batch 与缓存可叠加');
    }
  }

  if (record.vendorId === 'openai' && (idLower.includes('gpt-6') || idLower.includes('gpt-5'))) {
    billingNotes.push('Reasoning tokens 均计入输出结算；Fast 极速模式约 2x；Private Inference +40%');
  }

  if (record.vendorId === 'alibaba-cn') {
    billingNotes.push('存在长度阶梯的模型按「单次输入总 Token 所在区间」全单统一结算');
  }

  if (record.vendorId === 'volcengine') {
    billingNotes.push('显式上下文缓存另收存储费约 ¥0.017/百万tokens/小时');
  }

  if (record.vendorId === 'zhipuai' && record.pricing.input === 0 && record.pricing.output === 0) {
    notes.push('免费模型（限并发）');
    billingNotes.push('开放免费调用，受账号并发上限限制');
  }

  if (record.vendorId === 'moonshotai-cn' && idLower.includes('highspeed')) {
    notes.push('Highspeed 极速版（2x 标准价）');
  }

  if (record.vendorId === 'minimax-cn' && idLower.includes('highspeed')) {
    notes.push('Highspeed 极速版（2x 标准价）');
  }

  record.mechanicsTags = notes;
  record.peakMultiplier = peakMultiplier;
  record.scheduledAlert = scheduledAlert;
  record.cacheStoragePerHour = cacheStoragePerHour;
  record.billingNotes = billingNotes.join('；');
  return record;
}

function buildSpecializedCatalogEntries(litellmRaw, existingKeys) {
  if (!litellmRaw || typeof litellmRaw !== 'object') return [];
  const curatedSpecs = [
    // Image Generation
    { key: 'gpt-image-2.5-flare', vendorId: 'openai', name: 'GPT Image 2.5 Flare', category: 'image', subCategory: 'image_gen', featured: true, note: 'Token 计费：文本输入 $5/1M、图像输入 $8/1M、图像输出 $30/1M tokens' },
    { key: 'gpt-image-2.5-sunburst', vendorId: 'openai', name: 'GPT Image 2.5 Sunburst', category: 'image', subCategory: 'image_gen', featured: true, note: 'Token 计费：文本输入 $5/1M、图像输入 $8/1M、图像输出 $30/1M tokens' },
    { key: 'gpt-image-2', vendorId: 'openai', name: 'GPT Image 2', category: 'image', subCategory: 'image_gen', featured: false, note: 'Token 计费图像生成/编辑模型，支持 Batch 5 折' },
    { key: 'gpt-image-1.5', vendorId: 'openai', name: 'GPT Image 1.5', category: 'image', subCategory: 'image_gen', featured: false, note: '图像输出 $32/1M tokens（Batch $16/1M）' },
    { key: 'gemini/gemini-3.1-flash-image', vendorId: 'google', name: 'Gemini 3.1 Flash Image', category: 'image', subCategory: 'image_gen', featured: true, note: '标准生图约 $0.045/张（或图像输出 $60/1M tokens），Batch 半价' },
    { key: 'gemini/gemini-3.1-flash-lite-image', vendorId: 'google', name: 'Gemini 3.1 Flash Lite Image', category: 'image', subCategory: 'image_gen', featured: false, note: '轻量生图约 $0.0336/张，支持 Batch 5 折' },
    { key: 'xai/grok-imagine-image-2.0', vendorId: 'xai', name: 'Grok Imagine Image 2.0', category: 'image', subCategory: 'image_gen', featured: true, note: '1K 分辨率 $0.04/张，2K 分辨率 $0.06/张' },
    { key: 'xai/grok-imagine-image-pro', vendorId: 'xai', name: 'Grok Imagine Image Pro', category: 'image', subCategory: 'image_gen', featured: false, note: '1K $0.04/张，2K $0.06/张' },
    { key: 'xai/grok-imagine-image', vendorId: 'xai', name: 'Grok Imagine Image', category: 'image', subCategory: 'image_gen', featured: false, note: '标准生图 $0.02/张' },
    { key: 'dashscope/qwen-image-3.0', vendorId: 'alibaba-cn', name: 'Qwen Image 3.0 (千问生图)', category: 'image', subCategory: 'image_gen', featured: true, note: '约 $0.03/张（约 ¥0.20/张）' },
    { key: 'dashscope/qwen-image-2.0-pro', vendorId: 'alibaba-cn', name: 'Qwen Image 2.0 Pro', category: 'image', subCategory: 'image_gen', featured: false, note: '约 $0.075/张（约 ¥0.50/张）' },
    { key: 'amazon.nova-canvas-v1:0', vendorId: 'amazon-bedrock', name: 'Amazon Nova Canvas', category: 'image', subCategory: 'image_gen', featured: false, note: '标准画质 $0.06/张' },
    { key: 'amazon.titan-image-generator-v2:0', vendorId: 'amazon-bedrock', name: 'Amazon Titan Image v2', category: 'image', subCategory: 'image_gen', featured: false, note: '经济生图低至 $0.008/张' },

    // Video Generation
    { key: 'openai/sora-2', vendorId: 'openai', name: 'Sora 2', category: 'video', subCategory: 'video_gen', featured: true, note: '按输出视频时长计费：$0.10/秒' },
    { key: 'openai/sora-2-pro', vendorId: 'openai', name: 'Sora 2 Pro', category: 'video', subCategory: 'video_gen', featured: true, note: '高画质视频生成：$0.30/秒' },
    { key: 'gemini/veo-3.1-generate-001', vendorId: 'google', name: 'Veo 3.1', category: 'video', subCategory: 'video_gen', featured: true, note: '标准 $0.40/秒 · 4K $0.60/秒' },
    { key: 'gemini/veo-3.1-fast-generate-001', vendorId: 'google', name: 'Veo 3.1 Fast', category: 'video', subCategory: 'video_gen', featured: true, note: '720p $0.10/秒 · 1080p $0.12/秒 · 4K $0.30/秒' },
    { key: 'gemini/veo-3.1-lite-generate-preview', vendorId: 'google', name: 'Veo 3.1 Lite', category: 'video', subCategory: 'video_gen', featured: false, note: '基础 $0.05/秒 · 1080p $0.08/秒' },
    { key: 'xai/grok-imagine-video-1.5', vendorId: 'xai', name: 'Grok Imagine Video 1.5', category: 'video', subCategory: 'video_gen', featured: true, note: '480p $0.08/秒 · 720p $0.14/秒 · 1080p $0.25/秒' },
    { key: 'xai/grok-imagine-video-1.5-lite', vendorId: 'xai', name: 'Grok Imagine Video 1.5 Lite', category: 'video', subCategory: 'video_gen', featured: false, note: '480p $0.02/秒 · 720p $0.03/秒 · 1080p $0.14/秒' },
    { key: 'dashscope/wan3.0-video', vendorId: 'alibaba-cn', name: '通义万相 Wan 3.0 Video', category: 'video', subCategory: 'video_gen', featured: true, note: '480p ~$0.041/秒 · 720p ~$0.083/秒 · 1080p ~$0.165/秒' },
    { key: 'dashscope/wan3.0-video-prime', vendorId: 'alibaba-cn', name: '通义万相 Wan 3.0 Prime', category: 'video', subCategory: 'video_gen', featured: false, note: '480p ~$0.064/秒 · 720p ~$0.127/秒 · 1080p ~$0.254/秒' },
    { key: 'dashscope/happyhorse-1.1-t2v', vendorId: 'alibaba-cn', name: 'HappyHorse 1.1 T2V', category: 'video', subCategory: 'video_gen', featured: true, note: '480p ~$0.062/秒 · 720p ~$0.124/秒 · 1080p ~$0.165/秒' },
    { key: 'dashscope/wan2.7-t2v', vendorId: 'alibaba-cn', name: '通义万相 Wan 2.7 T2V', category: 'video', subCategory: 'video_gen', featured: false, note: '720p ~$0.086/秒 · 1080p ~$0.143/秒' },

    // Audio: Realtime / TTS / STT
    { key: 'gpt-realtime-2.1', vendorId: 'openai', name: 'GPT Realtime 2.1', category: 'audio', subCategory: 'realtime', featured: true, note: '原生实时语音：音频输入 $32/1M、音频输出 $64/1M；文本 $4/$24；支持缓存' },
    { key: 'gpt-realtime-2', vendorId: 'openai', name: 'GPT Realtime 2', category: 'audio', subCategory: 'realtime', featured: false, note: '音频输入 $32/1M、音频输出 $64/1M；缓存读 $0.40/1M' },
    { key: 'vertex_ai/gemini-3.8-live', vendorId: 'google-vertex', name: 'Gemini 3.8 Live', category: 'audio', subCategory: 'realtime', featured: true, note: '实时音视频交互：音频输入 $3/1M、音频输出 $12/1M；文本 $0.75/$4.50' },
    { key: 'amazon.nova-2-sonic-v1:0', vendorId: 'amazon-bedrock', name: 'Amazon Nova 2 Sonic', category: 'audio', subCategory: 'realtime', featured: false, note: '实时语音对话：音频输入 $3/1M、输出 $12/1M' },
    { key: 'gemini/gemini-3.8-flash-tts', vendorId: 'google', name: 'Gemini 3.8 Flash TTS', category: 'audio', subCategory: 'tts', featured: true, note: '输入 $0.50/1M、音频输出 $9/1M tokens；支持 Batch/Flex 5 折、Priority 1.8x' },
    { key: 'gemini/gemini-3.8-flash-lite-tts', vendorId: 'google', name: 'Gemini 3.8 Flash Lite TTS', category: 'audio', subCategory: 'tts', featured: false, note: '输入 $0.50/1M、音频输出 $6/1M tokens；支持 Batch/Flex 5 折' },
    { key: 'gemini/gemini-2.5-pro-preview-tts', vendorId: 'google', name: 'Gemini 2.5 Pro TTS', category: 'audio', subCategory: 'tts', featured: false, note: '输入 $1/1M、音频输出 $20/1M tokens' },
    { key: 'gpt-4o-mini-tts', vendorId: 'openai', name: 'GPT-4o Mini TTS', category: 'audio', subCategory: 'tts', featured: true, note: '文本输入 $0.60/1M、音频输出 $12/1M tokens（约 $0.015/分钟）' },
    { key: 'tts-1', vendorId: 'openai', name: 'OpenAI TTS-1', category: 'audio', subCategory: 'tts', featured: false, note: '按字符计费：$15 / 1M 字符' },
    { key: 'tts-1-hd', vendorId: 'openai', name: 'OpenAI TTS-1 HD', category: 'audio', subCategory: 'tts', featured: false, note: '高清按字符计费：$30 / 1M 字符' },
    { key: 'dashscope/qwen-audio-3.1-tts-plus', vendorId: 'alibaba-cn', name: 'Qwen Audio 3.1 TTS Plus', category: 'audio', subCategory: 'tts', featured: true, note: '按字符计费：$30 / 1M 字符' },
    { key: 'dashscope/qwen-audio-3.1-tts-flash', vendorId: 'alibaba-cn', name: 'Qwen Audio 3.1 TTS Flash', category: 'audio', subCategory: 'tts', featured: false, note: '按 Token 计费：输入 $0.23/1M、输出 $1.87/1M' },
    { key: 'dashscope/qwen3-tts-flash', vendorId: 'alibaba-cn', name: 'Qwen3 TTS Flash', category: 'audio', subCategory: 'tts', featured: false, note: '经济按字符计费：$10 / 1M 字符' },
    { key: 'elevenlabs/eleven_v4', vendorId: 'specialized', name: 'ElevenLabs v4', category: 'audio', subCategory: 'tts', featured: true, note: '旗舰多语言语音合成：$80 / 1M 字符' },
    { key: 'elevenlabs/eleven_v4_turbo', vendorId: 'specialized', name: 'ElevenLabs v4 Turbo', category: 'audio', subCategory: 'tts', featured: true, note: '低延迟版：$40 / 1M 字符' },
    { key: 'gpt-4o-transcribe', vendorId: 'openai', name: 'GPT-4o Transcribe', category: 'audio', subCategory: 'stt', featured: true, note: '按音频时长 $0.006/分钟（或音频输入 $6/1M tokens）' },
    { key: 'gpt-4o-mini-transcribe', vendorId: 'openai', name: 'GPT-4o Mini Transcribe', category: 'audio', subCategory: 'stt', featured: true, note: '经济转录：$0.003/分钟（或 $3/1M 音频 tokens）' },
    { key: 'whisper-1', vendorId: 'openai', name: 'Whisper v1', category: 'audio', subCategory: 'stt', featured: false, note: '经典 ASR 按时长计费：$0.006/分钟' },
    { key: 'vertex_ai/chirp_3', vendorId: 'google-vertex', name: 'Google Chirp 3 (STT)', category: 'audio', subCategory: 'stt', featured: false, note: '企业多语种语音识别：约 $0.016/分钟' },
    { key: 'elevenlabs/scribe_v1', vendorId: 'specialized', name: 'ElevenLabs Scribe v1', category: 'audio', subCategory: 'stt', featured: false, note: '高精度语音转写：约 $0.0037/分钟（$0.22/小时）' },

    // Embedding & Rerank
    { key: 'text-embedding-3-large', vendorId: 'openai', name: 'text-embedding-3-large', category: 'embedding', subCategory: 'embedding', featured: true, note: '高精度向量 $0.13/1M tokens（Batch 5 折 $0.065）' },
    { key: 'text-embedding-3-small', vendorId: 'openai', name: 'text-embedding-3-small', category: 'embedding', subCategory: 'embedding', featured: true, note: '高性价比向量 $0.02/1M tokens（Batch 5 折 $0.01）' },
    { key: 'gemini/gemini-embedding-2', vendorId: 'google', name: 'Gemini Embedding 2', category: 'embedding', subCategory: 'embedding', featured: true, note: '全模态向量：文本 $0.20/1M、图像 $0.45/1M、音频 $6.50/1M；Batch 半价' },
    { key: 'gemini/gemini-embedding-001', vendorId: 'google', name: 'Gemini Embedding 001', category: 'embedding', subCategory: 'embedding', featured: false, note: '纯文本向量 $0.15/1M（Batch $0.075）' },
    { key: 'cohere/embed-v5.0-pro', vendorId: 'specialized', name: 'Cohere Embed v5.0 Pro', category: 'embedding', subCategory: 'embedding', featured: true, note: '多语种多模态向量：文本 $0.12/1M、图像 $0.40/1M' },
    { key: 'cohere/embed-v5.0-fast', vendorId: 'specialized', name: 'Cohere Embed v5.0 Fast', category: 'embedding', subCategory: 'embedding', featured: false, note: '低延迟向量：文本 $0.08/1M' },
    { key: 'voyage/voyage-3.5', vendorId: 'specialized', name: 'Voyage 3.5', category: 'embedding', subCategory: 'embedding', featured: true, note: '代码与检索专精向量：$0.06/1M tokens（前 2 亿免费）' },
    { key: 'voyage/voyage-3.5-lite', vendorId: 'specialized', name: 'Voyage 3.5 Lite', category: 'embedding', subCategory: 'embedding', featured: false, note: '极速轻量向量：$0.02/1M tokens' },
    { key: 'amazon.titan-embed-text-v2:0', vendorId: 'amazon-bedrock', name: 'Amazon Titan Embed Text v2', category: 'embedding', subCategory: 'embedding', featured: false, note: 'AWS 原生文本向量：$0.02/1M tokens' },
    { key: 'amazon.nova-2-multimodal-embeddings-v1:0', vendorId: 'amazon-bedrock', name: 'Amazon Nova 2 Multimodal Embed', category: 'embedding', subCategory: 'embedding', featured: true, note: '文本 $0.135/1M · 图片 $0.00006/张 · 视频 $0.0007/秒' },
    { key: 'rerank-v5.0-pro', vendorId: 'specialized', name: 'Cohere Rerank v5.0 Pro', category: 'embedding', subCategory: 'rerank', featured: true, note: '按 Token 计费重排：$0.05/1M input tokens' },
    { key: 'rerank-v4.0-fast', vendorId: 'specialized', name: 'Cohere Rerank v4.0 Fast', category: 'embedding', subCategory: 'rerank', featured: false, note: '按查询次计费：$2.00 / 1,000 次搜索' },
    { key: 'jina-reranker-v3.5', vendorId: 'specialized', name: 'Jina Reranker v3.5', category: 'embedding', subCategory: 'rerank', featured: true, note: '长文档重排（131K 上下文）：$0.05/1M tokens' },
    { key: 'amazon.rerank-v1:0', vendorId: 'amazon-bedrock', name: 'Amazon Rerank v1', category: 'embedding', subCategory: 'rerank', featured: false, note: '按查询计费：$1.00 / 1,000 次搜索' },
  ];

  const results = [];
  for (const spec of curatedSpecs) {
    const raw = litellmRaw[spec.key];
    if (!raw) continue;
    const cleanModelId = spec.key.replace(/^[^/]+\//, '');
    const dedupKey = `${spec.vendorId}::${cleanModelId.toLowerCase()}`;
    if (existingKeys.has(dedupKey)) {
      // Remove existing minimal entry from models.dev in favor of richer LiteLLM spec, or skip?
      // Better: let specialized builder override minimal models.dev entry if present by returning override map, handled below.
    }

    const inputPer1M = typeof raw.input_cost_per_token === 'number' ? roundNum(raw.input_cost_per_token * 1_000_000) : null;
    const outputPer1M = typeof raw.output_cost_per_token === 'number' ? roundNum(raw.output_cost_per_token * 1_000_000) : null;
    const inputAudioPer1M = typeof raw.input_cost_per_audio_token === 'number' ? roundNum(raw.input_cost_per_audio_token * 1_000_000) : null;
    const outputAudioPer1M = typeof raw.output_cost_per_audio_token === 'number' ? roundNum(raw.output_cost_per_audio_token * 1_000_000) : null;
    const inputImagePer1M = typeof raw.input_cost_per_image_token === 'number' ? roundNum(raw.input_cost_per_image_token * 1_000_000) : null;
    const outputImagePer1M = typeof raw.output_cost_per_image_token === 'number' ? roundNum(raw.output_cost_per_image_token * 1_000_000) : null;
    const cacheReadPer1M = typeof raw.cache_read_input_token_cost === 'number' ? roundNum(raw.cache_read_input_token_cost * 1_000_000) : null;
    const batchInput = typeof raw.input_cost_per_token_batches === 'number' ? roundNum(raw.input_cost_per_token_batches * 1_000_000) : null;
    const batchOutput = typeof raw.output_cost_per_token_batches === 'number' ? roundNum(raw.output_cost_per_token_batches * 1_000_000) : null;

    const perImage =
      typeof raw.output_cost_per_image === 'number' && raw.output_cost_per_image > 0
        ? roundNum(raw.output_cost_per_image)
        : typeof raw.input_cost_per_image === 'number' && raw.input_cost_per_image > 0 && spec.category === 'image'
        ? roundNum(raw.input_cost_per_image)
        : null;

    const perImageTiers = {};
    if (typeof raw.output_cost_per_image_1K === 'number') perImageTiers['1K'] = roundNum(raw.output_cost_per_image_1K);
    if (typeof raw.output_cost_per_image_2K === 'number') perImageTiers['2K'] = roundNum(raw.output_cost_per_image_2K);

    const perSecond =
      typeof raw.output_cost_per_second === 'number'
        ? roundNum(raw.output_cost_per_second)
        : typeof raw.output_cost_per_video_per_second === 'number'
        ? roundNum(raw.output_cost_per_video_per_second)
        : null;

    const perSecondTiers = {};
    for (const resKey of ['480p', '720p', '1080p', '4k']) {
      const val = raw[`output_cost_per_second_${resKey}`];
      if (typeof val === 'number') perSecondTiers[resKey] = roundNum(val);
    }

    const per1MChars = typeof raw.input_cost_per_character === 'number' ? roundNum(raw.input_cost_per_character * 1_000_000) : null;
    const perMinute =
      spec.subCategory === 'stt' && typeof raw.input_cost_per_second === 'number'
        ? roundNum(raw.input_cost_per_second * 60, 4)
        : typeof raw.output_cost_per_second === 'number' && spec.category === 'audio'
        ? roundNum(raw.output_cost_per_second * 60, 4)
        : null;
    const per1KQueries = typeof raw.input_cost_per_query === 'number' ? roundNum(raw.input_cost_per_query * 1000, 4) : null;

    let billingUnit = 'per_1m_tokens';
    if (spec.category === 'image') {
      billingUnit = perImage !== null ? 'per_image' : 'per_1m_tokens';
    } else if (spec.category === 'video') {
      billingUnit = 'per_second';
    } else if (spec.category === 'audio') {
      if (per1MChars !== null) billingUnit = 'per_1m_chars';
      else if (spec.subCategory === 'stt' && perMinute !== null) billingUnit = 'per_minute';
      else billingUnit = 'per_1m_tokens';
    } else if (spec.category === 'embedding') {
      billingUnit = per1KQueries !== null ? 'per_1k_queries' : 'per_1m_tokens';
    }

    const vendorInfo = VENDOR_DISPLAY[spec.vendorId] || VENDOR_DISPLAY.specialized;
    results.push({
      id: `${spec.vendorId}:${cleanModelId}`,
      vendorId: spec.vendorId,
      vendorName: vendorInfo.nameZh,
      region: vendorInfo.region,
      nativeCurrency: vendorInfo.nativeCurrency,
      modelId: cleanModelId,
      name: spec.name,
      category: spec.category,
      subCategory: spec.subCategory,
      billingUnit,
      contextWindow: raw.max_input_tokens || raw.max_tokens || null,
      maxOutput: raw.max_output_tokens || null,
      modalities: {
        input: [spec.category === 'image' ? 'text/image' : spec.category === 'audio' ? 'audio/text' : 'text'],
        output: [spec.category],
      },
      reasoning: false,
      releaseDate: null,
      isFeatured: Boolean(spec.featured),
      source: 'litellm',
      pricing: {
        input: inputPer1M,
        output: spec.category === 'image' && outputImagePer1M !== null && outputPer1M === null ? outputImagePer1M : outputPer1M,
        cacheRead: cacheReadPer1M,
        cacheWrite: null,
        batchInput,
        batchOutput,
        inputAudio: inputAudioPer1M,
        outputAudio: outputAudioPer1M,
        inputImage: inputImagePer1M,
        outputImage: outputImagePer1M,
        perImage,
        perImageTiers: Object.keys(perImageTiers).length > 0 ? perImageTiers : null,
        perSecond,
        perSecondTiers: Object.keys(perSecondTiers).length > 0 ? perSecondTiers : null,
        per1MChars,
        perMinute,
        per1KQueries,
        searchPer1K: null,
      },
      tiers: [],
      supportsBatch: batchInput !== null || batchOutput !== null,
      supportsCache: cacheReadPer1M !== null,
      openRouterDelta: null,
      mechanicsTags: spec.category === 'video' && Object.keys(perSecondTiers).length > 0 ? ['分分辨率按秒计费'] : [],
      peakMultiplier: null,
      scheduledAlert: null,
      cacheStoragePerHour: null,
      billingNotes: spec.note,
    });
  }
  return results;
}

function buildOpenRouterCatalogAndMap(openRouterRaw) {
  const list = Array.isArray(openRouterRaw?.data) ? openRouterRaw.data : [];
  const slugMap = new Map();
  const topModels = [];

  const allowPrefixes = new Set([
    'openai', 'anthropic', 'google', 'x-ai', 'deepseek', 'qwen', 'z-ai', 'moonshotai', 'minimax', 'meta-llama', 'mistralai', 'cohere',
  ]);

  const sorted = [...list].sort((a, b) => (b.created || 0) - (a.created || 0));
  const prefixCounts = new Map();

  for (const m of sorted) {
    const id = m.id || '';
    if (id.startsWith('~')) continue;
    const pr = m.pricing || {};
    const promptPer1M = pr.prompt !== undefined ? roundNum(Number(pr.prompt) * 1_000_000) : null;
    const compPer1M = pr.completion !== undefined ? roundNum(Number(pr.completion) * 1_000_000) : null;
    if (promptPer1M === null || compPer1M === null || !Number.isFinite(promptPer1M) || !Number.isFinite(compPer1M)) continue;

    const cacheRead = pr.input_cache_read !== undefined ? roundNum(Number(pr.input_cache_read) * 1_000_000) : null;
    const cacheWrite = pr.input_cache_write !== undefined ? roundNum(Number(pr.input_cache_write) * 1_000_000) : null;
    const slug = normalizeSlug(id);
    if (slug && !slugMap.has(slug)) {
      slugMap.set(slug, {
        id,
        name: m.name,
        input: promptPer1M,
        output: compPer1M,
        cacheRead,
      });
    }

    const prefix = id.split('/')[0];
    if (!allowPrefixes.has(prefix)) continue;
    const count = prefixCounts.get(prefix) || 0;
    if (count >= 4) continue;
    if (promptPer1M === 0 && compPer1M === 0 && !id.includes(':free')) continue;
    prefixCounts.set(prefix, count + 1);

    const outMods = m.architecture?.output_modalities || ['text'];
    const idLower = id.toLowerCase();
    const isImageGen =
      outMods.includes('image') || idLower.includes('nano-banana') || idLower.includes('-image');
    topModels.push({
      id: `openrouter:${id}`,
      vendorId: 'openrouter',
      vendorName: 'OpenRouter 聚合',
      region: 'cloud',
      nativeCurrency: 'USD',
      modelId: id,
      name: m.name || id,
      category: isImageGen ? 'image' : 'llm',
      subCategory: isImageGen ? 'image_gen' : 'chat',
      billingUnit: 'per_1m_tokens',
      contextWindow: m.context_length || null,
      maxOutput: m.top_provider?.max_completion_tokens || null,
      modalities: {
        input: m.architecture?.input_modalities || ['text'],
        output: outMods,
      },
      reasoning: Array.isArray(m.supported_parameters) && m.supported_parameters.includes('reasoning'),
      releaseDate: m.created ? new Date(m.created * 1000).toISOString().slice(0, 10) : null,
      isFeatured: count === 0,
      source: 'openrouter',
      pricing: {
        input: promptPer1M,
        output: compPer1M,
        cacheRead,
        cacheWrite,
        batchInput: null,
        batchOutput: null,
        inputAudio: null,
        outputAudio: null,
        inputImage: null,
        outputImage: null,
        perImage: pr.image ? roundNum(Number(pr.image)) : null,
        perImageTiers: null,
        perSecond: null,
        perSecondTiers: null,
        per1MChars: null,
        perMinute: null,
        per1KQueries: null,
        searchPer1K: pr.web_search ? roundNum(Number(pr.web_search) * 1000, 4) : 4,
      },
      tiers: [],
      supportsBatch: false,
      supportsCache: cacheRead !== null,
      openRouterDelta: null,
      mechanicsTags: ['透传原厂费率', ':online 搜索 $4/1K'],
      peakMultiplier: null,
      scheduledAlert: null,
      cacheStoragePerHour: null,
      billingNotes: '通过 OpenRouter 路由调用，模型费率通常与原厂一致，购买 Credits 收 ~5.5% 平台手续费；支持 :online 搜索插件',
    });
  }

  return { topModels: topModels.slice(0, 36), slugMap };
}

function generateChangelogDiff(prevCatalog, nextModels, seedChangelog) {
  const eventsByKey = new Map();
  for (const item of seedChangelog) {
    eventsByKey.set(item.id, item);
  }

  // Keep any previous auto-generated events if still relevant
  const today = new Date().toISOString().slice(0, 10);

  if (prevCatalog && Array.isArray(prevCatalog.models)) {
    const prevMap = new Map(prevCatalog.models.map((m) => [m.id, m]));
    const nextMap = new Map(nextModels.map((m) => [m.id, m]));

    for (const next of nextModels) {
      const prev = prevMap.get(next.id);
      if (!prev) {
        // New model discovered after baseline
        const key = `auto-${today}-new-${next.id}`;
        eventsByKey.set(key, {
          id: key,
          date: today,
          vendorId: next.vendorId,
          vendorName: next.vendorName,
          modelId: next.modelId,
          modelName: next.name,
          eventType: 'new_model',
          title: `[自动监测] 新增模型 ${next.name} (${next.vendorName})`,
          summary: `自动同步发现新模型上线，当前基准价格：输入 $${next.pricing.input ?? '—'} / 输出 $${next.pricing.output ?? '—'}。`,
          oldPrice: null,
          newPrice: next.pricing.input != null ? `$${next.pricing.input} / $${next.pricing.output ?? 0} per 1M` : '已纳入名录',
          sourceUrl: null,
          sourceType: 'auto_diff',
        });
        continue;
      }

      const oldIn = prev.pricing?.input;
      const newIn = next.pricing?.input;
      const oldOut = prev.pricing?.output;
      const newOut = next.pricing?.output;

      const inChanged =
        typeof oldIn === 'number' &&
        typeof newIn === 'number' &&
        Math.abs(newIn - oldIn) > 1e-6 &&
        (oldIn === 0 || Math.abs(newIn - oldIn) / oldIn >= 0.005);
      const outChanged =
        typeof oldOut === 'number' &&
        typeof newOut === 'number' &&
        Math.abs(newOut - oldOut) > 1e-6 &&
        (oldOut === 0 || Math.abs(newOut - oldOut) / oldOut >= 0.005);

      if (inChanged || outChanged) {
        // Ignore pure CNY->USD FX jitter for domestic CNY-native providers if delta < 2%
        const pctIn = oldIn > 0 ? Math.abs(newIn - oldIn) / oldIn : 1;
        const pctOut = oldOut > 0 ? Math.abs(newOut - oldOut) / oldOut : 1;
        if (next.nativeCurrency === 'CNY' && Math.max(pctIn, pctOut) < 0.025) {
          continue;
        }
        const direction = (newIn ?? 0) + (newOut ?? 0) < (oldIn ?? 0) + (oldOut ?? 0) ? 'price_drop' : 'price_increase';
        const key = `auto-${today}-${direction}-${next.id}-${oldIn}-${newIn}-${oldOut}-${newOut}`;
        eventsByKey.set(key, {
          id: key,
          date: today,
          vendorId: next.vendorId,
          vendorName: next.vendorName,
          modelId: next.modelId,
          modelName: next.name,
          eventType: direction,
          title: `[自动监测] ${next.name} (${next.vendorName}) ${direction === 'price_drop' ? '降价' : '调价'}`,
          summary: `同步对比检测到定价变动：输入 $${oldIn} → $${newIn}，输出 $${oldOut} → $${newOut}。`,
          oldPrice: `$${oldIn} / $${oldOut} per 1M`,
          newPrice: `$${newIn} / $${newOut} per 1M`,
          sourceUrl: null,
          sourceType: 'auto_diff',
        });
      }
    }

    for (const prev of prevCatalog.models) {
      if (!nextMap.has(prev.id) && prev.isFeatured) {
        const key = `auto-${today}-removed-${prev.id}`;
        eventsByKey.set(key, {
          id: key,
          date: today,
          vendorId: prev.vendorId,
          vendorName: prev.vendorName,
          modelId: prev.modelId,
          modelName: prev.name,
          eventType: 'mechanics_update',
          title: `[自动监测] ${prev.name} 已从 ${prev.vendorName} 活跃列表下线/更名`,
          summary: `模型已不再出现在上游实时价目表中，请检查厂商最新替代型号或路由策略。`,
          oldPrice: prev.pricing?.input != null ? `$${prev.pricing.input} / $${prev.pricing.output}` : null,
          newPrice: '已下线/迁移',
          sourceUrl: null,
          sourceType: 'auto_diff',
        });
      }
    }
  }

  // Also preserve previous auto_diff events from existing changelog.json so history accumulates across runs
  return Array.from(eventsByKey.values()).sort((a, b) => b.date.localeCompare(a.date));
}

async function readJsonSafe(filePath, fallback = null) {
  try {
    const text = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

async function main() {
  console.log('[sync] Fetching live upstream pricing sources...');
  const [modelsDevRes, litellmRes, openRouterRes, fxRes] = await Promise.all([
    fetchJsonWithTimeout('models.dev', SOURCES.modelsDev),
    fetchJsonWithTimeout('LiteLLM', SOURCES.litellm),
    fetchJsonWithTimeout('OpenRouter', SOURCES.openRouter),
    fetchJsonWithTimeout('ExchangeRate', SOURCES.fxRates),
  ]);

  const sourceMetas = [modelsDevRes.meta, litellmRes.meta, openRouterRes.meta, fxRes.meta];
  for (const m of sourceMetas) {
    console.log(`  - ${m.name}: ${m.status} (${m.latencyMs}ms)${m.error ? ` ERROR: ${m.error}` : ''}`);
  }

  const prevCatalog = await readJsonSafe(path.join(GENERATED_DIR, 'pricing-catalog.json'));
  const prevChangelog = await readJsonSafe(path.join(GENERATED_DIR, 'changelog.json'), []);
  const seedChangelog = await readJsonSafe(path.join(CURATED_DIR, 'seed-changelog.json'), []);

  const modelsDevRaw = modelsDevRes.data;
  const litellmRaw = litellmRes.data;
  const openRouterRaw = openRouterRes.data;
  const fxRaw = fxRes.data;

  if (!modelsDevRaw && !litellmRaw && !openRouterRaw) {
    throw new Error('All primary upstream pricing APIs failed; aborting without overwriting data.');
  }

  const usdToCny =
    fxRaw?.rates?.CNY && Number.isFinite(fxRaw.rates.CNY)
      ? roundNum(fxRaw.rates.CNY, 4)
      : prevCatalog?.fx?.usdToCny || 6.685;

  const litellmIndex = buildLiteLLMIndex(litellmRaw);
  const { topModels: openRouterModels, slugMap: openRouterMap } = buildOpenRouterCatalogAndMap(openRouterRaw);

  const models = [];
  const seenKeys = new Set();

  // First build specialized entries from LiteLLM so we know which (vendor, model) keys have richer multimodal metadata
  const specializedModels = buildSpecializedCatalogEntries(litellmRaw, seenKeys);
  const specializedLookup = new Set(specializedModels.map((m) => `${m.vendorId}::${m.modelId.toLowerCase()}`));

  // Process Direct Vendors from models.dev
  if (modelsDevRaw) {
    for (const vendorId of DIRECT_VENDORS) {
      const prov = modelsDevRaw[vendorId];
      if (!prov || !prov.models) continue;
      const vendorInfo = VENDOR_DISPLAY[vendorId];

      const provModels = Object.values(prov.models).sort((a, b) =>
        String(b.release_date || '').localeCompare(String(a.release_date || '')),
      );

      for (const m of provModels) {
        if (!m.cost || (typeof m.cost.input !== 'number' && typeof m.cost.output !== 'number')) continue;
        const cleanId = m.id;
        const dedupKey = `${vendorId}::${cleanId.toLowerCase()}`;
        if (specializedLookup.has(dedupKey)) {
          // Will be added from richer LiteLLM specialized builder
          continue;
        }

        const { category, subCategory } = classifyModelsDevModel(m);
        const llEntry = findLiteLLMEntry(litellmIndex, vendorId, cleanId);

        const input = roundNum(m.cost.input);
        const output = roundNum(m.cost.output ?? 0);
        const cacheRead = roundNum(m.cost.cache_read);
        const cacheWrite = roundNum(m.cost.cache_write);
        const inputAudio = roundNum(m.cost.input_audio);
        const tiers = parseTiers(m.cost);

        let batchInput =
          typeof llEntry?.input_cost_per_token_batches === 'number'
            ? roundNum(llEntry.input_cost_per_token_batches * 1_000_000)
            : null;
        let batchOutput =
          typeof llEntry?.output_cost_per_token_batches === 'number'
            ? roundNum(llEntry.output_cost_per_token_batches * 1_000_000)
            : null;
        const supportsBatch =
          batchInput !== null || (category === 'llm' && BATCH_50_VENDORS.has(vendorId) && input > 0);
        if (supportsBatch && batchInput === null && input !== null && output !== null) {
          batchInput = roundNum(input * 0.5);
          batchOutput = roundNum(output * 0.5);
        }

        const searchPer1K =
          llEntry?.search_context_cost_per_query?.search_context_size_medium
            ? roundNum(llEntry.search_context_cost_per_query.search_context_size_medium * 1000, 4)
            : null;

        const orMatch = openRouterMap.get(normalizeSlug(cleanId));
        let openRouterDelta = null;
        if (orMatch && input > 0 && output > 0) {
          openRouterDelta = {
            openRouterId: orMatch.id,
            input: orMatch.input,
            output: orMatch.output,
            diffInputPct: roundNum(((orMatch.input - input) / input) * 100, 1),
            diffOutputPct: roundNum(((orMatch.output - output) / output) * 100, 1),
          };
        }

        const record = applyVendorSpecificRules({
          id: `${vendorId}:${cleanId}`,
          vendorId,
          vendorName: vendorInfo.nameZh,
          region: vendorInfo.region,
          nativeCurrency: vendorInfo.nativeCurrency,
          modelId: cleanId,
          name: m.name || cleanId,
          category,
          subCategory,
          billingUnit: 'per_1m_tokens',
          contextWindow: m.limit?.context || null,
          maxOutput: m.limit?.output || null,
          modalities: m.modalities || { input: ['text'], output: ['text'] },
          reasoning: Boolean(m.reasoning),
          releaseDate: m.release_date || null,
          isFeatured: FEATURED_SLUGS.has(cleanId),
          source: 'models.dev',
          pricing: {
            input,
            output,
            cacheRead,
            cacheWrite,
            batchInput,
            batchOutput,
            inputAudio,
            outputAudio: null,
            inputImage: null,
            outputImage: null,
            perImage: null,
            perImageTiers: null,
            perSecond: null,
            perSecondTiers: null,
            per1MChars: null,
            perMinute: null,
            per1KQueries: null,
            searchPer1K,
          },
          tiers,
          supportsBatch,
          supportsCache: cacheRead !== null && cacheRead >= 0 && input > 0,
          openRouterDelta,
          mechanicsTags: [],
          peakMultiplier: null,
          scheduledAlert: null,
          cacheStoragePerHour: null,
          billingNotes: '',
        });

        seenKeys.add(dedupKey);
        models.push(record);
      }
    }

    // Process Cloud Vendors (Bedrock, Vertex, Azure) - deduplicate regional prefixes & pick top ~28 newest representative models each
    for (const vendorId of CLOUD_VENDORS) {
      const prov = modelsDevRaw[vendorId];
      if (!prov || !prov.models) continue;
      const vendorInfo = VENDOR_DISPLAY[vendorId];
      const provModels = Object.values(prov.models).sort((a, b) =>
        String(b.release_date || '').localeCompare(String(a.release_date || '')),
      );

      const cloudSeenNormalized = new Set();
      let cloudCount = 0;

      for (const m of provModels) {
        if (cloudCount >= 28) break;
        if (!m.cost || (typeof m.cost.input !== 'number' && typeof m.cost.output !== 'number')) continue;
        const rawId = m.id;
        // Skip regional duplicates like jp., eu., apac., au., global. when non-prefixed or us. exists, or just normalize
        if (/^(jp|eu|apac|au)\./i.test(rawId)) continue;
        const norm = normalizeSlug(rawId);
        if (cloudSeenNormalized.has(norm)) continue;

        const dedupKey = `${vendorId}::${rawId.toLowerCase()}`;
        if (specializedLookup.has(dedupKey)) continue;

        cloudSeenNormalized.add(norm);
        cloudCount++;

        const { category, subCategory } = classifyModelsDevModel(m);
        const input = roundNum(m.cost.input);
        const output = roundNum(m.cost.output ?? 0);
        const cacheRead = roundNum(m.cost.cache_read);
        const cacheWrite = roundNum(m.cost.cache_write);
        const tiers = parseTiers(m.cost);
        const supportsBatch = category === 'llm' && input > 0;

        const record = applyVendorSpecificRules({
          id: `${vendorId}:${rawId}`,
          vendorId,
          vendorName: vendorInfo.nameZh,
          region: vendorInfo.region,
          nativeCurrency: vendorInfo.nativeCurrency,
          modelId: rawId,
          name: m.name || rawId,
          category,
          subCategory,
          billingUnit: 'per_1m_tokens',
          contextWindow: m.limit?.context || null,
          maxOutput: m.limit?.output || null,
          modalities: m.modalities || { input: ['text'], output: ['text'] },
          reasoning: Boolean(m.reasoning),
          releaseDate: m.release_date || null,
          isFeatured: cloudCount <= 6,
          source: 'models.dev',
          pricing: {
            input,
            output,
            cacheRead,
            cacheWrite,
            batchInput: supportsBatch ? roundNum(input * 0.5) : null,
            batchOutput: supportsBatch ? roundNum(output * 0.5) : null,
            inputAudio: roundNum(m.cost.input_audio),
            outputAudio: null,
            inputImage: null,
            outputImage: null,
            perImage: null,
            perImageTiers: null,
            perSecond: null,
            perSecondTiers: null,
            per1MChars: null,
            perMinute: null,
            per1KQueries: null,
            searchPer1K: null,
          },
          tiers,
          supportsBatch,
          supportsCache: cacheRead !== null && input > 0,
          openRouterDelta: null,
          mechanicsTags: ['企业云合规托管'],
          peakMultiplier: null,
          scheduledAlert: null,
          cacheStoragePerHour: null,
          billingNotes:
            vendorId === 'amazon-bedrock'
              ? '按 AWS Region 与跨区前缀计价，支持 S3 Batch 5折及 Provisioned Throughput'
              : vendorId === 'google-vertex'
              ? 'Global Endpoint 为基准价，指定单区域端点可能加收 10%'
              : '支持 Azure Global Standard 与 Data Zone 部署，可用 MACC 抵扣',
        });

        seenKeys.add(dedupKey);
        models.push(record);
      }
    }
  }

  // Add OpenRouter models
  for (const m of openRouterModels) {
    const dedupKey = `${m.vendorId}::${m.modelId.toLowerCase()}`;
    if (!seenKeys.has(dedupKey)) {
      seenKeys.add(dedupKey);
      models.push(m);
    }
  }

  // Add LiteLLM specialized models
  for (const m of specializedModels) {
    const dedupKey = `${m.vendorId}::${m.modelId.toLowerCase()}`;
    if (!seenKeys.has(dedupKey)) {
      seenKeys.add(dedupKey);
      models.push(m);
    }
  }

  // Guarantee at least one featured per direct vendor
  for (const vendorId of DIRECT_VENDORS) {
    const vendorLlms = models.filter((m) => m.vendorId === vendorId && m.category === 'llm');
    if (vendorLlms.length > 0 && !vendorLlms.some((m) => m.isFeatured)) {
      vendorLlms.slice(0, 3).forEach((m) => {
        m.isFeatured = true;
      });
    }
  }

  // Merge prior auto_diff changelog events with seed and new diffs (idempotent)
  const existingAutoEvents = Array.isArray(prevChangelog)
    ? prevChangelog.filter((e) => e.sourceType === 'auto_diff')
    : [];
  const mergedSeedAndAuto = [...seedChangelog, ...existingAutoEvents];
  const changelog = generateChangelogDiff(prevCatalog, models, mergedSeedAndAuto);

  const countsByCategory = {};
  const countsByVendor = {};
  for (const m of models) {
    countsByCategory[m.category] = (countsByCategory[m.category] || 0) + 1;
    countsByVendor[m.vendorId] = (countsByVendor[m.vendorId] || 0) + 1;
  }

  const catalog = {
    generatedAt: new Date().toISOString(),
    fx: {
      base: 'USD',
      usdToCny,
      source: fxRes.ok ? 'open.er-api.com' : 'fallback',
      updatedAt: fxRaw?.time_last_update_utc || new Date().toUTCString(),
    },
    stats: {
      totalModels: models.length,
      countsByCategory,
      countsByVendor,
    },
    sources: sourceMetas.map((m) => ({
      ...m,
      recordCount:
        m.name === 'models.dev' && modelsDevRaw
          ? Object.keys(modelsDevRaw).length
          : m.name === 'LiteLLM' && litellmRaw
          ? Object.keys(litellmRaw).length
          : m.name === 'OpenRouter' && openRouterRaw?.data
          ? openRouterRaw.data.length
          : m.name === 'ExchangeRate' && fxRaw?.rates
          ? Object.keys(fxRaw.rates).length
          : 0,
    })),
    models,
  };

  await fs.mkdir(GENERATED_DIR, { recursive: true });
  await fs.mkdir(PUBLIC_DATA_DIR, { recursive: true });

  const catalogJson = JSON.stringify(catalog, null, 2) + '\n';
  const changelogJson = JSON.stringify(changelog, null, 2) + '\n';

  await Promise.all([
    fs.writeFile(path.join(GENERATED_DIR, 'pricing-catalog.json'), catalogJson, 'utf-8'),
    fs.writeFile(path.join(PUBLIC_DATA_DIR, 'pricing-catalog.json'), catalogJson, 'utf-8'),
    fs.writeFile(path.join(GENERATED_DIR, 'changelog.json'), changelogJson, 'utf-8'),
    fs.writeFile(path.join(PUBLIC_DATA_DIR, 'changelog.json'), changelogJson, 'utf-8'),
  ]);

  console.log(`[sync] Complete! ${models.length} models synced across ${Object.keys(countsByVendor).length} platforms.`);
  console.log('[sync] Breakdown by category:', countsByCategory);
  console.log(`[sync] FX rate: 1 USD = ${usdToCny} CNY`);
}

main().catch((err) => {
  console.error('[sync] Fatal error:', err);
  process.exit(1);
});
