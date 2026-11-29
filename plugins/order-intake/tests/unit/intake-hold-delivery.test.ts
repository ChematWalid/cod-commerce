import type { IntakeHoldReason } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { GuardFindings } from '../support/recording-ports';
import { spoolEntryOf } from '../../domain/spool';
import { aQuote, aVerifiedToken } from '../support/intake-fixtures';
import { A_CONTEXT, recordingPricing, type StepLog } from '../support/recording-ports';
import {
  A_REPLAY_RUN,
  aBuyerDraft,
  SPOOL_SCOPE,
  SPOOL_SIGNALS,
  spoolWorld,
  type SpoolWorld,
} from '../support/spool-ports';

/** A token signed while the destination was not delivered: shipping 0, `dr` 0 (#358). */
const UNRESOLVED = { ok: true, token: aVerifiedToken({ shipping: 0, total: 3_500, delivery: 'unresolved' }) } as const;

const holdsIn = (world: SpoolWorld): string[] => world.steps.filter((step) => step.startsWith('insertHold'));

/** Every screening that holds a submit before pricing: client buckets, Turnstile, and the store bucket. */
const HOLDING_SCREENINGS: readonly (readonly [string, GuardFindings])[] = [
  ['an over device bucket', { overBuckets: ['RATE_LIMIT_DEVICE'] }],
  ['a failed Turnstile', { challengeHolds: ['TURNSTILE_FAILED'] }],
  ['an over store bucket', { overStore: ['RATE_LIMIT_STORE'] }],
];

describe('a hold never carries an unresolved delivery (#358)', () => {
  it.each(HOLDING_SCREENINGS)('refuses a submit held by %s, writing nothing', async (_case, findings) => {
    // Arrange
    const world = spoolWorld({ verdict: UNRESOLVED, ...findings });

    // Act
    const result = await world.service.accept(A_CONTEXT, SPOOL_SCOPE, aBuyerDraft(1), SPOOL_SIGNALS);

    // Assert
    expect(result).toEqual({ kind: 'refused' });
    expect(holdsIn(world)).toEqual([]);
    expect(world.steps.some((step) => step.startsWith('quote:'))).toBe(false);
  });

  it('still holds a submit whose token delivery resolved', async () => {
    // Arrange
    const world = spoolWorld({ verdict: { ok: true, token: aVerifiedToken() }, challengeHolds: ['TURNSTILE_FAILED'] });

    // Act
    const result = await world.service.accept(A_CONTEXT, SPOOL_SCOPE, aBuyerDraft(1), SPOOL_SIGNALS);

    // Assert
    expect(result.kind).toBe('held');
  });

  it('answers 503 instead of spooling a submit whose token delivery was unresolved', async () => {
    // Arrange
    const world = spoolWorld({ verdict: UNRESOLVED, challengeHolds: ['TURNSTILE_FAILED'] });
    world.postgres.down.add('verify');

    // Act
    const answer = world.service.accept(A_CONTEXT, SPOOL_SCOPE, aBuyerDraft(1), SPOOL_SIGNALS);

    // Assert
    await expect(answer).rejects.toMatchObject({ reason: 'delivery_unresolved' });
    expect(await world.spool.length()).toBe(0);
  });
});

/** A world holding one spooled entry whose token delivery was unresolved, as spooled before the #358 check. */
async function worldWithUnresolvedEntry(holdReasons: readonly IntakeHoldReason[]): Promise<SpoolWorld> {
  const steps: StepLog = [];
  const unresolvedQuote = aQuote({ delivery: { ...aQuote().delivery, resolved: false, fee: 0, price: 0 } });
  const pricing = { ...recordingPricing(steps, UNRESOLVED), quote: () => Promise.resolve(unresolvedQuote) };
  const world = spoolWorld({ verdict: UNRESOLVED, pricing });
  const screening = { holdReasons, signals: [] };
  await world.spool.append(
    spoolEntryOf({ scope: SPOOL_SCOPE, draft: aBuyerDraft(1), signals: SPOOL_SIGNALS, screening }),
  );
  return world;
}

describe('the spool replay never holds an unresolved delivery (#358)', () => {
  it('moves a replayed held entry whose token delivery was unresolved to the dead-letter stream, writing no hold', async () => {
    // Arrange
    const world = await worldWithUnresolvedEntry(['TURNSTILE_FAILED']);

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report).toMatchObject({ held: 0, refused: 0, dead: 1 });
    expect(holdsIn(world)).toEqual([]);
    expect([...world.spool.dead.values()]).toEqual([expect.stringContaining('#358')]);
    expect(world.steps).not.toContain('verify');
  });

  it('moves a replayed entry the re-price refuses to the dead-letter stream instead of holding it for review', async () => {
    // Arrange
    const world = await worldWithUnresolvedEntry([]);

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report).toMatchObject({ held: 0, dead: 1 });
    expect(holdsIn(world)).toEqual([]);
    expect(await world.spool.length()).toBe(0);
  });
});
