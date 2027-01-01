import type { DispatchReason } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type PreflightFacts, refusalOf } from '../../domain/preflight';

const READY: PreflightFacts = {
  status: 'Confirmed',
  phoneE164: '+213555000001',
  accountStatus: 'active',
  hasAdapter: true,
  connectOnly: false,
  exchangeBlocked: false,
  wilayaKnown: true,
  communeKnown: true,
  stockShort: false,
  locationShort: false,
  locationInDoubt: false,
  resendNotAllowed: false,
  unanswered: false,
};

describe('dispatch preflight (D5112)', () => {
  it('lets a ready order go', () => {
    expect(refusalOf(READY)).toBeNull();
  });

  it.each<[DispatchReason, Partial<PreflightFacts>]>([
    ['notConfirmed', { status: 'Pending' }],
    ['notConfirmed', { status: 'Shipped' }],
    ['carrierUnavailable', { hasAdapter: false }],
    ['carrierNotReady', { connectOnly: true }],
    ['carrierAuthFailed', { accountStatus: 'auth_failed' }],
    ['exchangeUnavailable', { exchangeBlocked: true }],
    ['wrongPhone', { phoneE164: '+21312' }],
    ['provinceUnavailable', { wilayaKnown: false, communeKnown: false }],
    ['townUnavailable', { communeKnown: false }],
    ['stockShort', { stockShort: true, locationShort: true }],
    ['locationShort', { locationShort: true }],
    ['locationInDoubt', { locationInDoubt: true, unanswered: true }],
    ['resendNotAllowed', { resendNotAllowed: true, unanswered: true }],
    ['carrierNoAnswer', { unanswered: true }],
  ])('refuses %s for %o', (reason, facts) => {
    expect(refusalOf({ ...READY, ...facts })).toBe(reason);
  });

  it('names the status first, whatever else is wrong', () => {
    expect(refusalOf({ ...READY, status: 'Cancelled', hasAdapter: false, stockShort: true })).toBe('notConfirmed');
  });
});
