import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { ORDER_DETAIL_ACTIONS, type PermissionKey } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit, type PreviewBody } from './order-edit-kit';
import type { PlacedOrder } from './order-process-kit';
import { fieldsOf, type RestAnswer } from './settings-api-kit';

const suite = orderActionsSuite(925, 'test-order-edit-permissions', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const a = () => suite.fixtures.a;
const store = (): StoreFixture => a().stores[0];
const READS: readonly PermissionKey[] = ['orders.view', 'orders.view-all'];
const PREVIEW =
  'query ($id: String!, $input: CodOrderEditInput!) { codOrderEditPreview(id: $id, input: $input) { fields } }';
const EDIT = 'mutation ($id: String!, $input: CodOrderEditInput!) { editCodOrder(id: $id, input: $input) { fields } }';

type Body = Record<string, unknown>;

const bodiesOf = async ({ codOrderId }: PlacedOrder) => {
  const line = (quantity: number) => [{ variantId: kit.variantOf(store()), quantity }];
  const products: Body = await kit.bodyOf(codOrderId, line(2));
  const same: Body = await kit.bodyOf(codOrderId, line(1));
  const moved = { client: { ...(same['client'] as Body), address: 'Rue 5' } };
  return { products, address: { ...same, ...moved }, both: { ...products, ...moved } };
};
const isRefused = async ({ codOrderId }: PlacedOrder, input: Body): Promise<void> => {
  const rest: RestAnswer[] = [await kit.preview(codOrderId, input), await kit.edit(codOrderId, input)];
  const graphql = [await kit.gql(PREVIEW, { id: codOrderId, input }), await kit.gql(EDIT, { id: codOrderId, input })];

  expect(rest.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
    [403, C.EDIT_PERMISSION_REQUIRED],
    [403, C.EDIT_PERMISSION_REQUIRED],
  ]);
  expect(graphql.map(({ code }) => code)).toEqual([C.EDIT_PERMISSION_REQUIRED, C.EDIT_PERMISSION_REQUIRED]);
};
const isApplied = async ({ codOrderId }: PlacedOrder, input: Body): Promise<void> => {
  const seen = fieldsOf(await kit.preview(codOrderId, input)) as unknown as PreviewBody;
  const answer = await kit.gql(EDIT, { id: codOrderId, input: { ...input, expectedTotal: seen.after.total } });

  expect(answer).toMatchObject({ code: undefined, data: { editCodOrder: { fields: seen.fields } } });
};

describe('who may change what of an order (D6726)', () => {
  it('orders.edit alone changes the address and is refused products, and a body with both writes nothing', async () => {
    const order = await kit.place(store());
    const { products, address, both } = await bodiesOf(order);
    const before = await kit.rowOf(order.codOrderId);
    await kit.http().asMember(a(), [...READS, 'orders.edit']);

    await isRefused(order, products);
    await isRefused(order, both);
    expect(await kit.rowOf(order.codOrderId)).toEqual(before);
    await isApplied(order, address);

    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ itemCount: 1, address: 'Rue 5' });
  });

  it('orders.items.edit alone changes products and is refused the address', async () => {
    const order = await kit.place(store());
    const { products, address, both } = await bodiesOf(order);
    const before = await kit.rowOf(order.codOrderId);
    await kit.http().asMember(a(), [...READS, 'orders.items.edit']);

    await isRefused(order, address);
    await isRefused(order, both);
    expect(await kit.rowOf(order.codOrderId)).toEqual(before);
    await isApplied(order, products);

    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ itemCount: 2, address: before['address'] });
  });

  it('both keys change both, and without either the routes are closed', async () => {
    const order = await kit.place(store());
    const { both } = await bodiesOf(order);

    await kit.http().asMember(a(), READS);
    const viewer = [await kit.preview(order.codOrderId, both), await kit.edit(order.codOrderId, both)];
    await kit.http().asMember(a(), [...READS, 'orders.edit', 'orders.items.edit']);
    await isApplied(order, both);

    expect(viewer.map(({ status }) => status)).toEqual([403, 403]);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ itemCount: 2, address: 'Rue 5' });
  });

  it('answers 403 without a login', async () => {
    const order = await kit.place(store());
    const { products } = await bodiesOf(order);
    await suite.environment.adminClient.asAnonymousUser();

    const answers = [
      await kit.preview(order.codOrderId, products),
      await kit.edit(order.codOrderId, products),
      await kit.http().rest('POST', `/orders/${order.codOrderId}/merge`),
    ];

    expect(answers.map(({ status }) => status)).toEqual([403, 403, 403]);
  });

  it('a key held on another store does not count', async () => {
    const order = await kit.place(store());
    const { products } = await bodiesOf(order);
    await kit.http().asMember(a(), [...READS, 'orders.items.edit'], [a().stores[1]]);

    const answer = await kit.edit(order.codOrderId, products);

    expect([answer.status, fieldsOf(answer)['code']]).toEqual([404, C.ORDER_NOT_FOUND]);
  });

  it('orders.edit here and orders.items.edit on another store: the address is applied, products are refused', async () => {
    const order = await kit.place(store());
    const { products, address } = await bodiesOf(order);
    await kit.http().orders.signInAsSplitMember(a(), [...READS, 'orders.edit'], [...READS, 'orders.items.edit']);

    await isRefused(order, products);
    await isApplied(order, address);

    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ itemCount: 1, address: 'Rue 5' });
  });

  it('the order page lists the products action by its own key', async () => {
    const order = await kit.place(store());
    const listed = async (key: PermissionKey): Promise<unknown> => {
      await kit.http().asMember(a(), [...READS, key]);
      const detail = fieldsOf(await kit.http().rest('GET', `/orders/${order.codOrderId}/detail`));
      const actions = detail['allowedActions'] as string[];
      return ORDER_DETAIL_ACTIONS.filter((action) => action.startsWith('edit') && actions.includes(action));
    };

    expect(await listed('orders.edit')).toEqual(['edit']);
    expect(await listed('orders.items.edit')).toEqual(['edit_items']);
  });
});
