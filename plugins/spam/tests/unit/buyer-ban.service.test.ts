import { type StoreId, type TenantScope, toBusinessId, toSnowflake, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { BuyerBanService } from '../../application/buyer-ban.service';
import type { SpamBlockStore } from '../../application/ports/spam-blocks.port';
import { SpamBusinessRefusedError } from '../../domain/errors';
import type { BlockTarget, SpamBlockRow } from '../../domain/spam-block';

const SCOPE: TenantScope = { businessId: toBusinessId('9101') };
const PHONE = '+213555000411';
const AT = new Date('2026-12-01T10:00:00Z');
const S1: StoreId = toStoreId(toSnowflake('9111'));
const S2: StoreId = toStoreId(toSnowflake('9112'));
const EVERYWHERE = { businessStores: [S1, S2], manage: [S1, S2], viewPhone: [S1, S2] };

/** The bans the facade asked for, as `kind:value:reason` or `unban:kind:value`. */
function bansOf(calls: string[]) {
  const block = (target: BlockTarget): SpamBlockRow => ({ id: '1', ...target, reason: 'other', createdAt: AT });
  return {
    ban: (_scope: TenantScope, target: BlockTarget, reason: SpamBlockRow['reason']) => {
      calls.push(`${target.kind}:${target.value}:${reason}`);
      return Promise.resolve({ block: block(target), created: true });
    },
    unban: (_scope: TenantScope, target: BlockTarget) => {
      calls.push(`unban:${target.kind}:${target.value}`);
      return Promise.resolve(block(target));
    },
  };
}

const storeOf = (rows: readonly SpamBlockRow[]): SpamBlockStore => ({
  find: (_scope, target) =>
    Promise.resolve(rows.find((row) => row.kind === target.kind && row.value === target.value) ?? null),
  findById: () => Promise.resolve(null),
  insert: () => Promise.reject(new Error('read only')),
  delete: () => Promise.resolve(false),
  list: () => Promise.resolve([...rows]),
});

describe('buyer ban service (D4704)', () => {
  it("answers a banned phone's reason and since when", async () => {
    // Arrange
    const service = new BuyerBanService(
      storeOf([{ id: '1', kind: 'phone', value: PHONE, reason: 'refused_delivery', createdAt: AT }]),
      bansOf([]),
    );

    // Act
    const standing = await service.standingOf(SCOPE, PHONE);

    // Assert
    expect(standing).toEqual({ reason: 'refused_delivery', since: AT });
  });

  it('answers null for a phone without a block, even when a device of that value is blocked', async () => {
    // Arrange
    const service = new BuyerBanService(
      storeOf([{ id: '1', kind: 'device', value: PHONE, reason: 'fake_orders', createdAt: AT }]),
      bansOf([]),
    );

    // Act
    const standing = await service.standingOf(SCOPE, PHONE);

    // Assert
    expect(standing).toBeNull();
  });

  it('bans and unbans the phone for a caller holding manage and view-phone on every store', async () => {
    // Arrange
    const calls: string[] = [];
    const service = new BuyerBanService(storeOf([]), bansOf(calls));

    // Act
    const banned = await service.ban(SCOPE, EVERYWHERE, PHONE, 'abusive');
    const unbanned = await service.unban(SCOPE, EVERYWHERE, PHONE);

    // Assert
    expect([banned, unbanned]).toEqual([{ created: true }, true]);
    expect(calls).toEqual([`phone:${PHONE}:abusive`, `unban:phone:${PHONE}`]);
  });

  it('refuses a one-store manager and a masked one, and says so through mayBan', async () => {
    // Arrange
    const calls: string[] = [];
    const service = new BuyerBanService(storeOf([]), bansOf(calls));
    const oneStore = { ...EVERYWHERE, manage: [S1] };
    const masked = { ...EVERYWHERE, viewPhone: [S2] };

    // Act
    const refusals = [service.ban(SCOPE, oneStore, PHONE, 'other'), service.unban(SCOPE, masked, PHONE)];

    // Assert
    expect([service.mayBan(EVERYWHERE), service.mayBan(oneStore), service.mayBan(masked)]).toEqual([
      true,
      false,
      false,
    ]);
    for (const refusal of refusals) await expect(refusal).rejects.toBeInstanceOf(SpamBusinessRefusedError);
    expect(calls).toEqual([]);
  });
});
