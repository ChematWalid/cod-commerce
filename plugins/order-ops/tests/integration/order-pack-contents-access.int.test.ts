import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { PermissionKey } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { packGoodsKit, packLine } from '../../../order-intake/tests/integration/pack-goods-kit';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit } from './order-edit-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(929, 'test-order-pack-contents-access', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const goods = packGoodsKit(suite);
const a = () => suite.fixtures.a;
const store = (): StoreFixture => a().stores[0];
const READS: readonly PermissionKey[] = ['orders.view', 'orders.view-all'];
const DETAIL = `query ($id: String!) { codOrderDetail(id: $id) { paymentEditable
  items { variantId components { variantId productId name sku quantity shareTotal } } } }`;

const aPackOrder = async (name: string) => {
  const made = await goods.aShirtAndCap(store(), name);
  const id = await goods.place(store(), [packLine(made.pack, [made.red, made.cap], 2)]);
  return { made, id };
};
const detailOf = (id: string) => kit.http().rest('GET', `/orders/${id}/detail`);

describe('who sees and who changes what is inside a pack', () => {
  it('a member who may only view orders, or only holds orders.edit, cannot change what is inside a pack', async () => {
    const { made, id } = await aPackOrder('Closed');
    const blue = await kit.bodyOf(id, [packLine(made.pack, [made.blue, made.cap], 2)]);
    const before = await goods.itemsOf(id);

    await kit.http().asMember(a(), READS);
    const viewer = [await kit.preview(id, blue), await kit.edit(id, blue)];
    await kit.http().asMember(a(), [...READS, 'orders.edit']);
    const editor = [await kit.preview(id, blue), await kit.edit(id, blue)];

    expect(viewer.map(({ status }) => status)).toEqual([403, 403]);
    expect(editor.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
      [403, C.EDIT_PERMISSION_REQUIRED],
      [403, C.EDIT_PERMISSION_REQUIRED],
    ]);
    expect(await goods.itemsOf(id)).toEqual(before);
  });

  it('shows a viewer each packed product with its units in one pack and its share, on both surfaces', async () => {
    const { made, id } = await aPackOrder('Opened');
    await kit.http().asMember(a(), READS);

    const rest = fieldsOf(await detailOf(id));
    const { code, data } = await kit.gql(DETAIL, { id });

    const [item] = rest['items'] as { totalPrice: number; components: { shareTotal: number }[] }[];
    const named = (variantId: string) => ({ variantId, quantity: 1, name: expect.any(String) as string });
    expect(item).toMatchObject({ variantId: made.pack, quantity: 2 });
    expect(item?.components).toHaveLength(2);
    expect(item?.components).toEqual(
      expect.arrayContaining(
        [made.red, made.cap].map((variantId) => expect.objectContaining(named(variantId)) as unknown),
      ),
    );
    expect(item?.components.reduce((sum, { shareTotal }) => sum + shareTotal, 0)).toBe(item?.totalPrice);
    expect(rest['paymentEditable']).toBe(true);
    expect(code).toBeUndefined();
    expect(data).toEqual({
      codOrderDetail: {
        paymentEditable: true,
        items: [{ variantId: made.pack, components: item?.components }],
      },
    });
  });

  it('an order page without inventory.buy-prices has no cost in its JSON', async () => {
    const { id } = await aPackOrder('Costless');
    await kit.http().asMember(a(), READS);

    const answer = await detailOf(id);

    expect(answer.status).toBe(200);
    expect(JSON.stringify(answer.body)).not.toMatch(/"[^"]*(cost|buyPrice|purchasePrice)[^"]*":/iu);
  });
});
