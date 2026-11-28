import { type IntakeHoldReason, toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { IntakeService } from '../../application/intake.service';
import { IntakeTransaction } from '../../application/intake-transaction';
import { STOCK_REFUSAL_STEP } from '../../domain/constants';
import { IntakeHoldUnavailableError, OrderBuildRefusedError } from '../../domain/errors';
import type { TokenVerdict } from '../../domain/intake';
import type { OrderWriterPort } from '../../domain/ports/order-writer.port';
import { aDraft, aVerifiedToken } from '../support/intake-fixtures';
import {
  A_CONTEXT,
  recordingGuards,
  recordingOrders,
  recordingPricing,
  recordingTransactionPorts,
  recordingWriter,
  type StepLog,
} from '../support/recording-ports';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const SIGNALS = { clientIp: '198.51.100.7', receivedAt: new Date('2026-11-28T12:00:00Z') };

/** What a test changes in the service's fakes: the order writer and the buckets found over. */
interface ServiceFakes {
  readonly writer?: OrderWriterPort;
  readonly overBuckets?: readonly IntakeHoldReason[];
}

function serviceWith(steps: StepLog, verdict: TokenVerdict, { writer, overBuckets }: ServiceFakes = {}): IntakeService {
  const transactionPorts = recordingTransactionPorts([]);
  return new IntakeService({
    pricing: recordingPricing(steps, verdict),
    orders: recordingOrders(steps),
    guards: recordingGuards(steps, overBuckets),
    replay: { peek: () => Promise.resolve(null), remember: () => Promise.resolve() },
    meter: { increment: () => undefined },
    placement: new IntakeTransaction({ ...transactionPorts, writer: writer ?? transactionPorts.writer }),
  });
}

/** A writer that refuses every order at `step` while building it. */
function writerRefusingAt(step: string): OrderWriterPort {
  return {
    ...recordingWriter([]),
    buildOrder: () => Promise.reject(new OrderBuildRefusedError(step, 'refused by the fake')),
  };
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

  it('answers a stock refusal with a fresh history-priced quote', async () => {
    // Arrange
    const steps: StepLog = [];
    const service = serviceWith(steps, { ok: true, token: aVerifiedToken() }, {
      writer: writerRefusingAt(STOCK_REFUSAL_STEP),
    });

    // Act
    const result = await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(result.kind).toBe('mismatch');
    expect(steps.filter((step) => step === 'quote:read')).toHaveLength(2);
  });

  it('fails, instead of answering a mismatch, when the store cannot build the order', async () => {
    // Arrange
    const steps: StepLog = [];
    const service = serviceWith(steps, { ok: true, token: aVerifiedToken() }, {
      writer: writerRefusingAt('setShippingMethod'),
    });

    // Act
    const accepting = service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    await expect(accepting).rejects.toBeInstanceOf(OrderBuildRefusedError);
    expect(steps.filter((step) => step === 'quote:read')).toHaveLength(1);
  });

  it('prices nothing for an over-bucket submit whose token is refused', async () => {
    // Arrange
    const steps: StepLog = [];
    const service = serviceWith(steps, { ok: false }, { overBuckets: ['RATE_LIMIT_DEVICE'] });

    // Act
    const accepting = service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    await expect(accepting).rejects.toBeInstanceOf(IntakeHoldUnavailableError);
    expect(steps.some((step) => step.startsWith('quote:'))).toBe(false);
  });
});
