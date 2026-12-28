import { InventoryPlugin } from '@cod/plugin-inventory';
import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { INVENTORY_TABLES } from '../isolation/tenant-tables';

type Class = abstract new (...args: never[]) => object;

describe('the inventory isolation sweep', () => {
  it('counts every table the inventory plugin registers', () => {
    const entities = Reflect.getMetadata('entities', InventoryPlugin) as Class[];
    const tables = getMetadataArgsStorage().tables;
    const registered = entities.map((entity) => tables.find((table) => table.target === entity)?.name ?? entity.name);

    expect([...INVENTORY_TABLES].sort()).toEqual(registered.sort());
  });

  it('has no route to sweep yet', () => {
    expect(Reflect.getMetadata('controllers', InventoryPlugin) ?? []).toEqual([]);
  });
});
