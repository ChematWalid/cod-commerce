import { describe, expect, it } from 'vitest';
import { accountStateOf, priceSyncStateOf, savedMessageOf } from '../../../dashboard/model/account-state';
import { webhookAddressOf } from '../../../dashboard/model/webhook-address';

const AT = '2026-12-22T10:00:00.000Z';

describe('the state shown on an account', () => {
  it('says "not checked" until a check succeeds, and lets a refused sign-in outweigh it', () => {
    expect(accountStateOf({ status: 'active', credentialsUnchecked: true })).toBe('unchecked');
    expect(accountStateOf({ status: 'active', credentialsUnchecked: false })).toBe('active');
    expect(accountStateOf({ status: 'active' })).toBe('active');
    expect(accountStateOf({ status: 'auth_failed', credentialsUnchecked: true })).toBe('auth-failed');
  });

  it('says an account of a carrier no parcel can be sent with yet is just that', () => {
    const account = { status: 'active', credentialsUnchecked: true, connectOnly: true } as const;

    expect(accountStateOf(account)).toBe('connect-only');
    expect(savedMessageOf('carriers.toast-saved')(account)).toEqual({ id: 'carriers.toast-saved-connect-only' });
  });

  it('gives the price line its reason, else how far the sync is, and nothing to a carrier without prices', () => {
    expect(priceSyncStateOf({})).toBeNull();
    expect(priceSyncStateOf({ priceSync: { syncedAt: null, problem: null, pending: true } })).toBe('pending');
    expect(priceSyncStateOf({ priceSync: { syncedAt: null, problem: null, pending: false } })).toBe('never');
    expect(priceSyncStateOf({ priceSync: { syncedAt: AT, problem: null, pending: false } })).toBe('synced');
    expect(priceSyncStateOf({ priceSync: { syncedAt: AT, problem: 'unused', pending: false } })).toBe('unused');
  });

  it('tells a save apart from one whose sign-in could not be checked', () => {
    // Arrange
    const message = savedMessageOf('carriers.toast-connected', { name: 'Yalidine' });

    // Act and assert
    const values = { name: 'Yalidine' };
    expect(message({ credentialsUnchecked: false })).toEqual({ id: 'carriers.toast-connected', values });
    expect(message({ credentialsUnchecked: true })).toEqual({ id: 'carriers.toast-connected-unchecked', values });
    expect(savedMessageOf('carriers.toast-saved')(undefined)).toEqual({ id: 'carriers.toast-saved' });
  });

  it('gives the webhook address of an account that has one', () => {
    const api = 'https://api.example.dz';

    expect(webhookAddressOf(api, { system: 'yalidine', webhookKey: 'k1' })).toBe(`${api}/webhooks/yalidine/k1`);
    expect(webhookAddressOf(api, { system: 'yalidine', webhookKey: null })).toBeNull();
  });
});
