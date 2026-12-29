import type { Meter } from '@opentelemetry/api';
import type { RequestContext } from '@vendure/core';
import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import type { CancelNeverSentService } from '../../application/cancel-never-sent.service';
import type { OrderActionsService } from '../../application/order-actions.service';
import { ORDER_OPS_METRICS as M } from '../../domain/signals/constants';
import { OrderActions } from '../../api/order-actions';
import type { ActionStores } from '../../api/action-stores';
import { OtelOrderOpsSignals } from '../../infrastructure/metrics/otel-order-ops-signals';
import { countsOf, loggedEvents, recordingSignals } from '../fakes/recording-order-signals';

const ctx = {} as RequestContext;
const caller: ActionCaller = { scope: { businessId: '1' } as never, storeIds: ['1'] };
const stores = { run: (_ctx: unknown, _permission: string, work: (c: ActionCaller) => unknown) => work(caller) };

describe('order action latency (issue 507)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('times an action by its permission and whether it worked, refusals included', async () => {
    // Arrange
    const { signals, recorded } = recordingSignals();
    const service = {
      confirm: vi.fn().mockResolvedValue({ id: '1' }),
      cancel: vi.fn().mockRejectedValue(new RangeError('x')),
    };
    const actions = new OrderActions(
      service as unknown as OrderActionsService,
      stores as unknown as ActionStores,
      signals,
      { reachOf: vi.fn() },
      {} as CancelNeverSentService,
    );

    // Act
    await actions.confirm(ctx, '1001');
    await actions.cancel(ctx, '1001', {}).catch(() => undefined);

    // Assert
    expect(countsOf(recorded, M.actionDuration).map(([labels]) => labels)).toEqual([
      { action: 'orders.confirm', outcome: 'ok' },
      { action: 'orders.cancel', outcome: 'error' },
    ]);
  });

  it('leaves the answer untouched when the meter fails, and logs the error class only', () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const fail = (): void => {
      throw new RangeError('meter down');
    };
    const meter = {
      createCounter: () => ({ add: fail }),
      createHistogram: () => ({ record: fail }),
    } as unknown as Meter;
    const signals = new OtelOrderOpsSignals(() => meter);

    // Act
    signals.preConfirmed('stock', 'ok');
    signals.actionEnded('orders.confirm', true, 0.1);

    // Assert
    expect(loggedEvents(warn)).toEqual([
      { event: 'order_ops.signals.failed', errorClass: 'RangeError' },
      { event: 'order_ops.signals.failed', errorClass: 'RangeError' },
    ]);
  });
});
