import { DOMAIN_EVENT_NAMES } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import type { NewCollection } from '../../domain/collections/collection';
import { CollectionRecordedOutbox } from '../../infrastructure/collections/collection-recorded.outbox';
import { CALLER } from '../fakes/wallet-world';

const AT = new Date('2026-12-20T10:00:00.000Z');
const ORDER = { id: '7', storeId: '5', orderNumber: '#7', amount: 7_000, endedAt: AT, endId: '77' };
const COLLECTION: NewCollection = {
  ...{ carrierAccountId: '8', walletId: '6', orders: [ORDER], unpaidOrderIds: new Set(), isOpeningBalance: false },
  ...{ coveredAmount: 7_000, charges: 200, expectedAmount: 6_800, receivedAmount: 6_700, difference: -100 },
  ...{ lines: [{ category: 'other', amount: -100 }], note: 'at the desk', actorId: 3, createdAt: AT },
};

describe('the event of a recorded payout', () => {
  it('tells all of its figures, and neither its note nor who recorded it', async () => {
    const add = vi.fn(() => Promise.resolve());

    await new CollectionRecordedOutbox({ add } as never).recorded(CALLER.scope, '9', COLLECTION);

    expect(add).toHaveBeenCalledExactlyOnceWith(CALLER.scope, {
      topic: DOMAIN_EVENT_NAMES.CarrierCollectionRecorded,
      aggregateId: '9',
      payload: {
        ...{ collectionId: '9', carrierAccountId: '8', walletId: '6', coveredAmount: 7_000, charges: 200 },
        ...{ expectedAmount: 6_800, receivedAmount: 6_700, difference: -100, differenceCategory: 'other' },
        ...{ orderCount: 1, isOpeningBalance: false, recordedAt: AT.toISOString() },
      },
    });
  });
});
