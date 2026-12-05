import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { type OrderEditCaller, OrderEditService } from '../../application/edit/order-edit.service';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { ORDER_OPS_METRICS as M } from '../../domain/signals/constants';
import { anEditInput, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { countsOf, recordingSignals } from '../fakes/recording-order-signals';

const A = { businessId: toBusinessId('1') };
const B = { businessId: toBusinessId('2') };
const caller: OrderEditCaller = { scope: A, storeIds: ['1'], discountStoreIds: [] };

describe('order edit signals (issue 507)', () => {
  let ports: InMemoryEditPorts;
  let service: OrderEditService;
  let recording: ReturnType<typeof recordingSignals>;

  beforeEach(() => {
    const orders = new InMemoryOrders();
    orders.add(A, aPendingOrder('1001', { orderId: '91001' }));
    ports = new InMemoryEditPorts();
    recording = recordingSignals();
    service = new OrderEditService({
      orders,
      projection: ports,
      editor: ports,
      repricer: ports,
      discounts: ports,
      timeline: ports,
      publisher: ports,
      administrator: { idOf: () => Promise.resolve(42) },
      signals: recording.signals,
    });
  });

  it('counts an edit by outcome and kind, as the upsell switch, with the re-price outcome and drift', async () => {
    // Act
    const preview = await service.edit(caller, '1001', anEditInput(2, 5_100));

    // Assert
    const { recorded } = recording;
    expect(countsOf(recorded, M.edits)).toEqual([[{ outcome: 'ok', kind: 'items' }, 1]]);
    expect(countsOf(recorded, M.upsellSwitches)).toEqual([[{ outcome: 'ok' }, 1]]);
    expect(countsOf(recorded, M.reprices)).toEqual([[{ outcome: preview.drift === 0 ? 'same' : 'changed' }, 1]]);
    expect(countsOf(recorded, M.repriceDrift)).toEqual([[{}, Math.abs(preview.drift)]]);
    expect(countsOf(recorded, M.editDuration)).toHaveLength(1);
  });

  it('counts a stale expected total as stale_409 for the edit and its re-price', async () => {
    // Act
    await service.edit(caller, '1001', anEditInput(2, 5_000)).catch(() => undefined);

    // Assert
    const { recorded } = recording;
    expect(countsOf(recorded, M.edits)).toEqual([[{ outcome: 'stale_409', kind: 'items' }, 1]]);
    expect(countsOf(recorded, M.reprices)).toEqual([[{ outcome: 'stale_409' }, 1]]);
  });

  it('counts a refused edit with the refusal code and kind none when it fails before the order is read', async () => {
    // Act
    await service.edit({ ...caller, scope: B }, '1001', anEditInput(2, 5_100)).catch(() => undefined);

    // Assert
    expect(countsOf(recording.recorded, M.edits)).toEqual([
      [{ outcome: `refused:${C.ORDER_NOT_FOUND}`, kind: 'none' }, 1],
    ]);
  });
});
