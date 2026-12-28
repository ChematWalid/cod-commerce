import { CarriersPlugin } from '@cod/plugin-carriers';
import { describe, expect, it } from 'vitest';
import { tablesOf } from '../isolation/plugin-census';
import { CARRIERS_TABLES, P2_TENANT_TABLES, P3_TENANT_TABLES, P4_TENANT_TABLES } from '../isolation/tenant-tables';

describe('P5 carriers census', () => {
  it('counts every table the carriers plugin registers, and leaves them out of the earlier phases', () => {
    const counted = [...CARRIERS_TABLES].sort();

    expect(counted).toEqual(tablesOf(CarriersPlugin).sort());
    const earlier = [...P2_TENANT_TABLES, ...P3_TENANT_TABLES, ...P4_TENANT_TABLES];
    expect(earlier.filter((table) => counted.includes(table))).toEqual([]);
  });
});
