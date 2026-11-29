import { describe, expect, it } from 'vitest';
import type { IntakePricingPort } from '../../domain/ports/intake-pricing.port';
import { aQuote, aVerifiedToken } from '../support/intake-fixtures';
import { A_CONTEXT } from '../support/recording-ports';
import {
  A_REPLAY_RUN,
  aBuyerDraft,
  ordersIn,
  SPOOL_SCOPE,
  SPOOL_SIGNALS,
  SPOOLED_AT,
  spooledWorld,
} from '../support/spool-ports';

const VERIFIED = { ok: true, token: aVerifiedToken() } as const;
const EMPTY_REPORT = { replayed: 0, held: 0, refused: 0, kept: 0, unrecorded: 0, dead: 0, stopped: 0 };

/** Pricing that verifies a token only at its arrival instant, and prices a returning buyer at `historyTotal`. */
function arrivalOnlyPricing(historyTotal: number): IntakePricingPort {
  const atArrival = (at: Date | undefined) => at?.getTime() === SPOOLED_AT.getTime();
  return {
    verify: (_ctx, check) => Promise.resolve(atArrival(check.at) ? VERIFIED : { ok: false }),
    verifySignature: () => VERIFIED,
    quote: (_ctx, _scope, _request, mode) =>
      Promise.resolve(aQuote({ total: mode === 'read' ? historyTotal : aQuote().total })),
  };
}

describe('the spool replay (D3424, D3488)', () => {
  it('creates each spooled order once even when it runs twice', async () => {
    // Arrange
    const world = await spooledWorld(Array.from({ length: 20 }, (_, index) => aBuyerDraft(index)));

    // Act
    const first = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);
    const second = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(first.replayed).toBe(20);
    expect(second).toEqual(EMPTY_REPORT);
    expect(ordersIn(world)).toBe(20);
    expect(await world.spool.length()).toBe(0);
  });

  it('places nothing twice when the delete after commit failed, and logs it as a failed delete', async () => {
    // Arrange
    const world = await spooledWorld([aBuyerDraft(1)]);
    world.spool.failRemove = true;
    const first = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);
    world.spool.failRemove = false;

    // Act
    const second = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(first.replayed).toBe(1);
    expect(world.log.errors).toEqual([expect.stringContaining('its delete failed')]);
    expect(second.replayed).toBe(1);
    expect(ordersIn(world)).toBe(1);
    expect(await world.spool.length()).toBe(0);
  });

  it('verifies each token at the instant it arrived, so an outage past the quote TTL loses nothing', async () => {
    // Arrange
    const world = await spooledWorld([aBuyerDraft(1), aBuyerDraft(2)], { pricing: arrivalOnlyPricing(4_000) });

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report).toEqual({ ...EMPTY_REPORT, replayed: 2 });
    expect(ordersIn(world)).toBe(2);
  });

  it('never asks Turnstile or the buckets again at replay', async () => {
    // Arrange
    const world = await spooledWorld([aBuyerDraft(1)]);
    const screeningSteps = ['challenge', 'consumeClientBuckets', 'consumeStoreBucket'];
    const before = world.steps.filter((step) => screeningSteps.includes(step)).length;

    // Act
    await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(world.steps.filter((step) => screeningSteps.includes(step))).toHaveLength(before);
  });

  it('holds a history-free spooled token whose buyer history changed with SPOOL_REPRICE_MISMATCH', async () => {
    // Arrange
    const world = await spooledWorld([aBuyerDraft(1)], { pricing: arrivalOnlyPricing(4_500) });

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report.held).toBe(1);
    expect(world.steps).toContain('insertHold:SPOOL_REPRICE_MISMATCH');
    expect(ordersIn(world)).toBe(0);
    expect(await world.spool.length()).toBe(0);
  });

  it('counts a drifted honoured token once, though it was priced before the fault and again at replay', async () => {
    // Arrange
    const drifted = { ok: true, token: aVerifiedToken({ historyPriced: true }) } as const;
    const pricing: IntakePricingPort = {
      verify: () => Promise.resolve(drifted),
      verifySignature: () => drifted,
      quote: () => Promise.resolve(aQuote({ total: 4_200 })),
    };
    const world = await spooledWorld([], { pricing });
    world.postgres.down.add('transaction');
    await world.service.accept(A_CONTEXT, SPOOL_SCOPE, aBuyerDraft(1), SPOOL_SIGNALS);
    world.postgres.down.clear();

    // Act
    await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(ordersIn(world)).toBe(1);
    expect(world.meter.count).toBe(1);
  });

  it('stops and keeps every entry while Postgres is still down', async () => {
    // Arrange
    const world = await spooledWorld([aBuyerDraft(1), aBuyerDraft(2)]);
    world.postgres.down.add('transaction');

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report.stopped).toBe(1);
    expect(await world.spool.length()).toBe(2);
  });

  it('stops between entries once the deadline passed', async () => {
    // Arrange
    const world = await spooledWorld([aBuyerDraft(1)]);
    const run = { deadline: SPOOLED_AT, clock: () => SPOOLED_AT };

    // Act
    const report = await world.replay.replay(A_CONTEXT, run);

    // Assert
    expect(report.replayed).toBe(0);
    expect(await world.spool.length()).toBe(1);
  });
});
