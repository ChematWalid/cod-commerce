import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import type { OutboxTopic, TenantScope } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { FINANCE_REFUND_DUE_CONSUMER, RefundDueConsumer } from '../../infrastructure/dues/refund-due.consumer';
import type { CaseDueEntry } from '../fakes/due-standing-cases';
import type { FinanceKit } from './finance-kit';

const PAID_ON = new Date('2026-01-15T10:00:00Z');

type Kit = Pick<FinanceKit, 'app' | 'newId' | 'sql' | 'inTransaction'>;

export function refundsKit({ app, newId, sql, inTransaction }: Kit) {
  const handling =
    (codOrderId: string, topic: OutboxTopic = 'order.delivered', facts: OutboxDelivery['payload'] = {}) =>
    (tx: TenantScope): Promise<void> => {
      const outboxId = newId();
      return app()
        .get(RefundDueConsumer)
        .handle(
          {
            ...{ outboxId, createdAt: new Date().toISOString(), businessId: tx.businessId, storeId: null },
            ...{ topic, aggregateId: codOrderId, payload: { ...facts, codOrderId }, attempt: 1 },
            ...{ consumer: FINANCE_REFUND_DUE_CONSUMER, idempotencyKey: `${outboxId}:${FINANCE_REFUND_DUE_CONSUMER}` },
          },
          tx,
        );
    };
  const hear = ({ businessId }: BusinessFixture, ...told: Parameters<typeof handling>): Promise<void> =>
    inTransaction(businessId, handling(...told));

  const proposalsOf = (codOrderIds: readonly string[]) =>
    sql<{ codOrderId: string; returnId: string | null; amounts: string[] }>(
      `SELECT due."codOrderId"::text, due."returnId"::text, array_agg(entry.amount::text ORDER BY entry.sequence) AS amounts
         FROM finance_due due JOIN finance_due_entry entry ON entry."dueId" = due.id AND entry.kind = 'proposal'
         WHERE due."codOrderId" = ANY($1::bigint[]) GROUP BY due.id ORDER BY due.id`,
      [codOrderIds],
    );

  const enteredOn = async (
    due: { readonly id: string; readonly businessId: string; readonly storeId: string },
    entries: readonly CaseDueEntry[],
  ): Promise<void> => {
    const idsAgainstTheirOrder = entries.map(newId).reverse();
    for (const [index, { kind, amount, correctsIndex }] of entries.entries()) {
      const paid = kind === 'payment' ? { walletId: '1', method: 'cash' } : { walletId: null, method: null };
      const corrects = correctsIndex === undefined ? null : idsAgainstTheirOrder[correctsIndex];
      await sql(
        `INSERT INTO finance_due_entry ("businessId", "storeId", id, "dueId", sequence, kind, amount, "walletId", method,
           "occurredAt", "correctsId", note, "createdAt")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'seeded', now())`,
        [
          ...[due.businessId, due.storeId, idsAgainstTheirOrder[index], due.id, index + 1, kind, amount],
          ...[paid.walletId, paid.method, PAID_ON, corrects],
        ],
      );
    }
  };

  const dueWith = async (
    { businessId, stores }: BusinessFixture,
    entries: readonly CaseDueEntry[],
    dueAt = new Date(),
    codOrderId = newId(),
  ): Promise<string> => {
    const [id, [{ id: storeId }]] = [newId(), stores];
    await sql(
      `INSERT INTO finance_due ("businessId", "storeId", id, kind, "codOrderId", "returnId", "dueAt", "createdAt")
         VALUES ($1, $2, $3, 'buyer-refund', $4, $3, $5, now())`,
      [businessId, storeId, id, codOrderId, dueAt],
    );
    await enteredOn({ id, businessId, storeId }, entries);
    return id;
  };

  return { handling, hear, proposalsOf, enteredOn, dueWith };
}
