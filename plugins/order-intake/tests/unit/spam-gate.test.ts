import { type SpamGateInput, type SpamGateVerdict, toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { DefaultSpamGate, type SpamGate } from '../../domain/spam-gate';
import { SpamGateRegistry } from '../../infrastructure/spam-gate.registry';
import { aDraft } from '../support/intake-fixtures';
import { A_CONTEXT } from '../support/recording-ports';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };

const intakeWith = (overrides: Partial<SpamGateInput>): SpamGateInput => ({
  scope: SCOPE,
  draft: aDraft(),
  holdReasons: [],
  signals: [],
  clientIp: '198.51.100.7',
  receivedAt: new Date('2026-12-01T10:00:00Z'),
  ...overrides,
});

/** A registered evaluator that answers `verdict` and keeps what it was asked. */
const evaluatorAnswering = (verdict: SpamGateVerdict): SpamGate & { asked: SpamGateInput[] } => {
  const asked: SpamGateInput[] = [];
  return {
    asked,
    evaluate: (_ctx, input) => {
      asked.push(input);
      return Promise.resolve(verdict);
    },
  };
};

describe('the default spam gate (D3411)', () => {
  it('default gate holds on any hold reason and accepts on signals only', async () => {
    // Arrange
    const gate = new DefaultSpamGate();

    // Act
    const held = await gate.evaluate(A_CONTEXT, intakeWith({ holdReasons: ['RATE_LIMIT_DEVICE', 'TURNSTILE_FAILED'] }));
    const signalled = await gate.evaluate(
      A_CONTEXT,
      intakeWith({ signals: ['TURNSTILE_MISSING', 'TURNSTILE_UNAVAILABLE'] }),
    );
    const clean = await gate.evaluate(A_CONTEXT, intakeWith({}));

    // Assert
    expect(held).toEqual({
      verdict: 'hold',
      reasons: [{ code: 'RATE_LIMIT_DEVICE' }, { code: 'TURNSTILE_FAILED' }],
      device: null,
    });
    expect(signalled).toEqual({ verdict: 'accept' });
    expect(clean).toEqual({ verdict: 'accept' });
  });
});

describe('the spam gate registry (D4501)', () => {
  it('keeps the P3 gate while no evaluator registered', async () => {
    // Arrange
    const registry = new SpamGateRegistry();

    // Act
    const verdict = await registry.evaluate(A_CONTEXT, intakeWith({ holdReasons: ['RATE_LIMIT_IP'] }));

    // Assert
    expect(registry.registered()).toBe(false);
    expect(verdict).toEqual({ verdict: 'hold', reasons: [{ code: 'RATE_LIMIT_IP' }], device: null });
  });

  it('asks the registered evaluator with the whole input and answers its verdict', async () => {
    // Arrange
    const registry = new SpamGateRegistry();
    const evaluator = evaluatorAnswering({ verdict: 'reject' });
    registry.register(evaluator);
    const input = intakeWith({});

    // Act
    const verdict = await registry.evaluate(A_CONTEXT, input);

    // Assert
    expect(registry.registered()).toBe(true);
    expect(verdict).toEqual({ verdict: 'reject' });
    expect(evaluator.asked).toEqual([input]);
  });

  it('refuses a second evaluator: one slot, never a silent swap', () => {
    // Arrange
    const registry = new SpamGateRegistry();
    registry.register(evaluatorAnswering({ verdict: 'accept' }));

    // Act
    const second = (): void => {
      registry.register(evaluatorAnswering({ verdict: 'reject' }));
    };

    // Assert
    expect(second).toThrow(/already registered/u);
  });
});
