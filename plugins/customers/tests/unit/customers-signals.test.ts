import { describe, expect, it } from 'vitest';
import { CUSTOMERS_METRICS } from '../../domain/constants';
import { countsOf, failingSignals, recordingSignals } from '../fakes/recording-signals';

describe('customers signals (OTel)', () => {
  it('adds only the cancel outcomes that happened', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.blockCancelled({ cancelled: 3, skipped: 0, failed: 2, inDoubt: 0, remaining: 0, madeForParcels: [] });

    // Assert
    expect(countsOf(recorded, CUSTOMERS_METRICS.blockCancels)).toEqual([
      [{ outcome: 'cancelled' }, 3],
      [{ outcome: 'failed' }, 2],
    ]);
  });

  it('starts the alerted series at 0 on boot, so the first failure is an increase', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.onApplicationBootstrap();

    // Assert
    expect(countsOf(recorded, CUSTOMERS_METRICS.blocks)).toEqual([[{ outcome: 'audit_failed' }, 0]]);
    expect(countsOf(recorded, CUSTOMERS_METRICS.blockCancels)).toEqual([[{ outcome: 'failed' }, 0]]);
  });

  it('counts each rebuilt and failed business by outcome only', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.rebuildBusiness('rebuilt');
    signals.rebuildBusiness('failed');

    // Assert
    expect(countsOf(recorded, CUSTOMERS_METRICS.rebuildBusinesses)).toEqual([
      [{ outcome: 'rebuilt' }, 1],
      [{ outcome: 'failed' }, 1],
    ]);
  });

  it('counts each rebuild run by how it ended', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.rebuildRun('stopped');
    signals.rebuildRun('complete');

    // Assert
    expect(countsOf(recorded, CUSTOMERS_METRICS.rebuildRuns)).toEqual([
      [{ outcome: 'stopped' }, 1],
      [{ outcome: 'complete' }, 1],
    ]);
  });

  it('never throws when the meter fails, and a traced work keeps its answer', async () => {
    // Arrange
    const signals = failingSignals();

    // Act
    signals.projectionEvent('applied');
    signals.blockEnded('banned');
    signals.rebuildBusiness('rebuilt');
    signals.rebuildRun('stopped');
    signals.blockCancelled({ cancelled: 1, skipped: 1, failed: 1, inDoubt: 0, remaining: 0, madeForParcels: [] });
    const answer = await signals.traced('customers.block', () => Promise.resolve(42));

    // Assert
    expect(answer).toBe(42);
  });
});
