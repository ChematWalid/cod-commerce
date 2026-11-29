import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { DefaultSpamGate, type IntakeForGate } from '../../domain/spam-gate';
import { aDraft } from '../support/intake-fixtures';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };

const intakeWith = (overrides: Partial<IntakeForGate>): IntakeForGate => ({
  scope: SCOPE,
  draft: aDraft(),
  holdReasons: [],
  signals: [],
  ...overrides,
});

describe('the default spam gate (D3411)', () => {
  it('default gate holds on any hold reason and accepts on signals only', async () => {
    // Arrange
    const gate = new DefaultSpamGate();

    // Act
    const held = await gate.evaluate(intakeWith({ holdReasons: ['RATE_LIMIT_DEVICE', 'TURNSTILE_FAILED'] }));
    const signalled = await gate.evaluate(intakeWith({ signals: ['TURNSTILE_MISSING', 'TURNSTILE_UNAVAILABLE'] }));
    const clean = await gate.evaluate(intakeWith({}));

    // Assert
    expect(held).toEqual({ verdict: 'hold', reasons: ['RATE_LIMIT_DEVICE', 'TURNSTILE_FAILED'] });
    expect(signalled).toEqual({ verdict: 'accept' });
    expect(clean).toEqual({ verdict: 'accept' });
  });
});
