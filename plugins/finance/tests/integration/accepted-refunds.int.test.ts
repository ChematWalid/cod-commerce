import {
  type AcceptanceForm,
  type ArrivedFirst,
  type OutboxTopic,
  RETURN_ROUTES,
  returnReversedPayloadSchema,
} from '@cod/shared';
import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import type { BusinessFixture, StoreKit } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import type { RefundStep } from '../../../returns/tests/fakes/refund-cases';
import { back, FIVE_THOUSAND, sold } from '../../../returns/tests/fakes/refund-cases/case';
import { RecordDueEntryService } from '../../application/dues/record-due-entry.service';
import { dueStateOf } from '../../domain/dues/due';
import { DueRepository } from '../../infrastructure/dues/due.repository';
import { financeKit } from './finance-kit';
import { heldOrdersKit } from './held-orders-kit';
import { refundSeed } from './refund-seed';
import { refundsKit } from './refunds-kit';

const ACCEPTANCE_CHANGED: OutboxTopic = 'order.acceptance_changed';

const kit = financeKit(961);
const { app, sql, newId, makeWallet, scopeOf, inTransaction } = kit;
const { placed } = heldOrdersKit(kit, 961_000);
const { hear, proposalsOf } = refundsKit(kit);
let a: BusinessFixture;
let store: StoreKit;

beforeAll(async () => {
  ({ a } = await kit.actingAsOwners());
  store = kit.storeKit();
  await store.asOwner(a);
});

async function staged(step: RefundStep) {
  const seed = refundSeed({ sql, newId, placed }, a);
  await seed.stage(step);
  return { orderId: seed.idOf('order'), idOf: seed.idOf };
}

async function accept(orderId: string, keptOf: (itemId: string, ordered: number) => number, cash: number) {
  const path = RETURN_ROUTES.acceptance.replace(':id', orderId);
  const form = await store.rest('GET', path);
  expect(form.status, form.text).toBe(200);
  const kept = (form.body as AcceptanceForm).units.map(({ itemId, componentId, ordered }) => ({
    ...{ itemId, componentId, quantity: keptOf(itemId, ordered) },
  }));
  const answer = await store.rest('PUT', path, { seen: null, kept, cash });
  expect(answer.status, answer.text).toBe(200);
}

async function hearAcceptance(orderId: string, times = 1): Promise<void> {
  const events = await sql<{ payload: OutboxDelivery['payload'] }>(
    'SELECT payload FROM outbox_event WHERE topic = $1 AND "aggregateId" = $2 ORDER BY id',
    [ACCEPTANCE_CHANGED, orderId],
  );
  expect(events).toHaveLength(times);
  for (const { payload } of events.slice(-1)) await hear(a, orderId, ACCEPTANCE_CHANGED, payload);
}

describe('the refund of goods processed before staff said the buyer had refused them', () => {
  const processedFirst = async () => {
    const { orderId, idOf } = await staged({
      orders: { order: FIVE_THOUSAND },
      returns: { b: back({ B: 1 }, 10) },
      owed: {},
    });
    await hear(a, orderId, 'return.processed');
    const [due] = await sql<{ id: string }>('SELECT id::text FROM finance_due WHERE "returnId" = $1', [idOf('b')]);
    const refuse = async () => {
      const refusedLine = idOf('order line B');
      await accept(orderId, (itemId, ordered) => (itemId === refusedLine ? 0 : ordered), 2_500);
      await hearAcceptance(orderId);
    };
    return { orderId, refundId: due?.id ?? '', refuse };
  };

  it('falls to nothing', async () => {
    const { orderId, refuse } = await processedFirst();

    await refuse();

    expect(await proposalsOf([orderId])).toMatchObject([{ amounts: ['2500', '0'] }]);
  });

  it('was paid too much by what the buyer got before', async () => {
    const { refundId, refuse } = await processedFirst();
    const walletId = await makeWallet(a.businessId);
    const payment = { amount: 500, walletId, method: 'cash', occurredAt: new Date() } as const;
    await inTransaction(a.businessId, (tx) =>
      app()
        .get(RecordDueEntryService)
        .pay({ scope: tx, actorId: undefined }, refundId, payment, { key: newId(), bodyHash: 'body' }),
    );

    await refuse();

    const entries = await app()
      .get(DueRepository)
      .entriesOf(await scopeOf(a.businessId), refundId);
    expect(dueStateOf(entries)).toMatchObject({ state: 'overpaid', amount: 0, paid: 500, left: -500 });
  });
});

describe('one unit that arrived of a refused and a paid one', () => {
  it('is refunded once staff say that it is the paid one, and no longer when they take it back', async () => {
    const { orderId, idOf } = await staged({
      orders: { order: sold({ C: { quantity: 3, total: 3_000 } }) },
      returns: { b: back({ C: 2 }, 10, { missing: { C: 1 } }) },
      owed: {},
    });
    await hear(a, orderId, 'return.processed');
    await accept(orderId, () => 2, 2_500);
    await hearAcceptance(orderId);
    const [arrived] = await sql<{ variantId: string }>(
      'SELECT "variantId"::text FROM return_record_line WHERE "returnId" = $1',
      [idOf('b')],
    );
    const say = async (first: ArrivedFirst, times: number) => {
      const path = RETURN_ROUTES.arrivedFirst.replace(':id', idOf('b'));
      const answer = await store.rest('PUT', path, { variantId: arrived?.variantId, first });
      expect(answer.status, answer.text).toBe(200);
      await hearAcceptance(orderId, times);
    };

    await say('paid', 2);
    await say('refused', 3);

    expect(await proposalsOf([orderId])).toMatchObject([{ amounts: ['1000', '0', '1000', '0'] }]);
  });
});

describe('the return that brings refused goods back', () => {
  it('opens no refund, nor does its reversal, which names no end', async () => {
    const three = sold({ C: { quantity: 3, total: 3_000 } });
    const { orderId } = await staged({ orders: { order: three }, returns: {}, owed: {} });

    await accept(orderId, () => 2, 2_500);
    await hearAcceptance(orderId);
    const [refused] = await sql<{ id: string; kind: string }>(
      'SELECT id::text, kind FROM return_record WHERE "codOrderId" = $1',
      [orderId],
    );
    const facts = { returnId: refused?.id, codOrderId: orderId, storeId: a.stores[0].id, endId: null };
    const reversed = returnReversedPayloadSchema.parse({ ...facts, recordedAt: new Date().toISOString() });
    await hear(a, orderId, 'return.reversed', reversed);

    expect(refused?.kind).toBe('refused');
    expect(await proposalsOf([orderId])).toEqual([]);
  });
});
