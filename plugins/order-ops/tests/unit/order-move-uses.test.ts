import type { OfferUsageService } from '@cod/plugin-offers';
import type { CodOrderReader } from '@cod/plugin-order-intake';
import type { Channel, Order, RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { OrderMoveRefusedError } from '../../domain/errors';
import type { OrderMoveRecorder } from '../../infrastructure/vendure/order-move-recorder';
import { OrderMoveUses } from '../../infrastructure/vendure/order-move-uses';

const channel = { id: 7 } as unknown as Channel;
const copy = vi.fn().mockReturnValue({ channelId: 7 });
const ctx = { copy } as unknown as RequestContext;
const order = { id: 42 } as unknown as Order;
const NO_CODES = { refused: [], missing: [] };
const HELD = [{ offerId: '11', code: 'EID10' }, { offerId: '12' }];

function fakes(applied = HELD, refused: string[] = [], codes: { refused: string[]; missing: string[] } = NO_CODES) {
  const recorder = {
    storeOf: vi.fn().mockResolvedValue({ scope: { businessId: '1', storeId: '2' }, channel }),
  };
  const reader = {
    idOfOrder: vi.fn().mockResolvedValue('900'),
    findForEdit: vi.fn().mockResolvedValue({ appliedOffers: applied, buyerOrdersBefore: 3 }),
  };
  const usage = {
    lockOrderCounters: vi.fn(),
    releaseOrderUses: vi.fn(),
    recordOrderUses: vi
      .fn()
      .mockResolvedValue({ refusedOfferIds: refused, refusedCodes: codes.refused, missingCodes: codes.missing }),
  };
  const signals = { usesMoved: vi.fn() };
  const uses = new OrderMoveUses(
    recorder as unknown as OrderMoveRecorder,
    reader as unknown as CodOrderReader,
    usage as unknown as OfferUsageService,
    signals,
  );
  return { recorder, usage, signals, uses };
}

const expectedUses = { offerIds: ['11', '12'], codes: ['EID10'], buyerOrdersBefore: 3 };

describe('the uses a cancel or restore moves (D2447, D4900)', () => {
  it("gives the order's offer and code uses back on a cancel, on the order's store channel", async () => {
    // Arrange
    const { usage, signals, uses } = fakes();

    // Act
    await uses.move(ctx, order, 'release');

    // Assert
    expect(copy).toHaveBeenCalledWith(channel);
    expect(usage.releaseOrderUses).toHaveBeenCalledWith(
      expect.anything(),
      { businessId: '1', storeId: '2' },
      expectedUses,
    );
    expect(usage.recordOrderUses).not.toHaveBeenCalled();
    expect(signals.usesMoved).toHaveBeenCalledWith('released', 2, 1);
  });

  it('locks the counters it will give back, and moves none of them', async () => {
    const { usage, uses } = fakes();

    await uses.lockCounters(ctx, order);

    expect(usage.lockOrderCounters).toHaveBeenCalledWith(
      expect.anything(),
      { businessId: '1', storeId: '2' },
      expectedUses,
    );
    expect(usage.releaseOrderUses).not.toHaveBeenCalled();
  });

  it('takes the uses again on a restore', async () => {
    // Arrange
    const { usage, signals, uses } = fakes();

    // Act
    await uses.move(ctx, order, 'allocate');

    // Assert
    expect(usage.recordOrderUses).toHaveBeenCalledWith(expect.anything(), expect.anything(), expectedUses);
    expect(signals.usesMoved).toHaveBeenCalledWith('retaken', 2, 1);
  });

  it('refuses a restore when an offer or code is at its limit (RESTORE_OFFER_LIMIT)', async () => {
    // Arrange
    const { signals, uses } = fakes(HELD, ['11']);

    // Act
    const refused = await uses.move(ctx, order, 'allocate').catch((error: unknown) => error);

    // Assert
    expect(refused).toBeInstanceOf(OrderMoveRefusedError);
    expect((refused as OrderMoveRefusedError).code).toBe(C.RESTORE_OFFER_LIMIT);
    expect(signals.usesMoved).not.toHaveBeenCalled();
  });

  it('refuses a restore whose code is at its limit, but skips a code deleted since the cancel (D4907)', async () => {
    // Arrange
    const atLimit = fakes(HELD, [], { refused: ['EID10'], missing: [] });
    const deleted = fakes(HELD, [], { refused: ['EID10'], missing: ['EID10'] });

    // Act
    const refused = await atLimit.uses.move(ctx, order, 'allocate').catch((error: unknown) => error);
    await deleted.uses.move(ctx, order, 'allocate');

    // Assert
    expect(refused).toBeInstanceOf(OrderMoveRefusedError);
    expect(deleted.signals.usesMoved).toHaveBeenCalledWith('retaken', 2, 0);
  });

  it('moves nothing for an order without offers, a move without a stock effect, or an order on no store', async () => {
    // Arrange
    const none = fakes([]);
    const noStore = fakes();
    noStore.recorder.storeOf.mockResolvedValue(null);
    const other = fakes();

    // Act
    await none.uses.move(ctx, order, 'release');
    await noStore.uses.move(ctx, order, 'release');
    await other.uses.move(ctx, order, 'none');

    // Assert
    for (const { usage, signals } of [none, noStore, other]) {
      expect(usage.releaseOrderUses).not.toHaveBeenCalled();
      expect(signals.usesMoved).not.toHaveBeenCalled();
    }
  });
});
