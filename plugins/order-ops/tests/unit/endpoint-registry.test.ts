import { vendurePermissionName } from '@cod/shared';
import { adminOperationsOf } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { REFUSED_VENDURE_MUTATIONS } from '../../domain/vendure-mutations';
import { adminSchemaOf, declaredOperations, declaredRoutes } from '../integration/declared-handlers';
import type { Access } from '../integration/endpoint-registry-kit';
import { OPERATION_REGISTRY, operationKey, ROUTE_REGISTRY, routeKey } from '../integration/endpoint-registry';

const SHADOWED_VENDURE_OPERATIONS = Object.keys(REFUSED_VENDURE_MUTATIONS).map((key) => ({
  key,
  allow: 'Authenticated',
}));

const byKey = (left: { key: string }, right: { key: string }): number => left.key.localeCompare(right.key);

const allowedBy = (access: Access): string => [access].flat().map(vendurePermissionName).join(',');

describe('the order-ops endpoint registry', () => {
  it('has an entry for every operation the resolvers declare, with the permission its guard gives', () => {
    // Act
    const entries = OPERATION_REGISTRY.map((entry) => ({
      key: operationKey(entry),
      allow: allowedBy(entry.access),
    }));

    // Assert
    expect([...entries, ...SHADOWED_VENDURE_OPERATIONS].sort(byKey)).toEqual([...declaredOperations()].sort(byKey));
  });

  it('has an entry for every REST route the controllers declare, with the permission its guard gives', () => {
    // Act
    const entries = ROUTE_REGISTRY.map((entry) => ({
      key: routeKey(entry),
      allow: allowedBy(entry.access),
    }));

    // Assert
    expect(entries.sort(byKey)).toEqual([...declaredRoutes()].sort(byKey));
  });

  it('has an entry for every operation of the plugin schema', () => {
    // Arrange
    const schema = adminSchemaOf();

    // Act
    const inRegistry = OPERATION_REGISTRY.map(operationKey).sort();

    // Assert
    expect(schema).toBeDefined();
    expect(inRegistry).toEqual(schema === undefined ? [] : adminOperationsOf(schema));
  });

  it('leaves no handler without a permission', () => {
    // Act
    const unguarded = [...declaredOperations(), ...declaredRoutes()].filter((entry) => entry.allow === 'unguarded');

    // Assert
    expect(unguarded).toEqual([]);
  });

  it('declares the list routes before any GET /orders/:id route, so /orders/counts never reads as an id', () => {
    // Act
    const routes = declaredRoutes().map((entry) => entry.key);
    const firstById = routes.findIndex((key) => key.startsWith('GET /orders/:id'));

    // Assert
    expect(routes.indexOf('GET /orders/counts')).toBeGreaterThanOrEqual(0);
    expect(routes.indexOf('GET /orders/counts')).toBeLessThan(firstById);
  });

  it('gives every entry that names an id the code another business gets back', () => {
    // Act
    const withoutCode = [...ROUTE_REGISTRY, ...OPERATION_REGISTRY].filter(
      (entry) => entry.foreign === 'not-found' && entry.notFound === undefined,
    );

    // Assert
    expect(withoutCode).toEqual([]);
  });
});
