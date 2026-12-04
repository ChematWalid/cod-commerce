import {
  type IntakeHoldReason,
  type PublicOrderDraft,
  type SpamGateInput,
  type SpamLevel,
  toBusinessId,
  toStoreId,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { BuyerStanding } from '../../application/ports/buyer-standing.port';
import type { VelocitySubmit } from '../../application/ports/device-velocity.port';
import { SpamEvaluator } from '../../application/spam-evaluator';
import { heldDeviceOf, type VelocityCounts } from '../../domain/held-device';

const TENANT = { businessId: toBusinessId('9101') };
const STORE = toStoreId('9201');
const DEVICE = '0b6f4c1e-7d1a-4c55-9a43-5f2a3c0e9b11';
const RECEIVED_AT = new Date('2026-12-01T10:00:00Z');
const UA = 'Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';
const ONE_SUBMIT: VelocityCounts = { submissions24h: 1, phones24h: 1, wilayas24h: 1 };

/** A draft by `name` on `phone` (E.164), from {@link DEVICE} with {@link UA}. */
const aDraft = (name = 'Amina Buyer', phone = '+213555123456'): PublicOrderDraft => ({
  quoteToken: 'token',
  stopdesk: false,
  codes: [],
  deviceId: DEVICE,
  pageMs: 15_000,
  formMs: 9_000,
  overweightFeeShown: 0,
  orderClient: { name, phone, provinceCode: '16', townOns: '1601' },
  orderItems: [{ variantId: '1', quantity: 1 }],
  userAgent: UA,
});

const inputOf = (draft: PublicOrderDraft, holdReasons: readonly IntakeHoldReason[] = []): SpamGateInput => ({
  scope: { ...TENANT, storeId: STORE },
  draft,
  holdReasons,
  signals: [],
  clientIp: '198.51.100.7',
  receivedAt: RECEIVED_AT,
});

/** What the fakes answer: the buyer's standing, the store level (none stored by default) and the velocity. */
interface World {
  readonly standing?: BuyerStanding;
  readonly level?: SpamLevel | null;
  readonly counts?: VelocityCounts | null;
}

/** An evaluator over fakes answering `world`; `recorded` keeps every velocity submit. */
function evaluatorIn(world: World = {}): { evaluator: SpamEvaluator; recorded: VelocitySubmit[] } {
  const recorded: VelocitySubmit[] = [];
  const evaluator = new SpamEvaluator({
    standing: { standingOf: () => Promise.resolve(world.standing ?? 'none') },
    settings: { levelOf: () => Promise.resolve(world.level ?? null) },
    velocity: {
      record: (_scope, submit) => {
        recorded.push(submit);
        return Promise.resolve(world.counts === undefined ? ONE_SUBMIT : world.counts);
      },
    },
  });
  return { evaluator, recorded };
}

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
    expect(recorded).toEqual([{ deviceKey: DEVICE, phoneE164: '+213555555555', provinceCode: '16', at: RECEIVED_AT }]);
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
