import { beforeEach, describe, expect, it } from 'vitest';
import { IdempotencyKeyReusedError } from '../../domain/errors';
import { StockWorld } from '../fakes/stock-world';

const REQUEST = { key: 'sent twice', target: 'the item', body: { units: 1 } };

describe('a stock request sent again', () => {
  let world: StockWorld;
  let variantId: string;
  let itemId: string;
  beforeEach(async () => {
    world = new StockWorld();
    variantId = world.variant('42');
    await world.add({ variantId, quantity: 5 });
    itemId = world.itemOf(variantId).id;
    world.movements.length = 0;
  });

  const requests: readonly (readonly [string, (request: typeof REQUEST) => Promise<void>])[] = [
    ['batch', (request) => world.addOnce(request, { variantId, quantity: 1 })],
    ['add', (request) => world.addTo(itemId, { quantity: 1 }, request)],
    ['adjust', (request) => world.adjust(itemId, { delta: 1, reason: 'correction' }, request)],
  ];

  it.each(requests)('%s counts once', async (_name, send) => {
    await send(REQUEST);
    world.calls.length = 0;
    await send(REQUEST);

    expect(world.movements).toHaveLength(1);
    expect(world.shelf.get(variantId)?.onHand).toBe(6);
    expect(world.calls).toEqual(['key sent twice']);
  });

  it.each(requests)('%s refuses the key of another body or target', async (_name, send) => {
    await send(REQUEST);

    await expect(send({ ...REQUEST, body: { units: 2 } })).rejects.toBeInstanceOf(IdempotencyKeyReusedError);
    await expect(send({ ...REQUEST, target: 'another' })).rejects.toBeInstanceOf(IdempotencyKeyReusedError);
  });
});
