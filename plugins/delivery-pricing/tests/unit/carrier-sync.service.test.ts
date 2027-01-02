import { toSnowflake, type WilayaCode } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { CarrierRate } from '../../domain/carrier-prices';
import { InvalidCarrierRatesError } from '../../domain/errors';
import { methodPriceOf } from '../../domain/method-price';
import { ctx, groupInput, STORE_A1, STORE_A2, STORE_B1, syncWorld } from '../support/world';

const ACCOUNT = toSnowflake('77');

const rate = (provinceCode: WilayaCode, codeOns: number | null, home: number, desk: number): CarrierRate => ({
  provinceCode,
  codeOns,
  home,
  desk,
});

const commune = (codeOns: number, homePrice: number | null) => ({
  codeOns,
  homePrice,
  deskPrice: null,
  deliveryEnabled: null,
  deskEnabled: false,
});

/** A group in A1 that names the account, at 650 home everywhere (over Alger's 500 base), Alger's 1601 at 450 home. */
async function arrangeGroup(world: ReturnType<typeof syncWorld>) {
  world.carrier.accounts.add(`${STORE_A1.businessId}:${ACCOUNT}`);
  const created = await world.saving.create(ctx, STORE_A1, groupInput({ carrierId: ACCOUNT }, 650));
  await world.communes.set(ctx, STORE_A1, created.id, { provinceCode: '16', rows: [commune(1601, 450)] });
  const group = await world.groups.find(ctx, STORE_A1, created.id);
  if (group === undefined) throw new Error('the group was not stored');
  return group;
}

describe('CarrierSyncService', () => {
  it.each([
    ['gives none', null],
    ['answers without a usable price', []],
  ])('changes nothing and says so when the carrier %s', async (_label, rates) => {
    // Arrange
    const world = syncWorld(rates);
    const before = await arrangeGroup(world);

    // Act
    const result = await world.sync.syncAccount(ctx, STORE_A1, ACCOUNT);

    // Assert
    expect(result).toBe('skipped');
    expect(world.carrier.asked).toEqual([ACCOUNT]);
    expect(await world.groups.find(ctx, STORE_A1, before.id)).toEqual(before);
  });

  it('writes the carrier bases and keeps every override and switch (D3107, D3125)', async () => {
    // Arrange
    const world = syncWorld([rate('16', null, 700, 450), rate('16', 1601, 300, 200), rate('16', 1652, 350, 250)]);
    const before = await arrangeGroup(world);

    // Act
    const result = await world.sync.syncAccount(ctx, STORE_A1, ACCOUNT);

    // Assert
    const after = await world.groups.find(ctx, STORE_A1, before.id);
    const alger = after?.rates.find((row) => row.provinceCode === '16');
    const beforeAlger = before.rates.find((row) => row.provinceCode === '16');
    expect(result).toBe('synced');
    expect(alger).toEqual({ ...beforeAlger, baseHome: 700, baseDesk: 450 });
    expect(alger?.overrideHome).toBe(650);
    expect(after?.rates.filter((row) => row.provinceCode !== '16')).toEqual(
      before.rates.filter((row) => row.provinceCode !== '16'),
    );
    expect(after?.communeRates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ codeOns: 1601, baseHome: 300, baseDesk: 200, overrideHome: 450, deskEnabled: false }),
        expect.objectContaining({ codeOns: 1652, baseHome: 350, baseDesk: 250, overrideHome: null, deskEnabled: null }),
      ]),
    );
  });

  it("charges a town the wilaya price of a carrier that prices no towns, not the last carrier's town price", async () => {
    // Arrange
    const world = syncWorld([rate('16', null, 600, 400), rate('16', 1601, 600, 400)]);
    world.carrier.accounts.add(`${STORE_A1.businessId}:${ACCOUNT}`);
    const group = await world.saving.create(ctx, STORE_A1, groupInput({ carrierId: ACCOUNT }, null));
    await world.sync.syncAccount(ctx, STORE_A1, ACCOUNT);
    world.carrier.rates = [rate('16', null, 900, 500)];

    // Act
    await world.sync.syncAccount(ctx, STORE_A1, ACCOUNT);

    // Assert
    const query = { groupId: group.id, provinceCode: '16' as const, codeOns: 1601 };
    const rows = await world.groups.quoteRows(ctx, STORE_A1, query);
    if (rows?.rate == null) throw new Error('the group holds no row for Alger');
    expect(methodPriceOf(rows.rate, rows.communeRate, 'home')).toEqual({ price: 900, source: 'wilaya' });
  });

  it("keeps charging a price the merchant set equal to the carrier's when the carrier's moves", async () => {
    // Arrange
    const world = syncWorld([rate('16', null, 700, 450)]);
    world.carrier.accounts.add(`${STORE_A1.businessId}:${ACCOUNT}`);
    const group = await world.saving.create(ctx, STORE_A1, groupInput({ carrierId: ACCOUNT }, 500));

    // Act
    await world.sync.syncAccount(ctx, STORE_A1, ACCOUNT);

    // Assert
    const alger = (await world.groups.find(ctx, STORE_A1, group.id))?.rates.find((row) => row.provinceCode === '16');
    expect(alger).toMatchObject({ baseHome: 700, overrideHome: 500 });
  });

  it("writes an account's prices into every group of the business that names it, asking once", async () => {
    // Arrange: two stores of A and one of B name the account; a third group of A does not
    const world = syncWorld([rate('16', null, 700, 450)]);
    const named = { carrierId: ACCOUNT };
    for (const { businessId } of [STORE_A1, STORE_B1]) world.carrier.accounts.add(`${businessId}:${ACCOUNT}`);
    const one = await world.saving.create(ctx, STORE_A1, groupInput(named));
    const two = await world.saving.create(ctx, STORE_A2, groupInput(named));
    const other = await world.saving.create(ctx, STORE_A1, groupInput({}));
    const foreign = await world.saving.create(ctx, STORE_B1, groupInput(named));
    const algerBase = async (scope: typeof STORE_A1, id: typeof one.id) =>
      (await world.groups.find(ctx, scope, id))?.rates.find((row) => row.provinceCode === '16')?.baseHome;
    const before = await algerBase(STORE_A1, other.id);

    // Act
    const result = await world.sync.syncAccount(ctx, STORE_A1, ACCOUNT);

    // Assert
    expect(result).toBe('synced');
    expect(world.carrier.asked).toEqual([ACCOUNT]);
    expect([await algerBase(STORE_A1, one.id), await algerBase(STORE_A2, two.id)]).toEqual([700, 700]);
    expect([await algerBase(STORE_A1, other.id), await algerBase(STORE_B1, foreign.id)]).toEqual([before, before]);
  });

  it('asks no carrier for an account no group names', async () => {
    // Arrange
    const world = syncWorld([rate('16', null, 700, 450)]);
    await arrangeGroup(world);

    // Act and Assert
    expect(await world.sync.syncAccount(ctx, STORE_A1, toSnowflake('78'))).toBe('unused');
    // The same number in another business is another account.
    expect(await world.sync.syncAccount(ctx, STORE_B1, ACCOUNT)).toBe('unused');
    expect(world.carrier.asked).toEqual([]);
  });

  it.each([
    ['an out-of-range price', [rate('16', null, -5, 450)]],
    ['a commune of another wilaya', [rate('01', 1601, 300, 200)]],
  ])('refuses carrier rates with %s and writes nothing', async (_label, rates) => {
    // Arrange
    const world = syncWorld(rates);
    const before = await arrangeGroup(world);

    // Act and Assert
    await expect(world.sync.syncAccount(ctx, STORE_A1, ACCOUNT)).rejects.toBeInstanceOf(InvalidCarrierRatesError);
    expect(await world.groups.find(ctx, STORE_A1, before.id)).toEqual(before);
  });
});
