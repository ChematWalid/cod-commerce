import type { ProfitChangesView } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { refusalOf } from '../../../finance/tests/integration/collections-kit';
import { costsKit, dayFromToday } from '../../../finance/tests/integration/costs-kit';
import { AROUND_NOW, profitKit } from './profit-kit';

const kit = profitKit(1013);
const { a, b, askChanges, cameBack, changes, placed, report, sql, store } = kit;
const { add } = costsKit(kit);

const PAST = { from: dayFromToday(-40), to: dayFromToday(-30) };
const DAY = dayFromToday(-35);
const UNTOUCHED = { from: dayFromToday(-80), to: dayFromToday(-70) };
const NAME = 'Rent of the depot';
const kindsIn = ({ rows }: ProfitChangesView) => rows.map(({ kind }) => kind);

let [rentId, orderId] = ['', ''];

beforeAll(async () => {
  const [first, second] = a().stores;
  await store().asOwner(a());
  rentId = await add({ schedule: 'once', name: NAME, startsOn: DAY });
  await add({ schedule: 'once', name: 'Of the first store', startsOn: DAY, storeId: first.id });
  await add({ schedule: 'once', name: 'Of the second store', startsOn: DAY, storeId: second.id });
  orderId = await placed(a(), { at: `${UNTOUCHED.to}T10:00:00Z`, unitCost: 900 });
  await sql(
    `UPDATE cod_order SET status = 'Delivered', "deliveredAt" = $2::timestamptz, "orderNumber" = '4321' WHERE id = $1`,
    [orderId, `${DAY}T10:00:00Z`],
  );
  await cameBack(orderId, { at: `${DAY}T12:00:00Z`, restocked: 1, reversedAt: new Date().toISOString() });
});

describe('what changed a range after it ended', () => {
  it('is listed the newest first with its day, its time, its order and its cost, and counted in the report', async () => {
    await store().asOwner(a());

    const all = await changes(PAST);

    expect(kindsIn(all)).toEqual(['return-reversed', 'expense-changed', 'expense-changed', 'expense-changed']);
    expect(all.rows[0]).toMatchObject({ day: DAY, codOrderId: orderId, orderNumber: '4321', expenseId: null });
    expect(all.rows[3]).toMatchObject({ day: DAY, storeId: null, expenseId: rentId, expenseName: NAME });
    expect(all.nextCursor).toBeNull();
    const times = all.rows.map(({ recordedAt }) => recordedAt);
    expect(times).toEqual([...times].sort().reverse());
    expect((await report(PAST)).changedSince).toBe(4);
  });

  it('comes in pages that hold each change once', async () => {
    await store().asOwner(a());
    const all = await changes(PAST);

    const first = await changes({ ...PAST, limit: '3' });
    const rest = await changes({ ...PAST, limit: '3', cursor: first.nextCursor ?? '' });

    expect([first.rows.length, rest.rows.length, rest.nextCursor]).toEqual([3, 1, null]);
    expect([...first.rows, ...rest.rows]).toEqual(all.rows);
    expect(refusalOf(await askChanges({ ...PAST, cursor: 'made-up' }))).toEqual([422, 'finance.invalid-input']);
  });

  it('comes in pages that hold each change once when all were recorded at the same moment', async () => {
    await store().asOwner(a());
    const [range, day] = [{ from: dayFromToday(-60), to: dayFromToday(-50) }, dayFromToday(-55)];
    const reversedAt = new Date().toISOString();
    for (const hour of ['08', '09', '10', '11', '12']) {
      const undone = await placed(a(), { at: `${UNTOUCHED.to}T10:00:00Z`, unitCost: 900 });
      await cameBack(undone, { at: `${day}T${hour}:00:00Z`, restocked: 1, reversedAt });
    }
    const all = await changes(range);

    const first = await changes({ ...range, limit: '2' });
    const second = await changes({ ...range, limit: '2', cursor: first.nextCursor ?? '' });
    const last = await changes({ ...range, limit: '2', cursor: second.nextCursor ?? '' });

    expect(all.rows.map(({ recordedAt }) => recordedAt)).toEqual(Array.from({ length: 5 }, () => reversedAt));
    expect(new Set(all.rows.map(({ codOrderId }) => codOrderId)).size).toBe(5);
    expect([first, second, last].map(({ rows }) => rows.length)).toEqual([2, 2, 1]);
    expect([...first.rows, ...second.rows, ...last.rows]).toEqual(all.rows);
    expect(last.nextCursor).toBeNull();
  });

  it('is asked for one store with what belongs to none', async () => {
    await store().asOwner(a());
    const ofSecond = { ...PAST, storeId: a().stores[1].id };

    const { rows } = await changes(ofSecond);

    expect(rows.map(({ storeId }) => storeId)).toEqual([a().stores[1].id, null]);
    expect((await report(ofSecond)).changedSince).toBe(2);
  });

  it('is nothing for a range nobody touched, and is not told while the range runs', async () => {
    await store().asOwner(a());

    expect([(await report(UNTOUCHED)).changedSince, (await report(AROUND_NOW)).changedSince]).toEqual([0, null]);
    expect([await changes(UNTOUCHED), await changes(AROUND_NOW)]).toEqual([
      { rows: [], nextCursor: null },
      { rows: [], nextCursor: null },
    ]);
  });

  it('names no cost for who may not see costs', async () => {
    await store().signInAsMember(a(), ['finance.profit.view']);

    const { body, text } = await askChanges(PAST);

    expect((body as ProfitChangesView).rows).toHaveLength(4);
    expect(text).not.toMatch(/expenseName|Rent of the depot|Of the first store/);
  });

  it("holds nothing of another business's", async () => {
    await store().asOwner(b());

    expect(await changes(PAST)).toEqual({ rows: [], nextCursor: null });
    expect((await report(PAST)).changedSince).toBe(0);
  });
});
