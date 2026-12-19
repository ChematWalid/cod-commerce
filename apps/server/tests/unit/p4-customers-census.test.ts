import { CustomersPlugin } from '@cod/plugin-customers';
import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { CUSTOMERS_TABLES, P2_TENANT_TABLES, P3_TENANT_TABLES, P4_TENANT_TABLES } from '../isolation/tenant-tables';

type Class = abstract new (...args: never[]) => object;

/** The tables of the entities `plugin` registers. */
function tablesOf(plugin: Class): string[] {
  const entities = Reflect.getMetadata('entities', plugin) as Class[];
  const tables = getMetadataArgsStorage().tables;
  return entities.map((entity) => tables.find((table) => table.target === entity)?.name ?? entity.name);
}

describe('P4 customers census', () => {
  it('counts every table the customers plugin registers in the P4 census, and leaves them out of P2 and P3', () => {
    // Act
    const counted = [...CUSTOMERS_TABLES].sort();

    // Assert
    expect(counted).toEqual(tablesOf(CustomersPlugin).sort());
    expect(P4_TENANT_TABLES).toEqual(expect.arrayContaining(counted));
    expect([...P2_TENANT_TABLES, ...P3_TENANT_TABLES].filter((table) => counted.includes(table))).toEqual([]);
  });
});
