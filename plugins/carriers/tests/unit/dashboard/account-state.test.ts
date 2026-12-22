import { describe, expect, it } from 'vitest';
import { accountStateOf, priceSyncStateOf } from '../../../dashboard/model/account-state';

const AT = '2026-12-22T10:00:00.000Z';

describe('the state shown on an account', () => {
  it('says "not checked" until a check succeeds, and lets a refused sign-in outweigh it', () => {
    expect(accountStateOf({ status: 'active', credentialsUnchecked: true })).toBe('unchecked');
    expect(accountStateOf({ status: 'active', credentialsUnchecked: false })).toBe('active');
    expect(accountStateOf({ status: 'active' })).toBe('active');
    expect(accountStateOf({ status: 'auth_failed', credentialsUnchecked: true })).toBe('auth-failed');
  });

  it('gives the price line its reason, else how far the sync is, and nothing to a carrier without prices', () => {
    expect(priceSyncStateOf({})).toBeNull();
    expect(priceSyncStateOf({ priceSync: { syncedAt: null, problem: null, pending: true } })).toBe('pending');
    expect(priceSyncStateOf({ priceSync: { syncedAt: null, problem: null, pending: false } })).toBe('never');
    expect(priceSyncStateOf({ priceSync: { syncedAt: AT, problem: null, pending: false } })).toBe('synced');
    expect(priceSyncStateOf({ priceSync: { syncedAt: AT, problem: 'unused', pending: false } })).toBe('unused');
  });
});
