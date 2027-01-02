import { ACTIVITY_ACTIONS } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { IdempotencyKeyReusedError, NotEnoughOnShelfError, StockEntryNotFoundError } from '../../domain/errors';
import { LocationClosedError } from '../../domain/locations/errors';
import { EntryWorld } from '../fakes/entry-world';

const ENTRY_ID = '1';
const requestOf = (key: string, units: number) => ({ key, target: `entry ${ENTRY_ID}`, body: { units } });

describe('correcting a stock entry', () => {
  let world: EntryWorld;
  let variantId: string;
  beforeEach(async () => {
    world = new EntryWorld();
    variantId = world.variant('42');
    await world.add({ variantId, quantity: 100, price: 400 });
    world.activities.length = 0;
  });
  const onHand = () => world.shelf.get(variantId)?.onHand;
  const corrections = () => world.movements.slice(1);

  it('takes the units that never came off the shelf and names the entry, its price and what changed', async () => {
    expect(await world.correct(ENTRY_ID, 10)).toEqual({ units: 10 });

    expect(onHand()).toBe(10);
    expect(corrections()).toMatchObject([
      {
        ...{ reason: 'entry_corrected', direction: 'out', quantity: 90, unitCost: 400, isAlreadyPaid: false },
        item: { variantId, name: 'V42', sku: 'S42' },
        links: { locationId: '5' },
        corrects: { movementId: ENTRY_ID, recordedAt: new Date(0), units: -90, isAlreadyPaid: false },
      },
    ]);
    expect(world.activities).toMatchObject([{ action: ACTIVITY_ACTIONS.STOCK_ADJUSTED, reason: 'entry_corrected' }]);
  });

  it('goes on from what an earlier correction left, and writes nothing for the same number', async () => {
    await world.correct(ENTRY_ID, 10);
    await world.correct(ENTRY_ID, 12);

    expect(await world.correct(ENTRY_ID, 12)).toEqual({ units: 12 });

    expect(corrections().map(({ corrects }) => corrects?.units)).toEqual([-90, 2]);
    expect([onHand(), world.activities.length]).toEqual([12, 2]);
  });

  it.each([
    ['its own time', '1970-01-01T00:00:05.000Z', '1970-01-01T00:00:05.000Z'],
    ['the time of the entry when its clock is behind', '1969-12-31T23:59:57.000Z', '1970-01-01T00:00:00.000Z'],
  ])('is recorded at %s', async (_case, now, recordedAt) => {
    world.now = new Date(now);

    await world.correct(ENTRY_ID, 10);

    expect(world.movements.at(-1)?.recordedAt.toISOString()).toBe(recordedAt);
  });

  it('corrects a product that was deleted since', async () => {
    world.remove(variantId);

    await world.correct(ENTRY_ID, 10);

    expect(onHand()).toBe(10);
  });

  it('keeps that the goods were already paid for', async () => {
    const paid = world.variant('43');
    await world.addPaid({ variantId: paid, quantity: 5, price: 400 });

    await world.correct('2', 4);

    expect(world.movements.at(-1)).toMatchObject({ isAlreadyPaid: false, corrects: { isAlreadyPaid: true } });
  });

  it('needs no open location when a count left nothing to move', async () => {
    await world.adjust(world.itemOf(variantId).id, { delta: -90, reason: 'stock_count' });
    world.rows.changeLocation('5', { isOpen: false });

    await world.correct(ENTRY_ID, 10);

    expect(world.movements.at(-1)).toMatchObject({ direction: 'none', quantity: 0, links: { locationId: '5' } });
    expect(onHand()).toBe(10);
  });

  it('answers a repeated request with what stands, and refuses its key for another number', async () => {
    const first = requestOf('once', 10);
    await world.correct(ENTRY_ID, 10, first);

    expect(await world.correct(ENTRY_ID, 10, first)).toEqual({ units: 10 });
    await expect(world.correct(ENTRY_ID, 11, requestOf('once', 11))).rejects.toBeInstanceOf(IdempotencyKeyReusedError);

    expect(corrections()).toHaveLength(1);
  });

  it('refuses units that are gone, a closed location and an entry it does not know', async () => {
    const { id } = world.itemOf(variantId);
    await world.adjust(id, { delta: -90, reason: 'theft_or_loss' });
    await expect(world.correct(ENTRY_ID, 10)).rejects.toBeInstanceOf(NotEnoughOnShelfError);
    world.rows.changeLocation('5', { isOpen: false });
    await expect(world.correct(ENTRY_ID, 95)).rejects.toBeInstanceOf(LocationClosedError);
    await expect(world.correct('2', 10)).rejects.toBeInstanceOf(StockEntryNotFoundError);

    expect([onHand(), corrections().length]).toEqual([10, 1]);
  });
});
