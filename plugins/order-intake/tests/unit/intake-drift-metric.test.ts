import { describe, expect, it } from 'vitest';
import { IntakeService } from '../../application/intake.service';
import { IntakeTransaction } from '../../application/intake-transaction';
import type { IntakeClaim } from '../../domain/intake';
import type { IntakePricingPort } from '../../domain/ports/intake-pricing.port';
import { DefaultSpamGate } from '../../domain/spam-gate';
import { aDraft, aQuote, aVerifiedToken } from '../support/intake-fixtures';
import {
  A_CONTEXT,
  NO_TWIN,
  recordingGuards,
  recordingOrders,
  recordingTransactionPorts,
  type StepLog,
} from '../support/recording-ports';
import { SPOOL_SCOPE, SPOOL_SIGNALS } from '../support/spool-ports';

/** A token priced with history whose recompute (4200) differs from its total (4000): honoured, and counted (D3418). */
const DRIFTED = { ok: true, token: aVerifiedToken({ historyPriced: true }) } as const;
const driftingPricing: IntakePricingPort = {
  verify: () => Promise.resolve(DRIFTED),
  verifySignature: () => DRIFTED,
  quote: () => Promise.resolve(aQuote({ total: 4_200 })),
};

/** The service counting into `meter`; the transaction finds `claim` under the quote lock (none by default). */
function serviceCounting(meter: { count: number }, claim: IntakeClaim | null = null): IntakeService {
  const steps: StepLog = [];
  return new IntakeService({
    pricing: driftingPricing,
    orders: recordingOrders(steps),
    guards: recordingGuards(steps),
    gate: new DefaultSpamGate(),
    replay: { peek: () => Promise.resolve(null), remember: () => Promise.resolve() },
    meter: {
      increment: () => {
        meter.count += 1;
      },
    },
    placement: new IntakeTransaction(recordingTransactionPorts(steps, claim)),
    inflight: NO_TWIN,
  });
}

describe('the quote mismatch metric (D3418, D3493)', () => {
  it('counts a drifted honoured token the submit placed itself', async () => {
    // Arrange
    const meter = { count: 0 };

    // Act
    const result = await serviceCounting(meter).accept(A_CONTEXT, SPOOL_SCOPE, aDraft(), SPOOL_SIGNALS);

    // Assert
    expect(result.kind).toBe('accepted');
    expect(meter.count).toBe(1);
  });

  it('does not count a drifted token whose order a concurrent intake placed', async () => {
    // Arrange
    const meter = { count: 0 };
    const draft = aDraft();
    const winner: IntakeClaim = {
      kind: 'order',
      id: '5100000000000000009',
      orderNumber: '#00000009',
      deviceId: draft.deviceId,
      createdAt: SPOOL_SIGNALS.receivedAt,
    };

    // Act
    const result = await serviceCounting(meter, winner).accept(A_CONTEXT, SPOOL_SCOPE, draft, SPOOL_SIGNALS);

    // Assert
    expect(result.kind).toBe('accepted');
    expect(meter.count).toBe(0);
  });
});
