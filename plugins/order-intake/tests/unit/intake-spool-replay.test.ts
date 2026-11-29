import { randomUUID } from 'node:crypto';
import type { PublicOrderDraft } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { IntakePricingPort } from '../../domain/ports/intake-pricing.port';
import { aDraft, aQuote, aVerifiedToken } from '../support/intake-fixtures';
import { A_CONTEXT } from '../support/recording-ports';
import { A_REPLAY_RUN, SPOOL_SCOPE, spoolWorld, type SpoolWorld, type WorldOptions } from '../support/spool-ports';

const RECEIVED_AT = new Date('2026-11-28T12:00:00Z');
const SIGNALS = { client: { ip: null, signer: 'kid-1' }, receivedAt: RECEIVED_AT };
const VERIFIED = { ok: true, token: aVerifiedToken() } as const;

/** A draft with its own token and device, as twenty different buyers would send. */
const aBuyerDraft = (index: number): PublicOrderDraft =>
  aDraft({ quoteToken: `v1.token-${String(index)}.signature`, deviceId: randomUUID() });

/**
 * A world where Postgres is down for every submit of `drafts` (verification already fails), which all land in the
 * spool; then Postgres is back.
 */
async function spooled(drafts: readonly PublicOrderDraft[], options: WorldOptions = {}): Promise<SpoolWorld> {
  const world = spoolWorld({ verdict: VERIFIED, ...options });
  world.postgres.down.add('verify').add('transaction');
  for (const draft of drafts) await world.service.accept(A_CONTEXT, SPOOL_SCOPE, draft, SIGNALS);
  world.postgres.down.clear();
  return world;
}

const orders = (world: SpoolWorld): number =>
  [...world.postgres.claims.values()].filter((claim) => claim.kind === 'order').length;

/** Pricing that verifies a token only at its arrival instant, and prices a returning buyer above a new one. */
function arrivalOnlyPricing(historyTotal: number): IntakePricingPort {
  const atArrival = (at: Date | undefined) => at?.getTime() === RECEIVED_AT.getTime();
  return {
    verify: (_ctx, check) => Promise.resolve(atArrival(check.at) ? VERIFIED : { ok: false }),
    verifySignature: () => VERIFIED,
    quote: (_ctx, _scope, _request, mode) =>
      Promise.resolve(aQuote({ total: mode === 'read' ? historyTotal : aQuote().total })),
  };
}

describe('the spool replay (D3424)', () => {
  it('creates each spooled order once even when it runs twice', async () => {
    // Arrange
    const world = await spooled(Array.from({ length: 20 }, (_, index) => aBuyerDraft(index)));

    // Act
    const first = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);
    const second = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(first.replayed).toBe(20);
    expect(second).toEqual({ replayed: 0, held: 0, kept: 0, stopped: 0 });
    expect(orders(world)).toBe(20);
    expect(await world.spool.length()).toBe(0);
  });

  it('places one order for a submit spooled twice, as a double tap during the outage sends it', async () => {
    // Arrange
    const draft = aBuyerDraft(1);
    const world = await spooled([draft, draft]);

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report.replayed).toBe(2);
    expect(orders(world)).toBe(1);
    expect(await world.spool.length()).toBe(0);
  });

  it('places nothing twice when the entry outlived its committed order', async () => {
    // Arrange
    const world = await spooled([aBuyerDraft(1)]);
    const remove = world.spool.remove.bind(world.spool);
    world.spool.remove = () => Promise.reject(new Error('Connection is closed.'));
    await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);
    world.spool.remove = remove;

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report.replayed).toBe(1);
    expect(orders(world)).toBe(1);
    expect(await world.spool.length()).toBe(0);
  });

  it('verifies each token at the instant it arrived, so an outage past the quote TTL loses nothing', async () => {
    // Arrange
    const world = await spooled([aBuyerDraft(1), aBuyerDraft(2)], { pricing: arrivalOnlyPricing(aQuote().total) });

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report).toEqual({ replayed: 2, held: 0, kept: 0, stopped: 0 });
    expect(orders(world)).toBe(2);
  });

  it('never asks Turnstile or the buckets again at replay', async () => {
    // Arrange
    const world = await spooled([aBuyerDraft(1)]);
    const screeningSteps = ['challenge', 'consumeClientBuckets', 'consumeStoreBucket'];
    const before = world.steps.filter((step) => screeningSteps.includes(step)).length;

    // Act
    await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(world.steps.filter((step) => screeningSteps.includes(step))).toHaveLength(before);
  });

  it('holds a history-free spooled token whose buyer history changed with SPOOL_REPRICE_MISMATCH', async () => {
    // Arrange
    const world = await spooled([aBuyerDraft(1)], { pricing: arrivalOnlyPricing(aQuote().total + 500) });

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report.held).toBe(1);
    expect(world.steps).toContain('insertHold:SPOOL_REPRICE_MISMATCH');
    expect(orders(world)).toBe(0);
    expect(await world.spool.length()).toBe(0);
  });

  it('holds a spooled held submit at replay with the reasons it had at submit time', async () => {
    // Arrange
    const world = await spooled([aBuyerDraft(1)], { overBuckets: ['RATE_LIMIT_IP'] });

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report.held).toBe(1);
    expect(world.steps).toContain('insertHold:RATE_LIMIT_IP');
  });

  it('stops and keeps every entry while Postgres is still down', async () => {
    // Arrange
    const world = await spooled([aBuyerDraft(1), aBuyerDraft(2)]);
    world.postgres.down.add('transaction');

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report.stopped).toBe(1);
    expect(await world.spool.length()).toBe(2);
  });

  it('keeps an entry it cannot read, says so, and replays the ones after it', async () => {
    // Arrange
    const world = await spooled([]);
    world.spool.appendRaw(['v', '1', 'e', '{"scope":{}}']);
    world.postgres.down.add('transaction');
    await world.service.accept(A_CONTEXT, SPOOL_SCOPE, aBuyerDraft(1), SIGNALS);
    world.postgres.down.clear();

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report).toEqual({ replayed: 1, held: 0, kept: 1, stopped: 0 });
    expect(await world.spool.length()).toBe(1);
    expect(world.errors).toEqual([expect.stringContaining('cannot be read back')]);
  });

  it('stops between entries once the deadline passed', async () => {
    // Arrange
    const world = await spooled([aBuyerDraft(1)]);
    const run = { deadline: RECEIVED_AT, clock: () => RECEIVED_AT };

    // Act
    const report = await world.replay.replay(A_CONTEXT, run);

    // Assert
    expect(report.replayed).toBe(0);
    expect(await world.spool.length()).toBe(1);
  });
});
