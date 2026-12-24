import { CARRIER_ACCOUNT_ERROR_CODES as C, CarrierNoAnswerError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { accountsWorld, CONNECT, SCOPE } from './accounts-world';

const cannotSay = () => Promise.reject(new CarrierNoAnswerError());

describe('credentials the carrier could not check', () => {
  it('are saved and marked, until new ones are accepted', async () => {
    // Arrange: a 403 reaches the check as "no usable answer"
    const world = accountsWorld();
    world.adapter.onCheck = cannotSay;

    // Act and assert
    const id = await world.service.connect(SCOPE, CONNECT, 'en');
    expect(world.accounts.get(id)?.credentialsUnchecked).toBe(true);
    await world.service.update(SCOPE, id, { name: 'North', fields: { branch: 'north' } });
    expect(world.accounts.get(id)?.credentialsUnchecked).toBe(true);

    // Act and assert
    world.adapter.onCheck = () => Promise.resolve();
    await world.service.update(SCOPE, id, { fields: { token: 'token-two' } });
    expect(world.accounts.get(id)?.credentialsUnchecked).toBe(false);
  });

  it('mark an account that was checked before, when new ones could not be', async () => {
    // Arrange
    const world = accountsWorld();
    const id = await world.service.connect(SCOPE, CONNECT, 'en');
    expect(world.accounts.get(id)?.credentialsUnchecked).toBe(false);

    // Act
    world.adapter.onCheck = cannotSay;
    await world.service.update(SCOPE, id, { fields: { token: 'token-two' } });

    // Assert
    expect(world.accounts.get(id)?.credentialsUnchecked).toBe(true);
  });
});

describe('when the prices of an account are due', () => {
  it('is at once after a connect, a changed field and a request, and not after a new name', async () => {
    // Arrange
    const world = accountsWorld({ prices: true });
    const id = await world.service.connect(SCOPE, CONNECT, 'en');
    const isDue = () => (world.accounts.get(id)?.pricesDueAt ?? null) !== null;
    const settle = () => {
      const account = world.accounts.get(id);
      if (account !== undefined) world.accounts.set(id, { ...account, pricesDueAt: null, pricesProblem: 'auth' });
    };

    // Act and assert
    expect(isDue()).toBe(true);
    settle();
    await world.service.update(SCOPE, id, { name: 'North' });
    expect(isDue()).toBe(false);
    await world.service.update(SCOPE, id, { fields: { branch: 'north' } });
    expect(isDue()).toBe(true);
    settle();
    await world.service.requestPriceSync(SCOPE, id);
    expect(isDue()).toBe(true);
    expect(world.accounts.get(id)?.pricesProblem).toBeNull();
  });

  it('is never for a carrier that gives no prices', async () => {
    // Arrange
    const world = accountsWorld();

    // Act
    const id = await world.service.connect(SCOPE, CONNECT, 'en');

    // Assert
    expect(world.accounts.get(id)?.pricesDueAt).toBeNull();
    await expect(world.service.requestPriceSync(SCOPE, id)).rejects.toMatchObject({ code: C.SYSTEM_UNAVAILABLE });
    await expect(world.service.requestPriceSync(SCOPE, '404')).rejects.toMatchObject({ code: C.NOT_FOUND });
  });
});
