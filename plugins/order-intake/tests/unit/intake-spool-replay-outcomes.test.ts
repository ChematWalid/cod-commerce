import { describe, expect, it } from 'vitest';
import { IntakeClaims } from '../../application/intake-claims';
import { intakeQuoteRequestOf } from '../../domain/intake-request';
import { INTAKE_SPOOL_MAX_ATTEMPTS } from '../../domain/spool-constants';
import { QueryFailedError } from 'typeorm';
import type { IntakePricingPort } from '../../domain/ports/intake-pricing.port';
import { aDraft, aVerifiedToken } from '../support/intake-fixtures';
import { A_CONTEXT, NO_TWIN, recordingOrders, recordingPricing } from '../support/recording-ports';
import {
  A_REPLAY_RUN,
  aBuyerDraft,
  ordersIn,
  SPOOL_SCOPE,
  SPOOL_SIGNALS,
  spooledWorld,
  TASK_CONTEXT,
} from '../support/spool-ports';

describe('the spool replay outcomes (D3488, D3493)', () => {
  it('holds a spooled held submit at replay with the reasons it had at submit time', async () => {
    // Arrange
    const world = await spooledWorld([aBuyerDraft(1)], { challengeHolds: ['TURNSTILE_FAILED'] });

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report.held).toBe(1);
    expect(world.steps).toContain('insertHold:TURNSTILE_FAILED');
  });

  it('holds an entry whose store no longer takes orders with SPOOL_REFUSED and its own reasons, in the task context', async () => {
    // Arrange
    const world = await spooledWorld([aBuyerDraft(1)], { challengeHolds: ['TURNSTILE_FAILED'] });
    world.store.active = false;

    // Act
    const report = await world.replay.replay(TASK_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report.held).toBe(1);
    expect(world.steps).toContain('insertHold:TURNSTILE_FAILED,SPOOL_REFUSED');
    expect(world.postgres.holdContexts).toEqual([TASK_CONTEXT]);
    expect(await world.spool.length()).toBe(0);
  });

  it('deletes an entry the spam gate refuses at replay and writes nothing, logging no buyer data', async () => {
    // Arrange
    const draft = aBuyerDraft(1);
    const world = await spooledWorld([draft], { gate: { evaluate: () => Promise.resolve({ verdict: 'reject' }) } });

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report.refused).toBe(1);
    expect(world.steps.filter((step) => step.startsWith('insertHold'))).toEqual([]);
    expect(ordersIn(world)).toBe(0);
    expect(await world.spool.length()).toBe(0);
    expect(world.log.warnings.join(' ')).not.toContain(draft.orderClient.phone);
  });

  it('moves an entry it cannot read to the dead-letter stream and replays the ones after it', async () => {
    // Arrange
    const world = await spooledWorld([]);
    world.spool.appendRaw(['v', '1', 'e', '{"scope":{}}']);
    world.postgres.down.add('verify').add('transaction');
    await world.service.accept(A_CONTEXT, SPOOL_SCOPE, aBuyerDraft(1), SPOOL_SIGNALS);
    world.postgres.down.clear();

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report).toMatchObject({ replayed: 1, dead: 1 });
    expect(world.log.outcomes).toEqual(['dead', 'replayed']);
    expect([...world.spool.dead.values()]).toEqual(['it cannot be read back']);
    expect(await world.spool.length()).toBe(0);
  });

  it('keeps an entry that fails for another reason, then moves it to the dead-letter stream after the last attempt', async () => {
    // Arrange
    const world = await spooledWorld([aBuyerDraft(1)]);
    world.store.broken = true;
    const reports = [];

    // Act
    for (let run = 0; run < INTAKE_SPOOL_MAX_ATTEMPTS; run += 1) {
      reports.push(await world.replay.replay(A_CONTEXT, A_REPLAY_RUN));
    }

    // Assert
    expect(reports.slice(0, -1).every((report) => report.kept === 1)).toBe(true);
    expect(reports.at(-1)?.dead).toBe(1);
    expect(await world.spool.length()).toBe(0);
  });

  it('ignores a claim only the replay cache knows of, and trusts the tables', async () => {
    // Arrange
    const steps: string[] = [];
    const claims = new IntakeClaims({
      pricing: recordingPricing(steps, { ok: false }),
      orders: recordingOrders(steps),
      replay: { peek: () => Promise.resolve('order:1'), remember: () => Promise.resolve() },
      inflight: NO_TWIN,
    });
    const draft = aDraft();
    const submit = {
      ctx: A_CONTEXT,
      scope: SPOOL_SCOPE,
      draft,
      quoteHash: 'a'.repeat(64),
      request: intakeQuoteRequestOf(draft),
      signals: SPOOL_SIGNALS,
    };

    // Act
    const live = await claims.earlier(submit);
    const replayed = await claims.earlier({
      ...submit,
      replay: { receivedAt: SPOOL_SIGNALS.receivedAt, screening: { holdReasons: [], signals: [] } },
    });

    // Assert
    expect(live).toEqual({ kind: 'used' });
    expect(replayed).toBeNull();
  });

  it('keeps an entry whose replay hits a lock timeout and writes no hold', async () => {
    // Arrange
    const verified = { ok: true, token: aVerifiedToken() } as const;
    const lockTimeout = Object.assign(new Error('canceling statement due to lock timeout'), { code: '55P03' });
    const pricing: IntakePricingPort = {
      verify: () => Promise.resolve(verified),
      verifySignature: () => verified,
      quote: () => Promise.reject(new QueryFailedError('SELECT', [], lockTimeout)),
    };
    const world = await spooledWorld([aBuyerDraft(1)], { pricing });

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report.kept).toBe(1);
    expect(world.steps.filter((step) => step.startsWith('insertHold'))).toEqual([]);
    expect(await world.spool.length()).toBe(1);
  });

  it('dead-letters an entry whose business does not own its store and writes nothing in either business', async () => {
    // Arrange
    const world = await spooledWorld([aBuyerDraft(1)]);
    world.store.foreign = true;

    // Act
    const report = await world.replay.replay(A_CONTEXT, A_REPLAY_RUN);

    // Assert
    expect(report).toMatchObject({ replayed: 0, held: 0, dead: 1 });
    expect(world.steps.filter((step) => step.startsWith('insertHold') || step === 'insertCodOrder')).toEqual([]);
    expect([...world.spool.dead.values()]).toEqual(['its business does not own its store']);
  });
});
