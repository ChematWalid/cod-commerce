import type { ArchitectureViolation } from '../architecture/check';

const BAD = 'plugins/bad';
const TENANCY_ENTRY = 'plugins/tenancy/index.ts';
const RATE_LIMIT_ENTRY = 'plugins/rate-limit/index.ts';
const PROVISIONING_ENTRY = 'plugins/tenancy/provisioning.ts';
const SHELL_API = 'plugins/merchant-shell/dashboard/shell-api.ts';
const PLATFORM_JOBS_ENTRY = 'plugins/platform-jobs/index.ts';
const RBAC_ENTRY = 'plugins/rbac/index.ts';
const RBAC_GUARD_ENTRY = 'plugins/rbac/guard.ts';
const RBAC_MEMBER_ACCESS_ENTRY = 'plugins/rbac/member-access.ts';
const AUTH_INVITATIONS_ENTRY = 'plugins/auth/invitations.ts';
const CATALOG_ENTRY = 'plugins/catalog/index.ts';
const COLLECTIONS_ENTRY = 'plugins/collections-rules/index.ts';
const CATALOG_PACKS_ENTRY = 'plugins/catalog-packs/index.ts';
const CATALOG_IMPORT_ENTRY = 'plugins/catalog-import/index.ts';
const OFFERS_ENTRY = 'plugins/offers/index.ts';
const GEO_ENTRY = 'plugins/geo/index.ts';
const DELIVERY_PRICING_ENTRY = 'plugins/delivery-pricing/index.ts';
const ORDER_INTAKE_ENTRY = 'plugins/order-intake/index.ts';
const SPAM_ENTRY = 'plugins/spam/index.ts';
const ORDER_OPS_ENTRY = 'plugins/order-ops/index.ts';
const TEAM_ENTRY = 'plugins/team/index.ts';
const ADAPTER = `${BAD}/infrastructure/adapter.ts`;
const OWN_ENTRY = `${BAD}/index.ts`;
/** Code parked where the permission and data access gates do not scan: production code must not import it. */
const HIDDEN_IN_TESTS = `${BAD}/tests/unit/hidden.resolver.ts`;
const HIDDEN_IN_DASHBOARD = `${BAD}/dashboard/routes/hidden.resolver.ts`;
/** A framework module that resolves, as in the workspace; `@vendure/core` stays unresolved in the fixtures. */
const TYPEORM = 'node_modules/typeorm/index.js';

const violation = (rule: string, from: string, to: string): ArchitectureViolation => ({
  rule,
  from: `${BAD}/${from}`,
  to,
});

/**
 * Every violation the `bad` fixture plugin must produce, and nothing else. Each relative-path shape has a
 * package-name twin (`*-package.ts`), the import form the real plugins use.
 */
export const BAD_FIXTURE_VIOLATIONS: readonly ArchitectureViolation[] = [
  violation('auth-invitations-entry-infra-only', 'api/uses-auth-invitations-package.ts', AUTH_INVITATIONS_ENTRY),
  violation(
    'auth-invitations-entry-infra-only',
    'application/uses-auth-invitations-package.ts',
    AUTH_INVITATIONS_ENTRY,
  ),
  violation('application-is-pure', 'application/uses-typeorm.ts', TYPEORM),
  violation('catalog-entry-infra-only', 'api/uses-catalog-package.ts', CATALOG_ENTRY),
  violation('catalog-entry-infra-only', 'application/uses-catalog-package.ts', CATALOG_ENTRY),
  violation('collections-entry-infra-only', 'api/uses-collections-package.ts', COLLECTIONS_ENTRY),
  violation('collections-entry-infra-only', 'application/uses-collections-package.ts', COLLECTIONS_ENTRY),
  violation('catalog-packs-entry-infra-only', 'api/uses-catalog-packs-package.ts', CATALOG_PACKS_ENTRY),
  violation('catalog-packs-entry-infra-only', 'application/uses-catalog-packs-package.ts', CATALOG_PACKS_ENTRY),
  violation('catalog-import-entry-infra-only', 'api/uses-catalog-import-package.ts', CATALOG_IMPORT_ENTRY),
  violation('catalog-import-entry-infra-only', 'application/uses-catalog-import-package.ts', CATALOG_IMPORT_ENTRY),
  violation('geo-entry-infra-only', 'api/uses-geo-package.ts', GEO_ENTRY),
  violation('geo-entry-infra-only', 'application/uses-geo-package.ts', GEO_ENTRY),
  violation('delivery-pricing-entry-infra-only', 'api/uses-delivery-pricing-package.ts', DELIVERY_PRICING_ENTRY),
  violation(
    'delivery-pricing-entry-infra-only',
    'application/uses-delivery-pricing-package.ts',
    DELIVERY_PRICING_ENTRY,
  ),
  violation('order-intake-entry-infra-only', 'api/uses-order-intake-package.ts', ORDER_INTAKE_ENTRY),
  violation('order-intake-entry-infra-only', 'application/uses-order-intake-package.ts', ORDER_INTAKE_ENTRY),
  violation('spam-entry-infra-only', 'api/uses-spam-package.ts', SPAM_ENTRY),
  violation('spam-entry-infra-only', 'application/uses-spam-package.ts', SPAM_ENTRY),
  violation('order-ops-entry-infra-only', 'api/uses-order-ops-package.ts', ORDER_OPS_ENTRY),
  violation('order-ops-entry-infra-only', 'application/uses-order-ops-package.ts', ORDER_OPS_ENTRY),
  // Distribution reaches order-ops and team through its own ports, adapters in infrastructure/ only (D4422).
  violation('team-entry-infra-only', 'api/uses-team-package.ts', TEAM_ENTRY),
  violation('team-entry-infra-only', 'application/uses-team-package.ts', TEAM_ENTRY),
  violation(
    'no-intake-test-kits-outside-order-ops-tests',
    'tests/unit/uses-intake-kit.ts',
    'plugins/order-intake/tests/integration/placing-kit.ts',
  ),
  // order-ops reaches the cod_order read model through intake's entry from infrastructure/ only (D4100).
  {
    rule: 'order-intake-entry-infra-only',
    from: 'plugins/order-ops/application/uses-order-intake-package.ts',
    to: ORDER_INTAKE_ENTRY,
  },
  // Catalog never imports offers (D2402); the fixture lives in the catalog plugin, not in `bad`.
  {
    rule: 'catalog-no-offers',
    from: 'plugins/catalog/infrastructure/uses-offers-package.ts',
    to: OFFERS_ENTRY,
  },
  violation('application-is-pure', 'application/uses-vendure-type.ts', '@vendure/core'),
  violation('application-no-concretes', 'application/district-pricing.service.ts', ADAPTER),
  violation('application-no-concretes', 'application/uses-infrastructure.ts', ADAPTER),
  violation('dashboard-no-plugin-core', 'dashboard/uses-domain.ts', `${BAD}/domain/clean.ts`),
  violation('dashboard-no-server-entry', 'dashboard/uses-rate-limit-package.ts', RATE_LIMIT_ENTRY),
  violation('dashboard-no-server-entry', 'dashboard/uses-tenancy-entry.ts', TENANCY_ENTRY),
  violation('dashboard-no-server-entry', 'dashboard/uses-tenancy-package.ts', TENANCY_ENTRY),
  violation('dashboard-shared-is-pure', 'dashboard/constants.ts', '@vendure/core'),
  violation('dashboard-shared-is-pure', 'dashboard/constants.ts', HIDDEN_IN_DASHBOARD),
  violation('domain-is-pure', 'domain/uses-typeorm.ts', TYPEORM),
  violation('domain-is-pure', 'domain/uses-vendure.ts', '@vendure/core'),
  violation('domain-no-outer-layers', 'domain/uses-application.ts', `${BAD}/application/create.service.ts`),
  violation('layers-no-dashboard', 'api/uses-dashboard-constants.ts', `${BAD}/dashboard/constants.ts`),
  violation('layers-no-own-entry', 'application/uses-own-package.ts', OWN_ENTRY),
  violation('layers-no-own-entry', 'domain/uses-own-package.ts', OWN_ENTRY),
  violation('no-cross-plugin-internals', 'api/uses-other-plugin.ts', 'plugins/other/domain/secret.ts'),
  violation(
    'no-cross-plugin-internals',
    'infrastructure/uses-catalog-internals.ts',
    'plugins/catalog/domain/variant-rule.ts',
  ),
  violation(
    'no-cross-plugin-internals',
    'infrastructure/uses-offers-internals.ts',
    'plugins/offers/domain/offer-rule.ts',
  ),
  violation('no-cross-plugin-internals', 'api/uses-rbac-entry-package.ts', RBAC_ENTRY),
  violation('offers-entry-infra-only', 'api/uses-offers-package.ts', OFFERS_ENTRY),
  violation('offers-entry-infra-only', 'application/uses-offers-package.ts', OFFERS_ENTRY),
  violation('no-cross-plugin-internals', 'api/uses-shell-api-package.ts', SHELL_API),
  violation('no-cross-plugin-internals', 'api/uses-shell-api.ts', SHELL_API),
  violation(
    'no-cross-plugin-internals',
    'dashboard/uses-shell-internals.ts',
    'plugins/merchant-shell/dashboard/internal.ts',
  ),
  violation('no-unresolved-workspace-import', 'application/uses-unresolved-package.ts', '@cod/plugin-missing'),
  violation('plugin-core-no-tenancy-entry', 'application/uses-rate-limit-entry.ts', RATE_LIMIT_ENTRY),
  violation('plugin-core-no-tenancy-entry', 'application/uses-tenancy-entry.ts', TENANCY_ENTRY),
  violation('plugin-core-no-tenancy-entry', 'application/uses-platform-package.ts', PLATFORM_JOBS_ENTRY),
  violation('plugin-core-no-tenancy-entry', 'application/uses-tenancy-package.ts', TENANCY_ENTRY),
  violation('plugin-root-no-dashboard', 'dashboard-leak.plugin.ts', HIDDEN_IN_DASHBOARD),
  violation('production-no-tests', 'infrastructure/uses-tests.ts', HIDDEN_IN_TESTS),
  violation('production-no-tests', 'tests-leak.plugin.ts', HIDDEN_IN_TESTS),
  violation('production-no-tests', 'infrastructure/uses-testing-package.ts', 'packages/testing/src/index.ts'),
  violation('rbac-guard-entry-api-only', 'application/uses-rbac-guard-package.ts', RBAC_GUARD_ENTRY),
  violation('rbac-guard-entry-api-only', 'dashboard/uses-rbac-guard-package.ts', RBAC_GUARD_ENTRY),
  violation('rbac-guard-entry-api-only', 'domain/uses-rbac-guard-package.ts', RBAC_GUARD_ENTRY),
  violation('rbac-guard-entry-api-only', 'infrastructure/uses-rbac-guard-package.ts', RBAC_GUARD_ENTRY),
  violation('rbac-member-access-entry-infra-only', 'api/uses-rbac-member-access-package.ts', RBAC_MEMBER_ACCESS_ENTRY),
  violation(
    'rbac-member-access-entry-infra-only',
    'application/uses-rbac-member-access-package.ts',
    RBAC_MEMBER_ACCESS_ENTRY,
  ),
  violation('tenancy-provisioning-entry-restricted', 'infrastructure/uses-provisioning-entry.ts', PROVISIONING_ENTRY),
  violation('tenancy-provisioning-entry-restricted', 'infrastructure/uses-provisioning-package.ts', PROVISIONING_ENTRY),
];

/** `rule | from -> to`, sorted, so a failed comparison names the missing or extra violation. */
export const describeViolations = (violations: readonly ArchitectureViolation[]): string[] =>
  violations.map((entry) => `${entry.rule} | ${entry.from} -> ${entry.to}`).sort();
