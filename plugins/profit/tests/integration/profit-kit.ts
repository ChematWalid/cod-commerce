import { randomUUID } from 'node:crypto';
import {
  BUSINESS_TIME_ZONE,
  dayOf,
  daysAfter,
  IDEMPOTENCY_KEY_HEADER,
  INVENTORY_ROUTES,
  type Pnl,
  PROFIT_ROUTES as R,
  type ProfitGroup,
  type ProfitHealthView,
  type StockItemView,
} from '@cod/shared';
import type { BusinessFixture, StoreRestAnswer } from '@cod/testing';
import { beforeAll, expect } from 'vitest';
import { financeApiKit } from '../../../finance/tests/integration/finance-api-kit';
import { heldOrdersKit } from '../../../finance/tests/integration/held-orders-kit';
import { ProfitPlugin } from '../../profit.plugin';

type Query = Readonly<Record<string, string>>;

export interface PlacedOrder {
  readonly at?: string;
  readonly set?: string;
  readonly unitCost?: number;
}

export const TODAY = dayOf(new Date(), BUSINESS_TIME_ZONE);
export const AROUND_NOW = { from: daysAfter(TODAY, -1), to: daysAfter(TODAY, 1) };
export const [GOODS, DELIVERY] = [9_100, 800];
export const DECEMBER = { from: '2026-12-01', to: '2026-12-31' };

export const groupIn = ({ groups }: Pnl, key: ProfitGroup) => groups.find((group) => group.key === key);

export function profitKit(snowflakeWorkerId: number) {
  const kit = financeApiKit(snowflakeWorkerId, [ProfitPlugin]);
  const orders = heldOrdersKit(kit, snowflakeWorkerId * 1_000);
  beforeAll(async () => {
    await kit.store().asOwner(kit.a());
    await madeProduct('Sold by every order');
  });

  const madeProduct = async (title: string): Promise<string> => {
    const made = await kit.store().rest('POST', '/catalog/products', { title, status: 'active', price: 2_500 });
    expect(made.status, made.text).toBe(201);
    return (made.body as { product: { variants: [{ id: string }] } }).product.variants[0].id;
  };
  const asked = (route: string, query: Query): Promise<StoreRestAnswer> =>
    kit.store().rest('GET', `${route}?${new URLSearchParams(query).toString()}`);
  const askReport = (query: Query = DECEMBER) => asked(R.report, query);
  const askHealth = (query: Query = DECEMBER) => asked(R.health, query);
  const report = async (query?: Query): Promise<Pnl> => {
    const answer = await askReport(query);
    expect(answer.status, answer.text).toBe(200);
    return answer.body as Pnl;
  };
  const health = async (query?: Query): Promise<ProfitHealthView> => {
    const answer = await askHealth(query);
    expect(answer.status, answer.text).toBe(200);
    return answer.body as ProfitHealthView;
  };

  const leftAt = async (orderId: string, unitCost: number): Promise<void> => {
    await kit.sql(
      'UPDATE cod_order_item SET "variantId" = (SELECT MIN(id) FROM product_variant) WHERE "codOrderId" = $1',
      [orderId],
    );
    await kit.sql(
      `INSERT INTO goods_out (id, "businessId", "storeId", "codOrderId", "variantId", "outQty", "isCounted", "unitCost")
         SELECT id, "businessId", "storeId", "codOrderId", "variantId", quantity, false, $2::int
         FROM cod_order_item WHERE "codOrderId" = $1`,
      [orderId, unitCost],
    );
  };
  const placed = async (business: BusinessFixture, { at, set, unitCost }: PlacedOrder = {}): Promise<string> => {
    const id = await orders.placed(business, { total: GOODS + DELIVERY, at: at ?? '2026-12-10T10:00:00Z' });
    if (set !== undefined) await kit.sql(`UPDATE cod_order SET ${set} WHERE id = $1`, [id]);
    if (unitCost !== undefined) await leftAt(id, unitCost);
    return id;
  };

  const stock = async (path: string, body: object): Promise<unknown> => {
    const headers = { 'Content-Type': 'application/json', [IDEMPOTENCY_KEY_HEADER]: randomUUID() };
    const answer = await kit.store().restRaw('POST', path, new TextEncoder().encode(JSON.stringify(body)), headers);
    const text = new TextDecoder().decode(answer.bytes);
    expect(answer.status, text).toBe(200);
    return JSON.parse(text);
  };
  const stolen = async (title: string, units: number, price?: number): Promise<void> => {
    const row = { variantId: await madeProduct(title), quantity: 9, ...(price === undefined ? {} : { price }) };
    const { items } = (await stock(INVENTORY_ROUTES.batch, { inventories: [row] })) as { items: [StockItemView] };
    await stock(INVENTORY_ROUTES.adjust.replace(':id', items[0].id), { delta: -units, reason: 'theft_or_loss' });
  };

  return { ...kit, askReport, askHealth, report, health, placed, stolen };
}
