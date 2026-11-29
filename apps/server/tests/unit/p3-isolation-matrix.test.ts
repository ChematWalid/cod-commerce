import { StorefrontApiPlugin } from '@cod/plugin-storefront-api';
import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { STOREFRONT_ISOLATION_CASES } from '../isolation/cases/storefront-catalog';
import { P2_TENANT_TABLES, P3_TENANT_TABLES, STOREFRONT_TABLE_COUNTS } from '../isolation/tenant-tables';
import { holdingsOf } from './p3-isolation-fixtures';

type Class = abstract new (...args: never[]) => object;

const REQUEST_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const;

/** Every REST route the controllers of `plugin` declare, as `METHOD /path`. */
function declaredRoutes(plugin: Class): string[] {
  const controllers = Reflect.getMetadata('controllers', plugin) as Class[];
  return controllers.flatMap((controller) => {
    const base = Reflect.getMetadata('path', controller) as string;
    return Object.getOwnPropertyNames(controller.prototype).flatMap((name) => {
      const handler = (controller.prototype as Record<string, unknown>)[name];
      const path = Reflect.getMetadata('path', handler as object) as string | undefined;
      if (name === 'constructor' || path === undefined) return [];
      const method = REQUEST_METHODS[Reflect.getMetadata('method', handler as object) as number] ?? 'UNKNOWN';
      return [`${method} /${base}/${path}`];
    });
  });
}

/** The tables of the entities `plugin` registers. */
function tablesOf(plugin: Class): string[] {
  const entities = Reflect.getMetadata('entities', plugin) as Class[];
  const tables = getMetadataArgsStorage().tables;
  return entities.map((entity) => tables.find((table) => table.target === entity)?.name ?? entity.name);
}

const pair = { attacker: holdingsOf('A'), victim: holdingsOf('B') };

describe('P3 storefront isolation matrix', () => {
  it('covers every route the storefront API declares', () => {
    // Act
    const covered = new Set(STOREFRONT_ISOLATION_CASES.map((testCase) => testCase.endpoint));

    // Assert
    expect([...covered].sort()).toEqual(declaredRoutes(StorefrontApiPlugin).sort());
  });

  it('counts every table the storefront API registers in the P3 census, and leaves them out of P2', () => {
    // Act
    const counted = Object.keys(STOREFRONT_TABLE_COUNTS).sort();

    // Assert
    expect(counted).toEqual(tablesOf(StorefrontApiPlugin).sort());
    expect(P3_TENANT_TABLES).toEqual(expect.arrayContaining(counted));
    expect(P2_TENANT_TABLES.filter((table) => P3_TENANT_TABLES.includes(table))).toEqual([]);
  });

  it('names each cell once and holds unsigned and forged-header cells that must never reach the guard', () => {
    // Act
    const ids = STOREFRONT_ISOLATION_CASES.map((testCase) => testCase.id);
    const unreached = STOREFRONT_ISOLATION_CASES.filter((testCase) => !testCase.reachesGuard);

    // Assert
    expect(new Set(ids).size).toBe(ids.length);
    expect(unreached.map((testCase) => testCase.call(pair).signing.kind)).toEqual([
      'unsigned',
      'signed',
      'signed',
      'unsigned',
      'signed',
    ]);
    expect(unreached.every((testCase) => testCase.expect.kind === 'refused')).toBe(true);
  });

  it("reads A's own collection through both membership routes, showing A's product and hiding B's", () => {
    // Arrange
    const ownCollectionIds = ['storefront.collection-own-slug', 'storefront.products-own-collection'];

    // Act
    const cells = STOREFRONT_ISOLATION_CASES.filter((testCase) => ownCollectionIds.includes(testCase.id));

    // Assert
    expect(cells.map((testCase) => testCase.id).sort()).toEqual([...ownCollectionIds].sort());
    for (const testCase of cells) {
      const call = testCase.call(pair);
      expect(call.path).toContain(encodeURIComponent(pair.attacker.collectionSlug));
      expect(call.signing).toEqual({ kind: 'signed', storeId: pair.attacker.storeId });
      expect(testCase.reachesGuard).toBe(true);
      if (testCase.expect.kind !== 'answers') throw new Error(`${testCase.id} must answer`);
      expect(testCase.expect.shows(pair)).toContain(pair.attacker.productName);
      expect(testCase.expect.hides(pair)).toEqual(pair.victim.names);
    }
  });
});

describe('P3 storefront quote cells', () => {
  const quoteCells = STOREFRONT_ISOLATION_CASES.filter((testCase) => testCase.endpoint.startsWith('POST '));

  it('sends every quote cell as a POST with a body, and its control too', () => {
    // Act
    const calls = quoteCells.flatMap((testCase) => [
      testCase.call(pair),
      ...(testCase.expect.kind === 'matches' ? [testCase.expect.control(pair)] : []),
    ]);

    // Assert
    expect(quoteCells.length).toBeGreaterThan(0);
    expect(calls.every((call) => call.method === 'POST' && call.body !== undefined)).toBe(true);
  });

  it("prices the victim's variant or product, or reaches the sibling store, only in cells that must match an unknown id", () => {
    // Act
    const reaching = quoteCells.filter((testCase) => {
      if (!testCase.reachesGuard) return false;
      const call = testCase.call(pair);
      const text = JSON.stringify(call.body);
      const crossStore = call.signing.kind === 'signed' && call.signing.storeId === pair.attacker.siblingStoreId;
      return text.includes(`"${pair.victim.variantId}"`) || text.includes(`"${pair.victim.productId}"`) || crossStore;
    });

    // Assert
    expect(reaching.map((testCase) => testCase.id).sort()).toEqual([
      'storefront.cart-quote-sibling-store',
      'storefront.cart-quote-victim-variant',
      'storefront.shipping-quote-sibling-store',
      'storefront.shipping-quote-victim-product',
    ]);
    for (const testCase of reaching) {
      if (testCase.expect.kind !== 'matches') throw new Error(`${testCase.id} must match its control`);
      const control = JSON.stringify(testCase.expect.control(pair).body);
      const held = [pair.attacker.productId, pair.attacker.variantId, pair.victim.productId, pair.victim.variantId];
      expect(held.filter((id) => control.includes(`"${id}"`))).toEqual([]);
    }
  });
});
