import type { OutboxConsumerRegistry, OutboxDelivery } from '@cod/plugin-platform-outbox';
import { toBusinessId } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import type { CorrectStockPurchaseService } from '../../application/wallets/correct-stock-purchase.service';
import type { FinanceEventSignals } from '../../infrastructure/finance-event.signals';
import { StockCorrectionConsumer } from '../../infrastructure/wallets/stock-correction.consumer';
import { CORRECTION_PAYLOAD, MOVEMENT } from '../fakes/stock-movement';

const SCOPE = { businessId: toBusinessId('9') };
const deliveryOf = (payload: object): OutboxDelivery => ({
  ...{ outboxId: '12', createdAt: '2027-01-02T09:00:00.000Z', businessId: '9', storeId: '5' },
  ...{ topic: 'stock.movement_recorded', aggregateId: '42', payload: payload as OutboxDelivery['payload'] },
  ...{ consumer: 'finance-stock-correction', idempotencyKey: '12:finance-stock-correction', attempt: 1 },
});

function consumerOver(post: CorrectStockPurchaseService['post'] = () => Promise.resolve('posted')) {
  const posted = vi.fn(post);
  const [register, handled, failed] = [vi.fn(), vi.fn(), vi.fn()];
  const consumer = new StockCorrectionConsumer(
    { register } as unknown as OutboxConsumerRegistry,
    { post: posted } as unknown as CorrectStockPurchaseService,
    { handled, failed } as unknown as FinanceEventSignals,
  );
  return { consumer, posted, register, handled, failed };
}

describe('hearing that a stock entry was corrected', () => {
  it('listens to the stock movements under a name of its own', () => {
    const { consumer, register } = consumerOver();

    consumer.onModuleInit();

    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({
        ...{ name: 'finance-stock-correction', topics: ['stock.movement_recorded'], queue: 'order-effects' },
      }),
    );
  });

  it("posts the difference in the event's own business and counts how it ended", async () => {
    const { consumer, posted, handled } = consumerOver(() => Promise.resolve('repeated'));

    await consumer.handle(deliveryOf(CORRECTION_PAYLOAD), SCOPE);

    expect(posted.mock.calls).toEqual([
      [SCOPE, expect.objectContaining({ movementId: '71', entryId: '61', amount: 3_600 })],
    ]);
    expect(handled).toHaveBeenCalledWith(SCOPE, 'stock-correction', 'repeated');
  });

  it.each([
    ['a purchase', MOVEMENT],
    ['a movement of an older version', { ...MOVEMENT, corrects: undefined }],
    ['a correction of goods without a price', { ...CORRECTION_PAYLOAD, unitCost: null }],
  ])('ignores %s', async (_case, payload) => {
    const { consumer, posted, handled, failed } = consumerOver();

    await consumer.handle(deliveryOf(payload), SCOPE);

    expect(posted).not.toHaveBeenCalled();
    expect(handled).toHaveBeenCalledWith(SCOPE, 'stock-correction', 'ignored');
    expect(failed).not.toHaveBeenCalled();
  });

  it.each([
    ['a corrected entry it cannot read', { corrects: '61,-9' }],
    ['no price field', { unitCost: undefined }],
  ])('parks a delivery with %s, and tells of it under its own source', async (_case, change) => {
    const { consumer, posted, failed } = consumerOver();
    const malformed = deliveryOf({ ...CORRECTION_PAYLOAD, ...change });

    await expect(consumer.handle(malformed, SCOPE)).rejects.toMatchObject({ name: 'OutboxParkError' });

    expect(posted).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(
      'stock-correction',
      malformed,
      expect.objectContaining({ name: 'OutboxParkError' }),
    );
  });

  it('hands a failure back for a retry, and tells of it', async () => {
    const failure = new Error('the purchase is not there yet');
    const { consumer, handled, failed } = consumerOver(() => Promise.reject(failure));

    await expect(consumer.handle(deliveryOf(CORRECTION_PAYLOAD), SCOPE)).rejects.toBe(failure);

    expect(handled).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith('stock-correction', expect.anything(), failure);
  });
});
