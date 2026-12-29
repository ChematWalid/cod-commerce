import type { StoreFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { packGoodsKit, packLine } from '../../../order-intake/tests/integration/pack-goods-kit';
import { sql } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { packUnitsQuery, PackUnitsReader } from '../../infrastructure/pack-units.reader';
import { orderProcessSuite } from './order-process-kit';

const suite = orderProcessSuite(959, 'test-pack-units-check');
const goods = packGoodsKit(suite);
const query = <T>(statement: string, parameters: unknown[] = []) => sql<T>(suite.app, statement, parameters);
const FINISHED = 5_000;

const mismatched = async (): Promise<string[]> => {
  const reader = suite.app.get(PackUnitsReader);
  const found = await reader.mismatchesIn(await reader.storesAfter('0', 100));
  return found.map(({ codOrderId }) => codOrderId);
};
const anOrder = async (store: StoreFixture, name: string): Promise<string> => {
  const { pack, red, cap } = await goods.aShirtAndCap(store, name);
  return goods.place(store, [packLine(pack, [red, cap], 2), { variantId: red, quantity: 1 }]);
};
const componentsOf = `"itemId" IN (SELECT id FROM cod_order_item WHERE "codOrderId" = $1)`;
const linesOf = `"customFieldsIspackcontent" AND "orderId" = (SELECT "orderId" FROM cod_order WHERE id = $1)`;

describe('open orders whose stock lines differ from the products of their packs', () => {
  let store: StoreFixture;
  beforeAll(() => {
    [store] = suite.fixtures.a.stores;
  });

  it('finds none among orders placed as they should be', async () => {
    await anOrder(store, 'Right');

    expect(await mismatched()).toEqual([]);
  });

  it.each([
    [
      'more units recorded than held',
      `UPDATE cod_order_item_component SET quantity = quantity + 1 WHERE ${componentsOf}`,
    ],
    ['a stock line gone', `UPDATE order_line SET quantity = 0 WHERE ${linesOf}`],
    ['stock lines without a record', `DELETE FROM cod_order_item_component WHERE ${componentsOf}`],
  ])('finds an order of any business with %s, until it is finished', async (what, statement) => {
    const broken = [await anOrder(store, what), await anOrder(suite.fixtures.b.stores[0], what)];
    for (const id of broken) await query(statement, [id]);

    const whileOpen = await mismatched();
    await query(`UPDATE cod_order SET status = 'Delivered' WHERE id = ANY($1::bigint[])`, [broken]);

    expect(whileOpen).toEqual([...broken].sort((left, right) => (BigInt(left) < BigInt(right) ? -1 : 1)));
    expect(await mismatched()).toEqual([]);
  });

  it('leaves out an order from before packs recorded their products', async () => {
    const id = await anOrder(store, 'From before');
    await query(`UPDATE order_line SET quantity = 0 WHERE ${linesOf}`, [id]);
    await query(`DELETE FROM cod_order_item_component WHERE ${componentsOf}`, [id]);

    expect(await mismatched()).toEqual([]);
  });

  it('reads the open orders only, by their index', async () => {
    const id = await anOrder(store, 'Among many');
    await query(`
      SET LOCAL session_replication_role = replica;
      INSERT INTO cod_order SELECT (jsonb_populate_record(o, jsonb_build_object('id', 900000000000 + n,
        'orderId', 1000000000 + n, 'orderNumber', NULL, 'quoteHash', NULL, 'status', 'Delivered'))).*
        FROM cod_order o, generate_series(1, ${String(FINISHED)}) n WHERE o.id = ${id};
      ANALYZE cod_order;`);

    const [statement, parameters] = packUnitsQuery([store.id]);
    const plan = await query<{ 'QUERY PLAN': string }>(`EXPLAIN ${statement}`, parameters);

    expect(plan.map((row) => row['QUERY PLAN']).join('\n')).not.toContain('Seq Scan on cod_order o');
  });
});
