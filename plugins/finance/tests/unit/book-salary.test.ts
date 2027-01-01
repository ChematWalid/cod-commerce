import type { OutboxConsumerRegistry, OutboxDelivery } from '@cod/plugin-platform-outbox';
import { describe, expect, it, vi } from 'vitest';
import { BookSalaryService } from '../../application/costs/book-salary.service';
import type { FinanceEventSignals } from '../../infrastructure/finance-event.signals';
import { SalaryPaidConsumer } from '../../infrastructure/costs/salary-paid.consumer';
import { costWorld } from '../fakes/cost-world';
import { PAID } from '../fakes/salary-entries';
import { CALLER } from '../fakes/wallet-world';

const SCOPE = CALLER.scope;
const PAYLOAD = { ...PAID, paidAt: PAID.paidAt.toISOString() };

function payroll() {
  const world = costWorld();
  return { ...world, book: new BookSalaryService(world.ports) };
}

describe('booking a paid salary', () => {
  it('is one cost of the day it was paid, out of the default wallet, whatever the wallets are called', async () => {
    const { book, salaries, wallets } = payroll();
    wallets.add({ name: 'Cash' });
    const walletId = wallets.add({ name: 'Renamed', isDefault: true });
    wallets.add({ name: null });

    expect(await book.book(SCOPE, { ...PAID, paidAt: new Date('2027-01-31T23:30:00Z') })).toBe('posted');

    expect(salaries.entries).toMatchObject([{ paymentId: '61', memberId: '71', paidOn: '2027-02-01', walletId }]);
    expect(wallets.entries).toMatchObject([
      { walletId, type: 'salary', amount: -30_000, groupId: salaries.entries[0]?.id, currency: 'DZD' },
    ]);
    expect(wallets.activity).toEqual([]);
  });

  it('happens once for a payment told twice, and twice for two payments of one member', async () => {
    const { book, salaries, wallets } = payroll();

    const outcomes = [await book.book(SCOPE, PAID), await book.book(SCOPE, PAID)];
    outcomes.push(await book.book(SCOPE, { ...PAID, paymentId: '62' }));

    expect(outcomes).toEqual(['posted', 'repeated', 'posted']);
    expect([salaries.entries.length, wallets.entries.length]).toEqual([2, 2]);
  });

  it('leaves out a payment of nothing, and makes no wallet for it', async () => {
    const { book, salaries, wallets, ports } = payroll();

    expect(await book.book(SCOPE, { ...PAID, amount: 0 })).toBe('ignored');

    expect([salaries.entries, wallets.entries, await ports.wallets.all(SCOPE)]).toEqual([[], [], []]);
  });
});

describe('hearing that a salary was paid', () => {
  const deliveryOf = (payload: object): OutboxDelivery => ({
    ...{ outboxId: '11', createdAt: '2027-01-15T10:00:00.000Z', businessId: '9', storeId: null, attempt: 1 },
    ...{ topic: 'salary.paid', aggregateId: '61', payload: payload as OutboxDelivery['payload'] },
    ...{ consumer: 'finance-salary-paid', idempotencyKey: '11:finance-salary-paid' },
  });
  const listening = (book: BookSalaryService['book'] = () => Promise.resolve('posted')) => {
    const booked = vi.fn(book);
    const [register, handled, failed] = [vi.fn(), vi.fn(), vi.fn()];
    const consumer = new SalaryPaidConsumer(
      { register } as unknown as OutboxConsumerRegistry,
      { book: booked } as unknown as BookSalaryService,
      { handled, failed } as unknown as FinanceEventSignals,
    );
    return { consumer, booked, register, handled, failed };
  };

  it('listens on the order-effects queue', () => {
    const { consumer, register } = listening();

    consumer.onModuleInit();

    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'finance-salary-paid', topics: ['salary.paid'], queue: 'order-effects' }),
    );
  });

  it("books it in the event's own business and counts how it ended", async () => {
    const { consumer, booked, handled } = listening(() => Promise.resolve('repeated'));

    await consumer.handle(deliveryOf({ ...PAYLOAD, businessId: '10' }), SCOPE);

    expect(booked.mock.calls).toEqual([[SCOPE, PAID]]);
    expect(handled).toHaveBeenCalledWith(SCOPE, 'salary-paid', 'repeated', PAID.paymentId);
  });

  it.each([{ amount: '30000' }, { amount: -1 }, { memberId: undefined }, { paidAt: 'yesterday' }])(
    'parks one it cannot read: %j',
    async (change) => {
      const { consumer, booked, failed } = listening();

      await expect(consumer.handle(deliveryOf({ ...PAYLOAD, ...change }), SCOPE)).rejects.toMatchObject({
        name: 'OutboxParkError',
      });

      expect(booked).not.toHaveBeenCalled();
      expect(failed).toHaveBeenCalledOnce();
    },
  );

  it('hands a failure back for a retry, and tells of it', async () => {
    const failure = new Error('the wallet is locked');
    const { consumer, handled, failed } = listening(() => Promise.reject(failure));

    await expect(consumer.handle(deliveryOf(PAYLOAD), SCOPE)).rejects.toBe(failure);

    expect(handled).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith('salary-paid', expect.anything(), failure);
  });
});
