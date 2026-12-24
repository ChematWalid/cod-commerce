import { CARRIER_LIMITS, type Snowflake, toSnowflake } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type ParcelVolume, quoteDelivery, UNRESOLVED_QUOTE } from '../../domain/quote';
import type { ShippingQuoteItem } from '../../domain/quote-request';
import { storeKeyOf } from '../fakes/in-memory-fee-groups';
import { input, NO_OVERWEIGHT, OVERWEIGHT, UNRESOLVED } from '../support/quote-fixtures';
import { ctx, groupInput, quoteWorld, STORE_A1, STORE_B1 } from '../support/world';

const CARRIER = toSnowflake('77');
const RULE = { allowanceKg: 5, cm3PerKg: 5000 };
/** `kg` of volumetric weight, and `extraCm3` more. */
const volumeOfKg = (kg: number, extraCm3 = 0): ParcelVolume => ({ ...RULE, cm3: kg * RULE.cm3PerKg + extraCm3 });

describe('quoteDelivery: volumetric weight', () => {
  it.each<[string, number, ParcelVolume | null, number]>([
    ['the volumetric weight when it costs more', 6000, volumeOfKg(8), 150],
    ['the real weight when it costs more', 9000, volumeOfKg(6), 200],
    ['nothing when both allowances are exactly met', 5000, volumeOfKg(5), 0],
    ['a whole kilogram for 1 cm³ over the allowance', 0, volumeOfKg(5, 1), 50],
    ['one kilogram for exactly one over the allowance', 0, volumeOfKg(6), 50],
    ['every kilogram when the volumetric allowance is 0', 0, { ...volumeOfKg(2), allowanceKg: 0 }, 100],
    ['the real weight alone when the carrier bills no volume', 6000, null, 50],
  ])('charges %s', (_label, weightGrams, volume, overweightFee) => {
    // Act
    const quote = quoteDelivery(input({ group: OVERWEIGHT, weightGrams, volume }));

    // Assert
    expect(quote).toMatchObject({ resolved: true, overweightFee, totalFee: 600 + overweightFee });
  });

  it('charges no volume when the group does not charge overweight', () => {
    expect(quoteDelivery(input({ group: NO_OVERWEIGHT, volume: volumeOfKg(50) }))).toMatchObject({ totalFee: 600 });
  });

  it.each<[string, Partial<ParcelVolume>]>([
    ['a volume past the safe integers', { cm3: Number.MAX_SAFE_INTEGER + 1 }],
    ['a volume that does not read', { cm3: Number.NaN }],
    ['a negative volume', { cm3: -1 }],
    ['a negative allowance', { allowanceKg: -1 }],
    ['a fractional allowance', { allowanceKg: 1.5 }],
    ['an allowance above its ceiling', { allowanceKg: CARRIER_LIMITS.weightKgMax + 1 }],
    ['a divisor of 0', { cm3PerKg: 0 }],
    ['a fractional divisor', { cm3PerKg: 0.5 }],
  ])('answers unresolved for %s, never a wrong total', (_label, fields) => {
    expect(quoteDelivery(input({ group: OVERWEIGHT, volume: { ...volumeOfKg(8), ...fields } }))).toEqual(UNRESOLVED);
  });
});

interface StoreOptions {
  readonly chargeOverweight?: boolean;
  readonly carrierId?: Snowflake | null;
}

/** Store A1 on a group that names the carrier account, which bills volume over 5 kg unless a test says otherwise. */
async function storeOnCarrier({ chargeOverweight = true, carrierId = CARRIER }: StoreOptions = {}) {
  const world = quoteWorld();
  world.carrier.accounts.add(`${STORE_A1.businessId}:${CARRIER}`);
  world.carrier.rules.set(`${STORE_A1.businessId}:${CARRIER}`, RULE);
  const group = await world.saving.create(ctx, STORE_A1, groupInput({ chargeOverweight, carrierId }));
  world.storeDefaults.defaults.set(storeKeyOf(STORE_A1), group.id);
  const quote = (items: readonly ShippingQuoteItem[] = [{ productId: '7', quantity: 2 }]) =>
    world.quotes.quote(ctx, STORE_A1, { provinceCode: '16', stopdesk: false, items });
  return { ...world, quote };
}

describe('ShippingQuoteService: volumetric weight', () => {
  it('sums quantity × volume over every line, a pack with a sent weight by its own dimensions', async () => {
    // Arrange
    const { quote, weights, carrier } = await storeOnCarrier();
    weights.volumes.set('7', 12_000).set('8', 6001);

    // Act: 30 001 cm³ is 1 cm³ over 6 kg, so two started kilograms over the 5 included.
    const answer = await quote([
      { productId: '7', quantity: 2 },
      { productId: '8', quantity: 1, weightGrams: 100 },
    ]);

    // Assert
    expect(answer).toMatchObject({ resolved: true, overweightFee: 100, totalFee: 700 });
    expect(carrier.rulesAsked).toEqual([CARRIER]);
    expect(weights.volumesAsked).toEqual([['7', '8']]);
  });

  it('counts a product with a missing dimension, or an unknown one, as no volume', async () => {
    // Arrange
    const { quote, weights } = await storeOnCarrier();
    weights.volumes.set('7', null);

    // Act
    const answer = await quote([
      { productId: '7', quantity: 50 },
      { productId: '9', quantity: 50 },
    ]);

    // Assert
    expect(answer).toMatchObject({ resolved: true, overweightFee: 0 });
  });

  it.each<[string, StoreOptions]>([
    ['the group does not charge overweight', { chargeOverweight: false }],
    ['the group names no carrier', { carrierId: null }],
  ])('asks for no account and no dimension when %s', async (_label, options) => {
    // Arrange
    const { quote, weights, carrier } = await storeOnCarrier(options);
    weights.volumes.set('7', 900_000);

    // Act
    const answer = await quote();

    // Assert
    expect(answer).toMatchObject({ resolved: true, overweightFee: 0 });
    expect([carrier.rulesAsked, weights.volumesAsked]).toEqual([[], []]);
  });

  it('reads no dimension when the account has no volumetric rule', async () => {
    // Arrange
    const { quote, weights, carrier } = await storeOnCarrier();
    carrier.rules.clear();
    weights.volumes.set('7', 900_000);

    // Act
    const answer = await quote();

    // Assert
    expect(answer).toMatchObject({ resolved: true, overweightFee: 0 });
    expect(weights.volumesAsked).toEqual([]);
  });

  it("never uses another business's rule for the account", async () => {
    // Arrange
    const { quote, weights, carrier } = await storeOnCarrier();
    carrier.rules.clear();
    carrier.rules.set(`${STORE_B1.businessId}:${CARRIER}`, RULE);
    weights.volumes.set('7', 900_000);

    // Act and Assert
    await expect(quote()).resolves.toMatchObject({ resolved: true, overweightFee: 0 });
  });

  it('answers unresolved when only the dimensions are unreadable, or the volume passes the safe integers', async () => {
    // Arrange
    const { quote, weights } = await storeOnCarrier();
    const sent = { productId: '7', quantity: 2, weightGrams: 100 };

    // Act
    weights.volumes.set('7', Number.MAX_SAFE_INTEGER);
    const unsafe = await quote([sent]);
    weights.unreadable = true;
    const unreadable = await quote([sent]);

    // Assert
    expect([unsafe, unreadable]).toEqual([UNRESOLVED_QUOTE, UNRESOLVED_QUOTE]);
  });
});
