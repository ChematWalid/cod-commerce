import { vendurePreset } from '@cod/config/vitest/vendure';
import { defineConfig } from 'vitest/config';
import { TimeShardSequencer } from './tests/browser/time-sharding';

/** A page load, a sign-in and a language switch in a real Chromium take seconds, not milliseconds. */
const BROWSER_TEST_TIMEOUT_MS = 60_000;

/**
 * How long `expect.poll` waits for the page to settle. Vitest's default of one second is shorter than a store
 * switch after a deep link on a slow CI runner, which failed `store-switcher` on main four runs in a row.
 */
const BROWSER_POLL_TIMEOUT_MS = 10_000;

/**
 * Browser tests against a running api (`pnpm test:browser`). They take the Vendure preset's resolution,
 * because they import `@cod/plugin-merchant-shell`, whose entry loads `@vendure/core`, but not its SWC
 * transform: SWC targets ES5 there, and a function handed to `page.evaluate` runs in the browser without the
 * helpers (`_async_to_generator`) it would be rewritten to need. Nothing here runs under Nest injection.
 * One file at a time: they share the superadmin's server-stored display language.
 */
export default defineConfig({
  ...vendurePreset,
  plugins: [],
  test: {
    ...vendurePreset.test,
    include: ['tests/browser/**/*.browser.test.ts'],
    exclude: ['**/node_modules/**'],
    setupFiles: ['tests/setup-env.ts'],
    testTimeout: BROWSER_TEST_TIMEOUT_MS,
    hookTimeout: BROWSER_TEST_TIMEOUT_MS,
    // Off until this suite is checked in CI (D2118): it cannot run locally (D218); unit suites keep the preset's guard.
    expect: { ...vendurePreset.test?.expect, requireAssertions: false, poll: { timeout: BROWSER_POLL_TIMEOUT_MS } },
    fileParallelism: false,
    sequence: { sequencer: TimeShardSequencer },
  },
});
