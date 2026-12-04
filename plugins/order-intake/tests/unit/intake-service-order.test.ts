import { type SpamGateInput, toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { IntakeService } from '../../application/intake.service';
import { IntakeTransaction } from '../../application/intake-transaction';
import { STOCK_REFUSAL_STEP } from '../../domain/constants';
import { OrderBuildRefusedError } from '../../domain/errors';
import type { TokenVerdict } from '../../domain/intake';
import type { NewIntakeHold } from '../../domain/intake-hold-record';
import type { IntakeHoldStore } from '../../domain/ports/intake-hold-store.port';
import type { OrderWriterPort } from '../../domain/ports/order-writer.port';
import { DefaultSpamGate, type SpamGate } from '../../domain/spam-gate';
import { aDraft, aVerifiedToken } from '../support/intake-fixtures';
import {
  A_CONTEXT,
  A_HOLD_ID,
  type GuardFindings,
  recordingGuards,
  recordingOrders,
  recordingPricing,
  recordingTransactionPorts,
  recordingWriter,
  type StepLog,
} from '../support/recording-ports';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const SIGNALS = { client: { ip: '198.51.100.7', signer: 'test' }, receivedAt: new Date('2026-11-28T12:00:00Z') };

/** What a test changes in the service's fakes: the order writer, what the screening finds and the gate. */
interface ServiceFakes extends GuardFindings {
  readonly writer?: OrderWriterPort;
  readonly gate?: SpamGate;
  readonly holds?: IntakeHoldStore;
}

/** The service over recording fakes; the transaction's steps and the replay cache writes land in `steps` too. */
function serviceWith(steps: StepLog, verdict: TokenVerdict, fakes: ServiceFakes = {}): IntakeService {
  const transactionPorts = recordingTransactionPorts(steps);
  return new IntakeService({
    pricing: recordingPricing(steps, verdict),
    orders: recordingOrders(steps),
    guards: recordingGuards(steps, fakes),
    gate: fakes.gate ?? new DefaultSpamGate(),
    replay: {
      peek: () => Promise.resolve(null),
      remember: (_hash, ref) => {
        steps.push(`remember:${ref}`);
        return Promise.resolve();
      },
    },
    meter: { increment: () => undefined },
    placement: new IntakeTransaction({
      ...transactionPorts,
      writer: fakes.writer ?? transactionPorts.writer,
      holds: fakes.holds ?? transactionPorts.holds,
    }),
  });
}

/** A gate that answers `verdict` to every intake. */
const gateAnswering = (verdict: Awaited<ReturnType<SpamGate['evaluate']>>): SpamGate => ({
  evaluate: () => Promise.resolve(verdict),
});

/** Steps that would place an order, take stock or a number, or write the event. */
const PLACING_STEPS = ['insertCodOrder', 'addCodPayment', 'nextOrderNumber', 'addOutbox'];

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
    expect(steps.indexOf('consumeClientBuckets')).toBeLessThan(steps.indexOf('challenge'));
    expect(steps.indexOf('challenge')).toBeLessThan(steps.indexOf('verify'));
  });

  it('still counts a refused token in the buckets and answers a fresh public quote', async () => {
    // Arrange
    const steps: StepLog = [];

    // Act
    const result = await serviceWith(steps, { ok: false }).accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(result.kind).toBe('mismatch');
    expect(steps).toContain('consumeClientBuckets');
    expect(steps).toContain('challenge');
    expect(steps).toContain('quote:assume_new_buyer');
    expect(steps).not.toContain('quote:read');
  });

  it('counts a verified submit in the store bucket only after its token verified', async () => {
    // Arrange
    const steps: StepLog = [];

    // Act
    await serviceWith(steps, { ok: true, token: aVerifiedToken() }).accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(steps.indexOf('verify')).toBeLessThan(steps.indexOf('consumeStoreBucket'));
  });

  it('never counts a refused token in the shared store bucket', async () => {
    // Arrange
    const steps: StepLog = [];

    // Act
    await serviceWith(steps, { ok: false }).accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(steps).not.toContain('consumeStoreBucket');
  });

  it.each([
    ['an over client bucket', { overBuckets: ['RATE_LIMIT_IP'] }],
    ['a failed Turnstile', { challengeHolds: ['TURNSTILE_FAILED'] }],
  ] as const)('never counts a submit already held by %s in the store bucket', async (_case, findings) => {
    // Arrange
    const steps: StepLog = [];
    const service = serviceWith(steps, { ok: true, token: aVerifiedToken() }, findings);

    // Act
    const result = await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(result.kind).toBe('held');
    expect(steps).not.toContain('consumeStoreBucket');
  });

  it('holds a verified submit the store bucket finds over without pricing it', async () => {
    // Arrange
    const steps: StepLog = [];
    const service = serviceWith(steps, { ok: true, token: aVerifiedToken() }, { overStore: ['RATE_LIMIT_STORE'] });

    // Act
    const result = await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(result).toMatchObject({ kind: 'held', answer: { id: A_HOLD_ID, track: null } });
    expect(steps.some((step) => step.startsWith('quote:'))).toBe(false);
  });

  it('answers a stock refusal with a fresh history-priced quote', async () => {
    // Arrange
    const steps: StepLog = [];
    const service = serviceWith(
      steps,
      { ok: true, token: aVerifiedToken() },
      {
        writer: writerRefusingAt(STOCK_REFUSAL_STEP),
      },
    );

    // Act
    const result = await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(result.kind).toBe('mismatch');
    expect(steps.filter((step) => step === 'quote:read')).toHaveLength(2);
  });

  it('fails, instead of answering a mismatch, when the store cannot build the order', async () => {
    // Arrange
    const steps: StepLog = [];
    const service = serviceWith(
      steps,
      { ok: true, token: aVerifiedToken() },
      {
        writer: writerRefusingAt('setShippingMethod'),
      },
    );

    // Act
    const accepting = service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    await expect(accepting).rejects.toBeInstanceOf(OrderBuildRefusedError);
    expect(steps.filter((step) => step === 'quote:read')).toHaveLength(1);
  });

  it('prices nothing and holds nothing for an over-bucket submit whose token is refused', async () => {
    // Arrange
    const steps: StepLog = [];
    const service = serviceWith(steps, { ok: false }, { overBuckets: ['RATE_LIMIT_DEVICE'] });

    // Act
    const result = await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(result).toEqual({ kind: 'refused' });
    expect(steps.some((step) => step.startsWith('quote:'))).toBe(false);
    expect(steps).not.toContain('insertHold');
  });

  it('holds an over-bucket submit at the token totals without pricing or placing it', async () => {
    // Arrange
    const steps: StepLog = [];
    const service = serviceWith(steps, { ok: true, token: aVerifiedToken() }, { overBuckets: ['RATE_LIMIT_IP'] });

    // Act
    const result = await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(result).toMatchObject({ kind: 'held', answer: { id: A_HOLD_ID, track: null, total: 4_000 } });
    expect(steps.filter((step) => step.startsWith('quote:') || PLACING_STEPS.includes(step))).toEqual([]);
    expect(steps.slice(-5)).toEqual([
      'lockQuote',
      'findClaim',
      'insertHold',
      'markOnHold',
      `remember:hold:${A_HOLD_ID}`,
    ]);
  });

  it('refuses an intake the gate rejects without writing anything', async () => {
    // Arrange
    const steps: StepLog = [];
    const gate = gateAnswering({ verdict: 'reject' });
    const service = serviceWith(steps, { ok: true, token: aVerifiedToken() }, { gate });

    // Act
    const result = await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(result).toEqual({ kind: 'refused' });
    expect(steps.filter((step) => step === 'insertHold' || PLACING_STEPS.includes(step))).toEqual([]);
  });

  it('holds, instead of placing, a priced intake the gate holds', async () => {
    // Arrange
    const steps: StepLog = [];
    const gate = gateAnswering({ verdict: 'hold', reasons: [{ code: 'TURNSTILE_FAILED' }], device: null });
    const service = serviceWith(steps, { ok: true, token: aVerifiedToken() }, { gate });

    // Act
    const result = await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(result).toMatchObject({ kind: 'held', answer: { id: A_HOLD_ID, track: null } });
    expect(steps).toContain('quote:read');
    expect(steps.filter((step) => PLACING_STEPS.includes(step))).toEqual([]);
  });

  it('asks the gate with the signed client address and the arrival, and holds with its reasons and device', async () => {
    // Arrange
    const asked: SpamGateInput[] = [];
    const inserted: NewIntakeHold[] = [];
    const device = {
      key: aDraft().deviceId,
      os: 'android',
      browser: 'chrome',
      inApp: 'browser',
      deviceType: 'mobile',
      submissions24h: 1,
      phones24h: 1,
      wilayas24h: 1,
    };
    const gate: SpamGate = {
      evaluate: (_ctx, input) => {
        asked.push(input);
        return Promise.resolve({
          verdict: 'hold',
          reasons: [{ code: 'TEST_ORDER' }, { code: 'JUNK_PHONE', params: { distinctDigits: 1 } }],
          device,
        });
      },
    };
    const holds: IntakeHoldStore = {
      insert: (_ctx, hold) => {
        inserted.push(hold);
        return Promise.resolve(A_HOLD_ID);
      },
      delete: () => Promise.resolve(true),
    };
    const service = serviceWith([], { ok: true, token: aVerifiedToken() }, { gate, holds });

    // Act
    const result = await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    // Assert
    expect(result).toMatchObject({ kind: 'held', answer: { id: A_HOLD_ID, track: null } });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ clientIp: '198.51.100.7', receivedAt: SIGNALS.receivedAt, holdReasons: [] });
    expect(inserted.map(({ reasons, reasonParams }) => ({ reasons, reasonParams }))).toEqual([
      { reasons: ['TEST_ORDER', 'JUNK_PHONE'], reasonParams: { JUNK_PHONE: { distinctDigits: 1 } } },
    ]);
    expect(inserted[0]?.device).toEqual(device);
  });
});
