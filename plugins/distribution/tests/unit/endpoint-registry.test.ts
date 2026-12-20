import { DISTRIBUTION_ROUTES, vendurePermissionName } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { declaredRoutes } from '../integration/declared-handlers';
import { ROUTE_REGISTRY, routeKey } from '../integration/endpoint-registry';

const byKey = (left: { key: string }, right: { key: string }): number => left.key.localeCompare(right.key);

describe('the distribution endpoint registry', () => {
  it('has an entry for every REST route the controllers declare, with the permission its guard gives', () => {
    // Act
    const entries = ROUTE_REGISTRY.map((entry) => ({
      key: routeKey(entry),
      allow: vendurePermissionName(entry.access),
    }));

    // Assert
    expect(entries.sort(byKey)).toEqual([...declaredRoutes()].sort(byKey));
  });

  it('leaves no handler without a permission', () => {
    // Act and assert
    expect(declaredRoutes().filter((entry) => entry.allow === 'unguarded')).toEqual([]);
  });

  it('declares the reorder route before the rule id route, so `reorder` never reads as an id', () => {
    // Act
    const routes = declaredRoutes().map((entry) => entry.key);

    // Assert
    expect(routes.indexOf(`PUT ${DISTRIBUTION_ROUTES.rulesReorder}`)).toBeGreaterThanOrEqual(0);
    expect(routes.indexOf(`PUT ${DISTRIBUTION_ROUTES.rulesReorder}`)).toBeLessThan(
      routes.indexOf(`PUT ${DISTRIBUTION_ROUTES.rule}`),
    );
  });

  it('gives every entry that names an id the code another business gets back', () => {
    // Act and assert
    expect(ROUTE_REGISTRY.filter((entry) => entry.foreign === 'not-found' && entry.notFound === undefined)).toEqual([]);
  });
});
