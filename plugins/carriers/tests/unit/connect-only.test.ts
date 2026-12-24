import { describe, expect, it } from 'vitest';
import { connectOnlyAdapter } from '../../infrastructure/adapter-kit/connect-only.adapter';
import { accountsWorld, CONNECT, SCOPE } from './accounts-world';

describe('a carrier with a form and no adapter yet', () => {
  it('saves an account without asking the carrier anything', async () => {
    // Arrange
    const world = accountsWorld();
    const { capabilities } = connectOnlyAdapter('noest', []);
    Object.assign(world.adapter, { capabilities });

    // Act
    const id = await world.service.connect(SCOPE, CONNECT, 'en');

    // Assert
    expect(world.adapter.checked).toEqual([]);
    expect(world.secrets.get(id)).toEqual({ token: 'token-one' });
  });
});
