import type { PaidItem, ReturnState } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { type GivenRows, overRows, sameNumbers } from '../../../order-intake/tests/integration/given-rows-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { arrivedUnitsOf } from '../../domain/arrived';
import type { ReturnedUnits } from '../../domain/units';
import { processedReturnsSql, returnedUnitsSql } from '../../index';
import { processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(881);
const dispatching = dispatchKit(suite, orderEditKit(suite));
const kit = { ...dispatching, ...returnsKit(suite, dispatching), ...processKit(dispatching) };

const [BUSINESS, OTHER_BUSINESS, STORE] = ['1', '9', '2'];
const PROCESSED_AT = '2026-12-20T10:00:00.000Z';
const GONE = `SELECT gone.* FROM jsonb_to_recordset($2::jsonb)
  AS gone ("storeId" bigint, "returnId" bigint, "variantId" int, units int)`;
const UNITS_SQL = `SELECT units.* FROM return_record one
  CROSS JOIN LATERAL (${returnedUnitsSql({ business: '$1', neverFound: GONE, onlyReturn: 'one.id' })}) units
  WHERE one."businessId" = $1`;
const PROCESSED_SQL = processedReturnsSql({ business: '$1' });

interface SoldUnit {
  readonly variantId: string;
  readonly quantity: number;
  readonly total: number;
  readonly isPacked?: boolean;
  readonly back: number;
  readonly refused?: number;
}

interface Arrival {
  readonly variantId: string;
  readonly restocked: number;
  readonly damaged?: number;
  readonly missing?: number;
  readonly found?: number;
  readonly isPaidFirst?: boolean;
}

interface CameBack {
  readonly state?: ReturnState;
  readonly sold: readonly SoldUnit[];
  readonly arrivals: readonly Arrival[];
}

interface UnitRow {
  readonly returnId: string;
  readonly itemId: string;
  readonly componentId: string | null;
  readonly quantity: number;
  readonly arrived: number;
  readonly refused: number;
}

const idsOf = (returnId: string, { isPacked = false }: SoldUnit, index: number) => {
  const itemId = `${returnId}0${String(index + 1)}`;
  return { itemId, componentId: isPacked ? `${itemId}7` : null };
};

function rowsOf(returns: readonly CameBack[], businessId: string = BUSINESS): GivenRows {
  const scope = { businessId, storeId: STORE };
  const numbered = returns.map((one, index) => ({ ...one, id: String(index + 1) }));
  const sold = numbered.flatMap(({ id, sold: units }) =>
    units.map((unit, index) => ({ ...unit, ...idsOf(id, unit, index), returnId: id })),
  );
  return {
    cod_order_item: sold.map(({ itemId, returnId, variantId, quantity, total, isPacked }) => ({
      ...{ ...scope, id: itemId, codOrderId: returnId, totalPrice: total, productId: 3 },
      ...(isPacked === true ? { variantId: 99, quantity: 1 } : { variantId, quantity }),
    })),
    cod_order_item_component: sold.flatMap(({ itemId, componentId, variantId, quantity, total }) =>
      componentId === null ? [] : [{ ...scope, id: componentId, itemId, variantId, quantity, shareTotal: total }],
    ),
    return_record: numbered.map(({ id, state = 'processed' }) => ({
      ...{ ...scope, id, codOrderId: id, kind: 'after-delivery', state, processedAt: PROCESSED_AT },
    })),
    return_record_item: sold
      .filter(({ back }) => back > 0)
      .map(({ itemId, componentId, returnId, variantId, back, refused = 0 }) => ({
        ...{ ...scope, id: componentId ?? itemId, returnId, itemId, componentId, variantId },
        ...{ quantity: back, refusedQuantity: refused },
      })),
    return_record_line: numbered.flatMap(({ id, arrivals }) =>
      arrivals.map(({ variantId, restocked, damaged = 0, missing = 0, isPaidFirst = false }) => ({
        ...{ ...scope, id: `${id}${variantId}`, returnId: id, variantId, restockQty: restocked },
        ...{ damagedQty: damaged, missingQty: missing, isPaidFirst },
      })),
    ),
  };
}

const goneOf = (returns: readonly CameBack[]) =>
  returns.flatMap(({ arrivals }, index) =>
    arrivals.flatMap(({ variantId, missing = 0, found }) =>
      found === undefined ? [] : [{ storeId: STORE, returnId: index + 1, variantId, units: missing - found }],
    ),
  );

function inCode({ sold, arrivals }: CameBack, returnId: string): UnitRow[] {
  const named = sold.map((unit, index) => ({ ...unit, ...idsOf(returnId, unit, index) }));
  const ordered: PaidItem[] = named.map(({ itemId, componentId, variantId, quantity, total }) => ({
    ...{ id: componentId ?? itemId, variantId, quantity, acceptedQuantity: null, total },
  }));
  const expected: ReturnedUnits[] = named
    .filter(({ back }) => back > 0)
    .map(({ itemId, componentId, variantId, back, refused = 0 }) => ({
      ...{ itemId, componentId, productId: null, variantId, quantity: back, refusedQuantity: refused },
    }));
  const lines = arrivals.map(({ variantId, restocked, damaged = 0, found = 0, isPaidFirst = false }) => ({
    ...{ variantId, restockQty: restocked + found, damagedQty: damaged, isPaidFirst },
  }));
  return arrivedUnitsOf(ordered, expected, lines).map(({ id, quantity, refusedQuantity }) => {
    const unit = expected.find(({ itemId, componentId }) => (componentId ?? itemId) === id);
    if (unit === undefined) throw new Error(`nothing was expected of ${id}`);
    const { itemId, componentId } = unit;
    return { returnId, itemId, componentId, quantity: unit.quantity, arrived: quantity, refused: refusedQuantity };
  });
}

const byId = (left: UnitRow, right: UnitRow): number => Number(left.itemId) - Number(right.itemId);

describe('the units of returns, as profit reads them', { timeout: TEST_TIMEOUT_MS }, () => {
  const sql = <T>(statement: string, parameters: readonly unknown[] = []) =>
    kit.api().sql<T>(statement, [...parameters]);
  const unitsIn = async (rows: GivenRows, gone: readonly object[] = []): Promise<UnitRow[]> =>
    (await overRows(sql)<UnitRow>(UNITS_SQL, [BUSINESS, JSON.stringify(gone)], rows))
      .map(({ returnId, itemId, componentId, quantity, arrived, refused }) => ({
        ...{ returnId, itemId, componentId, quantity, arrived, refused },
      }))
      .sort(byId);
  const arrivedOf = async (came: CameBack): Promise<[number, number][]> =>
    (await unitsIn(rowsOf([came]), goneOf([came]))).map(({ arrived, refused }) => [arrived, refused]);

  const DEAR = { variantId: '7', quantity: 1, total: 2_000, back: 1 } as const;
  const CHEAP = { variantId: '7', quantity: 2, total: 1_000, back: 2 } as const;
  const one = (arrival: Omit<Arrival, 'variantId'>): readonly Arrival[] => [{ variantId: '7', ...arrival }];

  it.each<[string, CameBack, [number, number][]]>([
    [
      'all of them',
      { sold: [DEAR, CHEAP], arrivals: one({ restocked: 2, damaged: 1 }) },
      [
        [1, 0],
        [2, 0],
      ],
    ],
    [
      'the dearer line first',
      { sold: [CHEAP, DEAR], arrivals: one({ restocked: 2, missing: 1 }) },
      [
        [1, 0],
        [1, 0],
      ],
    ],
    [
      'the earlier line first when both cost the same',
      {
        sold: [
          { ...CHEAP, quantity: 3, total: 1_000, back: 1 },
          { ...CHEAP, quantity: 6, total: 2_000, back: 1 },
        ],
        arrivals: one({ restocked: 1, missing: 1 }),
      },
      [
        [1, 0],
        [0, 0],
      ],
    ],
    [
      'the refused one before the paid one',
      { sold: [{ ...CHEAP, refused: 1 }], arrivals: one({ restocked: 1, missing: 1 }) },
      [[1, 1]],
    ],
    [
      'the paid one first when staff said so',
      { sold: [{ ...CHEAP, refused: 1 }], arrivals: one({ restocked: 1, missing: 1, isPaidFirst: true }) },
      [[1, 0]],
    ],
    [
      'a missing one that was found',
      { sold: [CHEAP], arrivals: one({ restocked: 0, missing: 2, found: 1 }) },
      [[1, 0]],
    ],
    ['missing ones that were not', { sold: [CHEAP], arrivals: one({ restocked: 0, missing: 2, found: 0 }) }, [[0, 0]]],
    ['missing ones nobody settled', { sold: [CHEAP], arrivals: one({ restocked: 1, missing: 1 }) }, [[1, 0]]],
    ['those of a return undone since', { state: 'reversed', sold: [CHEAP], arrivals: one({ restocked: 2 }) }, [[2, 0]]],
    ['none while they travel', { state: 'open', sold: [CHEAP], arrivals: [] }, [[0, 0]]],
  ])('counts as arrived %s', async (_case, came, expected) => {
    expect(await arrivedOf(came)).toEqual(expected);
  });

  it('are what the refunds count, over 500 returns', async () => {
    const upTo = sameNumbers(6_323);
    const aUnit = (variantId: string): SoldUnit => {
      const quantity = 1 + upTo(3);
      const back = upTo(quantity);
      const isPacked = upTo(2) === 0;
      return { variantId, quantity, back, isPacked, refused: upTo(back), total: upTo(4) * 500 };
    };
    const arrivalOf = (sold: readonly SoldUnit[], variantId: string): Arrival[] => {
      const expected = sold.filter((unit) => unit.variantId === variantId).reduce((sum, { back }) => sum + back, 0);
      if (expected === 0) return [];
      const arrived = upTo(expected);
      const [damaged, missing] = [upTo(arrived), expected - arrived];
      const came = { variantId, restocked: arrived - damaged, damaged, missing, isPaidFirst: upTo(1) === 1 };
      return [upTo(1) === 1 ? { ...came, found: upTo(missing) } : came];
    };
    const returns = Array.from({ length: 500 }, (): CameBack => {
      const sold = [aUnit('7'), aUnit('7'), aUnit('8'), aUnit('7')];
      return { sold, arrivals: [...arrivalOf(sold, '7'), ...arrivalOf(sold, '8')] };
    });

    const units = await unitsIn(rowsOf(returns), goneOf(returns));

    expect(units.length).toBeGreaterThan(900);
    expect(units).toEqual(returns.flatMap((came, index) => inCode(came, String(index + 1))).sort(byId));
  });

  it("are each business's own, also with the same rows", async () => {
    const came: CameBack = { sold: [CHEAP], arrivals: one({ restocked: 2 }) };
    const [ours, theirs] = [rowsOf([came]), rowsOf([came], OTHER_BUSINESS)];
    const both = Object.fromEntries(
      Object.entries(ours).map(([table, rows]) => [table, [...rows, ...(theirs[table] ?? [])]]),
    );

    expect(await unitsIn(both)).toEqual(await unitsIn(ours));
    expect(await overRows(sql)(PROCESSED_SQL, [BUSINESS], both)).toEqual([
      {
        ...{ storeId: STORE, codOrderId: '1', returnId: '1', kind: 'after-delivery', itemId: '101' },
        ...{ componentId: null, variantId: 7, quantity: 2, refusedQuantity: 0, processedAt: new Date(PROCESSED_AT) },
      },
    ]);
  });

  it('read a return from the day it was processed until it is undone', async () => {
    const { codOrderId } = await kit.aDelivered(3);
    const itemId = await kit.lineOf(codOrderId);
    const returnId = await kit.opened(codOrderId, { itemId, quantity: 2 });
    const { businessId } = suite.fixtures.a;
    const processed = async (business = businessId) =>
      (await sql<{ codOrderId: string }>(PROCESSED_SQL, [business])).filter((row) => row.codOrderId === codOrderId);
    const open = await processed();
    const products = [{ ...(await kit.goodsOf(codOrderId)), totalQuantity: 1, damageQuantity: 0 }];
    const answer = await kit.processReturn(returnId, { products });

    expect([open, answer.status]).toEqual([[], 200]);
    expect(await processed()).toMatchObject([{ returnId, itemId, quantity: 2, refusedQuantity: 0 }]);
    expect(await processed(suite.fixtures.b.businessId)).toEqual([]);
    expect(
      (await sql<UnitRow>(UNITS_SQL, [businessId, '[]'])).filter((row) => row.returnId === returnId),
    ).toMatchObject([{ codOrderId, itemId, exchangeOrderId: null, quantity: 2, arrived: 1, refused: 0 }]);
    await sql(`UPDATE return_record SET state = 'reversed' WHERE id = $1`, [returnId]);
    expect(await processed()).toEqual([]);
  });
});
