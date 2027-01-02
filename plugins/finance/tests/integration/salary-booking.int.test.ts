import { activeQueuesFor } from '@cod/shared';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { FINANCE_EVENTS_QUEUE } from '../../infrastructure/finance-event.handling';
import { today } from './costs-kit';
import { financeApiKit } from './finance-api-kit';
import { heldTransaction, untilWaiting } from './finance-kit';
import { salariesKit } from './salaries-kit';

const QUEUES_WITHOUT_FINANCE = [...activeQueuesFor('critical'), ...activeQueuesFor('bulk')].filter(
  (queue) => queue !== FINANCE_EVENTS_QUEUE,
);

@VendurePlugin({
  imports: [PluginCommonModule],
  configuration: (config) => {
    config.jobQueueOptions.activeQueues = QUEUES_WITHOUT_FINANCE;
    return config;
  },
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a Vendure plugin is a decorated class
class OnlyTheTestHearsFinance {}

const kit = financeApiKit(986, [OnlyTheTestHearsFinance]);
const { a, b, sql, store, writtenIn } = kit;
const { employee, pay, handling, hear, paid, salaryEntriesOf } = salariesKit(kit);

beforeAll(async () => {
  await store().asOwner(a());
});

const bookedFor = async (memberId: string) =>
  (await salaryEntriesOf(a())).filter((entry) => entry['memberId'] === memberId);

describe('a salary paid with "Pay salary"', () => {
  it('is one cost of that day, out of the default wallet, and touches no other business', async () => {
    const member = await employee(a(), 30_000);
    const theirs = await writtenIn(b());
    const delivery = await pay(member);

    await hear(delivery);

    const { paidAt } = delivery.payload as { readonly paidAt: string };
    expect(await bookedFor(member.memberId)).toEqual([
      {
        ...{ memberId: member.memberId, administratorId: member.administratorId, dueOn: today(), amount: '30000' },
        ...{ isDefault: true, type: 'salary', moved: '-30000', occurredAt: new Date(paidAt) },
      },
    ]);
    expect(await writtenIn(b())).toEqual(theirs);
  });

  it('is booked once when it is told again, one after the other and at the same time', async () => {
    const member = await employee(a(), 31_000);
    const delivery = await pay(member);
    const first = await heldTransaction(kit, a().businessId, handling(delivery));
    const second = hear(delivery);
    await untilWaiting(kit);
    await first.commit();
    await second;
    await hear(delivery);

    expect(await bookedFor(member.memberId)).toHaveLength(1);
  });

  it('is booked by the second worker when the first rolls back', async () => {
    const member = await employee(a(), 32_000);
    const delivery = await pay(member);
    const first = await heldTransaction(kit, a().businessId, handling(delivery));
    const second = hear(delivery);
    await untilWaiting(kit);
    await first.rollBack();
    await second;

    expect(await bookedFor(member.memberId)).toHaveLength(1);
  });

  it('is booked as often as the member was paid', async () => {
    const member = await employee(a(), 33_000);
    await paid(member);
    await paid(member);

    expect(await bookedFor(member.memberId)).toHaveLength(2);
  });

  it('leaves the default wallet, also renamed and beside another one called "Cash"', async () => {
    const [cash] = await sql<{ id: string }>('SELECT id::text FROM wallet WHERE "businessId" = $1 AND "isDefault"', [
      a().businessId,
    ]);
    expect((await kit.update(String(cash?.id), { name: 'Shop till' })).status).toBe(200);
    await kit.made({ name: 'Cash' });
    const member = await employee(a(), 34_000);

    await paid(member);

    expect(await bookedFor(member.memberId)).toMatchObject([{ isDefault: true, moved: '-34000' }]);
  });
});

describe('a salary event finance cannot book', () => {
  const entries = () => sql('SELECT id FROM expense_entry ORDER BY id');

  it('is parked when it is malformed', async () => {
    const delivery = await pay(await employee(a(), 35_000));
    const before = await entries();
    const malformed = { ...delivery, payload: { ...delivery.payload, amount: '35000' } };

    await expect(hear(malformed)).rejects.toMatchObject({ name: 'OutboxParkError' });

    expect(await entries()).toEqual(before);
  });

  it('is done without an entry when nothing was paid', async () => {
    const delivery = await pay(await employee(a(), 36_000));
    const before = await entries();

    await hear({ ...delivery, payload: { ...delivery.payload, amount: 0 } });

    expect(await entries()).toEqual(before);
  });
});
