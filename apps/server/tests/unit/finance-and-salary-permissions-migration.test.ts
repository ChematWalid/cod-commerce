import { isPermissionKey } from '@cod/shared';
import type { QueryRunner } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { FinanceAndSalaryPermissions1799900000011 } from '../../src/migrations/1799900000011-finance-and-salary-permissions';

const SALARY_KEYS = ['team.salaries.view', 'team.salaries.edit', 'team.salaries.pay'];
const REMOVED_KEYS = [
  'finance.records.add',
  'finance.records.view',
  'finance.records.delete',
  'finance.expenses.delete',
];
const keysIn = (sql = ''): string[] => [...sql.matchAll(/'((?:finance|team)\.[a-z.-]+)'/g)].map(([, key]) => key ?? '');

async function statementsOf(direction: 'up' | 'down'): Promise<string[]> {
  const statements: string[] = [];
  const query = (sql: string): Promise<void> => {
    statements.push(sql);
    return Promise.resolve();
  };
  await new FinanceAndSalaryPermissions1799900000011()[direction]({ query } as unknown as QueryRunner);
  return statements;
}

describe('the migration of the keys for profit, costs, ad spend and pay (D6421, D6430)', () => {
  it('gives the three salary keys to custom roles that may edit members, and no other key to anyone', async () => {
    const [grant] = await statementsOf('up');

    expect(grant).toContain('"builtInKey" IS NULL');
    expect(keysIn(grant)).toEqual([...SALARY_KEYS, 'team.members.edit']);
  });

  it('takes the four names that are gone from the catalogue out of every role', async () => {
    const [, removal] = await statementsOf('up');

    expect(removal).not.toContain('builtInKey');
    expect([...new Set(keysIn(removal))]).toEqual(REMOVED_KEYS);
    expect(REMOVED_KEYS.filter(isPermissionKey)).toEqual([]);
  });

  it('never touches the roles of the engine, which the converge run rewrites', async () => {
    const statements = [...(await statementsOf('up')), ...(await statementsOf('down'))];

    for (const sql of statements) expect(sql).not.toMatch(/UPDATE "?role"?\s/);
  });

  it('takes every new key away on the way back and says which ones it cannot give back', async () => {
    const [, removal, notice] = await statementsOf('down');

    expect(keysIn(removal)).toEqual(expect.arrayContaining([...SALARY_KEYS, 'finance.profit.view']));
    expect(keysIn(removal).every(isPermissionKey)).toBe(true);
    expect(notice).toContain('finance.expenses.delete is not known');
  });
});
