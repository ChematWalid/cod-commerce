import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { IntakeClaim } from '../../domain/intake';
import type { CodOrderStore } from '../../domain/ports/cod-order-store.port';
import type { InFlightMarkerPort } from '../../domain/ports/intake-effects.port';
import { aDraft, aVerifiedToken } from '../support/intake-fixtures';
import { serviceWith } from '../support/intake-service';
import { A_CONTEXT, recordingOrders, type StepLog } from '../support/recording-ports';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const RECEIVED_AT = new Date('2026-11-28T12:00:00Z');
const SIGNALS = { client: { ip: '198.51.100.7', signer: 'test' }, receivedAt: RECEIVED_AT };
const TWIN_ORDER: IntakeClaim = {
  kind: 'order',
  id: '5100000000000000007',
  orderNumber: '#00000007',
  deviceId: aDraft().deviceId,
  createdAt: RECEIVED_AT,
};

/** A marker that records each copy entering and answers `twin` when asked. */
const markerSeeing = (steps: StepLog, twin: boolean): InFlightMarkerPort => ({
  enter: () => {
    steps.push('enterInFlight');
    return Promise.resolve();
  },
  twinInFlight: () => Promise.resolve(twin),
});

/** A read model where the twin's order shows up from the `appearsAt`th claim lookup on (never when 0). */
function ordersClaimedAt(steps: StepLog, appearsAt: number): CodOrderStore {
  let lookups = 0;
  return {
    ...recordingOrders(steps),
    findClaim: () => {
      lookups += 1;
      return Promise.resolve(appearsAt > 0 && lookups >= appearsAt ? TWIN_ORDER : null);
    },
  };
}

describe('a copy the screening would hold while its twin is in flight (#334, D4508)', () => {
  it("answers its twin's order with the number and writes no hold", async () => {
    // Arrange
    const steps: StepLog = [];
    const service = serviceWith(
      steps,
      { ok: true, token: aVerifiedToken() },
      { overBuckets: ['RATE_LIMIT_DEVICE'], inflight: markerSeeing(steps, true), orders: ordersClaimedAt(steps, 3) },
    );

    // Act
    const result = await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(result).toMatchObject({ kind: 'accepted', answer: { id: TWIN_ORDER.id, track: '#00000007' } });
    expect(steps).toContain('enterInFlight');
    expect(steps).not.toContain('insertHold');
  });

  it('holds as before when no twin is in flight, without waiting', async () => {
    // Arrange
    const steps: StepLog = [];
    const service = serviceWith(
      steps,
      { ok: true, token: aVerifiedToken() },
      { overBuckets: ['RATE_LIMIT_DEVICE'], inflight: markerSeeing(steps, false) },
    );

    // Act
    const result = await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(result).toMatchObject({ kind: 'held', answer: { track: null } });
  });

  it('holds once the twin claimed nothing within the wait', async () => {
    // Arrange
    const steps: StepLog = [];
    const service = serviceWith(
      steps,
      { ok: true, token: aVerifiedToken() },
      { overBuckets: ['RATE_LIMIT_DEVICE'], inflight: markerSeeing(steps, true), orders: ordersClaimedAt(steps, 0) },
    );

    // Act
    const result = await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(result).toMatchObject({ kind: 'held', answer: { track: null } });
  });
});
