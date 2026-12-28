import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import {
  defaultConfig,
  defaultFulfillmentProcess,
  type FulfillmentTransitionData,
  getConfigurationFunction,
  type Injector,
  mergeConfig,
} from '@vendure/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { FulfilmentCancelGuard } from '../../infrastructure/vendure/fulfilment-cancel-guard';
import { FulfilmentStockQueue } from '../../infrastructure/vendure/fulfilment-stock-queue';
import { GoodsMoveRecorder } from '../../infrastructure/vendure/goods-move-recorder';
import { orderOpsFulfilmentProcess } from '../../infrastructure/vendure/order-ops-fulfilment-process';
import { orderOpsProcess } from '../../infrastructure/vendure/order-ops-process';
import { SaleWithinHold } from '../../infrastructure/vendure/sale-within-hold';
import { OrderOpsPlugin } from '../../order-ops.plugin';

const aFulfilment = {
  ctx: {},
  fulfillment: {
    id: 5,
    lines: [
      { orderLineId: 1, quantity: 2 },
      { orderLineId: 2, quantity: 1 },
    ],
  },
  orders: [
    {
      id: 42,
      lines: [
        { id: 1, productVariantId: 20, quantity: 0 },
        { id: 2, productVariantId: 3, quantity: 4 },
        { id: 3, productVariantId: 7, quantity: 1 },
      ],
    },
  ],
} as unknown as FulfillmentTransitionData;

describe('orderOpsFulfilmentProcess', () => {
  let locked: string[][];
  let refusal: string | undefined;

  beforeEach(async () => {
    locked = [];
    refusal = undefined;
    const rows = {
      lockForOrder: (_ctx: unknown, variantIds: Iterable<string>) => {
        locked.push([...variantIds]);
        return Promise.resolve(new Map());
      },
    };
    const services = new Map<unknown, unknown>([
      [FulfilmentCancelGuard, { refusalOf: () => Promise.resolve(refusal) }],
      [FulfilmentStockQueue, new FulfilmentStockQueue(rows as never)],
      [SaleWithinHold, {}],
      [GoodsMoveRecorder, {}],
    ]);
    await orderOpsFulfilmentProcess.init?.({ get: (token: unknown) => services.get(token) } as unknown as Injector);
  });

  it.each([
    ['Created', 'Pending'],
    ['Pending', 'Cancelled'],
    ['Shipped', 'Cancelled'],
    ['Delivered', 'Cancelled'],
  ] as const)("queues for the fulfilment's variants before Vendure moves their stock (%s to %s)", async (from, to) => {
    const answer = await orderOpsFulfilmentProcess.onTransitionStart?.(from, to, aFulfilment);

    expect(answer).toBeUndefined();
    expect(locked).toEqual([['20', '3']]);
  });

  it('answers a refusal before it queues for any stock', async () => {
    refusal = 'refused';

    expect(await orderOpsFulfilmentProcess.onTransitionStart?.('Shipped', 'Cancelled', aFulfilment)).toBe('refused');
    expect(locked).toEqual([]);
  });

  it.each([
    ['Pending', 'Shipped'],
    ['Shipped', 'Delivered'],
  ] as const)('queues for nothing when no stock moves (%s to %s)', async (from, to) => {
    await orderOpsFulfilmentProcess.onTransitionStart?.(from, to, aFulfilment);

    expect(locked).toEqual([]);
  });
});

describe('two servers started from one configuration', () => {
  it('run each order-ops process once', async () => {
    let config = defaultConfig;

    for (let started = 0; started < 2; started += 1) {
      config = mergeConfig(config, {});
      await getConfigurationFunction(OrderIntakePlugin)?.(config);
      await getConfigurationFunction(OrderOpsPlugin)?.(config);
    }

    expect(config.shippingOptions.process).toEqual([defaultFulfillmentProcess, orderOpsFulfilmentProcess]);
    expect(config.orderOptions.process).toHaveLength(3);
    expect(config.orderOptions.process.at(-1)).toBe(orderOpsProcess);
  });
});
