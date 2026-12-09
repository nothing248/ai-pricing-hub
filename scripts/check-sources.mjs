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

async function main() {
  const mechanics = JSON.parse(await fs.readFile(path.join(CURATED_DIR, 'vendor-mechanics.json'), 'utf-8'));
  let prevHealth = null;
  try {
    prevHealth = JSON.parse(await fs.readFile(path.join(GENERATED_DIR, 'source-health.json'), 'utf-8'));
  } catch {
    prevHealth = null;
  }
  const prevByVendor = new Map((prevHealth?.vendors || []).map((v) => [v.vendorId, v]));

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

  const summary = {
    checkedAt: new Date().toISOString(),
    total: results.length,
    reachable: results.filter((r) => r.status === 'reachable').length,
    botProtected: results.filter((r) => r.status === 'bot_protected').length,
    unreachable: results.filter((r) => r.status === 'unreachable').length,
    vendors: results,
  };

  await fs.mkdir(GENERATED_DIR, { recursive: true });
  await fs.mkdir(PUBLIC_DATA_DIR, { recursive: true });
  const payload = JSON.stringify(summary, null, 2) + '\n';
  await Promise.all([
    fs.writeFile(path.join(GENERATED_DIR, 'source-health.json'), payload, 'utf-8'),
    fs.writeFile(path.join(PUBLIC_DATA_DIR, 'source-health.json'), payload, 'utf-8'),
  ]);
  console.log(
    `[check-sources] Done: ${summary.reachable} reachable, ${summary.botProtected} bot-protected, ${summary.unreachable} unreachable.`,
  );
}

main().catch((err) => {
  console.error('[check-sources] Fatal error:', err);
  process.exit(1);
});
