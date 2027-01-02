import { SpamPlugin } from '@cod/plugin-spam';
import { describe, expect, it } from 'vitest';
import { sweptKey } from '../isolation/carriers-sweep';
import { SPAM_SWEEP } from '../isolation/p4-sweep';
import { declaredRoutesOf, tablesOf } from '../isolation/plugin-census';
import { P2_TENANT_TABLES, P3_TENANT_TABLES, SPAM_TABLES } from '../isolation/tenant-tables';

describe('P4 spam census', () => {
  it('counts every table the spam plugin registers, and leaves them out of P2 and P3', () => {
    // Act
    const counted = [...SPAM_TABLES].sort();

    // Assert
    expect(counted).toEqual(tablesOf(SpamPlugin).sort());
    expect([...P2_TENANT_TABLES, ...P3_TENANT_TABLES].filter((table) => counted.includes(table))).toEqual([]);
  });

  it('attacks every route the spam plugin declares as another business', () => {
    expect(SPAM_SWEEP.map(sweptKey).sort()).toEqual(declaredRoutesOf(SpamPlugin).sort());
  });
});
