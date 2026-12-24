import { setTimeout as sleep } from 'node:timers/promises';
import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { REPLAY_CACHE_TIMEOUT_MS, TWIN_CLAIM_POLL_MS, TWIN_CLAIM_WAIT_MS } from '../../domain/constants';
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

/** A marker that records each copy entering and leaving and answers `twin` when asked. */
const markerSeeing = (steps: StepLog, twin: boolean): InFlightMarkerPort => ({
  enter: () => {
    steps.push('enterInFlight');
    return Promise.resolve();
  },
  leave: () => {
    steps.push('leaveInFlight');
    return Promise.resolve();
  },
  twinInFlight: () => Promise.resolve(twin),
});

/** A read model where the twin's order shows up from the `appearsAt`th claim lookup on (never when 0); each is logged. */
function ordersClaimedAt(steps: StepLog, appearsAt: number): CodOrderStore {
  let lookups = 0;
  return {
    ...recordingOrders(steps),
    findClaim: () => {
      lookups += 1;
      steps.push('findClaim');
      return Promise.resolve(appearsAt > 0 && lookups >= appearsAt ? TWIN_ORDER : null);
    },
  };
}

/** A replay cache that holds the twin's claim from the `appearsAt`th look on. */
function cacheClaimedAt(appearsAt: number): () => Promise<string | null> {
  let looks = 0;
  return () => {
    looks += 1;
    return Promise.resolve(looks >= appearsAt ? `order:${TWIN_ORDER.id}` : null);
  };
}

/** How often the claim tables were read. */
const tableReads = (steps: StepLog): number => steps.filter((step) => step === 'findClaim').length;

describe('a copy the screening would hold while its twin is in flight (#334, D4508)', () => {
  it("answers its twin's order with the number and writes no hold", async () => {
    // Arrange
    const steps: StepLog = [];
    const service = serviceWith(
      steps,
      { ok: true, token: aVerifiedToken() },
      {
        overBuckets: ['RATE_LIMIT_DEVICE'],
        inflight: markerSeeing(steps, true),
        // The first look and the first read are the replay check, before the wait.
        peek: cacheClaimedAt(5),
        orders: ordersClaimedAt(steps, 2),
      },
    );

    // Act
    const startedAt = Date.now();
    const result = await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(result).toMatchObject({ kind: 'accepted', answer: { id: TWIN_ORDER.id, track: '#00000007' } });
    expect(steps).toContain('enterInFlight');
    expect(steps.at(-1)).toBe('leaveInFlight');
    expect(steps).not.toContain('insertHold');
    expect(tableReads(steps)).toBe(2);
    expect(Date.now() - startedAt).toBeLessThan(TWIN_CLAIM_WAIT_MS);
  });

  it('leaves the in-flight count even when the copy fails, so a retry never waits on it', async () => {
    // Arrange
    const steps: StepLog = [];
    let lookups = 0;
    const failing: CodOrderStore = {
      ...recordingOrders(steps),
      // The replay check reads fine; the twin wait's read fails.
      findClaim: () => {
        lookups += 1;
        return lookups === 1 ? Promise.resolve(null) : Promise.reject(new Error('read model down'));
      },
    };
    const service = serviceWith(
      steps,
      { ok: true, token: aVerifiedToken() },
      { overBuckets: ['RATE_LIMIT_DEVICE'], inflight: markerSeeing(steps, true), orders: failing },
    );

    // Act
    const attempt = service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    await expect(attempt).rejects.toThrow('read model down');
    expect(steps.filter((step) => step.endsWith('InFlight'))).toEqual(['enterInFlight', 'leaveInFlight']);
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

  it('reads the claim tables once however long it waits, and finds a claim the cache missed (#574)', async () => {
    // Arrange
    const steps: StepLog = [];
    const service = serviceWith(
      steps,
      { ok: true, token: aVerifiedToken() },
      { overBuckets: ['RATE_LIMIT_DEVICE'], inflight: markerSeeing(steps, true), orders: ordersClaimedAt(steps, 2) },
    );

    // Act
    const startedAt = Date.now();
    const result = await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(result).toMatchObject({ kind: 'accepted', answer: { track: '#00000007' } });
    expect(tableReads(steps)).toBe(2);
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(TWIN_CLAIM_WAIT_MS - TWIN_CLAIM_POLL_MS);
  });

  it('waits no longer when the replay cache is slow to answer', async () => {
    // Arrange
    const steps: StepLog = [];
    const slowPeek = async (): Promise<null> => {
      await sleep(REPLAY_CACHE_TIMEOUT_MS);
      return null;
    };
    const service = serviceWith(
      steps,
      { ok: true, token: aVerifiedToken() },
      { overBuckets: ['RATE_LIMIT_DEVICE'], inflight: markerSeeing(steps, true), peek: slowPeek },
    );

    // Act
    const startedAt = Date.now();
    await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert: the replay check's one look, the wait, and at most one look past its end.
    expect(Date.now() - startedAt).toBeLessThan(TWIN_CLAIM_WAIT_MS + 3 * REPLAY_CACHE_TIMEOUT_MS);
  });
});
