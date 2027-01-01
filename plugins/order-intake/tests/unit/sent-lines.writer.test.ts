import {
  type ConfigService,
  type EventBus,
  type Order,
  type OrderLine,
  OrderModifier,
  type OrderService,
  type ProductVariantService,
  type TransactionalConnection,
} from '@vendure/core';
import { beforeEach, describe, expect, it } from 'vitest';
import type { QuotedLine } from '../../domain/order-build';
import { ORDER_LINE_CUSTOM_FIELDS } from '../../infrastructure/vendure/order-custom-fields';
import { SentLinesWriter } from '../../infrastructure/vendure/sent-lines.writer';
import { A_CONTEXT } from '../support/recording-ports';

const SWITCHED_OFF = { id: '31', enabled: false, product: { enabled: false } };
const unused = (): never => ({}) as never;

let order: Order;
let repriced: number[][];

const relation = { relation: () => relation, of: () => relation, add: () => Promise.resolve() };
const connection = {
  findOneInChannel: (_ctx: unknown, _entity: unknown, id: string) => Promise.resolve({ ...SWITCHED_OFF, id }),
  getRepository: () => ({
    save: (line: OrderLine) => {
      line.productVariantId = line.productVariant.id;
      return Promise.resolve(line);
    },
    createQueryBuilder: () => relation,
  }),
} as unknown as TransactionalConnection;
const config = {
  customFields: { OrderLine: ORDER_LINE_CUSTOM_FIELDS },
  orderOptions: { orderSellerStrategy: {} },
} as unknown as ConfigService;
const DELETED = { id: '33', deletedAt: new Date() };
const pricedVariants = {
  findByIds: (_ctx: unknown, ids: readonly string[]) =>
    Promise.resolve([{ id: '31', deletedAt: null }, DELETED].filter(({ id }) => ids.includes(id))),
  applyChannelPriceAndTax: (variant: unknown) => Promise.resolve(variant),
  getSaleableStockLevel: () => Promise.reject(new Error('the stock was asked')),
} as unknown as ProductVariantService;
const relations = { updateRelations: () => Promise.resolve() };
const events = { publish: () => Promise.resolve() } as unknown as EventBus;

const vendureModifier = (): OrderModifier =>
  new OrderModifier(
    connection,
    config,
    unused(),
    unused(),
    unused(),
    unused(),
    pricedVariants,
    relations as unknown as ConstructorParameters<typeof OrderModifier>[7],
    unused(),
    events,
    unused(),
    unused(),
    unused(),
    unused(),
  );

const orders = {
  create: () => Promise.resolve(order),
  findOne: () => Promise.resolve(order),
  applyPriceAdjustments: (_ctx: unknown, _order: Order, lines: readonly OrderLine[]) => {
    repriced.push(lines.map(({ quantity }) => quantity));
    return Promise.resolve(order);
  },
} as unknown as OrderService;

const writer = () => new SentLinesWriter(orders, vendureModifier(), pricedVariants);
const line = (change: Partial<QuotedLine> = {}): QuotedLine => ({
  ...{ variantId: '31', quantity: 1, unitPrice: 1500 },
  ...change,
});
const written = () =>
  order.lines.map(({ productVariantId, quantity, customFields }) => [
    productVariantId,
    quantity,
    customFields.quotedUnitPrice,
  ]);

describe('writing the lines a parcel was sent with', () => {
  beforeEach(() => {
    order = { id: '21', active: true, state: 'AddingItems', lines: [] } as unknown as Order;
    repriced = [];
  });

  it('adds up two packs of one variant with different contents at one price', async () => {
    await writer().openOrder(A_CONTEXT, [line({ quantity: 2 }), line({ quantity: 3 })]);

    expect(written()).toEqual([['31', 5, 1500]]);
    expect(repriced).toEqual([[5]]);
  });

  it('keeps equal variants at different prices apart', async () => {
    await writer().openOrder(A_CONTEXT, [line(), line({ unitPrice: 900 })]);

    expect(written()).toEqual([
      ['31', 1, 1500],
      ['31', 1, 900],
    ]);
  });

  it('keeps a gift and an add-on of the same variant at the same price apart', async () => {
    const free = { unitPrice: 0 };

    await writer().openOrder(A_CONTEXT, [
      line(free),
      line({ ...free, giftOfferId: '7' }),
      line({ ...free, addon: { offerId: '8', parentVariantId: '31' } }),
      line({ ...free, addon: { offerId: '8', parentVariantId: null } }),
    ]);

    expect(order.lines).toHaveLength(4);
  });

  it('holds what is packed beside a sold line of the same variant, at no price', async () => {
    await writer().openOrder(A_CONTEXT, [line()]);
    await writer().setContents(A_CONTEXT, '21', [{ variantId: '31', quantity: 4 }]);

    expect(written()).toEqual([
      ['31', 1, 1500],
      ['31', 4, 0],
    ]);
    expect(order.lines[1]?.customFields.isPackContent).toBe(true);
  });

  it('misses a product deleted or out of the store since, whether it is switched on or not', async () => {
    const areAll = (...ids: string[]) => writer().areAllInStore(A_CONTEXT, ids);

    expect(await areAll('31', '31')).toBe(true);
    expect(await areAll('31', '33')).toBe(false);
    expect(await areAll('31', '99')).toBe(false);
  });
});
