import { existsSync, globSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkArchitecture } from '../architecture/check';
import { BAD_FIXTURE_VIOLATIONS, describeViolations } from './arch-fixture-violations';

const repoRoot = resolve(__dirname, '../../..');
const fixturesArch = join(__dirname, 'fixtures/arch');
const FRAMEWORK_IN_NODE_MODULES = /node_modules\/@vendure\/core\//;
const existsInRepo = (dir: string): boolean => existsSync(join(repoRoot, dir));

describe('architecture rules', () => {
  it('reports every forbidden dependency in the bad fixtures, type-only imports included', async () => {
    const bad = await checkArchitecture({ baseDir: fixturesArch, roots: ['plugins'] });

    expect(describeViolations(bad.violations)).toEqual(describeViolations(BAD_FIXTURE_VIOLATIONS));
    expect(bad.violations.map((violation) => violation.from)).not.toContain(
      'plugins/rbac/infrastructure/uses-provisioning-entry.ts',
    );
    expect(
      bad.violations.map((violation) => violation.from).filter((from) => from.startsWith('plugins/good/')),
    ).toEqual([]);
  });

  it('cruises a file whose name merely contains an excluded folder name', async () => {
    const bad = await checkArchitecture({ baseDir: fixturesArch, roots: ['plugins/bad'] });

    expect(bad.cruisedModules).toContain('plugins/bad/application/district-pricing.service.ts');
    expect(bad.violations).toContainEqual({
      rule: 'application-no-concretes',
      from: 'plugins/bad/application/district-pricing.service.ts',
      to: 'plugins/bad/infrastructure/adapter.ts',
    });
  });

  it('reports an app that imports a plugin layer directly', async () => {
    const bad = await checkArchitecture({ baseDir: fixturesArch, roots: ['apps/bad'] });

    expect(bad.violations).toContainEqual({
      rule: 'apps-no-plugin-internals',
      from: 'apps/bad/uses-plugin-internals.ts',
      to: 'plugins/good/infrastructure/repo.ts',
    });
    expect(bad.violations).toContainEqual({
      rule: 'production-no-tests',
      from: 'apps/bad/uses-plugin-tests.ts',
      to: 'plugins/good/tests/unit/helper.ts',
    });
  });

  it('reports a workspace import that resolves to nothing, in a package too', async () => {
    const bad = await checkArchitecture({ baseDir: fixturesArch, roots: ['packages/bad'] });

    expect(bad.violations).toEqual([
      {
        rule: 'no-unresolved-workspace-import',
        from: 'packages/bad/uses-missing-package.ts',
        to: '@cod/plugin-missing',
      },
    ]);
  });

  it('lets the server app import the catalog entry', async () => {
    // Arrange: the server app registers the plugin and calls its exported services (D2104, D2129)
    const roots = ['apps/server'];

    // Act
    const good = await checkArchitecture({ baseDir: fixturesArch, roots });

    // Assert
    expect(good.cruisedModules).toEqual(
      expect.arrayContaining(['apps/server/uses-catalog-package.ts', 'plugins/catalog/index.ts']),
    );
    expect(good.violations).toEqual([]);
  });

  it('refuses the catalog entry in a frontend app', async () => {
    // Arrange: frontends are API clients and never bundle server services (ADR 0017)
    const roots = ['apps/storefront'];

    // Act
    const bad = await checkArchitecture({ baseDir: fixturesArch, roots });

    // Assert
    const from = 'apps/storefront/uses-catalog-package.ts';
    expect(bad.violations.filter((violation) => violation.from === from)).toEqual([
      { rule: 'catalog-entry-infra-only', from, to: 'plugins/catalog/index.ts' },
    ]);
  });

  it('accepts a plugin that follows the dependency direction', async () => {
    const good = await checkArchitecture({ baseDir: fixturesArch, roots: ['plugins/good'] });

    expect(good.violations).toEqual([]);
    expect(good.cruisedModules).toContain('plugins/good/dashboard/uses-shell-api.ts');
    // An entry point may re-export its dashboard's constants, and tests may import the entry point.
    expect(good.cruisedModules).toEqual(
      expect.arrayContaining([
        'plugins/good/index.ts',
        'plugins/good/dashboard/constants.ts',
        'plugins/good/tests/unit/helper.ts',
      ]),
    );
  });

  it('resolves package-name imports to the sources they name', async () => {
    const good = await checkArchitecture({ baseDir: fixturesArch, roots: ['plugins/good'] });

    expect(good.cruisedModules).toEqual(
      expect.arrayContaining([
        'plugins/auth/invitations.ts',
        'plugins/good/api/uses-rbac-guard-package.ts',
        'plugins/good/dashboard/uses-shell-api-package.ts',
        'plugins/catalog/index.ts',
        'plugins/good/catalog-wiring.plugin.ts',
        'plugins/good/infrastructure/uses-auth-invitations-package.ts',
        'plugins/good/infrastructure/uses-catalog-package.ts',
        'plugins/good/infrastructure/uses-collections-package.ts',
        'plugins/collections-rules/index.ts',
        'plugins/good/infrastructure/uses-platform-package.ts',
        'plugins/good/infrastructure/uses-rbac-member-access-package.ts',
        'plugins/good/infrastructure/uses-tenancy-package.ts',
        'plugins/good/invitations-wiring.plugin.ts',
        'plugins/good/member-access-wiring.plugin.ts',
        'plugins/good/tests/unit/uses-catalog-package.ts',
        'plugins/platform-jobs/index.ts',
        'plugins/merchant-shell/dashboard/shell-api.ts',
        'plugins/rbac/guard.ts',
        'plugins/rbac/member-access.ts',
        'plugins/tenancy/index.ts',
      ]),
    );
    expect(good.cruisedModules.filter((module) => module.startsWith('@cod/'))).toEqual([]);
  });

  it('finds no violation in the workspace', async () => {
    const real = await checkArchitecture({
      baseDir: repoRoot,
      roots: ['apps', 'packages', 'plugins'].filter(existsInRepo),
    });

    expect(describeViolations(real.violations)).toEqual([]);
    // The one unresolved workspace import is the fixture that is unresolvable on purpose.
    expect(real.cruisedModules.filter((module) => module.startsWith('@cod/'))).toEqual(['@cod/plugin-missing']);
    expect(real.cruisedModules).toContain('plugins/merchant-shell/dashboard/shell-api.ts');
    // Positive control: the purity rules can only match a framework module the cruise keeps in the graph.
    expect(real.cruisedModules.some((module) => FRAMEWORK_IN_NODE_MODULES.test(module))).toBe(true);
    expect(real.cruisedModules.some((module) => module.startsWith('packages/shared/src/'))).toBe(true);
    expect(real.cruisedModules.some((module) => module.startsWith('apps/server/src/'))).toBe(true);
    expect(real.cruisedModules).toEqual(
      expect.arrayContaining([
        'plugins/_template/domain/note.ts',
        'plugins/_template/infrastructure/typeorm-note.repository.ts',
      ]),
    );
  });

  it('fails loudly when a root does not exist', async () => {
    await expect(checkArchitecture({ baseDir: fixturesArch, roots: ['missing'] })).rejects.toThrow();
  });
});

// `CarrierAccounts` is exported for its lookups; dependency rules see modules, not members, so this reads the sources.
describe('carrier credentials (D5214)', () => {
  it('are never revealed by tracking: the worker in carriers makes every call', () => {
    // Act
    const files = globSync('plugins/tracking/{api,application,domain,infrastructure}/**/*.ts', { cwd: repoRoot });
    const revealing = files.filter((file) => /\bforCall\b/.test(readFileSync(join(repoRoot, file), 'utf8')));

    // Assert
    expect(files.length).toBeGreaterThan(0);
    expect(revealing).toEqual([]);
  });
});

describe('offers entry (D2402)', () => {
  const cruise = (root: string) => checkArchitecture({ baseDir: fixturesArch, roots: [root] });
  const violationsFrom = async (root: string, from: string) =>
    (await cruise(root)).violations.filter((violation) => violation.from === from);

  it('offers-entry-from-infrastructure: lets an adapter import the offers entry', async () => {
    // Arrange
    const from = 'plugins/good/infrastructure/uses-offers-package.ts';

    // Act
    const report = await cruise('plugins/good');

    // Assert
    expect(report.cruisedModules).toEqual(expect.arrayContaining([from, 'plugins/offers/index.ts']));
    expect(report.violations.filter((violation) => violation.from === from)).toEqual([]);
  });

  it('offers-entry-from-plugin-file: lets a root *.plugin.ts file import the offers entry', async () => {
    // Arrange
    const from = 'plugins/good/offers-wiring.plugin.ts';

    // Act
    const report = await cruise('plugins/good');

    // Assert
    expect(report.cruisedModules).toContain(from);
    expect(report.violations.filter((violation) => violation.from === from)).toEqual([]);
  });

  it.each(['api', 'application'])('offers-entry-from-%s: refuses the offers entry in that layer', async (layer) => {
    // Arrange
    const from = `plugins/bad/${layer}/uses-offers-package.ts`;

    // Act
    const violations = await violationsFrom('plugins/bad', from);

    // Assert
    expect(violations).toEqual([{ rule: 'offers-entry-infra-only', from, to: 'plugins/offers/index.ts' }]);
  });

  it('offers-internals-from-other-plugin: refuses an offers internal outside the offers plugin', async () => {
    // Arrange
    const from = 'plugins/bad/infrastructure/uses-offers-internals.ts';

    // Act
    const violations = await violationsFrom('plugins/bad', from);

    // Assert
    expect(violations).toEqual([
      { rule: 'no-cross-plugin-internals', from, to: 'plugins/offers/domain/offer-rule.ts' },
    ]);
  });

  it('offers-entry-from-server-app: lets the server app import the offers entry', async () => {
    // Arrange: the server app registers OffersPlugin (D2402)
    const from = 'apps/server/uses-offers-package.ts';

    // Act
    const report = await cruise('apps/server');

    // Assert
    expect(report.cruisedModules).toEqual(expect.arrayContaining([from, 'plugins/offers/index.ts']));
    expect(report.violations.filter((violation) => violation.from === from)).toEqual([]);
  });

  it('offers-entry-from-frontend-app: refuses the offers entry in a frontend app', async () => {
    // Arrange: frontends are API clients and never bundle server services (ADR 0017)
    const from = 'apps/storefront/uses-offers-package.ts';

    // Act
    const violations = await violationsFrom('apps/storefront', from);

    // Assert
    expect(violations).toEqual([{ rule: 'offers-entry-infra-only', from, to: 'plugins/offers/index.ts' }]);
  });

  it("offers-entry-from-test-kit: lets another plugin's tests import the offers entry", async () => {
    // Arrange
    const from = 'plugins/good/tests/unit/uses-offers-package.ts';

    // Act
    const report = await cruise('plugins/good');

    // Assert
    expect(report.cruisedModules).toContain(from);
    expect(report.violations.filter((violation) => violation.from === from)).toEqual([]);
  });

  it('catalog-imports-offers: refuses the offers entry anywhere in the catalog, adapters included', async () => {
    // Arrange: the offers fixture imports nothing from the catalog, so no-circular cannot be what fires
    const from = 'plugins/catalog/infrastructure/uses-offers-package.ts';

    // Act
    const violations = await violationsFrom('plugins/catalog', from);

    // Assert
    expect(violations).toEqual([{ rule: 'catalog-no-offers', from, to: 'plugins/offers/index.ts' }]);
  });
});
