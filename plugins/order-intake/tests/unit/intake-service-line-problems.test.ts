import type { LineProblem } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { STOCK_REFUSAL_STEP } from '../../domain/constants';
import { OrderBuildRefusedError } from '../../domain/errors';
import type { IntakeClaim } from '../../domain/intake';
import { aDraft, aQuote, aVerifiedToken } from '../support/intake-fixtures';
import { serviceWith } from '../support/intake-service';
import { SCOPE } from '../support/placement-fixtures';
import {
  A_CONTEXT,
  recordingOrders,
  recordingPricing,
  recordingWriter,
  type StepLog,
} from '../support/recording-ports';
import { A_REPLAY_RUN, aBuyerDraft, spooledWorld } from '../support/spool-ports';

const SIGNALS = { client: { ip: '198.51.100.7', signer: 'test' }, receivedAt: new Date('2026-11-28T12:00:00Z') };
const VERIFIED = { ok: true, token: aVerifiedToken() } as const;
const soldOutQuote = (reason: LineProblem['reason'] = 'sold-out') =>
  aQuote({ available: false, quoteToken: null, expiresAt: null, lineProblems: [{ variantId: '7', reason }] });

describe("a submit whose lines can't be ordered any more", () => {
  it.each(['sold-out', 'too-few-left'] as const)('is refused with the line and why: %s', async (reason) => {
    const steps: StepLog = [];
    const service = serviceWith(steps, VERIFIED, { quoteNow: () => soldOutQuote(reason) });

    const result = await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    expect(result).toMatchObject({
      kind: 'mismatch',
      quote: { available: false, quoteToken: null, lineProblems: [{ variantId: '7', reason }] },
    });
    expect(steps).not.toContain('ensureGuest');
  });

  it('names the line when the last unit goes between the quote and the order', async () => {
    let isGone = false;
    const writer = {
      ...recordingWriter([]),
      addCodPayment: () => {
        isGone = true;
        return Promise.reject(new OrderBuildRefusedError(STOCK_REFUSAL_STEP, 'gone under the lock'));
      },
    };
    const service = serviceWith([], VERIFIED, { writer, quoteNow: () => (isGone ? soldOutQuote() : aQuote()) });

    const result = await service.accept(A_CONTEXT, SCOPE, aDraft(), SIGNALS);

    expect(result).toMatchObject({
      kind: 'mismatch',
      quote: { available: false, lineProblems: [{ variantId: '7', reason: 'sold-out' }] },
    });
  });

  it('answers the order its own twin just placed with the last unit, never sold out', async () => {
    const draft = aDraft();
    const claim: IntakeClaim = {
      kind: 'order',
      id: '5100000000000000001',
      orderNumber: '#00000001',
      deviceId: draft.deviceId,
      createdAt: SIGNALS.receivedAt,
    };
    let isPlaced = false;
    const orders = { ...recordingOrders([]), findClaim: () => Promise.resolve(isPlaced ? claim : null) };
    const quoteNow = () => {
      isPlaced = true;
      return soldOutQuote();
    };

    const result = await serviceWith([], VERIFIED, { orders, quoteNow }).accept(A_CONTEXT, SCOPE, draft, SIGNALS);

    expect(result).toMatchObject({ kind: 'accepted', answer: { id: claim.id, track: '#00000001' } });
  });

  it('is held for review once when it was received while the database was down', async () => {
    const world = await spooledWorld([aBuyerDraft(1)], { pricing: recordingPricing([], VERIFIED, soldOutQuote) });

    const reports = [
      await world.replay.replay(A_CONTEXT, A_REPLAY_RUN),
      await world.replay.replay(A_CONTEXT, A_REPLAY_RUN),
    ];

    expect(reports.map(({ held, kept, dead }) => [held, kept, dead])).toEqual([
      [1, 0, 0],
      [0, 0, 0],
    ]);
    expect(world.steps).toContain('insertHold:SPOOL_REPRICE_MISMATCH');
    expect(await world.spool.length()).toBe(0);
  });
});
