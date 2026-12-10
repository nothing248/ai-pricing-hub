/// <reference types="vite/client" />

declare global {
  const __GA_MEASUREMENT_ID__: string;

  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export {};
