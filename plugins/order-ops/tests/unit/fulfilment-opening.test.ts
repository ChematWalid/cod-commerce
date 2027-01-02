import type { TenantScope } from '@cod/shared';
import type { FulfillmentService, OrderService, RequestContext } from '@vendure/core';
import { Order } from '@vendure/core';
import { beforeEach, describe, expect, it } from 'vitest';
import type { FulfilmentPlaces } from '../../domain/ports/fulfilment-places.port';
import { RegisteredFulfilmentPlaces } from '../../infrastructure/fulfilment-places.registry';
import { FulfilmentOpening } from '../../infrastructure/vendure/fulfilment-opening';
import type { OrderStockHold } from '../../infrastructure/vendure/order-stock-hold';

const PENDING = '31';
const held = new Order({ id: '7', lines: [] });

describe('an order whose fulfilment is open already', () => {
  const asked: string[] = [];
  let isShort = true;
  const places: FulfilmentPlaces = {
    isShortAt: () => Promise.resolve(isShort),
    take: (_store, fulfilmentId) => {
      asked.push(`take ${fulfilmentId}`);
      return Promise.resolve();
    },
    changeOrigin: (_store, fulfilmentId, { originId }) => {
      asked.push(`change ${fulfilmentId} to ${String(originId)}`);
      return Promise.resolve();
    },
  };
  const registry = new RegisteredFulfilmentPlaces();
  registry.register(places);
  const opening = new FulfilmentOpening(
    { getOrderFulfillments: () => Promise.resolve([{ id: PENDING, state: 'Pending' }]) } as unknown as OrderService,
    { getFulfillmentLines: () => Promise.resolve([]) } as unknown as FulfillmentService,
    { lock: () => Promise.resolve(new Map()) } as unknown as OrderStockHold,
    registry,
  );
  const open = (openedId: string | null) =>
    opening.open(
      {
        target: { onStore: {} as RequestContext, orderId: '7' },
        store: { scope: {} as TenantScope, storeId: '5' },
        origin: { originId: '9', isAtCarrier: false },
        openedId,
      },
      held,
    );
  beforeEach(() => {
    asked.length = 0;
    isShort = true;
  });

  it('keeps the units it has when the dispatch that opened it tries again, short or not', async () => {
    expect(await open(PENDING)).toEqual({ kind: 'opened', fulfilmentId: PENDING });
    expect(asked).toEqual([]);
  });

  it.each([null, '30'])('is refused to another dispatch (it opened %s) from a location that is short', async (id) => {
    expect(await open(id)).toEqual({ kind: 'refused', reason: 'locationShort' });
    expect(asked).toEqual([]);
  });

  it('only changes its origin to the location of another dispatch', async () => {
    isShort = false;

    expect(await open(null)).toEqual({ kind: 'opened', fulfilmentId: PENDING });
    expect(asked).toEqual([`change ${PENDING} to 9`]);
  });
});
