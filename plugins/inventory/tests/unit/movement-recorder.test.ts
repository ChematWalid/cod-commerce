import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { MovementRecorder } from '../../application/movement-recorder.service';
import {
  MovementNotAllowedError,
  MovementPlaceRequiredError,
  StockItemNotFoundError,
  StockTransactionRequiredError,
} from '../../domain/errors';
import { wholeCounts } from '../fakes/bucket-counts';
import { NOTHING_ASKED } from '../fakes/count-books';
import type { MovementDraft, RecordedMovement } from '../../domain/ports/movement-recorder.port';

const scope = { businessId: toBusinessId('7') };
const COUNTS = 6;
const NOW = new Date('2026-12-28T10:00:00.000Z');
const received: MovementDraft = {
  item: { storeId: '5', variantId: '42', name: 'Kaftan', sku: 'KAF-1' },
  bucket: 'shelf',
  direction: 'in',
  quantity: 3,
  reason: 'received',
  unitCost: 900,
  links: { locationId: '5' },
  actorId: 1,
};

interface World {
  readonly inTransaction?: boolean;
  readonly hasItem?: boolean;
  readonly isCounted?: boolean;
  readonly sellable?: number;
}

function recorderOver({ inTransaction = true, hasItem = true, isCounted = true, sellable = 5 }: World = {}) {
  const writes: unknown[] = [];
  const recorder = new MovementRecorder({
    basis: NOTHING_ASKED,
    items: {
      has: () => Promise.resolve(hasItem),
      countsOf: () => Promise.resolve(wholeCounts(COUNTS)),
      changeDamaged: (_scope, { variantId }, change) => {
        writes.push(['damaged', variantId, change]);
        return Promise.resolve();
      },
      mended: (_scope, { variantId }, { locationId, units }) => {
        writes.push(['mended', variantId, locationId, units]);
        return Promise.resolve();
      },
      counted: (_scope, { variantId }, part) => {
        writes.push(['counted', variantId, part]);
        return Promise.resolve();
      },
    },
    shelf: {
      variantOf: () => Promise.resolve({ productId: '8', isCounted }),
      change: (_scope, variantId, change) => {
        writes.push(['shelf', variantId, change]);
        return Promise.resolve({ before: sellable, after: sellable + change });
      },
    },
    places: {
      change: (_store, variantId, locationId, change) => {
        writes.push(['place', variantId, locationId, change]);
        return Promise.resolve();
      },
    },
    storefront: {
      changed: () => Promise.reject(new Error('a movement neither starts nor stops counting')),
      stockChanged: (_scope, storeId, changes) => {
        writes.push(['told', storeId, changes]);
        return Promise.resolve();
      },
    },
    journal: {
      inTransaction: () => inTransaction,
      append: (_scope, movement) => {
        writes.push(['journal', movement]);
        return Promise.resolve();
      },
    },
    events: {
      recorded: (_scope, movement) => {
        writes.push(['event', movement]);
        return Promise.resolve();
      },
    },
    signals: {
      recorded: (_scope, movement) => {
        writes.push(['signal', movement]);
        return Promise.resolve();
      },
    },
    nextId: () => '99',
    now: () => NOW,
  });
  return { recorder, writes };
}

describe('recording a stock movement', () => {
  it('changes the shelf, then writes one journal row, one event and one signal of the same movement', async () => {
    const { recorder, writes } = recorderOver();

    await recorder.record(scope, received);

    const movement: RecordedMovement = {
      ...received,
      ...{ isAlreadyPaid: false, shelfCounts: COUNTS, id: '99', productId: '8', recordedAt: NOW },
    };
    expect(writes).toEqual([
      ['shelf', '42', 3],
      ['place', '42', '5', 3],
      ['told', '5', [{ productId: '8', variantId: '42', before: 5, after: 8 }]],
      ['journal', movement],
      ['event', movement],
      ['signal', movement],
    ]);
  });

  it.each([
    ['received at a price', {}, true],
    ['received without a price', { unitCost: null }, false],
    ['received for nothing', { unitCost: 0 }, false],
    ['a first count of 0', { quantity: 0, direction: 'none' }, false],
    ['a stock count', { reason: 'stock_count' }, false],
  ] as const)(
    'keeps that goods were already paid for only where a purchase would be booked: %s',
    async (_case, change, isKept) => {
      const { recorder, writes } = recorderOver();

      await recorder.record(scope, { ...received, isAlreadyPaid: true, ...change });

      const written = writes.filter((write) => ['journal', 'event'].includes((write as [string])[0]));
      expect(written).toEqual([
        ['journal', expect.objectContaining({ isAlreadyPaid: isKept })],
        ['event', expect.objectContaining({ isAlreadyPaid: isKept })],
      ]);
    },
  );

  it.each([
    ['units leave', { direction: 'out', reason: 'theft_or_loss' }, [{ before: 5, after: 2 }]],
    ['units arrive', {}, [{ before: 5, after: 8 }]],
    ['one side of a transfer', { direction: 'out', reason: 'transfer' }, []],
    ['the other side', { reason: 'transfer', links: { locationId: '6' } }, []],
    ['goods an order held leave', { direction: 'out', reason: 'order_dispatched' }, []],
  ] as const)(
    'passes on what was left before and after, only when the total moves: %s',
    async (_case, change, told) => {
      const { recorder, writes } = recorderOver();

      await recorder.record(scope, { ...received, ...change });

      expect(writes.filter((write) => (write as unknown[])[0] === 'told')).toEqual(
        told.map((units) => ['told', '5', [{ productId: '8', variantId: '42', ...units }]]),
      );
    },
  );

  it.each([
    ['stock_count', { quantity: 0, direction: 'none' }, true],
    ['stock_count', {}, true],
    ['correction', {}, true],
    ['received', {}, false],
    ['theft_or_loss', {}, false],
    ['entry_corrected', {}, false],
    ['entry_corrected', { quantity: 0, direction: 'none' }, false],
    ['return_restocked', {}, false],
  ] as const)('remembers that "%s" says what is on the shelf: %j, %s', async (reason, change, isCount) => {
    const { recorder, writes } = recorderOver();

    await recorder.record(scope, { ...received, reason, ...change });

    expect(writes.filter((write) => (write as unknown[])[0] === 'counted')).toEqual(
      isCount ? [['counted', '42', { locationId: '5' }]] : [],
    );
  });

  it.each([
    ['units received at a price', {}, COUNTS],
    ['units received without a price', { unitCost: null }, COUNTS],
    ['a first count of 0', { quantity: 0, direction: 'none' }, null],
    ['units counted', { reason: 'stock_count' }, null],
    ['units of a return', { reason: 'return_restocked' }, null],
    ['a corrected entry', { reason: 'entry_corrected' }, null],
  ] as const)('keeps how often the shelf was counted before %s: %j, %s', async (_case, change, shelfCounts) => {
    const { recorder, writes } = recorderOver();

    await recorder.record(scope, { ...received, ...change });

    expect(writes).toContainEqual(['journal', expect.objectContaining({ shelfCounts })]);
  });

  it('keeps the moment its caller gives two movements of one act', async () => {
    const { recorder, writes } = recorderOver();
    const recordedAt = new Date('2026-12-28T09:59:59.000Z');

    await recorder.record(scope, { ...received, recordedAt });

    expect(writes).toContainEqual(['journal', expect.objectContaining({ recordedAt })]);
  });

  it('remembers a count of every location', async () => {
    const { recorder, writes } = recorderOver();

    await recorder.record(scope, { ...received, reason: 'stock_count' }, { countsEveryLocation: true });

    expect(writes).toContainEqual(['counted', '42', 'every-location']);
  });

  it.each([
    ['put back on the shelf by hand', { reason: 'damaged', direction: 'in' }, [['mended', '42', '5', 3]]],
    ['found broken', { reason: 'damaged', direction: 'out' }, []],
    ['of a return that never happened', { reason: 'return_reversed', direction: 'out' }, []],
  ] as const)('remembers damaged units %s', async (_case, change, expected) => {
    const { recorder, writes } = recorderOver();

    await recorder.record(scope, { ...received, ...change });

    expect(writes.filter((write) => (write as unknown[])[0] === 'mended')).toEqual(expected);
  });

  it('changes the damaged units and not the shelf', async () => {
    const { recorder, writes } = recorderOver();

    await recorder.record(scope, { ...received, reason: 'damaged', bucket: 'damaged' });

    expect(writes).toEqual([
      ['damaged', '42', 3],
      ['journal', expect.anything()],
      ['event', expect.anything()],
      ['signal', expect.anything()],
    ]);
  });

  it.each([
    ['goods that left', { reason: 'order_dispatched', direction: 'out' }],
    ['goods that came back undispatched', { reason: 'dispatch_cancelled' }],
    ['a corrected purchase', { reason: 'entry_corrected', direction: 'none', quantity: 0 }],
    ['units a carrier lost', { reason: 'parcel_lost', bucket: 'carrier', direction: 'out' }],
  ] as const)('journals %s of a variant that is no longer counted, without a count', async (_case, change) => {
    const { recorder, writes } = recorderOver({ isCounted: false });

    await recorder.record(scope, { ...received, ...change });

    expect(writes.map((write) => (write as unknown[])[0])).toEqual(['journal', 'event', 'signal']);
  });

  it.each([
    ['a movement its reason does not allow', {}, { bucket: 'carrier' }, MovementNotAllowedError],
    ['a variant that has no inventory in that store', { hasItem: false }, {}, StockItemNotFoundError],
    ['a variant that is no longer counted', { isCounted: false }, {}, StockItemNotFoundError],
    ['damaged goods of one', { isCounted: false }, { reason: 'damaged', bucket: 'damaged' }, StockItemNotFoundError],
    [
      'corrected units of one',
      { isCounted: false },
      { reason: 'entry_corrected', direction: 'out' },
      StockItemNotFoundError,
    ],
    ['units that name no location', {}, { links: {} }, MovementPlaceRequiredError],
    [
      'a count that names no location',
      {},
      { links: {}, reason: 'stock_count', direction: 'none', quantity: 0 },
      MovementPlaceRequiredError,
    ],
    ['a caller outside a transaction', { inTransaction: false }, {}, StockTransactionRequiredError],
  ] as const)('writes nothing for %s', async (_case, world, change, refusal) => {
    const { recorder, writes } = recorderOver(world);

    await expect(recorder.record(scope, { ...received, ...change })).rejects.toBeInstanceOf(refusal);

    expect(writes).toEqual([]);
  });
});
