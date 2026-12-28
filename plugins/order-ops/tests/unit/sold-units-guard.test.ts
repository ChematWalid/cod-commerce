import {
  Cancellation,
  type EventBus,
  FulfillmentLine,
  Logger,
  Release,
  type RequestContext,
  Sale,
  type StockMovementEvent,
  type TransactionalConnection,
} from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import { SoldUnitsGuard } from '../../infrastructure/vendure/sold-units-guard';

interface LineLedger {
  readonly sold: number;
  readonly cancelled: number;
  readonly onLiveFulfilments: readonly number[];
}

function guardOver({ sold, cancelled, onLiveFulfilments }: LineLedger) {
  const sums = new Map<unknown, number>([
    [Sale, -sold],
    [Cancellation, cancelled],
  ]);
  const connection = {
    getRepository: (_ctx: unknown, entity: unknown) => ({
      sum: () => Promise.resolve(sums.get(entity) ?? null),
      find: () =>
        Promise.resolve(entity === FulfillmentLine ? onLiveFulfilments.map((quantity) => ({ quantity })) : []),
    }),
  };
  let handler: (event: StockMovementEvent) => Promise<void> = () => Promise.reject(new Error('not registered'));
  const bus = {
    registerBlockingEventHandler: (options: { handler: typeof handler }) => {
      handler = options.handler;
    },
  };
  new SoldUnitsGuard(bus as unknown as EventBus, connection as unknown as TransactionalConnection).onModuleInit();
  return (movement: Cancellation | Release) =>
    handler({ ctx: {} as RequestContext, stockMovements: [movement] } as unknown as StockMovementEvent);
}

const line = { id: 11, productVariantId: 7 } as Cancellation['orderLine'];
const aCancellation = new Cancellation({ orderLine: line, quantity: 1 });

describe('SoldUnitsGuard', () => {
  it('lets the units of a cancelled fulfilment come back', async () => {
    const publish = guardOver({ sold: 2, cancelled: 2, onLiveFulfilments: [] });

    await expect(publish(aCancellation)).resolves.toBeUndefined();
  });

  it('lets one of two fulfilments come back while the other stays sold', async () => {
    const publish = guardOver({ sold: 3, cancelled: 2, onLiveFulfilments: [1] });

    await expect(publish(aCancellation)).resolves.toBeUndefined();
  });

  it.each([
    ['whole', 2],
    ['in part', 1],
  ])('refuses units of a live fulfilment that come back %s, and logs the line', async (_case, cancelled) => {
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const publish = guardOver({ sold: 2, cancelled, onLiveFulfilments: [2] });

    await expect(publish(aCancellation)).rejects.toMatchObject({ code: ORDER_OPS_ERROR_CODES.CANCEL_FULFILMENT_FIRST });

    expect(JSON.parse(String(warn.mock.calls[0]?.[0]))).toEqual({
      event: 'order_ops.cancellation_refused',
      orderLineId: '11',
      variantId: '7',
    });
    warn.mockRestore();
  });

  it('refuses units that were never sold', async () => {
    const publish = guardOver({ sold: 0, cancelled: 1, onLiveFulfilments: [] });

    await expect(publish(aCancellation)).rejects.toMatchObject({ code: ORDER_OPS_ERROR_CODES.CANCEL_FULFILMENT_FIRST });
  });

  it('leaves a release alone', async () => {
    const publish = guardOver({ sold: 0, cancelled: 0, onLiveFulfilments: [2] });

    await expect(publish(new Release({ orderLine: line, quantity: 1 }))).resolves.toBeUndefined();
  });
});
