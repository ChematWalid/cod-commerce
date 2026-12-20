import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { ORDER_OPS_METRICS as M } from '../../domain/signals/constants';
import { countsOf, loggedEvents, recordingSignals } from '../fakes/recording-order-signals';

describe('the refused restore signal (D4969)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('counts and logs a refused restore by its reason only', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    // Act
    signals.restoreRefused(C.RESTORE_OUT_OF_STOCK);
    signals.restoreRefused(C.RESTORE_OFFER_LIMIT);

    // Assert
    expect(countsOf(recorded, M.restoresRefused)).toEqual([
      [{ reason: C.RESTORE_OUT_OF_STOCK }, 1],
      [{ reason: C.RESTORE_OFFER_LIMIT }, 1],
    ]);
    expect(loggedEvents(warn)).toEqual([
      { event: 'order_ops.restore.refused', reason: C.RESTORE_OUT_OF_STOCK },
      { event: 'order_ops.restore.refused', reason: C.RESTORE_OFFER_LIMIT },
    ]);
  });
});
