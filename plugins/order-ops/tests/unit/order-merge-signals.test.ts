import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORDER_OPS_METRICS as M } from '../../domain/signals/constants';
import { countsOf, loggedEvents, recordingSignals } from '../fakes/recording-order-signals';

describe('merge signals (P4.S5b, D4808)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(['ok', 'stale_409', 'refused:order-ops.order-merge-no-twin'])('counts a merge ending %s', (outcome) => {
    // Arrange
    const { signals, recorded } = recordingSignals();
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    // Act
    signals.mergeEnded({ outcome });

    // Assert
    expect(countsOf(recorded, M.merges)).toEqual([[{ outcome }, 1]]);
  });

  it('logs a refused merge by its outcome and a failed one by its error class, never its message', () => {
    // Arrange
    const { signals } = recordingSignals();
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const error = vi.spyOn(Logger, 'error').mockImplementation(() => undefined);

    // Act
    signals.mergeEnded({ outcome: 'refused:order-ops.order-merge-not-pending' });
    signals.mergeEnded({ outcome: 'error', error: new TypeError('phone +213555123456 failed') });

    // Assert
    expect(loggedEvents(warn)).toEqual([
      { event: 'order_ops.merge.refused', outcome: 'refused:order-ops.order-merge-not-pending' },
    ]);
    expect(loggedEvents(error)).toEqual([{ event: 'order_ops.merge.failed', errorClass: 'TypeError' }]);
  });
});
