import { CARRIER_ACCOUNT_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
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
