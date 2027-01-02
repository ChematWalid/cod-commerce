import { randomUUID } from 'node:crypto';
import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import { type PermissionKey, type SalariesView, type SalaryPaymentRowView, type TenantScope } from '@cod/shared';
import type { BusinessFixture, CredentialsFixture } from '@cod/testing';
import { expect } from 'vitest';
import { carriersKit } from '../../../carriers/tests/integration/carriers-kit';
import { FINANCE_SALARY_PAID_CONSUMER, SalaryPaidConsumer } from '../../infrastructure/costs/salary-paid.consumer';
import { today } from './costs-kit';
import type { financeApiKit } from './finance-api-kit';

export interface Employee extends CredentialsFixture {
  readonly administratorId: number;
  readonly memberId: string;
}

export const thisMonth = (): string => today().slice(0, 'YYYY-MM'.length);

export function salariesKit(kit: ReturnType<typeof financeApiKit>) {
  const { app, sql, store, inTransaction } = kit;

  const employee = async (
    business: BusinessFixture,
    baseSalary: number,
    keys: readonly PermissionKey[] = ['finance.expenses.view'],
  ): Promise<Employee> => {
    const member = await carriersKit(app(), store().client).member(business, keys);
    const answer = await store().rest('PATCH', `/employees/${member.memberId}`, { baseSalary });
    expect(answer.status, answer.text).toBe(200);
    return member;
  };
  const pay = async ({ memberId }: Employee): Promise<OutboxDelivery> => {
    const before = await store().rest('GET', `/employees/${memberId}/last-salary-payment?month=${thisMonth()}`);
    const { payment } = before.body as { readonly payment: { readonly id: string } | null };
    const body = { idempotencyKey: randomUUID(), afterPaymentId: payment?.id };
    const answer = await store().rest('POST', `/employees/${memberId}/pay`, body);
    expect(answer.status, answer.text).toBe(200);
    const { id: paymentId } = answer.body as { readonly id: string };
    const [event] = await sql<Pick<OutboxDelivery, 'outboxId' | 'createdAt' | 'businessId' | 'payload'>>(
      `SELECT id::text AS "outboxId", "createdAt"::text AS "createdAt", "businessId"::text AS "businessId", payload FROM outbox_event
         WHERE topic = 'salary.paid' AND "aggregateId" = $1`,
      [paymentId],
    );
    if (event === undefined) throw new Error(`payment ${paymentId} told nobody`);
    return {
      ...{ ...event, storeId: null, aggregateId: paymentId, topic: 'salary.paid', attempt: 1 },
      consumer: FINANCE_SALARY_PAID_CONSUMER,
      idempotencyKey: `${event.outboxId}:${FINANCE_SALARY_PAID_CONSUMER}`,
    };
  };
  const handling = (delivery: OutboxDelivery) => (tx: TenantScope) =>
    app().get(SalaryPaidConsumer).handle(delivery, tx);
  const hear = (delivery: OutboxDelivery): Promise<void> => inTransaction(delivery.businessId, handling(delivery));
  const paid = async (member: Employee): Promise<void> => hear(await pay(member));

  const salaryEntriesOf = ({ businessId }: BusinessFixture) =>
    sql<Record<string, unknown>>(
      `SELECT entry."memberId"::text, entry."administratorId", entry."dueOn"::text, entry.amount::text, wallet."isDefault",
              moved.type, moved.amount::text AS moved, moved."occurredAt"
         FROM expense_entry entry
         JOIN wallet ON wallet.id = entry."walletId"
         LEFT JOIN wallet_transaction moved ON moved."groupId" = entry.id AND moved."walletId" = entry."walletId"
         WHERE entry."businessId" = $1 AND entry."salaryPaymentId" IS NOT NULL ORDER BY entry.id`,
      [businessId],
    );
  const paymentOf = async ({ memberId }: Employee): Promise<SalaryPaymentRowView> => {
    const { body, text } = await kit.salaries(thisMonth(), { limit: '100' });
    const found = (body as SalariesView).rows.find((row) => row.memberId === memberId);
    if (found === undefined) throw new Error(text);
    return found;
  };
  return { employee, pay, handling, hear, paid, salaryEntriesOf, paymentOf };
}
