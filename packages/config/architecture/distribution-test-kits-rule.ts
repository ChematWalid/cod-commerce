import type { IForbiddenRuleType } from 'dependency-cruiser' with { 'resolution-mode': 'import' };

/** Distribution's and every carrier plugin's tests, which `no-cross-plugin-internals` leaves to this narrower rule (P4.S4, P5.S1). */
export const DISTRIBUTION_TESTS =
  '^plugins/(distribution|carriers|tracking|returns|inventory|finance|simulator|carrier-[^/]+)/tests/';

/**
 * Their integration kits boot the order chain with real members (P4.S4, P5.S1): these tests may import other
 * plugins' `index` entries and the order-intake, order-ops and team integration kits, nothing else of another plugin.
 */
export const DISTRIBUTION_TEST_KITS_RULE: IForbiddenRuleType = {
  name: 'distribution-tests-only-entries-and-order-kits',
  comment:
    "Distribution's and carriers' tests boot the order chain (P4.S4, P5.S1): beyond their own code they import only plugin index entries and the order-intake, order-ops and team integration kits.",
  severity: 'error',
  from: { path: DISTRIBUTION_TESTS },
  to: {
    path: '^plugins/(?!$1/)[^/]+/',
    pathNot: [
      '^plugins/[^/]+/index[.]ts$',
      '^plugins/(order-intake|order-ops|team)/tests/integration/',
      // Tracking's and returns' tests need a dispatched parcel (P5.S2, P5.S3), an adapter's the kit's fakes (P5.S6); a
      // plugin's own files match `$1`.
      '^plugins/(carriers|tracking|returns|finance)/tests/(integration|fixtures|fakes)/',
    ],
  },
};
