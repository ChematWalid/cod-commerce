import type { VariantStockRules } from '@cod/plugin-order-intake';
import {
  Allocation,
  FulfillmentLine,
  type FulfillmentTransitionData,
  type RequestContext,
  Sale,
  type TransactionalConnection,
} from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import { SaleWithinHold } from '../../infrastructure/vendure/sale-within-hold';

interface AfterTheSale {
  readonly held: number;
  readonly sold: number;
  readonly isCounted?: boolean;
}

const fulfilmentOfTwo = {
  ctx: {} as RequestContext,
  fulfillment: { id: 5, lines: [{ orderLineId: 11, quantity: 2 }] },
  orders: [{ id: 42, lines: [{ id: 11, productVariantId: 7 }] }],
} as unknown as FulfillmentTransitionData;

function checkAfter({ held, sold, isCounted = true }: AfterTheSale) {
  const sums = new Map<unknown, number>([
    [Allocation, held],
    [Sale, -sold],
  ]);
  const connection = {
    getRepository: (_ctx: unknown, entity: unknown) => ({
      sum: () => Promise.resolve(sums.get(entity) ?? null),
      find: () => Promise.resolve(entity === FulfillmentLine ? [{ quantity: 2 }] : []),
      findOneOrFail: () => Promise.resolve({ id: 7 }),
    }),
  };
  const rules = { isCounted: () => Promise.resolve(isCounted) };
  return new SaleWithinHold(connection as unknown as TransactionalConnection, rules as unknown as VariantStockRules);
}

const REFUSED = { code: ORDER_OPS_ERROR_CODES.ORDER_OUT_OF_STOCK };

describe('SaleWithinHold', () => {
  it('passes a sale of units the order held', async () => {
    const checking = checkAfter({ held: 2, sold: 2 }).assertFor('Created', 'Pending', fulfilmentOfTwo);

    await expect(checking).resolves.toBeUndefined();
  });

  it.each([
    ['more units than the order held', { held: 1, sold: 2 }],
    ['units no sale was written for, the order holding none', { held: 0, sold: 0 }],
  ])('refuses %s', async (_case, after) => {
    const checking = checkAfter(after).assertFor('Created', 'Pending', fulfilmentOfTwo);

    await expect(checking).rejects.toMatchObject(REFUSED);
  });

  it('passes an uncounted variant, whatever the order held', async () => {
    const checking = checkAfter({ held: 0, sold: 0, isCounted: false }).assertFor(
      'Created',
      'Pending',
      fulfilmentOfTwo,
    );

    await expect(checking).resolves.toBeUndefined();
  });

  it('looks only at the move that writes the sale', async () => {
    const checking = checkAfter({ held: 0, sold: 2 }).assertFor('Pending', 'Shipped', fulfilmentOfTwo);

    await expect(checking).resolves.toBeUndefined();
  });
});
