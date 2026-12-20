import type { IForbiddenRuleType } from 'dependency-cruiser' with { 'resolution-mode': 'import' };

/** Distribution's tests, which `no-cross-plugin-internals` leaves to this narrower rule (P4.S4). */
export const DISTRIBUTION_TESTS = '^plugins/distribution/tests/';

/**
 * Distribution's integration kit boots the whole order chain with real members (P4.S4): its tests may import other
 * plugins' entry files and the order-intake, order-ops and team integration kits, nothing else of another plugin.
 */
export const DISTRIBUTION_TEST_KITS_RULE: IForbiddenRuleType = {
  name: 'distribution-tests-only-entries-and-order-kits',
  comment:
    "Distribution's tests boot the order chain (P4.S4): beyond its own code they import only plugin entry files and the order-intake, order-ops and team integration kits.",
  severity: 'error',
  from: { path: DISTRIBUTION_TESTS },
  to: {
    path: '^plugins/(?!distribution/)[^/]+/',
    pathNot: [
      '^plugins/[^/]+/(index|guard|member-access|invitations|provisioning)[.]ts$',
      '^plugins/(order-intake|order-ops|team)/tests/integration/',
    ],
  },
};
