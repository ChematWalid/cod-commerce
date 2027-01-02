import type { IForbiddenRuleType } from 'dependency-cruiser' with { 'resolution-mode': 'import' };

/** Distribution's and every carrier plugin's tests, which `no-cross-plugin-internals` leaves to this narrower rule (P4.S4, P5.S1). */
export const DISTRIBUTION_TESTS =
  '^plugins/(distribution|carriers|tracking|returns|inventory|finance|profit|simulator|carrier-[^/]+)/tests/';

/**
 * Their integration kits boot the order chain with real members (P4.S4, P5.S1): these tests may import other
 * plugins' `index` entries and the test kits of the plugins their order chain runs through, nothing else of another plugin.
 */
export const DISTRIBUTION_TEST_KITS_RULE: IForbiddenRuleType = {
  name: 'distribution-tests-only-entries-and-order-kits',
  comment:
    "Distribution's and carriers' tests boot the order chain (P4.S4, P5.S1): beyond their own code they import only plugin index entries and the test kits of the plugins their order chain runs through.",
  severity: 'error',
  from: { path: DISTRIBUTION_TESTS },
  to: {
    path: '^plugins/(?!$1/)[^/]+/',
    pathNot: [
      '^plugins/[^/]+/index[.]ts$',
      '^plugins/(order-intake|order-ops|team)/tests/integration/',
      '^plugins/(carriers|tracking|returns|inventory|finance)/tests/(integration|fixtures|fakes)/',
    ],
  },
};
