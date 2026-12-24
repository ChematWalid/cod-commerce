import { CARRIER_ACCOUNT_ERROR_CODES as C, CarrierAuthError, CarrierUnavailableError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';
import { FAKE_SYSTEM } from '../fixtures/fake-carrier';
import { accountsWorld, CONNECT, SCOPE } from './accounts-world';

const recordOf = (world: ReturnType<typeof accountsWorld>, id: string): CarrierAccountRecord => {
  const record = world.accounts.get(id);
  if (record === undefined) throw new Error(`no account ${id}`);
  return record;
};

describe('CarrierAccountsService.connect', () => {
  it('checks the credentials with no transaction open, then saves the account under its system name', async () => {
    // Arrange
    const world = accountsWorld();
    const open: boolean[] = [];
    world.adapter.onCheck = () => {
      open.push(world.state.inTransaction);
      return Promise.resolve();
    };

    // Act
    const id = await world.service.connect(SCOPE, CONNECT, 'en');

    // Assert
    expect(open).toEqual([false]);
    expect(world.adapter.checked[0]).toMatchObject({ accountId: id, credentials: { token: 'token-one' } });
    expect(recordOf(world, id)).toMatchObject({
      name: '48HR 2 Express',
      config: { baseUrl: 'https://api.example.dz' },
    });
    expect(recordOf(world, id).webhookKey).toMatch(/^[0-9a-f]{32}$/);
    expect(world.secrets.get(id)).toEqual({ token: 'token-one' });
  });

  it('saves nothing when the carrier refuses the credentials, and saves them when it is down', async () => {
    // Arrange
    const world = accountsWorld();
    world.adapter.onCheck = () => Promise.reject(new CarrierAuthError());

    // Act and assert
    await expect(world.service.connect(SCOPE, CONNECT, 'en')).rejects.toMatchObject({ code: C.AUTH_FAILED });
    expect([world.accounts.size, world.secrets.size, world.activity.length]).toEqual([0, 0, 0]);

    // Act and assert
    world.adapter.onCheck = () => Promise.reject(new CarrierUnavailableError());
    await world.service.connect(SCOPE, CONNECT, 'en');
    expect(world.accounts.size).toBe(1);
  });

  it.each(['noest', 'unlisted'])('refuses %s, which has no adapter', async (system) => {
    await expect(accountsWorld().service.connect(SCOPE, { ...CONNECT, system }, 'en')).rejects.toMatchObject({
      code: C.SYSTEM_UNAVAILABLE,
    });
  });
});

describe('CarrierAccountsService.update', () => {
  it('leaves the credentials, their version and the status alone on an edit without credentials', async () => {
    // Arrange
    const world = accountsWorld();
    const id = await world.service.connect(SCOPE, CONNECT, 'en');
    world.accounts.set(id, { ...recordOf(world, id), status: 'auth_failed' });

    // Act
    await world.service.update(SCOPE, id, { name: 'North', fields: { branch: 'north' } });

    // Assert
    expect(recordOf(world, id)).toMatchObject({ name: 'North', status: 'auth_failed', credentialsVersion: 0 });
    expect(world.secrets.get(id)).toEqual({ token: 'token-one' });
    expect(world.adapter.checked).toHaveLength(1);
  });

  it('checks new credentials beside the stored ones, raises the version and sets the account back to active', async () => {
    // Arrange
    const world = accountsWorld();
    const id = await world.service.connect(SCOPE, CONNECT, 'en');
    world.accounts.set(id, { ...recordOf(world, id), status: 'auth_failed' });

    // Act
    await world.service.update(SCOPE, id, { fields: { webhookSecret: 'hook-one' } });

    // Assert
    expect(world.adapter.checked[1]?.credentials).toEqual({ token: 'token-one', webhookSecret: 'hook-one' });
    expect(recordOf(world, id)).toMatchObject({ status: 'active', credentialsVersion: 1 });
  });

  it('refuses to save over an account someone else saved while the carrier was asked', async () => {
    // Arrange
    const world = accountsWorld();
    const id = await world.service.connect(SCOPE, CONNECT, 'en');
    world.adapter.onCheck = async () => {
      world.adapter.onCheck = () => Promise.resolve();
      await world.service.update(SCOPE, id, { name: 'Saved first' });
    };

    // Act
    const late = world.service.update(SCOPE, id, { name: 'Saved late', fields: { token: 'token-two' } });

    // Assert
    await expect(late).rejects.toMatchObject({ code: C.CHANGED });
    expect(recordOf(world, id).name).toBe('Saved first');
    expect(world.secrets.get(id)).toEqual({ token: 'token-one' });
  });

  it('accepts only an active member as the one who delivers', async () => {
    // Arrange
    const world = accountsWorld();
    const id = await world.service.connect(SCOPE, CONNECT, 'en');

    // Act and assert
    await world.service.update(SCOPE, id, { fields: { courier: '7' } });
    expect(recordOf(world, id).assigneeId).toBe('7');
    await expect(world.service.update(SCOPE, id, { fields: { courier: '8' } })).rejects.toMatchObject({
      code: C.ASSIGNEE_NOT_ELIGIBLE,
    });
  });

  it('records the changed fields by name and never a value', async () => {
    // Arrange
    const world = accountsWorld();
    const id = await world.service.connect(SCOPE, CONNECT, 'en');

    // Act
    await world.service.update(SCOPE, id, { name: 'North', fields: { token: 'token-two' } });

    // Assert
    expect(world.activity[1]).toMatchObject({
      entityId: id,
      diff: { system: FAKE_SYSTEM, name: 'North', changedFields: ['name', 'token'] },
    });
    expect(JSON.stringify(world.activity)).not.toMatch(/token-(one|two)/);
  });
});

describe('an edit that races another request between its reads', () => {
  const BAD = 'https://bad.example.com';
  const GOOD = 'https://api.example.dz';
  const hook = { fields: { webhookSecret: 'hook-one' } };

  it('never sends a credential saved meanwhile to the address read before it', async () => {
    // Arrange: the account points at a bad server; its owner is putting the address and a real token right
    const world = accountsWorld();
    const id = await world.service.connect(SCOPE, { ...CONNECT, fields: { token: 'junk', baseUrl: BAD } }, 'en');
    world.race.beforeReveal = () => world.service.update(SCOPE, id, { fields: { token: 'real', baseUrl: GOOD } });

    // Act
    const edit = world.service.update(SCOPE, id, hook);

    // Assert
    await expect(edit).rejects.toMatchObject({ code: C.CHANGED });
    const pairs = world.adapter.checked.map(({ config, credentials }) => [config['baseUrl'], credentials['token']]);
    expect(pairs).toEqual([
      [BAD, 'junk'],
      [GOOD, 'real'],
    ]);
  });

  it('notices an address changed there and back', async () => {
    // Arrange
    const world = accountsWorld();
    const id = await world.service.connect(SCOPE, { ...CONNECT, fields: { token: 'one', baseUrl: BAD } }, 'en');
    world.race.beforeReveal = async () => {
      await world.service.update(SCOPE, id, { fields: { token: 'two', baseUrl: GOOD } });
      await world.service.update(SCOPE, id, { fields: { token: 'three', baseUrl: BAD } });
    };

    // Act
    const edit = world.service.update(SCOPE, id, hook);

    // Assert
    await expect(edit).rejects.toMatchObject({ code: C.CHANGED });
    expect(world.adapter.checked).toHaveLength(3);
  });

  it.each(['beforeStates', 'beforeReveal'] as const)('answers not found for an account deleted %s', async (moment) => {
    // Arrange
    const world = accountsWorld();
    const id = await world.service.connect(SCOPE, CONNECT, 'en');
    world.race[moment] = () => world.service.delete(SCOPE, id);

    // Act
    const edit = world.service.update(SCOPE, id, hook);

    // Assert
    await expect(edit).rejects.toMatchObject({ code: C.NOT_FOUND });
    expect(world.adapter.checked).toHaveLength(1);
  });
});

describe('an edit of an account whose stored credentials can no longer be read', () => {
  const both = { token: 'token-one', webhookSecret: 'hook-one', baseUrl: 'https://api.example.dz' };

  async function brokenAccount() {
    const world = accountsWorld();
    const id = await world.service.connect(SCOPE, { ...CONNECT, fields: both }, 'en');
    world.unreadable.add('token').add('webhookSecret');
    return { world, id };
  }

  it('reveals nothing for an edit without credentials', async () => {
    // Arrange
    const { world, id } = await brokenAccount();

    // Act
    await world.service.update(SCOPE, id, { fields: { branch: 'north', token: '' } });

    // Assert
    expect(recordOf(world, id).config).toMatchObject({ branch: 'north' });
    expect(world.revealed).toEqual([]);
  });

  it('takes every credential typed again, without reading the old ones', async () => {
    // Arrange
    const { world, id } = await brokenAccount();

    // Act
    await world.service.update(SCOPE, id, { fields: { token: 'token-two', webhookSecret: 'hook-two' } });

    // Assert
    expect(world.secrets.get(id)).toEqual({ token: 'token-two', webhookSecret: 'hook-two' });
    expect(world.revealed.flat()).toEqual([]);
  });

  it('names the credentials still to be typed when only some were, and saves nothing', async () => {
    // Arrange
    const { world, id } = await brokenAccount();

    // Act
    const edit = world.service.update(SCOPE, id, { fields: { token: 'token-two' } });

    // Assert
    await expect(edit).rejects.toMatchObject({
      code: C.FIELDS_INVALID,
      problems: [{ field: 'webhookSecret', problem: 'required' }],
    });
    expect(world.secrets.get(id)).toMatchObject({ token: 'token-one' });
    expect(world.adapter.checked).toHaveLength(1);
  });
});

describe('what an edit records as changed', () => {
  it('leaves out what was sent unchanged and a secret left blank', async () => {
    // Arrange
    const world = accountsWorld();
    const id = await world.service.connect(SCOPE, { ...CONNECT, name: 'Main' }, 'en');

    // Act: the whole form sent back, as a dashboard does, with one courier picked and the note switched off
    await world.service.update(SCOPE, id, {
      name: 'Main',
      autoValidate: false,
      writeOpeningNote: false,
      fields: { token: '', baseUrl: 'https://api.example.dz', branch: '', courier: '7' },
    });

    // Assert
    expect(world.activity[1]?.diff.changedFields).toEqual(['writeOpeningNote', 'assigneeId']);
  });
});

describe('CarrierAccountsService.delete', () => {
  it('refuses while the account is in use, then removes what hangs on the account and the account', async () => {
    // Arrange
    const world = accountsWorld();
    const id = await world.service.connect(SCOPE, CONNECT, 'en');
    world.state.inUse = true;

    // Act and assert
    await expect(world.service.delete(SCOPE, id)).rejects.toMatchObject({ code: C.BUSY });
    expect([world.accounts.size, world.secrets.size, world.cleared.length]).toEqual([1, 1, 0]);

    // Act and assert
    world.state.inUse = false;
    await world.service.delete(SCOPE, id);
    expect([world.accounts.size, world.secrets.size, world.cleared, world.forgotten]).toEqual([0, 0, [id], [id]]);
  });
});

describe('what an account change counts', () => {
  it('reports each saved change by action and system, and nothing for a refused one', async () => {
    // Arrange
    const { service, counted, state } = accountsWorld();
    const id = await service.connect(SCOPE, CONNECT, 'en');

    // Act
    await service.update(SCOPE, id, { name: 'Renamed' });
    await service.setRefundRates(SCOPE, id, { home: 100, desk: 50 });
    state.inUse = true;
    await expect(service.delete(SCOPE, id)).rejects.toThrow();
    state.inUse = false;
    await service.delete(SCOPE, id);

    // Assert
    expect(counted).toEqual(
      ['connected', 'updated', 'refund_rates', 'deleted'].map((action) => `${action} ${FAKE_SYSTEM}`),
    );
  });
});
