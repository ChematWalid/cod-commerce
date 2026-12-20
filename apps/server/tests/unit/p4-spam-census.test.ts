import { SpamPlugin } from '@cod/plugin-spam';
import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { P2_TENANT_TABLES, P3_TENANT_TABLES, SPAM_TABLES } from '../isolation/tenant-tables';

type Class = abstract new (...args: never[]) => object;

/** The tables of the entities `plugin` registers. */
function tablesOf(plugin: Class): string[] {
  const entities = Reflect.getMetadata('entities', plugin) as Class[];
  const tables = getMetadataArgsStorage().tables;
  return entities.map((entity) => tables.find((table) => table.target === entity)?.name ?? entity.name);
}

describe('P4 spam census', () => {
  it('counts every table the spam plugin registers, and leaves them out of P2 and P3', () => {
    // Act
    const counted = [...SPAM_TABLES].sort();

    // Assert
    expect(counted).toEqual(tablesOf(SpamPlugin).sort());
    expect([...P2_TENANT_TABLES, ...P3_TENANT_TABLES].filter((table) => counted.includes(table))).toEqual([]);
  });
});
