import { resetConfig, runMigrations } from '@vendure/core';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type AppEnv, loadEnv } from '../../src/config/env';
import { buildVendureConfig } from '../../src/config/vendure-config';
import { revertThrough } from './support/revert-through';
import { connectTo, createDatabase, dropDatabase } from './support/test-database';

const DATABASE_NAME = `cod_offeramounts_${String(process.pid)}`;
const AMOUNTS_MIGRATION = 1801100000000;
const BUSINESS = '7600000000000000100';
const [LINE, ORDER, DELIVERY, SHARED] = [
  '7600000000000000201',
  '7600000000000000202',
  '7600000000000000203',
  '7600000000000000204',
];

describe('the migration that says what each offer took off old orders', () => {
  let env: AppEnv;
  let client: Client;

  beforeAll(async () => {
    const url = await createDatabase(DATABASE_NAME);
    env = loadEnv({ ...process.env, DATABASE_URL: url, DATABASE_URL_DIRECT: url });
    client = await connectTo(url);
    await client.query('SET session_replication_role = replica');
    await runMigrations(buildVendureConfig(env, 'migrate'));
    resetConfig();
    await revertThrough(env, AMOUNTS_MIGRATION);
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(DATABASE_NAME);
  });

  const anOrder = async (id: number, appliedOffers: readonly object[], quoteDiscounts: string | null) => {
    await client.query(
      `INSERT INTO "order" (id, code, state, "couponCodes", "shippingAddress", "billingAddress", "currencyCode",
         "subTotal", "subTotalWithTax", "customFieldsQuotediscounts")
       VALUES (CAST($1 AS integer), 'amounts-' || $1, 'Pending', '', '{}', '{}', 'DZD', 0, 0, $2)`,
      [id, quoteDiscounts],
    );
    await client.query(
      `INSERT INTO cod_order ("id", "businessId", "storeId", "orderId", "status", "wilayaCode", "communeOns",
         "deliveryType", "phoneE164", "customerName", "itemCount", "total", "discountTotal", "hasDiscount", "offerIds",
         "source", "channel", "signals", "lastStatusAt", "createdAt", "statusSince", "searchText", "buyerOrdersBefore",
         "appliedOffers")
       VALUES (CAST($1 AS integer), $2, $2, $1, 'Pending', '16', 1601, 'home', '+213555000001', 'Buyer', 1, 100, 0, true, '{}',
         'storefront', 'storefront', '{}', now(), now(), now(), 'buyer', 0, $3)`,
      [id, BUSINESS, JSON.stringify(appliedOffers)],
    );
  };
  const aLine = (id: number, codOrderId: number, offerIds: readonly string[], prices: readonly (number | null)[]) =>
    client.query(
      `INSERT INTO cod_order_item (id, "businessId", "storeId", "codOrderId", "variantId", quantity,
         "originalUnitPrice", "unitPrice", "totalPrice", "offerIds")
       VALUES ($1, $2, $2, $3, 31, 2, $4, $5, 0, $6)`,
      [id, BUSINESS, codOrderId, ...prices, offerIds],
    );

  it('reads it from the order discounts and the lines of that offer alone, and keeps what is known', async () => {
    const discounts = [
      { offerId: ORDER, amount: 500, code: 'EID' },
      { amount: 70, kind: 'manual' },
    ];
    const applied = [{ offerId: ORDER, code: 'EID' }, { offerId: LINE }, { offerId: DELIVERY }, { offerId: SHARED }];
    await anOrder(1, applied, JSON.stringify(discounts));
    await aLine(1, 1, [LINE], [2_000, 1_800]);
    await aLine(2, 1, [LINE], [1_000, 900]);
    await aLine(3, 1, [LINE, SHARED], [1_000, 500]);
    await aLine(4, 1, [], [1_000, 400]);
    await aLine(5, 1, [SHARED], [null, 400]);
    await anOrder(2, [{ offerId: LINE, amount: 42 }], '');
    await aLine(6, 2, [LINE], [2_000, 1_800]);
    await anOrder(3, [], null);

    await runMigrations(buildVendureConfig(env, 'migrate'));
    resetConfig();

    const { rows } = await client.query<{ appliedOffers: unknown }>(
      'SELECT "appliedOffers" FROM cod_order ORDER BY id',
    );
    expect(rows.map(({ appliedOffers }) => appliedOffers)).toEqual([
      [
        { offerId: ORDER, amount: 500, code: 'EID' },
        { offerId: LINE, amount: 600 },
        { offerId: DELIVERY, amount: 0 },
        { offerId: SHARED, amount: 0 },
      ],
      [{ offerId: LINE, amount: 42 }],
      [],
    ]);
  });
});
