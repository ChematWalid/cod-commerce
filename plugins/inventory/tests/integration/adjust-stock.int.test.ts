import { withoutGenerated } from '@cod/testing';
import { MANUAL_STOCK_REASONS } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { stockApiKit } from './stock-api-kit';
import { stockSuite } from './stock-kit';

const suite = stockSuite(1017);
const kit = dispatchKit(suite);
const stock = stockApiKit(kit);

describe('adjusting stock', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  const anItem = async (title: string) => {
    const { variantId } = await stock.productOf(title);
    const { id } = await stock.counted({ variantId, quantity: 10, price: 900 });
    return { id, variantId };
  };
  const movementsAfterFirst = async (variantId: string) =>
    (await stock.journalOf(variantId)).slice(1).map((row) => [row.reason, row.bucket, row.direction, row.quantity]);

  beforeAll(async () => {
    await stock.asOwnerOf(a());
  });

  it.each(MANUAL_STOCK_REASONS.filter((reason) => reason !== 'received' && reason !== 'damaged'))(
    'moves the shelf up and down with "%s"',
    async (reason) => {
      const { id, variantId } = await anItem(`Adjusted ${reason}`);

      const up = await stock.adjust(id, { delta: 2, reason, note: 'behind the door' });
      const down = await stock.adjust(id, { delta: -3, reason });

      expect([up.body['onHand'], down.body['onHand']]).toEqual([12, 9]);
      expect(await movementsAfterFirst(variantId)).toEqual([
        [reason, 'shelf', 'in', 2],
        [reason, 'shelf', 'out', 3],
      ]);
      expect((await stock.journalOf(variantId))[1]).toMatchObject({ note: 'behind the door', unitCost: 900 });
      expect(await stock.eventsOf(variantId)).toEqual(['received', reason, reason]);
    },
  );

  it('receives units by hand', async () => {
    const { id, variantId } = await anItem('Received by hand');

    const answer = await stock.adjust(id, { delta: 4, reason: 'received' });

    expect(answer.body['onHand']).toBe(14);
    expect(await movementsAfterFirst(variantId)).toEqual([['received', 'shelf', 'in', 4]]);
  });

  it('moves damaged units from the shelf to damaged and back, never more than there are', async () => {
    const { id, variantId } = await anItem('Damaged');

    const broken = await stock.adjust(id, { delta: -3, reason: 'damaged' });
    const mended = await stock.adjust(id, { delta: 1, reason: 'damaged' });
    const tooMany = await stock.adjust(id, { delta: 5, reason: 'damaged' });

    expect(broken.body).toMatchObject({ onHand: 7, damaged: 3 });
    expect(mended.body).toMatchObject({ onHand: 8, damaged: 2 });
    expect([tooMany.status, tooMany.body['code']]).toEqual([409, 'inventory.not-enough-damaged']);
    expect(await movementsAfterFirst(variantId)).toHaveLength(4);
    expect((await kit.api().sql('SELECT "damagedQty" FROM inventory_item WHERE id = $1', [id]))[0]).toEqual({
      damagedQty: 2,
    });
  });

  it.each([
    ['the reason of an event', { delta: -1, reason: 'order_dispatched' }, 422, 'inventory.invalid-input'],
    ['nothing to change', { delta: 0, reason: 'damaged' }, 422, 'inventory.invalid-input'],
    ['receiving less than nothing', { delta: -1, reason: 'received' }, 422, 'inventory.invalid-input'],
    ['more than the shelf holds', { delta: -11, reason: 'correction' }, 409, 'inventory.not-enough-on-shelf'],
  ])('refuses %s and writes nothing', async (title, body, status, code) => {
    const { id } = await anItem(`Refused: ${title}`);
    const before = await stock.writtenIn(a());

    const refused = await stock.adjust(id, body);

    expect([refused.status, refused.body['code']]).toEqual([status, code]);
    expect(await stock.writtenIn(a())).toEqual(before);
  });

  it('writes who did what on the store, the reason, and never an amount', async () => {
    const { variantId } = await stock.productOf('Logged');
    const { id } = await stock.counted({ variantId, quantity: 12345, price: 67890, lowQuantity: 24680 });

    await stock.adjust(id, { delta: -1, reason: 'theft_or_loss' });

    const entries = await stock.activityOf(variantId);
    expect(entries.map(({ action }) => action)).toEqual([
      'inventory.buy-price.changed',
      'inventory.low-stock.changed',
      'inventory.stock.added',
      'inventory.stock.adjusted',
    ]);
    expect(new Set(entries.map(({ storeId }) => storeId))).toEqual(new Set([a().stores[0].id]));
    expect(entries.at(-1)?.diff).toEqual({ name: 'Logged', reason: 'theft_or_loss' });
    expect(withoutGenerated(JSON.stringify(entries))).not.toMatch(/12345|67890|24680/);
  });
});
