import { DistributionPlugin } from '@cod/plugin-distribution';
import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { P2_TENANT_TABLES, P3_TENANT_TABLES, DISTRIBUTION_TABLES } from '../isolation/tenant-tables';

type Class = abstract new (...args: never[]) => object;

/** The tables of the entities `plugin` registers. */
function tablesOf(plugin: Class): string[] {
  const entities = Reflect.getMetadata('entities', plugin) as Class[];
  const tables = getMetadataArgsStorage().tables;
  return entities.map((entity) => tables.find((table) => table.target === entity)?.name ?? entity.name);
}

describe('P4 distribution census', () => {
  it('counts every table the distribution plugin registers, and leaves them out of P2 and P3', () => {
    // Act
    const counted = [...DISTRIBUTION_TABLES].sort();

    // Assert
    expect(counted).toEqual(tablesOf(DistributionPlugin).sort());
    expect([...P2_TENANT_TABLES, ...P3_TENANT_TABLES].filter((table) => counted.includes(table))).toEqual([]);
  });
});
