import type { IForbiddenRuleType } from 'dependency-cruiser' with { 'resolution-mode': 'import' };
import { DISTRIBUTION_TEST_KITS_RULE, DISTRIBUTION_TESTS } from './distribution-test-kits-rule';
import { featureEntryInfraOnly } from './feature-entry-rule';
import { INTAKE_TEST_KITS_RULE } from './intake-test-kits-rule';
import { ORDER_INTAKE_ENTRY, ORDER_LANE_ENTRY_ALLOW, ORDER_LANE_ENTRY_RULES } from './order-lane-entries';

/** Framework modules that domain code and `@cod/shared` never depend on, resolved or not (CLAUDE.md §3a.1). */
const FRAMEWORK_MODULES = '^(@nestjs|@vendure)/|^typeorm(/|$)|node_modules/(@nestjs|@vendure|typeorm)/';

/** The tenancy entry point that exposes the superadmin context and the unscoped business directory. */
const TENANCY_PROVISIONING_ENTRY = '^plugins/tenancy/provisioning[.]ts$';

/** Platform plugins whose entry points infrastructure/ and api/ may import (D121; platform-health: D3488; platform-webhooks: P5.S4). */
const PLATFORM_ENTRY =
  '^plugins/(platform-jobs|platform-outbox|platform-partitions|platform-secrets|platform-flags|platform-health|platform-webhooks)/index[.]ts$';

/** The rbac entry point that exposes `requirePermission` and nothing else (D58). */
const RBAC_GUARD_ENTRY = '^plugins/rbac/guard[.]ts$';

/** The rbac entry point that exposes member access, grant preview and the suspension check to Team (D206). */
const RBAC_MEMBER_ACCESS_ENTRY = '^plugins/rbac/member-access[.]ts$';

/** The auth entry point that exposes the invited-account service and the email queue to Team (D203, D206). */
const AUTH_INVITATIONS_ENTRY = '^plugins/auth/invitations[.]ts$';

/** The catalog entry point that exposes the catalog module and its services to other plugins and apps (D2104). */
const CATALOG_ENTRY = '^plugins/catalog/index[.]ts$';

/** The collections entry point that exposes the collections module, read service and membership queries (D2317). */
const COLLECTIONS_ENTRY = '^plugins/collections-rules/index[.]ts$';
/** The offers entry point that exposes the pricing module and its services to other plugins and apps (D2402). */
const OFFERS_ENTRY = '^plugins/offers/index[.]ts$';

/** The catalog-packs entry point that exposes its module and the pack price resolver (D2200, D2204). */
const CATALOG_PACKS_ENTRY = '^plugins/catalog-packs/index[.]ts$';

/** The geo entry point that exposes its module, the town availability registrar and the town directory (D3118). */
const GEO_ENTRY = '^plugins/geo/index[.]ts$';
/** The delivery-pricing entry point that exposes its module and, later, the shipping quote service (D3118). */
const DELIVERY_PRICING_ENTRY = '^plugins/delivery-pricing/index[.]ts$';

/** The catalog-import entry point that exposes its module and the imports-exports job registrar (D2200, D2212). */
const CATALOG_IMPORT_ENTRY = '^plugins/catalog-import/index[.]ts$';

/** The one module of another plugin that a dashboard may import: the merchant shell's page registry (D83). */
const SHELL_API_FILE = 'merchant-shell/$2/shell-api[.]ts';

/** The dashboard files a plugin's entry point may re-export: route paths, test ids and language lists. */
const SERVER_SHARED_DASHBOARD_FILES = 'dashboard/(constants|document-lang)[.]ts$';

/**
 * The dependency rules of CLAUDE.md §3a.1–2, checked by dependency-cruiser.
 * Paths are relative to the cruise `baseDir`; `$1` refers back to the plugin captured in `from`.
 */
export const ARCHITECTURE_RULES: IForbiddenRuleType[] = [
  {
    name: 'domain-is-pure',
    comment: 'domain/ has no Nest, Vendure or TypeORM dependency, type-only imports included.',
    severity: 'error',
    from: { path: '^plugins/[^/]+/domain/' },
    to: { path: FRAMEWORK_MODULES },
  },
  {
    name: 'application-is-pure',
    comment: 'application/ holds plain classes behind ports: no Nest, Vendure or TypeORM, type-only imports included.',
    severity: 'error',
    from: { path: '^plugins/[^/]+/application/' },
    to: { path: FRAMEWORK_MODULES },
  },
  {
    name: 'domain-no-outer-layers',
    comment: 'domain/ depends on nothing but itself.',
    severity: 'error',
    from: { path: '^plugins/([^/]+)/domain/' },
    to: { path: '^plugins/$1/(application|infrastructure|api|dashboard)/' },
  },
  {
    name: 'application-no-concretes',
    comment: 'application/ declares ports; it never reaches the adapters or the API layer.',
    severity: 'error',
    from: { path: '^plugins/([^/]+)/application/' },
    to: { path: '^plugins/$1/(infrastructure|api)/' },
  },
  {
    name: 'api-no-infrastructure',
    comment: 'api/ goes through application/, never straight to the adapters.',
    severity: 'error',
    from: { path: '^plugins/([^/]+)/api/' },
    to: { path: '^plugins/$1/infrastructure/' },
  },
  {
    name: 'plugin-core-no-tenancy-entry',
    comment:
      'domain/ and application/ stay framework-free: the tenancy, rate-limit and platform entry points export TypeORM and Vendure classes (D121).',
    severity: 'error',
    from: { path: '^plugins/[^/]+/(domain|application)/' },
    to: { path: `^plugins/(tenancy|rate-limit)/index[.]ts$|${PLATFORM_ENTRY}` },
  },
  {
    name: 'no-cross-plugin-internals',
    comment:
      'A plugin never imports another plugin, except the tenancy (D10) and rate-limit (D28) entry points, the platform entry points (D121), the rbac guard entry (D58), the rbac member-access and auth invitations entries (D206), the catalog entry (D2104), the collections entry (D2317), the offers entry (D2402), the catalog-packs and catalog-import entries (D2200), the geo and delivery-pricing entries (D3118), the order-intake entry (P3.S4), the spam entry (D4704), the order-ops entry (D4705), the team entry (P4.S4, D4422), and a dashboard may import the merchant shell\'s shell-api (D83); it uses @cod/shared contracts or domain events. The tests of distribution and carriers are left to distribution-tests-only-entries-and-order-kits (P4.S4). Order-ops tests may also use the order-intake integration kits, the only way to a real placed order (D4116; no-intake-test-kits-outside-order-ops-tests narrows the exception). $2 is "dashboard" for a dashboard file and empty otherwise, so only a dashboard matches the shell-api exception.',
    severity: 'error',
    from: { path: '^plugins/([^/]+)/(?:(dashboard)/)?', pathNot: DISTRIBUTION_TESTS },
    to: {
      path: '^plugins/[^/]+/',
      pathNot: [
        '^plugins/$1/',
        '^plugins/(tenancy|rate-limit)/index[.]ts$',
        PLATFORM_ENTRY,
        TENANCY_PROVISIONING_ENTRY,
        RBAC_GUARD_ENTRY,
        RBAC_MEMBER_ACCESS_ENTRY,
        AUTH_INVITATIONS_ENTRY,
        CATALOG_ENTRY,
        COLLECTIONS_ENTRY,
        OFFERS_ENTRY,
        CATALOG_PACKS_ENTRY,
        CATALOG_IMPORT_ENTRY,
        GEO_ENTRY,
        DELIVERY_PRICING_ENTRY,
        `${ORDER_INTAKE_ENTRY}|^plugins/order-intake/tests/integration/`,
        ...ORDER_LANE_ENTRY_ALLOW,
        `^plugins/${SHELL_API_FILE}$`,
      ],
    },
  },
  INTAKE_TEST_KITS_RULE,
  DISTRIBUTION_TEST_KITS_RULE,
  {
    name: 'dashboard-no-plugin-core',
    comment:
      "dashboard/ holds presentation only (ADR 0017, D92): it never imports its plugin's domain, application, infrastructure or api.",
    severity: 'error',
    from: { path: '^plugins/([^/]+)/dashboard/' },
    to: { path: '^plugins/$1/(domain|application|infrastructure|api)/' },
  },
  {
    name: 'dashboard-no-server-entry',
    comment:
      "dashboard/ imports no server layer (ADR 0017, D92): never a plugin's entry point or provisioning entry, its own included. The merchant shell's shell-api stays the one cross-plugin import (D83).",
    severity: 'error',
    from: { path: '^plugins/[^/]+/dashboard/' },
    to: { path: '^plugins/[^/]+/(index|provisioning)[.]ts$' },
  },
  {
    name: 'layers-no-own-entry',
    comment:
      "A layer never imports its own plugin's root files (entry point, Nest module), by path or through the package name: they import every layer.",
    severity: 'error',
    from: { path: '^plugins/([^/]+)/(domain|application|infrastructure|api|dashboard)/' },
    to: { path: '^plugins/$1/[^/]+[.]ts$' },
  },
  {
    name: 'no-unresolved-workspace-import',
    comment:
      'Every rule here matches resolved paths, so a @cod/* import that the cruise cannot resolve would be checked by none of them.',
    severity: 'error',
    from: { path: '^(apps|plugins|packages)/', pathNot: '/tests/fixtures/' },
    to: { path: '^@cod/', couldNotResolve: true },
  },
  {
    name: 'production-no-tests',
    comment:
      "Nothing outside a tests/ folder imports a plugin's tests/, which the permission and data access gates do not scan, nor @cod/testing, which holds a carrier client without the address guard (D5122).",
    severity: 'error',
    from: { pathNot: '(^|/)tests/|^packages/testing/' },
    to: { path: '^plugins/[^/]+/tests/|^packages/testing/' },
  },
  {
    name: 'layers-no-dashboard',
    comment: 'A server layer never imports dashboard/ (ADR 0017): the permission and data access gates do not scan it.',
    severity: 'error',
    from: { path: '^plugins/([^/]+)/(domain|application|infrastructure|api)/' },
    to: { path: '^plugins/$1/dashboard/' },
  },
  {
    name: 'plugin-root-no-dashboard',
    comment:
      "A plugin's root file reaches its dashboard through the path string Vendure compiles, never an import; the one exception is re-exporting the framework-free constants files.",
    severity: 'error',
    from: { path: '^plugins/([^/]+)/[^/]+$' },
    to: { path: '^plugins/$1/dashboard/', pathNot: `^plugins/$1/${SERVER_SHARED_DASHBOARD_FILES}` },
  },
  {
    name: 'dashboard-shared-is-pure',
    comment:
      'The dashboard files an entry point may re-export import no framework and no other plugin file, so nothing else in dashboard/ becomes reachable from server code through them.',
    severity: 'error',
    from: { path: `^plugins/([^/]+)/${SERVER_SHARED_DASHBOARD_FILES}` },
    to: { path: [FRAMEWORK_MODULES, '^plugins/'], pathNot: `^plugins/$1/${SERVER_SHARED_DASHBOARD_FILES}` },
  },
  {
    name: 'tenancy-provisioning-entry-restricted',
    comment:
      'The tenancy provisioning entry exports the superadmin context factory and the cross-business directory: only rbac/infrastructure (D56, D57) may import it.',
    severity: 'error',
    from: { pathNot: ['^plugins/rbac/infrastructure/', '^plugins/tenancy/'] },
    to: { path: TENANCY_PROVISIONING_ENTRY },
  },
  {
    name: 'rbac-guard-entry-api-only',
    comment:
      'The rbac guard entry exports requirePermission, which decorates handlers: outside rbac only an api/ layer may import it (D58).',
    severity: 'error',
    from: { pathNot: ['^plugins/[^/]+/api/', '^plugins/rbac/'] },
    to: { path: RBAC_GUARD_ENTRY },
  },
  {
    name: 'rbac-member-access-entry-infra-only',
    comment:
      "The rbac member-access entry exports Nest services and rbac's module: outside rbac only an adapter (infrastructure/) or a plugin's root *.plugin.ts module file may import it; application/, domain/ and api/ reach it through their own ports (D206).",
    severity: 'error',
    from: { pathNot: ['^plugins/[^/]+/infrastructure/', '^plugins/[^/]+/[^/]+[.]plugin[.]ts$', '^plugins/rbac/'] },
    to: { path: RBAC_MEMBER_ACCESS_ENTRY },
  },
  {
    name: 'auth-invitations-entry-infra-only',
    comment:
      "The auth invitations entry exports Nest services and auth's module: outside auth only an adapter (infrastructure/) or a plugin's root *.plugin.ts module file may import it; application/, domain/ and api/ reach it through their own ports (D206).",
    severity: 'error',
    from: { pathNot: ['^plugins/[^/]+/infrastructure/', '^plugins/[^/]+/[^/]+[.]plugin[.]ts$', '^plugins/auth/'] },
    to: { path: AUTH_INVITATIONS_ENTRY },
  },
  featureEntryInfraOnly(
    'catalog-entry-infra-only',
    'catalog',
    CATALOG_ENTRY,
    "The catalog entry exports Nest services and catalog's module: outside catalog only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (D2104, D2137). Frontend apps never import it: they are API clients and must not bundle server services (ADR 0017). dashboard/ is refused by dashboard-no-server-entry too.",
  ),
  featureEntryInfraOnly(
    'collections-entry-infra-only',
    'collections-rules',
    COLLECTIONS_ENTRY,
    "The collections entry exports Nest services and the collections module: outside collections-rules only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (D2317). Frontend apps never import it (ADR 0017); dashboard/ is refused by dashboard-no-server-entry too.",
  ),
  featureEntryInfraOnly(
    'offers-entry-infra-only',
    'offers',
    OFFERS_ENTRY,
    "The offers entry exports Nest services and the offers module: outside offers only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (D2402). Frontend apps never import it: they are API clients and must not bundle server services (ADR 0017).",
  ),
  {
    name: 'catalog-no-offers',
    comment:
      'The offers depend on the catalog, never the other way round: no catalog file, adapters and tests included, imports the offers (D2402). offers-entry-infra-only alone would allow catalog/infrastructure/, and no-circular fires only on a real cycle.',
    severity: 'error',
    from: { path: '^plugins/catalog/' },
    to: { path: ['^plugins/offers/', '^@cod/plugin-offers(/|$)'] },
  },
  featureEntryInfraOnly(
    'catalog-packs-entry-infra-only',
    'catalog-packs',
    CATALOG_PACKS_ENTRY,
    "The catalog-packs entry exports Nest services and its module: outside catalog-packs only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (D2200, D2104 pattern). Frontend apps never import it (ADR 0017).",
  ),
  featureEntryInfraOnly(
    'catalog-import-entry-infra-only',
    'catalog-import',
    CATALOG_IMPORT_ENTRY,
    "The catalog-import entry exports Nest services, its module and the imports-exports job registrar: outside catalog-import only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (D2200, D2212, D2104 pattern). Frontend apps never import it (ADR 0017).",
  ),
  featureEntryInfraOnly(
    'geo-entry-infra-only',
    'geo',
    GEO_ENTRY,
    "The geo entry exports Nest services, its module, the town availability registrar and the town directory token: outside geo only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (D3118, D2104 pattern). Frontend apps never import it (ADR 0017).",
  ),
  featureEntryInfraOnly(
    'delivery-pricing-entry-infra-only',
    'delivery-pricing',
    DELIVERY_PRICING_ENTRY,
    "The delivery-pricing entry exports Nest services and its module: outside delivery-pricing only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (D3118, D2104 pattern). Frontend apps never import it (ADR 0017).",
  ),
  ...ORDER_LANE_ENTRY_RULES,
  {
    name: 'apps-no-plugin-internals',
    comment: 'An app imports a plugin through its entry point, never from its layers.',
    severity: 'error',
    from: { path: '^apps/' },
    to: { path: '^plugins/[^/]+/(domain|application|infrastructure|api|dashboard)/' },
  },
  {
    name: 'shared-is-pure',
    comment: '@cod/shared holds framework-free contracts.',
    severity: 'error',
    from: { path: '^packages/shared/src/' },
    to: { path: FRAMEWORK_MODULES },
  },
  {
    name: 'no-circular',
    comment: 'Circular dependencies hide the dependency direction.',
    severity: 'error',
    from: {},
    to: { circular: true },
  },
];
