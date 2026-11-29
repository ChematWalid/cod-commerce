import { shippingQuoteSchema, type ShippingQuote } from '@cod/shared';
import { expect, it } from 'vitest';
import { shippingQuote, UNKNOWN_CORE_ID } from './cases/storefront-quote';
import type { StorefrontCall, StorefrontHoldings } from './cases/storefront-types';

/**
 * Makes a product's weight change the delivery quote (P3.S3 isolation): a store's seeded fee group charges no
 * overweight and the demo products weigh nothing, so a store reading another store's product weight would answer
 * exactly as for an unknown id and the shipping-quote `matches` rows could never fail. Each business gets its own
 * weight, so a leaked weight shows up as a fee no unknown id earns.
 */

/** The raw SQL runner of the e2e server's connection. */
export interface WeightsSqlRunner {
  query(sql: string, parameters: unknown[]): Promise<unknown>;
}

/** One business whose fee groups charge overweight and whose product gets `weightGrams`. */
export interface WeighedBusiness {
  readonly businessId: string;
  readonly productId: string;
  readonly weightGrams: number;
}

/** Whole DZD per started kg: any rate above 0 makes a weighed parcel cost more than an unknown one. */
export const ISOLATION_OVERWEIGHT_RATE = 100;

/** Each business's product weight in grams, distinct, so a leaked weight prices as neither its own nor unknown. */
export const ISOLATION_PARCEL_GRAMS = { A: 2_000, B: 3_000 } as const;

const CHARGE_FROM_FIRST_GRAM = `
UPDATE "delivery_fee_group"
SET "chargeOverweight" = true, "overweightAllowanceKg" = 0, "overweightRate" = $2
WHERE "businessId" = $1`;

const SET_PRODUCT_WEIGHT = `UPDATE "product" SET "customFieldsWeight" = $2 WHERE "id" = $1`;

/** Every fee group of each business, sibling stores' too, charges overweight from 0 kg; each product gets its weight. */
export async function chargeParcelWeights(
  sql: WeightsSqlRunner,
  businesses: readonly WeighedBusiness[],
): Promise<void> {
  for (const { businessId, productId, weightGrams } of businesses) {
    await sql.query(CHARGE_FROM_FIRST_GRAM, [businessId, ISOLATION_OVERWEIGHT_RATE]);
    await sql.query(SET_PRODUCT_WEIGHT, [productId, weightGrams]);
  }
}

/** What the control needs of the e2e world. */
export interface ParcelWeightWorld {
  readonly send: (call: StorefrontCall) => Promise<{ readonly body: string }>;
  readonly holdings: () => Readonly<Record<'A' | 'B', StorefrontHoldings>>;
}

/**
 * The control of the shipping-quote `matches` rows: each store's own weighed product costs an overweight fee its
 * unknown-id control does not, so a foreign product's leaked weight would make those rows fail.
 */
export function describeParcelWeightControl(world: ParcelWeightWorld): void {
  const quoteOf = async (productId: string, storeId: string): Promise<ShippingQuote> => {
    const answer = await world.send(shippingQuote(productId, { kind: 'signed', storeId }));
    return shippingQuoteSchema.parse(JSON.parse(answer.body));
  };

  it("prices each store's own product weight above an unknown id's, so the shipping-quote rows can see a leak", async () => {
    for (const label of ['A', 'B'] as const) {
      // Arrange
      const { storeId, productId } = world.holdings()[label];

      // Act
      const own = await quoteOf(productId, storeId);
      const unknown = await quoteOf(UNKNOWN_CORE_ID, storeId);

      // Assert
      expect(own.resolved, label).toBe(true);
      expect(unknown.overweightFee, label).toBe(0);
      expect(own.overweightFee, label).toBeGreaterThan(unknown.overweightFee);
    }
  });
}
