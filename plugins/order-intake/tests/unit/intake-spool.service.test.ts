import { describe, expect, it } from 'vitest';
import { IntakeUnavailableError } from '../../domain/errors';
import type { SpoolEntry } from '../../domain/spool';
import { aDraft, aVerifiedToken } from '../support/intake-fixtures';
import { A_CONTEXT } from '../support/recording-ports';
import { SPOOL_SCOPE, spoolWorld, type SpoolWorld } from '../support/spool-ports';

const SIGNALS = { client: { ip: '198.51.100.7', signer: 'kid-1' }, receivedAt: new Date('2026-11-28T12:00:00Z') };
const VERIFIED = { ok: true, token: aVerifiedToken() } as const;

const submit = (world: SpoolWorld, draft = aDraft()) => world.service.accept(A_CONTEXT, SPOOL_SCOPE, draft, SIGNALS);

/** The one entry the spool holds. */
async function onlyEntry(world: SpoolWorld): Promise<SpoolEntry | null> {
  const entries = await world.spool.oldest(10, null);
  expect(entries).toHaveLength(1);
  return entries[0]?.entry ?? null;
}

describe('the degraded-mode spool (D3424)', () => {
  it('spools a verified submit when the transaction cannot begin and answers 202', async () => {
    // Arrange
    const world = spoolWorld({ verdict: VERIFIED });
    world.postgres.down.add('transaction');

    // Act
    const result = await submit(world);

    // Assert
    expect(result).toEqual({ kind: 'spooled' });
    const entry = await onlyEntry(world);
    expect(entry).toMatchObject({ scope: SPOOL_SCOPE, receivedAt: SIGNALS.receivedAt });
    expect(JSON.stringify([...world.spool.entries.values()])).not.toContain('198.51.100.7');
    expect(world.steps).not.toContain('insertCodOrder');
  });

  it('spools when re-pricing hits a connection error', async () => {
    // Arrange
    const world = spoolWorld({ verdict: VERIFIED });
    world.postgres.down.add('quote');

    // Act
    const result = await submit(world);

    // Assert
    expect(result).toEqual({ kind: 'spooled' });
    expect(await world.spool.length()).toBe(1);
  });

  it('spools a held submit whose hold write hits a connection error, with its hold reasons', async () => {
    // Arrange
    const world = spoolWorld({ verdict: VERIFIED, challengeHolds: ['TURNSTILE_FAILED'] });
    world.postgres.down.add('transaction');

    // Act
    const result = await submit(world);

    // Assert
    expect(result).toEqual({ kind: 'spooled' });
    expect((await onlyEntry(world))?.holdReasons).toEqual(['TURNSTILE_FAILED']);
  });

  it('answers 503 instead of spooling a submit over its device or IP bucket', async () => {
    // Arrange
    const world = spoolWorld({ verdict: VERIFIED, overBuckets: ['RATE_LIMIT_IP'] });
    world.postgres.down.add('verify');

    // Act
    const answer = submit(world);

    // Assert
    await expect(answer).rejects.toMatchObject({ reason: 'over_limit' });
    expect(await world.spool.length()).toBe(0);
  });

  it('counts the store bucket on the spool path and answers 503 when it is over', async () => {
    // Arrange
    const world = spoolWorld({ verdict: VERIFIED, overStore: ['RATE_LIMIT_STORE'] });
    world.postgres.down.add('verify');

    // Act
    const answer = submit(world);

    // Assert
    await expect(answer).rejects.toMatchObject({ reason: 'over_limit' });
    expect(world.steps.filter((step) => step === 'consumeStoreBucket')).toHaveLength(1);
  });

  it('does not count the store bucket again when the intake counted it before the fault', async () => {
    // Arrange
    const world = spoolWorld({ verdict: VERIFIED });
    world.postgres.down.add('transaction');

    // Act
    const result = await submit(world);

    // Assert
    expect(result).toEqual({ kind: 'spooled' });
    expect(world.steps.filter((step) => step === 'consumeStoreBucket')).toHaveLength(1);
  });

  it('carries the store bucket reason when the hold it causes faults, so the submit is never spooled as clean', async () => {
    // Arrange
    const world = spoolWorld({ verdict: VERIFIED, overStore: ['RATE_LIMIT_STORE'] });
    world.postgres.down.add('transaction');

    // Act
    const intake = world.intake.accept(A_CONTEXT, SPOOL_SCOPE, aDraft(), SIGNALS);
    const answer = submit(world);

    // Assert
    await expect(intake).rejects.toMatchObject({
      screening: { holdReasons: ['RATE_LIMIT_STORE'] },
      storeCounted: true,
    });
    await expect(answer).rejects.toMatchObject({ reason: 'over_limit' });
    expect(await world.spool.length()).toBe(0);
  });

  it('keeps one entry for a token sent twice and answers both with 202, spending the store bucket once', async () => {
    // Arrange
    const world = spoolWorld({ verdict: VERIFIED });
    world.postgres.down.add('verify');

    // Act
    const results = [await submit(world), await submit(world)];

    // Assert
    expect(results).toEqual([{ kind: 'spooled' }, { kind: 'spooled' }]);
    expect(await world.spool.length()).toBe(1);
    expect(world.steps.filter((step) => step === 'consumeStoreBucket')).toHaveLength(1);
  });

  it('spools on the cache alone when neither the claim lookup nor the verification can read Postgres', async () => {
    // Arrange
    const world = spoolWorld({ verdict: VERIFIED });
    world.postgres.down.add('findClaim').add('verify');

    // Act
    const result = await submit(world);

    // Assert
    expect(result).toEqual({ kind: 'spooled' });
    expect(world.steps.filter((step) => step === 'verifySignature')).toHaveLength(1);
  });

  it('does not spool a token whose signature fails, and answers 503', async () => {
    // Arrange
    const world = spoolWorld({ verdict: { ok: false } });
    world.postgres.down.add('verify');

    // Act
    const answer = submit(world);

    // Assert
    await expect(answer).rejects.toMatchObject({ reason: 'token_unverified' });
    expect(await world.spool.length()).toBe(0);
  });

  it('answers 503 when the spool write fails too', async () => {
    // Arrange
    const world = spoolWorld({ verdict: VERIFIED });
    world.postgres.down.add('transaction');
    world.spool.failAppend = true;

    // Act
    const answer = submit(world);

    // Assert
    await expect(answer).rejects.toBeInstanceOf(IntakeUnavailableError);
    await expect(answer).rejects.toMatchObject({ reason: 'spool_unavailable' });
  });

  it('does not spool when the flag is off', async () => {
    // Arrange
    const world = spoolWorld({ verdict: VERIFIED });
    world.postgres.down.add('transaction');
    world.flag.on = false;

    // Act
    const answer = submit(world);

    // Assert
    await expect(answer).rejects.toMatchObject({ reason: 'spool_disabled' });
    expect(await world.spool.length()).toBe(0);
  });

  it('keeps the Turnstile outcome taken at submit and never the Turnstile token', async () => {
    // Arrange
    const world = spoolWorld({ verdict: VERIFIED, challengeHolds: ['TURNSTILE_FAILED'] });
    world.postgres.down.add('transaction');
    const draft = aDraft({ turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' });

    // Act
    await submit(world, draft);

    // Assert
    const entry = await onlyEntry(world);
    expect(entry).toMatchObject({ turnstile: 'failed', holdReasons: ['TURNSTILE_FAILED'] });
    expect(entry?.draft).not.toHaveProperty('turnstileToken');
    expect(JSON.stringify([...world.spool.entries.values()])).not.toContain('XXXX.DUMMY.TOKEN.XXXX');
  });

  it('does not spool a failure that is not a connection fault', async () => {
    // Arrange
    const world = spoolWorld({
      verdict: VERIFIED,
      pricing: {
        verify: () => Promise.resolve(VERIFIED),
        verifySignature: () => VERIFIED,
        quote: () => Promise.reject(new Error('the engine broke')),
      },
    });

    // Act
    const answer = submit(world);

    // Assert
    await expect(answer).rejects.toThrow('the engine broke');
    expect(await world.spool.length()).toBe(0);
  });

  it('answers the intake as usual while Postgres is up', async () => {
    // Arrange
    const world = spoolWorld({ verdict: VERIFIED });

    // Act
    const result = await submit(world);

    // Assert
    expect(result.kind).toBe('accepted');
    expect(await world.spool.length()).toBe(0);
  });
});
