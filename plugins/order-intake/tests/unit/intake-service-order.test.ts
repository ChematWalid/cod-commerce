import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { IntakeService } from '../../application/intake.service';
import { IntakeTransaction } from '../../application/intake-transaction';
import type { TokenVerdict } from '../../domain/intake';
import { aDraft, aVerifiedToken } from '../support/intake-fixtures';
import {
  A_CONTEXT,
  recordingGuards,
  recordingOrders,
  recordingPricing,
  recordingTransactionPorts,
  type StepLog,
} from '../support/recording-ports';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const SIGNALS = { clientIp: '198.51.100.7', receivedAt: new Date('2026-11-28T12:00:00Z') };

function serviceWith(steps: StepLog, verdict: TokenVerdict): IntakeService {
  return new IntakeService({
    pricing: recordingPricing(steps, verdict),
    orders: recordingOrders(steps),
    guards: recordingGuards(steps),
    replay: { peek: () => Promise.resolve(null), remember: () => Promise.resolve() },
    meter: { increment: () => undefined },
    placement: new IntakeTransaction(recordingTransactionPorts([])),
  });
}

describe('the intake service (D3404)', () => {
  it('counts the submit and asks Turnstile before verifying the token', async () => {
    // Arrange
    const steps: StepLog = [];

    // Act
    const result = await serviceWith(steps, { ok: true, token: aVerifiedToken() }).accept(
      A_CONTEXT,
      SCOPE,
      aDraft(),
      SIGNALS,
    );

    // Assert
    expect(result.kind).toBe('accepted');
    expect(steps.indexOf('consumeBuckets')).toBeLessThan(steps.indexOf('challenge'));
    expect(steps.indexOf('challenge')).toBeLessThan(steps.indexOf('verify'));
  });

  it('still counts a refused token in the buckets and answers a fresh public quote', async () => {
    // Arrange
    const steps: StepLog = [];

    // Act
    const result = await serviceWith(steps, { ok: false }).accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(result.kind).toBe('mismatch');
    expect(steps).toContain('consumeBuckets');
    expect(steps).toContain('challenge');
    expect(steps).toContain('quote:assume_new_buyer');
    expect(steps).not.toContain('quote:read');
  });
});
