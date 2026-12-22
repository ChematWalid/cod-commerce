import { CARRIER_ROUTES, vendurePermissionName } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { declaredRoutes } from '../integration/declared-handlers';
import { ROUTE_REGISTRY, routeKey } from '../integration/endpoint-registry';

const byKey = (left: { key: string }, right: { key: string }): number => left.key.localeCompare(right.key);

describe('the carriers endpoint registry', () => {
  it('has an entry for every REST route the controllers declare, with the permission its guard gives', () => {
    // Act
    const entries = ROUTE_REGISTRY.map((entry) => ({
      key: routeKey(entry),
      allow: vendurePermissionName(entry.access),
    }));

    // Assert
    expect(entries.sort(byKey)).toEqual([...declaredRoutes()].sort(byKey));
  });

  it('declares the catalogue route before the account id route, so `catalogue` never reads as an id', () => {
    // Act
    const routes = declaredRoutes().map((entry) => entry.key);

    // Assert
    expect(routes).toContain(`GET ${CARRIER_ROUTES.catalogue}`);
    expect(routes.indexOf(`GET ${CARRIER_ROUTES.catalogue}`)).toBeLessThan(
      routes.indexOf(`GET ${CARRIER_ROUTES.account}`),
    );
  });
});
