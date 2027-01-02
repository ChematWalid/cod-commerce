import { describe, expect, it } from 'vitest';
import type { CarrierCallFailure } from '../../application/carrier-calls';
import { OUTDATED_DETAIL, TAKEOVER_SETTLED_AFTER_MS } from '../../domain/constants';
import type { TakeoverPorts } from '../../application/parcel-takeover.service';
import { OwnOrderFailedError } from '../../domain/errors';
import { loginStampOf } from '../../domain/login-stamp';
import type { ParcelRecord } from '../../domain/parcel';
import { hashOf, parcelInputOf } from '../../domain/parcel-input';
import { SCOPE } from './accounts-world';
import { ACCOUNT, type Given, LOGIN, NOW, ORDER, OTHER, PARCEL, REPORTED, takeoverOf } from './takeover-world';

describe('ParcelTakeoverService, a reported number we do not know (issue 662)', () => {
  it('takes over the parcel the carrier answers with that number', async () => {
    const { service, taken, told } = takeoverOf();

    const heard = await service.byNumbers(SCOPE, '9', REPORTED);

    expect(heard).toBe('done');
    expect(taken).toEqual([expect.objectContaining({ trackingNumber: 'T-1', outdated: false })]);
    expect(told).toEqual(['taken']);
  });

  it('takes over a parcel the carrier answers with another number too', async () => {
    const { service, taken, words } = takeoverOf();

    await service.byNumbers(SCOPE, '9', OTHER);

    expect({ taken: taken.length, words }).toEqual({ taken: 1, words: ['answered'] });
  });

  it('notes a parcel the carrier does not have, so unknown numbers do not ask again at once', async () => {
    const { service, asked } = takeoverOf({ number: null });

    await service.byNumbers(SCOPE, '9', OTHER);

    expect(asked).toEqual(['5']);
  });

  it('asks nothing for a number we know', async () => {
    const { service, adapter } = takeoverOf({ known: [{ ...PARCEL, trackingNumber: 'T-1' }] });

    await service.byNumbers(SCOPE, '9', REPORTED);

    expect(adapter.finds).toBe(0);
  });

  it('asks nothing, and hears nothing again, for a number somebody dealt with by hand', async () => {
    const { service, adapter, told } = takeoverOf({ handled: ['T-1'], left: [PARCEL] });

    const heard = await service.byNumbers(SCOPE, '9', REPORTED);

    expect([heard, adapter.finds, told]).toEqual(['done', 0, []]);
  });

  it.each<CarrierCallFailure>([
    { kind: 'no_answer' },
    { kind: 'bucket_empty', retryAfterSeconds: 3 },
    { kind: 'auth' },
  ])('hears the report again while a parcel could not be asked about (%j)', async (failure) => {
    const { service, asked, givenBack } = takeoverOf({ failure, left: [PARCEL] });

    expect(await service.byNumbers(SCOPE, '9', REPORTED)).toBe('unanswered');
    const reachedCarrier = failure.kind !== 'bucket_empty';
    expect({ asked, givenBack }).toEqual({
      asked: reachedCarrier ? ['5'] : [],
      givenBack: reachedCarrier ? [] : ['5'],
    });
  });

  it('asks nothing without a turn, and hears the report again', async () => {
    const { service, adapter, asked } = takeoverOf({ hasTurn: false, left: [PARCEL] });

    expect(await service.byNumbers(SCOPE, '9', REPORTED)).toBe('unanswered');
    expect([adapter.finds, asked]).toEqual([0, []]);
  });

  it('is done with a number once every parcel it may be of was asked about', async () => {
    const { service } = takeoverOf({ number: null });

    expect(await service.byNumbers(SCOPE, '9', OTHER)).toBe('done');
  });

  it('records a moving parcel of an older version, and says so', async () => {
    const { service, taken, told } = takeoverOf({ row: { inputHash: 'an earlier version' } });

    await service.byNumbers(SCOPE, '9', REPORTED);

    expect(taken).toEqual([expect.objectContaining({ outdated: true })]);
    expect(told).toEqual(['taken_outdated']);
  });
});

describe('ParcelTakeoverService, the timed check (issue 662)', () => {
  it('takes over a parcel of the current order and notes it was asked', async () => {
    const { service, taken, asked } = takeoverOf();

    expect(await service.runDue()).toEqual({ checked: 1, failed: 0 });

    expect(taken).toHaveLength(1);
    expect(asked).toEqual(['5']);
  });

  it.each([{ inputHash: 'an earlier version' }, { reasonDetail: OUTDATED_DETAIL }])(
    'takes over a parcel of an older version with its notice (%j)',
    async (row) => {
      const { service, taken, told } = takeoverOf({ row });

      await service.runDue();

      expect(taken).toEqual([expect.objectContaining({ outdated: true })]);
      expect(told).toEqual(['taken_outdated']);
    },
  );

  it.each([
    ['tells once of a parcel its order cannot follow', true, ['not_adopted']],
    ['stays silent about one it told of before', false, []],
  ])('%s', async (_name, isNewlyFound, expected) => {
    const { service, told } = takeoverOf({ adoption: { kind: 'notAdopted', isNewlyFound, isNoteOnly: false } });

    await service.runDue();

    expect(told).toEqual(expected);
  });

  it('tells which order was made for a parcel its own could not follow', async () => {
    const adoption = { kind: 'ownOrder', codOrderId: '2001', orderNumber: '#9', shortVariantIds: [] } as const;
    const { service, told } = takeoverOf({ adoption });

    await service.runDue();

    expect(told).toEqual(['own_order']);
  });

  it('only notes the parcel when its order could not be made, and reports the fault', async () => {
    const noteOnly: (boolean | undefined)[] = [];
    const failing = (ports: TakeoverPorts): Partial<TakeoverPorts> => ({
      doubts: {
        ...ports.doubts,
        carrierHasIt: (_scope, id, { isNoteOnly }) => {
          noteOnly.push(isNoteOnly);
          return isNoteOnly === true
            ? Promise.resolve({ kind: 'notAdopted', isNewlyFound: true, isNoteOnly })
            : Promise.reject(new OwnOrderFailedError({ id, businessId: '1' }, new TypeError('no stock level')));
        },
      },
    });
    const { service, told } = takeoverOf({ ports: failing });

    expect(await service.runDue()).toEqual({ checked: 1, failed: 0 });

    expect(noteOnly).toEqual([false, true]);
    expect(told).toEqual(['TypeError', 'not_adopted']);
  });

  const LONG_AGO = new Date(NOW.getTime() - TAKEOVER_SETTLED_AFTER_MS);
  const SURE = { number: null, capabilities: { notFoundIsProof: 'every-parcel' } } as const;
  const SURE_ROW = { callStartedAt: LONG_AGO, loginStamp: loginStampOf(LOGIN) };
  const EXCHANGE = { originalId: '900', isCurrent: true, goodsValue: 900 };

  it('settles a parcel the carrier proves it does not have', async () => {
    const { service, settled, told } = takeoverOf({ ...SURE, row: SURE_ROW });

    await service.runDue();

    expect({ settled, told }).toEqual({ settled: ['5 by carrier'], told: ['none'] });
  });

  it.each<[string, Given]>([
    ['too early', { ...SURE, row: { ...SURE_ROW, callStartedAt: new Date(LONG_AGO.getTime() + 1) } }],
    ['another login', { ...SURE, row: { ...SURE_ROW, loginStamp: 'another' } }],
    ['a carrier that declares nothing', { number: null, row: SURE_ROW }],
    [
      'an exchange where only plain parcels are proof',
      {
        ...{ number: null, row: SURE_ROW, exchange: EXCHANGE },
        capabilities: { notFoundIsProof: 'all-but-exchanges' },
      },
    ],
    ['an outage', { ...SURE, row: SURE_ROW, failure: { kind: 'no_answer' } }],
    ['a refused login', { ...SURE, row: SURE_ROW, failure: { kind: 'auth' } }],
    ['a later parcel of its reference', { ...SURE, row: SURE_ROW, later: { ...PARCEL, id: '6' } }],
  ])('settles nothing on what is no proof: %s', async (_name, given) => {
    const { service, settled } = takeoverOf(given);

    await service.runDue();

    expect(settled).toEqual([]);
  });

  it('takes over a cancelled exchange whose planned return was voided since, as it was sent', async () => {
    const exchange = { originalId: '900', isCurrent: true, goodsValue: 900 };
    const original = {
      ...{ ...PARCEL, id: '4', codOrderId: '900', reference: 'r0', trackingNumber: 'T-0' },
      ...{ state: 'dispatched', trackingStatus: 'delivered', callStartedAt: null },
    } as ParcelRecord;
    const goods = { productId: null, label: 'Scarf', quantity: 1 };
    const sent = parcelInputOf({
      reference: 'r1',
      order: { ...ORDER, exchange },
      account: ACCOUNT,
      products: new Map(),
      exchange: { parcel: { reference: 'r0', trackingNumber: 'T-0' } as never, returned: [goods], goodsValue: 900 },
    });
    const { service, taken } = takeoverOf({
      ...{ exchange, original, row: { inputHash: hashOf(sent) } },
      // Its return is void: the goods are told only to who asks for what was sent.
      returnedGoods: { of: (_scope, _store, { asSent }) => Promise.resolve(asSent === true ? [goods] : []) },
    });

    await service.runDue();

    expect(taken).toEqual([expect.objectContaining({ outdated: false })]);
  });

  it('leaves a parcel the carrier does not have as it was', async () => {
    const { service, taken } = takeoverOf({ number: null });

    await service.runDue();

    expect(taken).toEqual([]);
  });

  it.each<CarrierCallFailure>([{ kind: 'breaker_open' }, { kind: 'bucket_empty', retryAfterSeconds: 3 }])(
    'reaches the 51st parcel although the 50 before it could not be asked about (%j)',
    async (failure) => {
      // Arrange: 50 parcels of an account that takes no call, then one of an account that does
      const lookupAt = new Map(Array.from({ length: 51 }, (_, index) => [String(index + 1), 0]));
      const reached: string[] = [];
      // Each parcel is the only one of its own order.
      const parcelOf = (id: string) => ({
        ...PARCEL,
        id,
        codOrderId: id,
        carrierAccountId: id === '51' ? 'up' : 'down',
      });
      const { service } = takeoverOf({
        ports: (ports) => ({
          parcels: {
            ...ports.parcels,
            find: (_scope, id) => Promise.resolve(parcelOf(id)),
            ofOrders: (_scope, ids) => Promise.resolve(ids.map(parcelOf)),
          },
          unconfirmed: {
            ...ports.unconfirmed,
            asked: (_scope, id) => (lookupAt.set(id, 1), Promise.resolve()),
          },
          due: {
            unconfirmedDue: ({ limit }) => {
              const oldest = [...lookupAt].sort(([, a], [, b]) => a - b).slice(0, limit);
              return Promise.resolve(oldest.map(([id]) => ({ id, businessId: SCOPE.businessId })));
            },
          },
          calls: {
            call: (scope, accountId, work) => {
              if (accountId === 'down') return Promise.resolve({ ok: false, failure });
              reached.push(accountId);
              return ports.calls.call(scope, accountId, work);
            },
          },
        }),
      });

      // Act
      await service.runDue();
      await service.runDue();

      // Assert
      expect(reached).toEqual(['up']);
    },
  );

  it('leaves a parcel without a turn due, so the next run asks about it', async () => {
    const { service, adapter, asked } = takeoverOf({ hasTurn: false });

    await service.runDue();

    expect([adapter.finds, asked]).toEqual([0, []]);
  });

  it('notes a parcel as asked when the lookup throws, so it does not stay first', async () => {
    const { service, asked } = takeoverOf({
      ports: () => ({ calls: { call: () => Promise.reject(new TypeError('boom')) } }),
    });

    expect(await service.runDue()).toEqual({ checked: 0, failed: 1 });

    expect(asked).toEqual(['5']);
  });
});
