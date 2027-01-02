import { describe, expect, it } from 'vitest';
import { PackStockSettingCleared1799700000001 } from '../../src/migrations/1799700000001-pack-stock-setting-cleared';
import { statementsOf } from './finance-migration-parity';

describe('the way back of the stock setting of packs', () => {
  it('gives a value to the products its way there took it from, and to no other', async () => {
    const migration = new PackStockSettingCleared1799700000001();
    const productsOf = (sql: string | undefined) => sql?.slice(sql.indexOf('FROM "product"'));
    const [cleared] = await statementsOf(migration);
    const [restored] = await statementsOf(migration, 'down');

    expect(productsOf(cleared)).toContain(`'pack'`);
    expect(productsOf(restored)).toBe(`${String(productsOf(cleared))} AND settings."allowOutOfStockOrders" IS NULL`);
  });
});
