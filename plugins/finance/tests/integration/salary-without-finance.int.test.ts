import { FEATURE_KEYS, registerFeatureGate } from '@cod/shared';
import { ForbiddenError } from '@vendure/core';
import { expect, it } from 'vitest';
import { financeApiKit } from './finance-api-kit';
import { salariesKit, thisMonth } from './salaries-kit';

let isInPlan = true;
registerFeatureGate({
  assertEnabled: (feature) =>
    isInPlan || feature !== FEATURE_KEYS.Finance ? Promise.resolve() : Promise.reject(new ForbiddenError()),
});

const kit = financeApiKit(988);
const { employee, paid, salaryEntriesOf, paymentOf } = salariesKit(kit);

it('a salary paid while the plan has no finance is booked all the same, and shows once it has', async () => {
  await kit.store().asOwner(kit.a());
  const member = await employee(kit.a(), 30_000);

  isInPlan = false;
  await paid(member);
  const refused = [await kit.salaries(thisMonth()), await kit.correctSalary('1', { amount: 0, note: 'x' })];
  isInPlan = true;

  expect(refused.map(({ status }) => status)).toEqual([403, 403]);
  expect(await salaryEntriesOf(kit.a())).toHaveLength(1);
  expect(await paymentOf(member)).toMatchObject({ amount: 30_000 });
});
