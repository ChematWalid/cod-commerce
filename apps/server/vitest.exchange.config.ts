import { defineConfig } from 'vitest/config';
import browser from './vitest.browser.config';

/**
 * The exchange walk (`pnpm test:exchange`): the browser suite's settings, its own files. It needs an api and a worker
 * started with `tests/browser/exchange-carrier.cjs`, so the other browser parts must never pick it up.
 */
export default defineConfig({
  ...browser,
  test: { ...browser.test, include: ['tests/browser/exchange/**/*.exchange.test.ts'] },
});
