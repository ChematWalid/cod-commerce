import { CustomersPlugin } from '@cod/plugin-customers';
import { describe, expect, it } from 'vitest';
import { sweptKey } from '../isolation/carriers-sweep';
import { CUSTOMERS_SWEEP } from '../isolation/p4-sweep';
import { declaredRoutesOf, tablesOf } from '../isolation/plugin-census';
import { CUSTOMERS_TABLES, P2_TENANT_TABLES, P3_TENANT_TABLES, P4_TENANT_TABLES } from '../isolation/tenant-tables';

describe('P4 customers census', () => {
  it('counts every table the customers plugin registers in the P4 census, and leaves them out of P2 and P3', () => {
    // Act
    const counted = [...CUSTOMERS_TABLES].sort();

    // Assert
    expect(counted).toEqual(tablesOf(CustomersPlugin).sort());
    expect(P4_TENANT_TABLES).toEqual(expect.arrayContaining(counted));
    expect([...P2_TENANT_TABLES, ...P3_TENANT_TABLES].filter((table) => counted.includes(table))).toEqual([]);
  });

  it('attacks every route the customers plugin declares as another business', () => {
    expect(CUSTOMERS_SWEEP.map(sweptKey).sort()).toEqual(declaredRoutesOf(CustomersPlugin).sort());
  });
});
