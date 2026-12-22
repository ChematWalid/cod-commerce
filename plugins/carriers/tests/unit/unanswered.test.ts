import { describe, expect, it } from 'vitest';
import { loginStampOf } from '../../domain/login-stamp';
import { canAskAgain, canReuse, unansweredOf } from '../../domain/unanswered';
import { DispatchingCarrier } from '../fixtures/dispatching-carrier';

const AT = new Date('2026-12-22T10:00:00Z');
const parcelOf = (id: string, reference: string, callStartedAt: Date | null) => ({
  id,
  reference,
  callStartedAt,
  state: 'failed' as const,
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
    const parcel = { carrierAccountId: '7', reasonDetail: null, loginStamp: loginStampOf(account) };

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
  });
});
