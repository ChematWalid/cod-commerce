import { type TenantScope, toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { BuyerBanService } from '../../application/buyer-ban.service';
import type { SpamBlockStore } from '../../application/ports/spam-blocks.port';
import type { SpamBlockRow } from '../../domain/spam-block';

const SCOPE: TenantScope = { businessId: toBusinessId('9101') };
const PHONE = '+213555000411';
const AT = new Date('2026-12-01T10:00:00Z');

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
    );

    // Act
    const standing = await service.standingOf(SCOPE, PHONE);

    // Assert
    expect(standing).toBeNull();
  });
});
