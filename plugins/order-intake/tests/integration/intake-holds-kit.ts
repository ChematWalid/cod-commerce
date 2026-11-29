import { RATE_LIMIT_POLICIES, RateLimiter, type RateLimitPolicyName } from '@cod/plugin-rate-limit';
import { randomUUID } from 'node:crypto';
import { TURNSTILE_ACTIONS } from '@cod/shared';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll } from 'vitest';
import type { IntakeChallengeOptions } from '../../infrastructure/plugin-options';
import { startSiteverifyStub, type SiteverifyStub } from './siteverify-stub';
import { sql } from './order-intake-http-kit';

/** The host of the challenge page the intake under test expects tokens from (D3412). */
export const CHALLENGE_HOST = 'challenge.example.test';
/**
 * A new Turnstile token, as the challenge page posts one for every submit; only the stub reads it. Tokens are
 * single-use (D3441), so each submit that reaches screening needs its own.
 */
export const aTurnstileToken = (): string => `synthetic-turnstile-token-${randomUUID()}`;
/** What the stub answers for a refused token. */
export const FAILING_ANSWER = { success: false, 'error-codes': ['invalid-input-response'] };

/** What the stub answers for a genuine `cod_submit` token issued on `storeId`'s challenge page. */
export const passingAnswerFor = (storeId: string): Record<string, unknown> => ({
  success: true,
  hostname: CHALLENGE_HOST,
  action: TURNSTILE_ACTIONS.codSubmit,
  cdata: storeId,
});

/** A siteverify stub for the file, started before the server boots and closed after it. */
export interface ChallengeStub {
  readonly stub: () => SiteverifyStub;
  /** The intake's Turnstile settings, pointing at the stub once it listens. */
  readonly options: IntakeChallengeOptions;
}

/** Starts the stub in a `beforeAll`; call it before the suite so the server boots after the stub listens. */
export function challengeStub(): ChallengeStub {
  let running: SiteverifyStub | undefined;
  const stub = (): SiteverifyStub => {
    if (running === undefined) throw new Error('the siteverify stub is not started');
    return running;
  };
  beforeAll(async () => {
    running = await startSiteverifyStub();
  });
  afterAll(async () => {
    await running?.close();
  });
  const options: IntakeChallengeOptions = {
    secretKey: 'synthetic-turnstile-secret',
    challengeUrl: `https://${CHALLENGE_HOST}/turnstile`,
    get siteverifyUrl(): string {
      return stub().url();
    },
  };
  return { stub, options };
}

/** Takes `count` tokens from `key`'s bucket of `policy`, as that many earlier submits would. */
export async function spendBucket(
  app: INestApplication,
  policy: RateLimitPolicyName,
  key: string,
  count: number,
): Promise<boolean[]> {
  const limiter = app.get(RateLimiter);
  const allowed: boolean[] = [];
  for (let spent = 0; spent < count; spent += 1) {
    allowed.push((await limiter.consume(policy, key)).allowed);
  }
  return allowed;
}

/** Empties `key`'s bucket of `policy`, then puts `left` tokens back: a bucket a busy minute nearly spent. */
export async function drainBucket(
  app: INestApplication,
  policy: RateLimitPolicyName,
  key: string,
  left: number,
): Promise<void> {
  const limiter = app.get(RateLimiter);
  for (let spent = 0; spent <= RATE_LIMIT_POLICIES[policy].capacity; spent += 1) {
    if (!(await limiter.consume(policy, key)).allowed) break;
  }
  for (let refunded = 0; refunded < left; refunded += 1) await limiter.refund(policy, key);
}

/** Fills `key`'s bucket of `policy` back up, so later cases start from a fresh minute. */
export async function refillBucket(app: INestApplication, policy: RateLimitPolicyName, key: string): Promise<void> {
  const limiter = app.get(RateLimiter);
  for (let refunded = 0; refunded < RATE_LIMIT_POLICIES[policy].capacity; refunded += 1) {
    await limiter.refund(policy, key);
  }
}

/** The hold rows of `quoteHash`: why each was held and what was recorded. */
export const holdsOf = (
  app: INestApplication,
  quoteHash: string,
): Promise<{ id: string; reasons: string[]; signals: string[]; deviceId: string }[]> =>
  sql(app, 'SELECT id::text AS id, reasons, signals, "deviceId" FROM intake_hold WHERE "quoteHash" = $1', [quoteHash]);

/** How many `order.placed` outbox rows the business has. */
export async function placedEventsOf(app: INestApplication, businessId: string): Promise<number> {
  const rows = await sql<{ n: number }>(
    app,
    `SELECT count(*)::int AS n FROM outbox_event WHERE topic = 'order.placed' AND "businessId" = $1`,
    [businessId],
  );
  return rows[0]?.n ?? 0;
}
