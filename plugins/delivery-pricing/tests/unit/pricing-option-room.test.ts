import { DELIVERY_PRICING_ERROR_CODES as C, DELIVERY_PRICING_LIMITS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { storeKeyOf } from '../fakes/in-memory-fee-groups';
import { ctx, groupInput, STORE_A1, STORE_A2, world } from '../support/world';

describe('the most pricing options a store keeps', () => {
  const fullStore = async () => {
    const w = world();
    const tableId = await w.defaults.ensureFor(ctx, STORE_A1);
    for (let kept = 1; kept < DELIVERY_PRICING_LIMITS.pricingOptionsPerStore; kept += 1) {
      await w.saving.create(ctx, STORE_A1, groupInput());
    }
    return { ...w, tableId };
  };

  it('refuses a new option and a copy once the store holds them, and says so', async () => {
    // Arrange
    const { saving, duplicating, reads, tableId } = await fullStore();
    const full = { code: C.OPTIONS_FULL };

    // Act and Assert
    await expect(saving.create(ctx, STORE_A1, groupInput())).rejects.toMatchObject(full);
    await expect(duplicating.duplicate(ctx, STORE_A1, tableId, { name: 'Copy' })).rejects.toMatchObject(full);
    expect((await reads.list(ctx, STORE_A1, { skip: 0, take: 1 })).totalItems).toBe(
      DELIVERY_PRICING_LIMITS.pricingOptionsPerStore,
    );
  });

  it('counts each store on its own, and under its lock', async () => {
    // Arrange
    const { saving, storeDefaults } = await fullStore();
    storeDefaults.locked.length = 0;

    // Act
    await saving.create(ctx, STORE_A2, groupInput());

    // Assert
    expect(storeDefaults.locked).toEqual([storeKeyOf(STORE_A2)]);
  });
});
