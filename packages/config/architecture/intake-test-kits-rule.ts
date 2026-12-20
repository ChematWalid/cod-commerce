import type { IForbiddenRuleType } from 'dependency-cruiser' with { 'resolution-mode': 'import' };

/**
 * Narrows `no-cross-plugin-internals`' exception for order intake's integration kits (D4116): they are test code, so
 * only order intake itself and order-ops' and distribution's (P4.S4) tests import them.
 */
export const INTAKE_TEST_KITS_RULE: IForbiddenRuleType = {
  name: 'no-intake-test-kits-outside-order-ops-tests',
  comment:
    "Order intake's integration kits are test code: only order intake and order-ops' and distribution's tests import them (D4116, P4.S4).",
  severity: 'error',
  from: { path: '^plugins/', pathNot: '^plugins/(order-intake|order-ops/tests|distribution/tests)/' },
  to: { path: '^plugins/order-intake/tests/integration/' },
};
