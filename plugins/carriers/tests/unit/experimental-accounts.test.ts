import { CARRIER_ACCOUNT_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { loginStampOf } from '../../domain/login-stamp';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';
import { canReuse } from '../../domain/unanswered';
import { FAKE_FORM } from '../fixtures/fake-carrier';
import { accountsWorld, CONNECT, SCOPE } from './accounts-world';

describe('an experimental carrier (D5403, D5404)', () => {
  it('is refused while its flag is off, before the form is read and before any credential leaves', async () => {
    // Arrange
    const world = accountsWorld({ experimental: true });
    world.state.isOpen = false;

    // Act
    const connecting = world.service.connect(SCOPE, { ...CONNECT, fields: {} }, 'en');

    // Assert
    await expect(connecting).rejects.toMatchObject({ code: C.SYSTEM_UNAVAILABLE });
    expect([world.adapter.checked.length, world.accounts.size, world.secrets.size]).toEqual([0, 0, 0]);
  });

  it('connects while the flag is on, asked for the business of the request', async () => {
    // Arrange
    const world = accountsWorld({ experimental: true });

    // Act
    await world.service.connect(SCOPE, CONNECT, 'en');

    // Assert
    expect(world.accounts.size).toBe(1);
    expect(world.gated).toEqual([SCOPE.businessId]);
  });

  it('takes no new credential once the flag is off, but can still be edited and removed', async () => {
    // Arrange
    const world = accountsWorld({ experimental: true });
    const id = await world.service.connect(SCOPE, CONNECT, 'en');
    world.state.isOpen = false;

    // Act
    const renewing = world.service.update(SCOPE, id, { fields: { token: 'token-two' } });

    // Assert
    await expect(renewing).rejects.toMatchObject({ code: C.SYSTEM_UNAVAILABLE });
    expect([world.adapter.checked.length, world.secrets.get(id)]).toEqual([1, { token: 'token-one' }]);
    await world.service.update(SCOPE, id, { name: 'North', fields: { branch: 'north' } });
    expect(world.accounts.get(id)?.name).toBe('North');
    await world.service.delete(SCOPE, id);
    expect(world.accounts.size).toBe(0);
  });

  it('stores a secret that only signs webhooks with the flag off, as the same login', async () => {
    // Arrange
    const form = FAKE_FORM.map((field) =>
      field.key === 'webhookSecret' ? { ...field, signsWebhooksOnly: true as const } : field,
    );
    const world = accountsWorld({ experimental: true, form });
    const id = await world.service.connect(SCOPE, CONNECT, 'en');
    const before = world.accounts.get(id) as CarrierAccountRecord;
    const unanswered = {
      carrierAccountId: id,
      loginStamp: loginStampOf(before),
      reasonDetail: null,
      foundNumber: null,
    };
    world.state.isOpen = false;

    // Act
    await world.service.update(SCOPE, id, { fields: { webhookSecret: 'hook-one' } });

    // Assert
    const after = world.accounts.get(id) as CarrierAccountRecord;
    expect(world.secrets.get(id)).toEqual({ token: 'token-one', webhookSecret: 'hook-one' });
    expect([after.credentialsVersion, world.adapter.checked.length]).toEqual([before.credentialsVersion, 1]);
    // A create the carrier never answered is still asked for under its own reference, not made again (B1).
    const asksAgain = Object.assign(world.adapter, { findParcel: () => Promise.resolve(null) });
    expect(canReuse(unanswered, after, asksAgain)).toBe(true);
  });

  it('never asks the gate for a confirmed carrier', async () => {
    // Arrange
    const world = accountsWorld();
    world.state.isOpen = false;

    // Act
    const id = await world.service.connect(SCOPE, CONNECT, 'en');
    await world.service.update(SCOPE, id, { fields: { token: 'token-two' } });

    // Assert
    expect(world.gated).toEqual([]);
  });
});
