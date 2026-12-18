import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CURATED_DIR = path.join(ROOT, 'src/data/curated');
const GENERATED_DIR = path.join(ROOT, 'src/data/generated');
const PUBLIC_DATA_DIR = path.join(ROOT, 'public/data');

async function probeUrl(url) {
  const startedAt = Date.now();
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ai-pricing-hub-healthcheck/1.0)',
        Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(10000),
    });

    const text = await res.text();
    const cleaned = text.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\s+/g, ' ').slice(0, 40000);
    const fingerprint = crypto.createHash('sha256').update(cleaned).digest('hex').slice(0, 12);

    let status = 'reachable';
    if (res.status === 403 || res.status === 429) {
      status = 'bot_protected';
    } else if (res.status >= 400) {
      status = 'unreachable';
    }

    return {
      status,
      httpCode: res.status,
      latencyMs: Date.now() - startedAt,
      fingerprint,
      checkedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      status: 'unreachable',
      httpCode: null,
      latencyMs: Date.now() - startedAt,
      fingerprint: null,
      error: err instanceof Error ? err.message : String(err),
      checkedAt: new Date().toISOString(),
    };
  }
}

async function readJsonSafe(filePath, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

async function main() {
  const mechanics = JSON.parse(await fs.readFile(path.join(CURATED_DIR, 'vendor-mechanics.json'), 'utf-8'));
  const tokenCatalog = await readJsonSafe(path.join(GENERATED_DIR, 'token-rules-catalog.json'));
  const curatedTokenRules = await readJsonSafe(path.join(CURATED_DIR, 'tokenization-rules.json'), []);
  const tokenProfiles = Array.isArray(tokenCatalog?.profiles) ? tokenCatalog.profiles : curatedTokenRules;
  const driftAlerts = Array.isArray(tokenCatalog?.driftAlerts) ? tokenCatalog.driftAlerts : [];

  const prevHealth = await readJsonSafe(path.join(GENERATED_DIR, 'source-health.json'));
  const prevByVendor = new Map((prevHealth?.vendors || []).map((v) => [v.vendorId, v]));
  const prevByTokenDoc = new Map((prevHealth?.tokenDocs || []).map((d) => [d.id, d]));

  console.log(`[check-sources] Probing ${mechanics.length} official vendor pricing URLs...`);
  const results = await Promise.all(
    mechanics.map(async (v) => {
      const probe = await probeUrl(v.officialPricingUrl);
      const prev = prevByVendor.get(v.id);
      const contentChanged =
        Boolean(prev?.fingerprint && probe.fingerprint && prev.fingerprint !== probe.fingerprint);

      console.log(
        `  - ${v.name} (${v.officialPricingUrl}): ${probe.status} [HTTP ${probe.httpCode ?? 'ERR'}] ${probe.latencyMs}ms${contentChanged ? ' [PAGE CHANGED]' : ''}`,
      );

      return {
        vendorId: v.id,
        vendorName: v.nameZh,
        region: v.region,
        url: v.officialPricingUrl,
        verifiedDate: v.verifiedDate,
        ...probe,
        contentChanged,
      };
    }),
  );

  // Deduplicate monitorDocs across tokenization rule profiles
  const docSpecsById = new Map();
  const profilesByDocId = new Map();
  for (const profile of tokenProfiles) {
    for (const doc of profile.monitorDocs || []) {
      if (!docSpecsById.has(doc.id)) {
        docSpecsById.set(doc.id, {
          ...doc,
          vendorId: profile.vendorId,
          vendorName: profile.vendorName,
          syncMode: profile.syncMode,
          verifiedDate: profile.verifiedDate,
        });
      }
      const list = profilesByDocId.get(doc.id) || [];
      list.push(profile);
      profilesByDocId.set(doc.id, list);
    }
  }

  console.log(`[check-sources] Probing ${docSpecsById.size} official token/multimodal doc URLs...`);
  const tokenDocs = await Promise.all(
    Array.from(docSpecsById.values()).map(async (doc) => {
      const probe = await probeUrl(doc.url);
      const prev = prevByTokenDoc.get(doc.id);
      const contentChanged =
        Boolean(prev?.fingerprint && probe.fingerprint && prev.fingerprint !== probe.fingerprint);

      const linkedProfiles = profilesByDocId.get(doc.id) || [];
      const anyOk = linkedProfiles.some((p) => p.extractorStatus === 'ok');
      const anyDegraded = linkedProfiles.some((p) => p.extractorStatus === 'degraded');
      const extractorStatus =
        doc.syncMode === 'curated_monitored'
          ? 'not_applicable'
          : anyDegraded
          ? 'degraded'
          : anyOk
          ? 'ok'
          : 'degraded';

      const docDrifts = driftAlerts.filter(
        (a) =>
          a.sourceUrl === doc.url ||
          linkedProfiles.some((p) => p.id === a.profileId && p.driftFromCurated?.length > 0),
      );
      const ruleDriftDetected = docDrifts.length > 0;
      const driftSummary = ruleDriftDetected
        ? docDrifts.map((d) => `${d.profileId}.${d.field}: ${d.curatedValue} -> ${d.upstreamValue}`).join('; ')
        : null;

      console.log(
        `  - [tokenDoc] ${doc.label} (${doc.url}): ${probe.status} [HTTP ${probe.httpCode ?? 'ERR'}] ${probe.latencyMs}ms · extractor=${extractorStatus}${contentChanged ? ' [DOC CHANGED]' : ''}${ruleDriftDetected ? ' [RULE DRIFT]' : ''}`,
      );

      return {
        id: doc.id,
        vendorId: doc.vendorId,
        vendorName: doc.vendorName,
        label: doc.label,
        url: doc.url,
        format: doc.format,
        syncMode: doc.syncMode,
        verifiedDate: doc.verifiedDate,
        ...probe,
        contentChanged,
        extractorStatus,
        ruleDriftDetected,
        driftSummary,
      };
    }),
  );

  const tokenDocsSummary = {
    total: tokenDocs.length,
    reachable: tokenDocs.filter((d) => d.status === 'reachable').length,
    botProtected: tokenDocs.filter((d) => d.status === 'bot_protected').length,
    unreachable: tokenDocs.filter((d) => d.status === 'unreachable').length,
    driftCount: tokenDocs.filter((d) => d.ruleDriftDetected).length,
  };

  const summary = {
    checkedAt: new Date().toISOString(),
    total: results.length,
    reachable: results.filter((r) => r.status === 'reachable').length,
    botProtected: results.filter((r) => r.status === 'bot_protected').length,
    unreachable: results.filter((r) => r.status === 'unreachable').length,
    vendors: results,
    tokenDocs,
    tokenDocsSummary,
  };

  await fs.mkdir(GENERATED_DIR, { recursive: true });
  await fs.mkdir(PUBLIC_DATA_DIR, { recursive: true });
  const payload = JSON.stringify(summary, null, 2) + '\n';
  await Promise.all([
    fs.writeFile(path.join(GENERATED_DIR, 'source-health.json'), payload, 'utf-8'),
    fs.writeFile(path.join(PUBLIC_DATA_DIR, 'source-health.json'), payload, 'utf-8'),
  ]);
  console.log(
    `[check-sources] Done: vendors ${summary.reachable}/${summary.total} reachable; tokenDocs ${tokenDocsSummary.reachable}/${tokenDocsSummary.total} reachable (${tokenDocsSummary.driftCount} drift).`,
  );
}

main().catch((err) => {
  console.error('[check-sources] Fatal error:', err);
  process.exit(1);
});
