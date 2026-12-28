import type { VariantStockRules } from '@cod/plugin-order-intake';
import {
  Allocation,
  Cancellation,
  type EventBus,
  type Fulfillment,
  FulfillmentStateTransitionEvent,
  ProductVariant,
  type RequestContext,
  Sale,
  type StockMovement,
  StockMovementEvent,
  type TransactionalConnection,
  type VendureEvent,
} from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { SaleRecorder } from '../../infrastructure/sale.recorder';

const counted = new ProductVariant({ id: 7 });
const uncounted = new ProductVariant({ id: 8 });

function recorderOver({ fails = false, isOutOnOtherTerms = false } = {}) {
  const written: unknown[] = [];
  const handlers = new Map<unknown, (event: VendureEvent) => Promise<void>>();
  const bus = {
    registerBlockingEventHandler: ({ event, handler }: { event: unknown; handler: () => Promise<void> }) =>
      handlers.set(event, handler),
  };
  const connection = {
    getRepository: () => ({
      query: (statement: string, parameters: unknown[]) => {
        if (!statement.includes('INSERT')) return Promise.resolve(isOutOnOtherTerms ? [{}] : []);
        written.push(parameters);
        return fails ? Promise.reject(new Error('no row')) : Promise.resolve();
      },
    }),
  };
  const rules = {
    isCounted: (_ctx: unknown, variant: ProductVariant) => Promise.resolve(variant === counted),
  };
  new SaleRecorder(
    bus as unknown as EventBus,
    connection as unknown as TransactionalConnection,
    rules as unknown as VariantStockRules,
  ).onModuleInit();
  const publish = (event: VendureEvent) => handlers.get(event.constructor)?.(event);
  return {
    written,
    move: (ctx: RequestContext, fulfilmentId: number) =>
      publish(new FulfillmentStateTransitionEvent('Created', 'Pending', ctx, { id: fulfilmentId } as Fulfillment)),
    stock: (ctx: RequestContext, ...movements: StockMovement[]) => publish(new StockMovementEvent(ctx, movements)),
  };
}

const aContext = () => ({}) as RequestContext;

describe('recording what a sale did to the level', () => {
  it('keeps every sale and cancellation, which of them changed the level, and the fulfilment that moved', async () => {
    const { written, move, stock } = recorderOver();
    const ctx = aContext();
    await move(ctx, 31);

    await stock(ctx, new Sale({ id: 1, productVariant: counted }), new Sale({ id: 2, productVariant: uncounted }));
    await stock(ctx, new Cancellation({ id: 3, productVariant: counted }));

    expect(written).toEqual([
      [[1, 2], [1], '31'],
      [[3], [3], '31'],
    ]);
  });

  it('never takes the fulfilment of another transaction', async () => {
    const { written, move, stock } = recorderOver();
    const [one, other] = [aContext(), aContext()];
    await move(one, 31);
    await move(other, 32);

    await stock(one, new Sale({ id: 1, productVariant: counted }));

    expect(written).toEqual([[[1], [1], '31']]);
  });

  it('writes nothing for a hold', async () => {
    const { written, stock } = recorderOver();

    await stock(aContext(), new Allocation({ id: 2, productVariant: counted }));

    expect(written).toEqual([]);
  });

  it('refuses a sale while units of the same goods are out for the order on other terms', async () => {
    const { move, stock } = recorderOver({ isOutOnOtherTerms: true });
    const ctx = aContext();
    await move(ctx, 32);

    const selling = stock(ctx, new Sale({ id: 4, productVariant: counted }));

    await expect(selling).rejects.toMatchObject({ code: 'inventory.sold-on-other-terms' });
  });

  it('refuses the sale when it cannot be recorded', async () => {
    const { stock } = recorderOver({ fails: true });

    await expect(stock(aContext(), new Sale({ id: 1, productVariant: counted }))).rejects.toThrow('no row');
  });
});
