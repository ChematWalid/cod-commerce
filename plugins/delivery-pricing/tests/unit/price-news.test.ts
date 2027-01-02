import { toSnowflake, type WilayaCode } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { CarrierRate } from '../../domain/carrier-prices';
import { ctx, groupInput, STORE_A1, syncWorld, world } from '../support/world';

const ACCOUNT = toSnowflake('77');
const ALGER_AT_700: readonly CarrierRate[] = [{ provinceCode: '16', codeOns: null, home: 700, desk: 450 }];
const homeOff = {
  provinceCode: '16' as WilayaCode,
  rows: [{ codeOns: 1601, homePrice: null, deskPrice: null, deliveryEnabled: false, deskEnabled: null }],
};

describe('what the shop is told about delivery prices', () => {
  it('tells the store once when a town stops home delivery', async () => {
    // Arrange
    const w = world();
    const group = await w.saving.create(ctx, STORE_A1, groupInput());
    w.news.length = 0;

    // Act
    await w.communes.set(ctx, STORE_A1, group.id, homeOff);

    // Assert
    expect(w.news).toEqual([STORE_A1.storeId]);
  });

  it('tells nothing when the change is refused', async () => {
    // Arrange
    const w = world();

    // Act and Assert
    await expect(w.communes.set(ctx, STORE_A1, toSnowflake('404'), homeOff)).rejects.toThrow();
    expect(w.news).toEqual([]);
  });

  it.each([
    ['new prices', ALGER_AT_700, [STORE_A1.storeId]],
    ['no price', [], []],
  ])('tells the store of a carrier sync that brought %s', async (_label, rates, told) => {
    // Arrange
    const w = syncWorld(rates);
    w.carrier.accounts.add(`${STORE_A1.businessId}:${ACCOUNT}`);
    await w.saving.create(ctx, STORE_A1, groupInput({ carrierId: ACCOUNT }));
    w.news.length = 0;

    // Act
    await w.sync.syncAccount(ctx, STORE_A1, ACCOUNT);

    // Assert
    expect(w.news).toEqual(told);
  });
});
