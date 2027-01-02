import { INVENTORY_ROUTES } from '@cod/shared';
import { expect, it } from 'vitest';
import { AROUND_NOW, profitKit } from './profit-kit';

const kit = profitKit(436);
const { a, counted, health, keyed, report, stolen, store } = kit;

it('units moved to another option are no loss: the report reads the same before and after', async () => {
  await store().asOwner(a());
  await stolen('Stolen beside it', 2, 900);
  const made = await store().rest('POST', '/catalog/products', {
    ...{ title: 'In two sizes', status: 'active', price: 2_500 },
    optionGroups: [{ name: 'Size', values: ['S', 'M'] }],
  });
  const { variants } = (made.body as { product: { variants: [{ id: string }, { id: string }] } }).product;
  const itemId = await counted(variants[0].id, 900);
  await counted(variants[1].id, 900);
  const before = [await report(AROUND_NOW), await health(AROUND_NOW)];

  const moved = await keyed(INVENTORY_ROUTES.moveToOption.replace(':id', itemId), {
    ...{ toVariantId: variants[1].id, quantity: 5 },
  });

  expect(moved.status, moved.text).toBe(204);
  expect(before[0]).toMatchObject({ netProfit: { amount: -1_800 } });
  expect([await report(AROUND_NOW), await health(AROUND_NOW)]).toEqual(before);
});
