import { type MeterProvider, metrics, type TracerProvider, trace } from '@opentelemetry/api';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { IntakeService, type IntakeServicePorts } from '../../application/intake.service';
import { IntakeTransaction } from '../../application/intake-transaction';
import { DefaultSpamGate } from '../../domain/spam-gate';
import { withPhaseSignals } from '../../infrastructure/intake-phase.signals';
import { aDraft, aVerifiedToken } from '../support/intake-fixtures';
import {
  A_CONTEXT,
  NO_TWIN,
  recordingGuards,
  recordingOrders,
  recordingPricing,
  recordingTransactionPorts,
  type StepLog,
} from '../support/recording-ports';
import { SPOOL_SCOPE, SPOOL_SIGNALS } from '../support/spool-ports';

let broken = false;
const timed: { name: string; labels: { phase: string } }[] = [];
const spans: { name: string; ended: boolean; errored: boolean }[] = [];

const breakable = (): void => {
  if (broken) throw new Error('broken sdk');
};

beforeAll(() => {
  metrics.setGlobalMeterProvider({
    getMeter: () => ({
      createHistogram: (name: string) => ({
        record: (_seconds: number, labels: { phase: string }) => {
          breakable();
          timed.push({ name, labels });
        },
      }),
    }),
  } as unknown as MeterProvider);
  trace.setGlobalTracerProvider({
    getTracer: () => ({
      startSpan: (name: string) => {
        breakable();
        const span = { name, ended: false, errored: false };
        spans.push(span);
        return { setStatus: () => void (span.errored = true), end: () => void (span.ended = true) };
      },
    }),
  } as unknown as TracerProvider);
});

beforeEach(() => {
  broken = false;
  timed.length = 0;
  spans.length = 0;
});

function portsRecording(steps: StepLog): IntakeServicePorts {
  return {
    pricing: recordingPricing(steps, { ok: true, token: aVerifiedToken() }),
    orders: recordingOrders(steps),
    guards: recordingGuards(steps),
    gate: new DefaultSpamGate(),
    replay: { peek: () => Promise.resolve(null), remember: () => Promise.resolve() },
    meter: { increment: () => undefined },
    placement: new IntakeTransaction(recordingTransactionPorts(steps)),
    inflight: NO_TWIN,
  };
}

const submit = (ports: IntakeServicePorts) =>
  new IntakeService(ports).accept(A_CONTEXT, SPOOL_SCOPE, aDraft(), SPOOL_SIGNALS);

describe('the submit phase signals (issue 553)', () => {
  it('times each phase of a placed order in its own ended span, labelled by phase only', async () => {
    // Act
    const result = await submit(withPhaseSignals(portsRecording([])));

    // Assert
    const phases = ['buyer_snapshot', 'gate', 'place', 'quote', 'quote', 'verify_token'];
    expect(result.kind).toBe('accepted');
    expect(timed.map(({ labels }) => labels.phase).sort()).toEqual(phases);
    expect(timed.every(({ name, labels }) => name === 'intake_phase_duration_seconds' && 'phase' in labels)).toBe(true);
    expect(spans.map(({ name }) => name).sort()).toEqual(phases.map((phase) => `order_intake.${phase}`));
    expect(spans.every(({ ended, errored }) => ended && !errored)).toBe(true);
  });

  it('gives the same answer in the same steps when the recorder is broken', async () => {
    // Arrange
    const plain: StepLog = [];
    const measured: StepLog = [];
    const expected = await submit(portsRecording(plain));
    broken = true;

    // Act
    const result = await submit(withPhaseSignals(portsRecording(measured)));

    // Assert
    expect(result).toEqual(expected);
    expect(measured).toEqual(plain);
  });

  it('marks a failed phase, times it and rethrows its error', async () => {
    // Arrange
    const ports = portsRecording([]);
    const fault = new Error('snapshot broke');
    const orders = { ...ports.orders, buyerSnapshot: () => Promise.reject(fault) };

    // Act
    const submitted = submit(withPhaseSignals({ ...ports, orders }));

    // Assert
    await expect(submitted).rejects.toBe(fault);
    expect(spans.at(-1)).toEqual({ name: 'order_intake.buyer_snapshot', ended: true, errored: true });
    expect(timed.at(-1)?.labels).toEqual({ phase: 'buyer_snapshot' });
  });
});
