import { describe, expect, it } from 'vitest';
import { loginStampOf } from '../../domain/login-stamp';
import { canAskAgain, canReuse, inDoubtOf, notAdoptedOf, provesNotFound, unansweredOf } from '../../domain/unanswered';
import { DispatchingCarrier } from '../fixtures/dispatching-carrier';

const AT = new Date('2026-12-22T10:00:00Z');
const parcelOf = (id: string, reference: string, callStartedAt: Date | null) => ({
  id,
  reference,
  callStartedAt,
  state: 'failed' as const,
  trackingNumber: null,
  foundNumber: null as string | null,
  neverSentAt: null as Date | null,
  ownOrderId: null as string | null,
  handledAt: null as Date | null,
});

describe('a parcel the carrier may already have (B1)', () => {
  it('is the newest failed one whose call is still marked', () => {
    const parcels = [parcelOf('3', 'c', null), parcelOf('2', 'b', AT), parcelOf('1', 'a', AT)];

    expect(unansweredOf(parcels)?.id).toBe('2');
  });

  it('is settled by a later parcel under the same reference', () => {
    const settled = unansweredOf([parcelOf('2', 'a', null), parcelOf('1', 'a', AT)]);

    expect(settled).toBeUndefined();
  });

  it('keeps its reference only with the same account and login, a carrier that can tell, and the same version', () => {
    const [finds, idempotent, neither] = [
      new DispatchingCarrier('finds'),
      new DispatchingCarrier('idempotent'),
      new DispatchingCarrier('neither'),
    ];
    const account = { id: '7', config: { user: 'one' }, credentialsVersion: 1 };
    const parcel = { carrierAccountId: '7', reasonDetail: null, foundNumber: null, loginStamp: loginStampOf(account) };

    expect([canAskAgain(finds), canAskAgain(idempotent), canAskAgain(neither), canAskAgain(undefined)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(canReuse(parcel, account, finds)).toBe(true);
    expect(canReuse(parcel, account, idempotent)).toBe(true);
    expect(canReuse(parcel, account, neither)).toBe(false);
    expect(canReuse(parcel, { ...account, id: '8' }, finds)).toBe(false);
    expect(canReuse({ ...parcel, reasonDetail: 'outdated' }, account, finds)).toBe(false);
    expect(canReuse(parcel, { ...account, credentialsVersion: 2 }, finds)).toBe(false);
    expect(canReuse(parcel, { ...account, config: { user: 'two' } }, idempotent)).toBe(false);
    expect(canReuse({ ...parcel, loginStamp: null }, account, finds)).toBe(false);
    expect(canReuse({ ...parcel, foundNumber: 'T-1' }, account, finds)).toBe(false);
  });
});

describe('what a parcel nobody confirmed is (D6138, D6141, D6142)', () => {
  const unknown = parcelOf('5', 'r1', AT);

  it.each([
    ['nobody knows whether the carrier has it', {}, 'in doubt'],
    ['a lookup found it', { foundNumber: 'T-1' }, 'not adopted'],
    ['someone said it was never sent', { neverSentAt: AT }, 'neither'],
    ['it was found after someone said it was never sent', { neverSentAt: AT, foundNumber: 'T-1' }, 'not adopted'],
    ['no call was started', { callStartedAt: null }, 'neither'],
    ['it has a number', { trackingNumber: 'T-1' }, 'neither'],
    ['it is being sent', { state: 'dispatching' as const }, 'neither'],
    ['an order of its own carries it', { foundNumber: 'T-1', ownOrderId: '9' }, 'neither'],
    ['someone dealt with it by hand', { foundNumber: 'T-1', handledAt: AT }, 'neither'],
  ])('when %s', (_name, change, expected) => {
    const parcels = [{ ...unknown, ...change }];

    const [inDoubt, notAdopted] = [inDoubtOf(parcels).length, notAdoptedOf(parcels).length];

    expect({ inDoubt, notAdopted }).toEqual({
      inDoubt: expected === 'in doubt' ? 1 : 0,
      notAdopted: expected === 'not adopted' ? 1 : 0,
    });
  });

  it('stays in doubt beside a later parcel of another reference, not of its own', () => {
    expect(inDoubtOf([parcelOf('6', 'r2', null), unknown])).toEqual([unknown]);
    expect(inDoubtOf([parcelOf('6', 'r1', null), unknown])).toEqual([]);
  });
});

describe('whether "not found" is proof (D6139)', () => {
  it.each([
    [undefined, false, false],
    ['every-parcel', true, true],
    ['all-but-exchanges', true, false],
  ] as const)('with %s', (notFoundIsProof, plain, exchange) => {
    const adapter = new DispatchingCarrier('finds', notFoundIsProof === undefined ? {} : { notFoundIsProof });

    expect(provesNotFound(adapter, { isExchange: false })).toBe(plain);
    expect(provesNotFound(adapter, { isExchange: true })).toBe(exchange);
  });
});
