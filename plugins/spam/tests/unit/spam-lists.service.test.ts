import { MAX_TRUSTED_DEVICES, type TenantScope, toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { SpamCaller } from '../../application/held-orders.service';
import type { SpamListEntry, SpamListStore } from '../../application/ports/spam-lists.port';
import { SpamListsService } from '../../application/spam-lists.service';
import { SpamBusinessRefusedError, TrustedDevicesFullError } from '../../domain/errors';
import type { SpamBlockRow } from '../../domain/spam-block';

const SCOPE: TenantScope = { businessId: toBusinessId('9101') };
const S1 = toStoreId('9201');
const S2 = toStoreId('9202');

/** An in-memory business-wide list. */
function memoryList(): SpamListStore & { entries: SpamListEntry[] } {
  const entries: SpamListEntry[] = [];
  return {
    entries,
    find: (_scope, value) => Promise.resolve(entries.find((entry) => entry.value === value) ?? null),
    add: (_scope, value) => {
      const entry = { id: String(entries.length + 1), value, createdAt: new Date('2026-12-01T10:00:00Z') };
      entries.push(entry);
      return Promise.resolve(entry);
    },
    delete: (_scope, id) => Promise.resolve(entries.some((entry) => entry.id === id)),
    list: () => Promise.resolve([...entries].reverse()),
    count: () => Promise.resolve(entries.length),
  };
}

const callerOf = (reach: Partial<SpamCaller['reach']>): SpamCaller => ({
  scope: SCOPE,
  activeStoreId: S1,
  reach: { businessStores: [S1, S2], view: [S1, S2], manage: [S1, S2], viewPhone: [S1, S2], ...reach },
});

const block = (id: string, kind: 'phone' | 'device'): SpamBlockRow => ({
  id,
  kind,
  value: kind === 'phone' ? '+213555555555' : 'device',
  reason: 'fake_orders',
  createdAt: new Date('2026-12-01T10:00:00Z'),
});
const BLOCKS = [block('1', 'phone'), block('2', 'device')];

const serviceOf = (allowed = memoryList(), trusted = memoryList()) =>
  new SpamListsService({
    allowed,
    trusted,
    blocks: {
      list: () => Promise.resolve([]),
      findById: (_scope, id) => Promise.resolve(BLOCKS.find((row) => row.id === id) ?? null),
    },
    bans: {
      ban: () => Promise.reject(new Error('not used')),
      unban: () => Promise.resolve(null),
      unbanById: () => Promise.resolve(null),
    },
  });

describe('spam lists service (D4506)', () => {
  it('refuses every business-wide write to a caller managing one store only', async () => {
    // Arrange
    const service = serviceOf();
    const oneStore = callerOf({ manage: [S1] });

    // Act
    const writes = [
      service.allowPhone(oneStore, '+213555555555'),
      service.removeAllowedPhone(oneStore, '1'),
      service.trust(oneStore, 'device'),
      service.untrust(oneStore, '1'),
      service.unblock(oneStore, '1'),
      service.ban(oneStore, { phone: '+213555555555', reason: 'fake_orders' }),
      service.unban(oneStore, { deviceKey: 'device' }),
    ];

    // Assert
    for (const write of writes) await expect(write).rejects.toBeInstanceOf(SpamBusinessRefusedError);
  });

  it('refuses a ban or unban by phone to a manager who does not see phones on every store', async () => {
    // Arrange
    const service = serviceOf();
    const masked = callerOf({ viewPhone: [S1] });

    // Act
    const byPhone = [
      service.ban(masked, { phone: '+213555555555', reason: 'fake_orders' }),
      service.unban(masked, { phone: '+213555555555' }),
    ];
    const byDevice = await service.unban(masked, { deviceKey: 'device' });

    // Assert
    for (const write of byPhone) await expect(write).rejects.toBeInstanceOf(SpamBusinessRefusedError);
    expect(byDevice).toEqual({ unbanned: false });
  });

  it('lets only a caller who sees phones on every store lift a phone block by its id', async () => {
    // Arrange
    const service = serviceOf();
    const masked = callerOf({ viewPhone: [S1] });

    // Act
    const phoneBlock = service.unblock(masked, '1');
    const deviceBlock = service.unblock(masked, '2');
    const unknown = service.unblock(masked, '3');

    // Assert
    await expect(phoneBlock).rejects.toBeInstanceOf(SpamBusinessRefusedError);
    await expect(deviceBlock).resolves.toBe(false);
    await expect(unknown).resolves.toBe(false);
  });

  it('refuses a never-hold number from a manager who does not see phones on every store', async () => {
    // Arrange
    const allowed = memoryList();
    const service = serviceOf(allowed);

    // Act
    const add = service.allowPhone(callerOf({ viewPhone: [S1] }), '+213555555555');

    // Assert
    await expect(add).rejects.toBeInstanceOf(SpamBusinessRefusedError);
    expect(allowed.entries).toHaveLength(0);
  });

  it('masks never-hold numbers unless the caller sees phones on every store', async () => {
    // Arrange
    const allowed = memoryList();
    const service = serviceOf(allowed);
    await service.allowPhone(callerOf({}), '+213555555555');

    // Act
    const full = await service.allowedPhones(callerOf({}), { limit: 50 });
    const masked = await service.allowedPhones(callerOf({ viewPhone: [S1] }), { limit: 50 });

    // Assert
    expect(full.items.map((item) => item.phone)).toEqual(['+213555555555']);
    expect(masked.items.map((item) => item.phone)).toEqual(['0555 •• •• 55']);
  });

  it('trusts a device once and refuses a new one at the cap', async () => {
    // Arrange
    const trusted = memoryList();
    const service = serviceOf(memoryList(), trusted);
    for (let index = 0; index < MAX_TRUSTED_DEVICES - 1; index += 1)
      await service.trustDevice(SCOPE, `d${String(index)}`);

    // Act
    const last = await service.trustDevice(SCOPE, 'last');
    const again = await service.trustDevice(SCOPE, 'last');
    const over = service.trustDevice(SCOPE, 'over');

    // Assert
    expect(again.id).toBe(last.id);
    await expect(over).rejects.toBeInstanceOf(TrustedDevicesFullError);
    expect(trusted.entries).toHaveLength(MAX_TRUSTED_DEVICES);
  });
});
