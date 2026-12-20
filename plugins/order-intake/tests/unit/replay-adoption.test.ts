import { INTAKE_HOLD_REASONS, type IntakeHoldReason, SPAM_HOLD_REASONS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { IntakeClaim } from '../../domain/intake';
import { adoptsHold } from '../../domain/replay';

const DEVICE = '0b0d5f4e-5b0e-4f4b-9a56-0b4a5c1d2e3f';
const AT = new Date('2026-12-04T10:00:00Z');

const holdFor = (reasons: readonly IntakeHoldReason[]): IntakeClaim => ({
  kind: 'hold',
  id: '1',
  deviceId: DEVICE,
  reasons,
  createdAt: AT,
  answer: { accepted: true, track: null } as never,
});

describe('adoptsHold (D3450, D4508, D4603)', () => {
  it('lets a clean twin adopt a hold made only for being a copy', () => {
    expect(adoptsHold(holdFor(['TURNSTILE_FAILED']), DEVICE, AT)).toBe(true);
  });

  it.each([...SPAM_HOLD_REASONS])('never adopts a hold with the spam reason %s', (reason) => {
    expect(adoptsHold(holdFor(['TURNSTILE_FAILED', reason]), DEVICE, AT)).toBe(false);
  });

  it('never adopts a rule hold (RULE)', () => {
    expect(INTAKE_HOLD_REASONS).toContain('RULE');
    expect(adoptsHold(holdFor(['RULE']), DEVICE, AT)).toBe(false);
  });
});
