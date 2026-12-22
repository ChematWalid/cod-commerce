import { CarriersPlugin } from '@cod/plugin-carriers';
import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { CARRIERS_TABLES, P2_TENANT_TABLES, P3_TENANT_TABLES, P4_TENANT_TABLES } from '../isolation/tenant-tables';

type Class = abstract new (...args: never[]) => object;

/** The tables of the entities `plugin` registers. */
function tablesOf(plugin: Class): string[] {
  const entities = Reflect.getMetadata('entities', plugin) as Class[];
  const tables = getMetadataArgsStorage().tables;
  return entities.map((entity) => tables.find((table) => table.target === entity)?.name ?? entity.name);
}

describe('P5 carriers census', () => {
  it('counts every table the carriers plugin registers, and leaves them out of the earlier phases', () => {
    // Act
    const counted = [...CARRIERS_TABLES].sort();

    // Assert
    expect(counted).toEqual(tablesOf(CarriersPlugin).sort());
    const earlier = [...P2_TENANT_TABLES, ...P3_TENANT_TABLES, ...P4_TENANT_TABLES];
    expect(earlier.filter((table) => counted.includes(table))).toEqual([]);
  });
});
