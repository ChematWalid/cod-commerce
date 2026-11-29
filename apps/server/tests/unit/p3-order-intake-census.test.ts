import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { ORDER_INTAKE_TABLES, P2_TENANT_TABLES, P3_TENANT_TABLES } from '../isolation/tenant-tables';

type Class = abstract new (...args: never[]) => object;

/** The tables of the entities `plugin` registers. */
function tablesOf(plugin: Class): string[] {
  const entities = Reflect.getMetadata('entities', plugin) as Class[];
  const tables = getMetadataArgsStorage().tables;
  return entities.map((entity) => tables.find((table) => table.target === entity)?.name ?? entity.name);
}

describe('P3 order intake census', () => {
  it('counts every table the order intake registers in the P3 census, and leaves them out of P2', () => {
    // Act
    const counted = [...ORDER_INTAKE_TABLES].sort();

    // Assert
    expect(counted).toEqual(tablesOf(OrderIntakePlugin).sort());
    expect(P3_TENANT_TABLES).toEqual(expect.arrayContaining(counted));
    expect(P2_TENANT_TABLES.filter((table) => counted.includes(table))).toEqual([]);
  });
});
