import { CARRIER_ACCOUNT_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { accountsWorld, CONNECT, SCOPE } from './accounts-world';

describe('deleting an account whose parcels are on the road', () => {
  it('is refused with their number and changes nothing, then goes through once they arrived', async () => {
    // Arrange
    const world = accountsWorld();
    const id = await world.service.connect(SCOPE, CONNECT, 'en');
    world.state.onTheWay = 3;

    // Act and assert
    await expect(world.service.delete(SCOPE, id)).rejects.toMatchObject({ code: C.HAS_PARCELS, parcels: 3 });
    expect([world.accounts.size, world.secrets.size, world.cleared.length]).toEqual([1, 1, 0]);

    // Act and assert
    world.state.onTheWay = 0;
    await world.service.delete(SCOPE, id);
    expect(world.accounts.size).toBe(0);
  });

  it('is refused while nobody knows whether the carrier has one, even for a courier moved by hand', async () => {
    // Arrange
    const world = accountsWorld({ manualStatus: true });
    const id = await world.service.connect(SCOPE, CONNECT, 'en');
    world.state.inDoubt = 1;

    // Act and assert
    await expect(world.service.delete(SCOPE, id)).rejects.toMatchObject({ code: C.HAS_PARCELS_IN_DOUBT, parcels: 1 });
    expect(world.accounts.size).toBe(1);
  });

  it('is allowed for a courier whose parcels staff move by hand, since they still can afterwards', async () => {
    // Arrange
    const world = accountsWorld({ manualStatus: true });
    const id = await world.service.connect(SCOPE, CONNECT, 'en');
    world.state.onTheWay = 3;

    // Act
    await world.service.delete(SCOPE, id);

    // Assert
    expect(world.accounts.size).toBe(0);
  });
});
