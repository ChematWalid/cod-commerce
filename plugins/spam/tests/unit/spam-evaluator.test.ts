import type { PublicOrderDraft, SpamLevel } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { heldDeviceOf, type VelocityCounts } from '../../domain/held-device';
import { aDraft, DEVICE, evaluatorIn, inputOf, ONE_SUBMIT, RECEIVED_AT, TENANT } from '../fakes/evaluator-world';

describe('the spam evaluator (D4504, D4505, D4514)', () => {
  it('holds a "test" order with a repeated-digit phone as TEST_ORDER and JUNK_PHONE, with its device', async () => {
    // Arrange
    const { evaluator, recorded } = evaluatorIn();
    const draft = aDraft('test', '+213555555555');

    // Act
    const verdict = await evaluator.evaluate(TENANT, inputOf(draft));

    // Assert
    expect(verdict).toEqual({
      verdict: 'hold',
      reasons: [{ code: 'TEST_ORDER' }, { code: 'JUNK_PHONE', params: { distinctDigits: 1 } }],
      device: heldDeviceOf(draft, ONE_SUBMIT),
    });
    expect(recorded).toEqual([
      { submitId: 'token', deviceKey: DEVICE, phoneE164: '+213555555555', provinceCode: '16', at: RECEIVED_AT },
    ]);
  });

  it('accepts a clean buyer at the default level when the store saved no settings', async () => {
    // Arrange
    const { evaluator } = evaluatorIn({ level: null });

    // Act
    const verdict = await evaluator.evaluate(TENANT, inputOf(aDraft()));

    // Assert
    expect(verdict).toEqual({ verdict: 'accept' });
  });

  it('never holds an allow-listed phone or trusted device for its own rules, and counts no velocity', async () => {
    // Arrange
    const { evaluator, recorded } = evaluatorIn({ standing: 'allowed', counts: { ...ONE_SUBMIT, submissions24h: 99 } });

    // Act
    const verdict = await evaluator.evaluate(TENANT, inputOf(aDraft('test', '+213555555555')));

    // Assert
    expect(verdict).toEqual({ verdict: 'accept' });
    expect(recorded).toEqual([]);
  });

  it('still holds an allow-listed buyer the screening held (rate limit, Turnstile), with no device', async () => {
    // Arrange
    const { evaluator } = evaluatorIn({ standing: 'allowed' });

    // Act
    const verdict = await evaluator.evaluate(TENANT, inputOf(aDraft(), ['RATE_LIMIT_IP']));

    // Assert
    expect(verdict).toEqual({ verdict: 'hold', reasons: [{ code: 'RATE_LIMIT_IP' }], device: null });
  });

  it('refuses a blocked buyer, even one the screening held, and counts no velocity', async () => {
    // Arrange
    const { evaluator, recorded } = evaluatorIn({ standing: 'blocked' });

    // Act
    const clean = await evaluator.evaluate(TENANT, inputOf(aDraft()));
    const screened = await evaluator.evaluate(TENANT, inputOf(aDraft(), ['TURNSTILE_FAILED']));

    // Assert
    expect([clean, screened]).toEqual([{ verdict: 'reject' }, { verdict: 'reject' }]);
    expect(recorded).toEqual([]);
  });

  it('at level Off holds none of its own reasons but keeps the screening holds (D4514)', async () => {
    // Arrange
    const { evaluator } = evaluatorIn({ level: 'off', counts: { submissions24h: 99, phones24h: 99, wilayas24h: 99 } });
    const junk = aDraft('test', '+213555555555');

    // Act
    const clean = await evaluator.evaluate(TENANT, inputOf(junk));
    const screened = await evaluator.evaluate(TENANT, inputOf(junk, ['RATE_LIMIT_DEVICE']));

    // Assert
    expect(clean).toEqual({ verdict: 'accept' });
    expect(screened).toMatchObject({ verdict: 'hold', reasons: [{ code: 'RATE_LIMIT_DEVICE' }] });
  });

  it('puts the screening reasons first, then its own', async () => {
    // Arrange
    const { evaluator } = evaluatorIn();

    // Act
    const verdict = await evaluator.evaluate(TENANT, inputOf(aDraft('test'), ['TURNSTILE_FAILED']));

    // Assert
    expect(verdict).toMatchObject({ verdict: 'hold', reasons: [{ code: 'TURNSTILE_FAILED' }, { code: 'TEST_ORDER' }] });
  });

  it('holds a device over the standard limits for velocity', async () => {
    // Arrange
    const counts = { submissions24h: 11, phones24h: 5, wilayas24h: 1 };
    const { evaluator } = evaluatorIn({ counts });

    // Act
    const verdict = await evaluator.evaluate(TENANT, inputOf(aDraft()));

    // Assert
    expect(verdict).toEqual({
      verdict: 'hold',
      reasons: [
        { code: 'DEVICE_VELOCITY', params: { submissions24h: 11, wilayas24h: 1 } },
        { code: 'PHONE_VELOCITY', params: { phones24h: 5 } },
      ],
      device: heldDeviceOf(aDraft(), counts),
    });
  });

  it('weighs a submit without velocity when the counts are unavailable (fail open, D4503)', async () => {
    // Arrange
    const { evaluator } = evaluatorIn({ counts: null });

    // Act
    const clean = await evaluator.evaluate(TENANT, inputOf(aDraft()));
    const junk = await evaluator.evaluate(TENANT, inputOf(aDraft('test')));

    // Assert
    expect(clean).toEqual({ verdict: 'accept' });
    expect(junk).toEqual({
      verdict: 'hold',
      reasons: [{ code: 'TEST_ORDER' }],
      device: heldDeviceOf(aDraft(), { submissions24h: 0, phones24h: 0, wilayas24h: 0 }),
    });
  });

  it('holds strictly more of the fixed fixture set at Strict than at Standard', async () => {
    // Arrange
    const fixtures: { draft: PublicOrderDraft; counts: VelocityCounts }[] = [
      { draft: aDraft(), counts: ONE_SUBMIT },
      { draft: aDraft('test'), counts: ONE_SUBMIT },
      { draft: aDraft('Amina', '+213555555555'), counts: ONE_SUBMIT },
      { draft: aDraft('Amina', '+213555555566'), counts: ONE_SUBMIT },
      { draft: aDraft(), counts: { submissions24h: 6, phones24h: 1, wilayas24h: 1 } },
      { draft: aDraft(), counts: { submissions24h: 2, phones24h: 3, wilayas24h: 1 } },
      { draft: aDraft(), counts: { submissions24h: 2, phones24h: 1, wilayas24h: 3 } },
      { draft: aDraft(), counts: { submissions24h: 12, phones24h: 1, wilayas24h: 1 } },
    ];
    const heldAt = async (level: SpamLevel): Promise<number[]> => {
      const held: number[] = [];
      for (const [index, { draft, counts }] of fixtures.entries()) {
        const { evaluator } = evaluatorIn({ level, counts });
        if ((await evaluator.evaluate(TENANT, inputOf(draft))).verdict === 'hold') held.push(index);
      }
      return held;
    };

    // Act
    const standard = await heldAt('standard');
    const strict = await heldAt('strict');

    // Assert
    expect(standard.every((index) => strict.includes(index))).toBe(true);
    expect(strict.length).toBeGreaterThan(standard.length);
    expect(await heldAt('off')).toEqual([]);
  });
});
