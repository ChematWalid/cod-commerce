import type { IForbiddenRuleType } from 'dependency-cruiser' with { 'resolution-mode': 'import' };

/**
 * Narrows `no-cross-plugin-internals`' exception for order intake's integration kits (D4116): they are test code, so
 * only order intake itself and order-ops' tests import them.
 */
export const INTAKE_TEST_KITS_RULE: IForbiddenRuleType = {
  name: 'no-intake-test-kits-outside-order-ops-tests',
  comment: "Order intake's integration kits are test code: only order intake and order-ops' tests import them (D4116).",
  severity: 'error',
  from: { path: '^plugins/', pathNot: '^plugins/(order-intake|order-ops/tests)/' },
  to: { path: '^plugins/order-intake/tests/integration/' },
};
