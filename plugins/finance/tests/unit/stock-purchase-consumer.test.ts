import type { OutboxConsumerRegistry, OutboxDelivery } from '@cod/plugin-platform-outbox';
import { toBusinessId } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import type { PostStockPurchaseService } from '../../application/wallets/post-stock-purchase.service';
import type { FinanceEventSignals } from '../../infrastructure/finance-event.signals';
import { StockPurchaseConsumer } from '../../infrastructure/wallets/stock-purchase.consumer';
import { CORRECTION_PAYLOAD, MOVEMENT } from '../fakes/stock-movement';

const SCOPE = { businessId: toBusinessId('9') };
const deliveryOf = (payload: object): OutboxDelivery => ({
  ...{ outboxId: '11', createdAt: '2026-12-28T10:00:00.000Z', businessId: '9', storeId: '5' },
  ...{ topic: 'stock.movement_recorded', aggregateId: '42', payload: payload as OutboxDelivery['payload'] },
  ...{ consumer: 'finance-stock-purchase', idempotencyKey: '11:finance-stock-purchase', attempt: 1 },
});

function consumerOver(post: PostStockPurchaseService['post'] = () => Promise.resolve('posted')) {
  const posted = vi.fn(post);
  const [register, handled, failed] = [vi.fn(), vi.fn(), vi.fn()];
  const consumer = new StockPurchaseConsumer(
    { register } as unknown as OutboxConsumerRegistry,
    { post: posted } as unknown as PostStockPurchaseService,
    { handled, failed } as unknown as FinanceEventSignals,
  );
  return { consumer, posted, register, handled, failed };
}

describe('hearing that stock moved', () => {
  it('listens to the stock movements on the order-effects queue', () => {
    const { consumer, register } = consumerOver();

    consumer.onModuleInit();

    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({
        ...{ name: 'finance-stock-purchase', topics: ['stock.movement_recorded'], queue: 'order-effects' },
      }),
    );
  });

  it("posts a purchase in the event's own business and counts how it ended", async () => {
    const { consumer, posted, handled } = consumerOver(() => Promise.resolve('repeated'));

    await consumer.handle(deliveryOf({ ...MOVEMENT }), SCOPE);

    expect(posted.mock.calls).toEqual([[SCOPE, expect.objectContaining({ movementId: '61', cost: 4_000 })]]);
    expect(handled).toHaveBeenCalledWith(SCOPE, 'stock-purchase', 'repeated');
  });

  it.each(['correction', 'a reason of a later version'])(
    'ignores the reason "%s", and does not park it',
    async (reason) => {
      const { consumer, posted, handled, failed } = consumerOver();

      await consumer.handle(deliveryOf({ ...MOVEMENT, reason }), SCOPE);

      expect(posted).not.toHaveBeenCalled();
      expect(handled).toHaveBeenCalledWith(SCOPE, 'stock-purchase', 'ignored');
      expect(failed).not.toHaveBeenCalled();
    },
  );

  it('leaves a corrected stock entry to the consumer of corrections', async () => {
    const { consumer, posted, handled } = consumerOver();

    await consumer.handle(deliveryOf(CORRECTION_PAYLOAD), SCOPE);

    expect(posted).not.toHaveBeenCalled();
    expect(handled).toHaveBeenCalledWith(SCOPE, 'stock-purchase', 'ignored');
  });

  it('posts a purchase whose event does not say if it is already paid', async () => {
    const { consumer, posted } = consumerOver();

    await consumer.handle(deliveryOf({ ...MOVEMENT, isAlreadyPaid: undefined }), SCOPE);

    expect(posted).toHaveBeenCalledOnce();
  });

  it('handles goods already paid without posting, each time they are told', async () => {
    const { consumer, posted, handled, failed } = consumerOver();
    const delivery = deliveryOf({ ...MOVEMENT, isAlreadyPaid: true });

    await consumer.handle(delivery, SCOPE);
    await consumer.handle(delivery, SCOPE);

    expect(posted).not.toHaveBeenCalled();
    expect(handled.mock.calls).toEqual(Array(2).fill([SCOPE, 'stock-purchase', 'ignored']));
    expect(failed).not.toHaveBeenCalled();
  });

  it.each([
    ['no price field', { unitCost: undefined }],
    ['a price in text', { unitCost: '400' }],
    ['half a unit', { quantity: 0.5 }],
    ['no reason', { reason: undefined }],
    ['a word for already paid', { isAlreadyPaid: 'yes' }],
  ])('parks a delivery with %s, and tells of it', async (_case, change) => {
    const { consumer, posted, failed } = consumerOver();
    const malformed = deliveryOf({ ...MOVEMENT, ...change });

    await expect(consumer.handle(malformed, SCOPE)).rejects.toMatchObject({ name: 'OutboxParkError' });

    expect(posted).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(
      'stock-purchase',
      malformed,
      expect.objectContaining({ name: 'OutboxParkError' }),
    );
  });

  it('hands a failure back for a retry, and tells of it', async () => {
    const failure = new Error('the wallet is locked');
    const { consumer, handled, failed } = consumerOver(() => Promise.reject(failure));

    await expect(consumer.handle(deliveryOf({ ...MOVEMENT }), SCOPE)).rejects.toBe(failure);

    expect(handled).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith('stock-purchase', expect.anything(), failure);
  });
});
