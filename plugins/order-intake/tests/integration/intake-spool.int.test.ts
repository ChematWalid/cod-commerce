import { randomUUID } from 'node:crypto';
import { FeatureFlags } from '@cod/plugin-platform-flags';
import { PlatformStoreLookup } from '@cod/plugin-tenancy';
import { INTAKE_SPOOL_LENGTH_SOURCE, type IntakeSpoolLengthSource, QUOTE_TTL_SECONDS } from '@cod/shared';
import type { PublicOrderDraftInput } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { quoteHashOf } from '../../domain/intake-request';
import { aTurnstileToken, challengeStub, holdsOf, passingAnswerFor } from './intake-holds-kit';
import { INTAKE_SPOOL_STORE_MAX } from '../../domain/spool-constants';
import {
  failIntakeTransactions,
  ordersOfHashes,
  postgresShutdown,
  rawValkey,
  replaySpool,
  resetSpool,
  spoolOf,
} from './intake-spool-kit';
import { aFirstOrderOffer, aQuotedDraft, intakeSuite, type RestAnswer, sql, submit } from './order-intake-http-kit';
import { aVariant } from './order-mechanics-kit';

const APP_ENV = 'test-intake-spool';
const challenge = challengeStub();
const suite = intakeSuite(986, APP_ENV, { challenge: challenge.options });
const redis = rawValkey();
const held = {} as { plain: string; firstOrder: string };
const MS_PER_SECOND = 1000;

const storeA = (): StoreFixture => suite.fixtures.a.stores[0];

/** A quoted draft of `variantId` in store A from a new device, with a new Turnstile token. */
async function quotedInA(variantId: string, phone?: string): Promise<PublicOrderDraftInput> {
  const extra = { turnstileToken: aTurnstileToken() };
  const spec = { variantId, deviceId: randomUUID(), extra, ...(phone === undefined ? {} : { phone }) };
  const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), spec);
  return draft;
}

/** Submits every draft while the intake transaction cannot reach Postgres; answers each answer. */
async function submitWhilePostgresDown(drafts: readonly PublicOrderDraftInput[]): Promise<RestAnswer[]> {
  const restore = failIntakeTransactions(suite.app);
  try {
    const answers: RestAnswer[] = [];
    for (const draft of drafts) answers.push(await submit(suite.app, storeA().id, draft));
    return answers;
  } finally {
    restore();
  }
}

const hashesOf = (drafts: readonly PublicOrderDraftInput[]): string[] =>
  drafts.map((draft) => quoteHashOf(draft.quoteToken));

beforeAll(async () => {
  held.plain = await aVariant(suite.app, storeA(), 'Kaftan', 3_500);
  held.firstOrder = await aVariant(suite.app, storeA(), 'Haik', 5_000);
  await aFirstOrderOffer(suite.app, suite.fixtures.a, storeA(), held.firstOrder);
});

beforeEach(async () => {
  challenge.stub().answerWith(passingAnswerFor(storeA().id));
  await resetSpool(redis, APP_ENV);
});

afterAll(async () => {
  await resetSpool(redis, APP_ENV);
  redis.disconnect();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the degraded-mode intake spool (D3424)', () => {
  it('spools a verified submit when the transaction cannot begin and answers 202', async () => {
    // Arrange
    const draft = await quotedInA(held.plain);

    // Act
    const [answer] = await submitWhilePostgresDown([draft]);

    // Assert
    expect(answer).toEqual({ status: 202, body: { status: 'received' } });
    expect(await spoolOf(suite.app).length()).toBe(1);
    expect(await ordersOfHashes(suite.app, hashesOf([draft]))).toBe(0);
  });

  it('replay creates each spooled order once even when it runs twice', async () => {
    // Arrange
    const drafts = await Promise.all(Array.from({ length: 20 }, () => quotedInA(held.plain)));
    const answers = await submitWhilePostgresDown(drafts);

    // Act
    const first = await replaySpool(suite.app);
    const second = await replaySpool(suite.app);

    // Assert
    expect(answers.every((answer) => answer.status === 202)).toBe(true);
    expect(first).toEqual({ replayed: 20, held: 0, refused: 0, kept: 0, unrecorded: 0, dead: 0, stopped: 0 });
    expect(second.replayed).toBe(0);
    expect(await ordersOfHashes(suite.app, hashesOf(drafts))).toBe(20);
    expect(await spoolOf(suite.app).length()).toBe(0);
  });

  it('replay stores the spooled note and address on the order it creates (#352)', async () => {
    // Arrange
    const quoted = await quotedInA(held.plain);
    const orderClient = { ...quoted.orderClient, address: '12 rue des Oliviers', note: 'Call before 5 pm' };
    await submitWhilePostgresDown([{ ...quoted, orderClient }]);

    // Act
    await replaySpool(suite.app);

    // Assert
    const rows = await sql(suite.app, 'SELECT address, "buyerNote" FROM cod_order WHERE "quoteHash" = $1', [
      quoteHashOf(quoted.quoteToken),
    ]);
    expect(rows).toEqual([{ address: '12 rue des Oliviers', buyerNote: 'Call before 5 pm' }]);
  });

  it('replay after an outage longer than the quote TTL still creates every order once', async () => {
    // Arrange
    const drafts = [await quotedInA(held.plain), await quotedInA(held.plain)];
    await submitWhilePostgresDown(drafts);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 2 * QUOTE_TTL_SECONDS * MS_PER_SECOND);

    // Act
    const report = await replaySpool(suite.app);

    // Assert
    expect(report.replayed).toBe(2);
    expect(await ordersOfHashes(suite.app, hashesOf(drafts))).toBe(2);
  });

  it('replay never calls siteverify', async () => {
    // Arrange
    await submitWhilePostgresDown([await quotedInA(held.plain)]);
    const checkedAtSubmit = challenge.stub().tokens.length;

    // Act
    const report = await replaySpool(suite.app);

    // Assert
    expect(report.replayed).toBe(1);
    expect(challenge.stub().tokens).toHaveLength(checkedAtSubmit);
  });

  it('a history-free spooled token whose buyer history changed is held with SPOOL_REPRICE_MISMATCH', async () => {
    // Arrange
    const phone = '0555987654';
    const spooled = await quotedInA(held.firstOrder, phone);
    await submitWhilePostgresDown([spooled]);
    const live = await submit(suite.app, storeA().id, await quotedInA(held.firstOrder, phone));

    // Act
    const report = await replaySpool(suite.app);

    // Assert
    expect(live.status).toBe(201);
    expect(report).toEqual({ replayed: 0, held: 1, refused: 0, kept: 0, unrecorded: 0, dead: 0, stopped: 0 });
    const holds = await holdsOf(suite.app, quoteHashOf(spooled.quoteToken));
    expect(holds.map(({ reasons }) => reasons)).toEqual([['SPOOL_REPRICE_MISMATCH']]);
    expect(await ordersOfHashes(suite.app, hashesOf([spooled]))).toBe(0);
  });

  it('gauge reports the spool length', async () => {
    // Arrange
    await submitWhilePostgresDown([await quotedInA(held.plain), await quotedInA(held.plain)]);
    const source = suite.app.get<IntakeSpoolLengthSource>(INTAKE_SPOOL_LENGTH_SOURCE, { strict: false });

    // Act
    const length = await source.length();

    // Assert
    expect(length).toBe(2);
  });

  it('does not spool when the flag is off, and answers an empty 503', async () => {
    // Arrange
    vi.spyOn(suite.app.get(FeatureFlags), 'isEnabledFor').mockResolvedValue(false);
    const draft = await quotedInA(held.plain);

    // Act
    const [answer] = await submitWhilePostgresDown([draft]);

    // Assert
    expect(answer).toEqual({ status: 503, body: null });
    expect(await spoolOf(suite.app).length()).toBe(0);
  });

  it('answers 503, not 500, when the store guard itself cannot read Postgres', async () => {
    // Arrange
    vi.spyOn(suite.app.get(PlatformStoreLookup), 'findById').mockRejectedValue(postgresShutdown());
    const draft = await quotedInA(held.plain);

    // Act
    const answer = await submit(suite.app, storeA().id, draft);

    // Assert
    expect(answer).toEqual({ status: 503, body: null });
    expect(await spoolOf(suite.app).length()).toBe(0);
  });

  it('keeps one entry for a token sent twice during the outage, and answers both with 202', async () => {
    // Arrange
    const draft = await quotedInA(held.plain);
    const resend = { ...draft, turnstileToken: aTurnstileToken() };

    // Act
    const answers = await submitWhilePostgresDown([draft, resend]);

    // Assert
    expect(answers.map(({ status }) => status)).toEqual([202, 202]);
    expect(await spoolOf(suite.app).length()).toBe(1);
  });

  it('answers 503 once the store holds its share of the spool, leaving the other stores room', async () => {
    // Arrange
    await redis.set(`${APP_ENV}:intake:spool:store:${storeA().id}`, String(INTAKE_SPOOL_STORE_MAX));
    const draft = await quotedInA(held.plain);

    // Act
    const [answer] = await submitWhilePostgresDown([draft]);

    // Assert
    expect(answer).toEqual({ status: 503, body: null });
    expect(await spoolOf(suite.app).length()).toBe(0);
  });

  it('moves an entry it cannot read to the dead-letter stream', async () => {
    // Arrange
    await redis.xadd(`${APP_ENV}:intake:spool`, '*', 'v', '1', 'e', '{"scope":{}}');

    // Act
    const report = await replaySpool(suite.app);

    // Assert
    expect(report.dead).toBe(1);
    expect(await spoolOf(suite.app).length()).toBe(0);
    expect(await redis.xlen(`${APP_ENV}:intake:spool:dead`)).toBe(1);
    const source = suite.app.get<IntakeSpoolLengthSource>(INTAKE_SPOOL_LENGTH_SOURCE, { strict: false });
    expect(await source.deadLetterLength()).toBe(1);
    expect(await redis.ttl(`${APP_ENV}:intake:spool:dead`)).toBeGreaterThan(0);
  });

  it('answers a resend of a spooled token with 202 even once the store share is full', async () => {
    // Arrange
    const draft = await quotedInA(held.plain);
    await submitWhilePostgresDown([draft]);
    await redis.set(`${APP_ENV}:intake:spool:store:${storeA().id}`, String(INTAKE_SPOOL_STORE_MAX));

    // Act
    const [resend] = await submitWhilePostgresDown([{ ...draft, turnstileToken: aTurnstileToken() }]);

    // Assert
    expect(resend).toEqual({ status: 202, body: { status: 'received' } });
    expect(await spoolOf(suite.app).length()).toBe(1);
  });

  it('leaves a quote-hash marker that names another entry in place when an entry is deleted', async () => {
    // Arrange
    const draft = await quotedInA(held.plain);
    await submitWhilePostgresDown([draft]);
    const marker = `${APP_ENV}:intake:spool:hash:${quoteHashOf(draft.quoteToken)}`;
    await redis.set(marker, '9999999999999-0');

    // Act
    const report = await replaySpool(suite.app);

    // Assert
    expect(report.replayed).toBe(1);
    expect(await redis.get(marker)).toBe('9999999999999-0');
  });

  it('trims dead letters older than the hold retention when a new one arrives', async () => {
    // Arrange
    const dead = `${APP_ENV}:intake:spool:dead`;
    await redis.xadd(dead, '1-0', 'dead', 'an entry from 1970');
    await redis.xadd(`${APP_ENV}:intake:spool`, '*', 'v', '1', 'e', '{"scope":{}}');

    // Act
    await replaySpool(suite.app);

    // Assert
    const ids = (await redis.xrange(dead, '-', '+')).map(([id]) => id);
    expect(ids).toHaveLength(1);
    expect(ids).not.toContain('1-0');
  });
});
