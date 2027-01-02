import { InventoryPlugin } from '@cod/plugin-inventory';
import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { sweptKey } from '../isolation/carriers-sweep';
import { INVENTORY_SWEEP } from '../isolation/inventory-operations';
import { INVENTORY_TABLES } from '../isolation/tenant-tables';

type Class = abstract new (...args: never[]) => object;

const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const;

const declaredRoutes = (): string[] =>
  (Reflect.getMetadata('controllers', InventoryPlugin) as Class[]).flatMap((controller) => {
    const handlers = controller.prototype as Record<string, object>;
    return Object.getOwnPropertyNames(handlers).flatMap((name) => {
      const handler = handlers[name] as object;
      const path = Reflect.getMetadata('path', handler) as string | undefined;
      if (name === 'constructor' || path === undefined) return [];
      return [`${METHODS[Reflect.getMetadata('method', handler) as number] ?? '?'} ${path}`];
    });
  });

describe('the inventory isolation sweep', () => {
  it('counts every table the inventory plugin registers', () => {
    const entities = Reflect.getMetadata('entities', InventoryPlugin) as Class[];
    const tables = getMetadataArgsStorage().tables;
    const registered = entities.map((entity) => tables.find((table) => table.target === entity)?.name ?? entity.name);

    expect([...INVENTORY_TABLES].sort()).toEqual(registered.sort());
  });

  it('has one entry for every REST route the plugin declares', () => {
    const declared = declaredRoutes();

    expect(declared.length).toBeGreaterThan(0);
    expect(INVENTORY_SWEEP.map(sweptKey).sort()).toEqual(declared.sort());
  });

  it('gives every route that writes or names a row a foreign probe', () => {
    const unprobed = INVENTORY_SWEEP.filter(({ foreign }) => foreign.length === 0);

    expect(unprobed.map(sweptKey)).toEqual([
      'GET /inventory/export',
      'POST /inventory/imports',
      'GET /inventory/locations',
      'GET /inventory/packages',
    ]);
  });
});
