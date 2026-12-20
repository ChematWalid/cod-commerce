import { DistributionPlugin } from '@cod/plugin-distribution';
import { OrderOpsPlugin } from '@cod/plugin-order-ops';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { P4_ISOLATION_CASES } from '../isolation/cases';
import { ORDER_OPS_ENDPOINTS } from '../isolation/order-ops-operations';
import { ORDER_OPS_WORLDS, orderOpsFingerprints, type OrderOpsWorld } from '../isolation/order-ops-rows';
import { fingerprintsOf } from '../isolation/run';
import type { World } from '../isolation/world-types';
import { businessOf } from './p2-isolation-fixtures';

type Class = abstract new (...args: never[]) => object;
type Handler = (...args: never[]) => unknown;

const ROOT_TYPES = new Set(['Query', 'Mutation']);
const REQUEST_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const;

const handlersOf = (type: Class): Handler[] =>
  Object.getOwnPropertyNames(type.prototype)
    .filter((name) => name !== 'constructor')
    .map((name) => (type.prototype as Record<string, Handler>)[name] as Handler);

/** Every Admin API operation the resolvers of `plugin` declare (Nest's GraphQL metadata). */
function declaredOperations(plugin: Class): string[] {
  const extension = Reflect.getMetadata('adminApiExtensions', plugin) as { resolvers: Class[] };
  return extension.resolvers.flatMap((resolver) =>
    handlersOf(resolver).flatMap((handler) => {
      const type = Reflect.getMetadata('graphql:resolver_type', handler) as string | undefined;
      if (type === undefined || !ROOT_TYPES.has(type)) return [];
      return [(Reflect.getMetadata('graphql:resolver_name', handler) as string | undefined) ?? handler.name];
    }),
  );
}

/** Every REST route the controllers of `plugin` declare, as `METHOD /path`. */
function declaredRoutes(plugin: Class): string[] {
  const controllers = Reflect.getMetadata('controllers', plugin) as Class[];
  return controllers.flatMap((controller) => {
    const base = Reflect.getMetadata('path', controller) as string;
    return handlersOf(controller).flatMap((handler) => {
      const path = Reflect.getMetadata('path', handler) as string | undefined;
      if (path === undefined) return [];
      const method = REQUEST_METHODS[Reflect.getMetadata('method', handler) as number] ?? 'UNKNOWN';
      return [`${method} ${`/${base}/${path}`.replaceAll(/\/+/g, '/').replace(/(.)\/$/, '$1')}`];
    });
  });
}

/** The order-ops rows of a business of the matrix, with made-up ids. */
function orderOpsOf(label: 'A' | 'B'): OrderOpsWorld {
  const n = label === 'A' ? '1' : '2';
  const id = (prefix: string): string => `${prefix}1000000000000000${n}`;
  return {
    orderId: id('7'),
    exportId: id('5'),
    reasonId: id('8'),
    reasonName: `Kept reason ${label}`,
    statusId: id('9'),
    statusName: `Kept status ${label}`,
    commentId: id('6'),
    commentBody: `Kept comment ${label}`,
    fieldKey: `kept_field_${label.toLowerCase()}`,
    fieldLabel: `Kept field ${label}`,
    fieldValue: `Kept value ${label}`,
    discountId: id('5'),
    ruleId: id('4'),
    ruleName: `Kept rule ${label}`,
  };
}

describe('P4 order-ops isolation matrix', () => {
  const world: World = { a: businessOf('A'), b: businessOf('B'), superadmin: { label: 'superadmin', token: 's' } };

  beforeAll(() => {
    for (const label of ['A', 'B'] as const) ORDER_OPS_WORLDS.set(label, orderOpsOf(label));
  });

  afterAll(() => {
    ORDER_OPS_WORLDS.clear();
  });

  it('names every Admin API operation and REST route the order-ops and distribution plugins declare', () => {
    // Act
    const named = {
      operations: ORDER_OPS_ENDPOINTS.operations.map((operation) => operation.name).sort(),
      routes: ORDER_OPS_ENDPOINTS.routes.map((route) => `${route.method} ${route.route}`).sort(),
    };

    // Assert
    expect(named).toEqual({
      operations: declaredOperations(OrderOpsPlugin).sort(),
      routes: [...declaredRoutes(OrderOpsPlugin), ...declaredRoutes(DistributionPlugin)].sort(),
    });
  });

  it('gives every route and operation of the order-ops plugin a cell', () => {
    // Arrange
    const declared = [
      ...declaredOperations(OrderOpsPlugin),
      ...declaredRoutes(OrderOpsPlugin),
      ...declaredRoutes(DistributionPlugin),
    ];

    // Act
    const covered = new Set(P4_ISOLATION_CASES.map((testCase) => testCase.endpoint));

    // Assert
    expect(declared.filter((endpoint) => !covered.has(endpoint))).toEqual([]);
  });

  it("leaves out the owner-on-another-store cells: an owner's orders reach across the stores holding the permission", () => {
    // Act
    const ids = P4_ISOLATION_CASES.map((testCase) => testCase.id);

    // Assert
    expect(ids.filter((id) => id.endsWith('.owner-other-store'))).toEqual([]);
    expect(ids.some((id) => id.endsWith('.foreign-id'))).toBe(true);
    expect(ids.some((id) => id.endsWith('.member-other-store'))).toBe(true);
  });

  it('expects not found on every handler that names an id, with the plugin code', () => {
    // Act
    const foreign = P4_ISOLATION_CASES.filter((testCase) => testCase.id.endsWith('.foreign-id'));

    // Assert
    expect(foreign.length).toBeGreaterThan(0);
    for (const testCase of foreign) {
      // A bulk answers 200 with a not-found row per order instead of one code (D4416).
      const wanted =
        testCase.expect.kind === 'each-outcome'
          ? { outcome: 'not-found' }
          : { code: expect.stringMatching(/^(order-ops|distribution)\./) as unknown };
      expect(testCase.expect, testCase.id).toMatchObject(wanted);
    }
  });

  it("scans every answer for the victim's order-ops ids, names and text", () => {
    // Act
    const scanned = fingerprintsOf(world.b);

    // Assert
    expect(scanned).toEqual(expect.arrayContaining(orderOpsFingerprints(orderOpsOf('B'))));
  });

  it('gives every cell a unique id', () => {
    // Arrange
    const ids = P4_ISOLATION_CASES.map((testCase) => testCase.id);

    // Act
    const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);

    // Assert
    expect(duplicates).toEqual([]);
  });

  it.each(P4_ISOLATION_CASES.map((testCase) => [testCase.id, testCase] as const))(
    'builds %s in both directions from a seeded world',
    (_id, testCase) => {
      // Arrange
      const directions = [
        [world.a, world.b],
        [world.b, world.a],
      ] as const;

      // Act
      const requests = directions.map(([attacker, victim]) => testCase.request(attacker, victim, world));

      // Assert
      for (const request of requests) {
        expect(request.path === '/admin-api' || request.path.startsWith('/')).toBe(true);
        expect(JSON.stringify(request)).not.toContain('undefined');
      }
    },
  );
});
