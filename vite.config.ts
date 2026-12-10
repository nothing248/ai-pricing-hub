import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type HtmlTagDescriptor, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const DEFAULT_GA_MEASUREMENT_ID = 'G-CMLYFPT35J';
const GA_MEASUREMENT_ID_RE = /^G-[A-Z0-9]+$/i;
const DISABLED_VALUES = new Set(['off', 'false', 'none', '0']);

const isSingleFile = process.env.VITE_SINGLEFILE === '1';

function resolveGaMeasurementId(
  command: 'build' | 'serve',
  env: Record<string, string>,
): string {
  if (isSingleFile) {
    return '';
  }

  const raw = process.env.VITE_GA_MEASUREMENT_ID ?? env.VITE_GA_MEASUREMENT_ID;
  if (raw !== undefined) {
    const trimmed = raw.trim();
    if (DISABLED_VALUES.has(trimmed.toLowerCase())) {
      return '';
    }
    if (trimmed.length > 0) {
      if (!GA_MEASUREMENT_ID_RE.test(trimmed)) {
        console.warn(
          `[ga4] Ignoring invalid VITE_GA_MEASUREMENT_ID "${trimmed}" (expected G-XXXXXXXXXX)`,
        );
        return '';
      }
      return trimmed.toUpperCase();
    }
  }

  return command === 'build' ? DEFAULT_GA_MEASUREMENT_ID : '';
}

function createGa4HtmlPlugin(measurementId: string): Plugin {
  const safeIdLiteral = JSON.stringify(measurementId);
  const gtagSrc = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  const inlineScript = [
    'window.dataLayer = window.dataLayer || [];',
    'function gtag(){window.dataLayer.push(arguments);}',
    'window.gtag = gtag;',
    "gtag('js', new Date());",
    "if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {",
    "  const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';",
    `  gtag('config', ${safeIdLiteral}, isLocal ? { send_page_view: false, debug_mode: true } : { send_page_view: false });`,
    '}',
  ].join('\n');

  return {
    name: 'ai-pricing-hub-ga4',
    transformIndexHtml(): HtmlTagDescriptor[] {
      return [
        {
          tag: 'script',
          attrs: {
            async: true,
            src: gtagSrc,
          },
          injectTo: 'head',
        },
        {
          tag: 'script',
          children: inlineScript,
          injectTo: 'head',
        },
      ];
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const gaMeasurementId = resolveGaMeasurementId(command, env);

  const plugins = isSingleFile
    ? [react(), viteSingleFile()]
    : gaMeasurementId
      ? [react(), createGa4HtmlPlugin(gaMeasurementId)]
      : [react()];

  return {
    base: isSingleFile ? './' : (process.env.VITE_BASE || './'),
    plugins,
    define: {
      __GA_MEASUREMENT_ID__: JSON.stringify(gaMeasurementId),
    },
    build: {
      outDir: isSingleFile ? 'dist-standalone' : 'dist',
      emptyOutDir: true,
    },
  };
});
