import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { packGoodsKit } from '../../../order-intake/tests/integration/pack-goods-kit';
import { aPackOfShirts, packLines } from '../../../order-intake/tests/integration/packs-kit';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { keyed, orderActionsSuite } from './order-actions-kit';
import { orderEditKit } from './order-edit-kit';
import { fieldsOf, type RestAnswer } from './settings-api-kit';

const suite = orderActionsSuite(936, 'test-order-packs', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const goods = packGoodsKit(suite);

const CLIENT = {
  name: 'Amina Buyer',
  phone: '+213555123456',
  wilayaCode: '16',
  communeOns: '1601',
  deliveryType: 'home',
};
const a = (): BusinessFixture => suite.fixtures.a;
const store = (): StoreFixture => a().stores[0];
const answerOf = (answer: RestAnswer): [number, unknown] => [answer.status, fieldsOf(answer)['code']];

describe('packs in an order made or edited in the dashboard', () => {
  const orderOf = (variantId: string) => ({
    storeId: store().id,
    orderClient: CLIENT,
    orderItems: [{ variantId, quantity: 1 }],
  });
  const create = (body: unknown) => kit.http().rest('POST', '/orders', body, keyed());

  it('a pack without its choice gets no token and says choice-needed; placing it is refused with the reason', async () => {
    // Arrange
    const { pack, red } = await aPackOfShirts(suite, store(), 'Created');
    await kit.http().asOwner(a());
    const unpicked = orderOf(pack);
    const picked = { ...unpicked, orderItems: packLines(pack, red) };
    const lineProblems = [{ variantId: pack, reason: 'choice-needed', line: 0 }];

    // Act
    const quoted = fieldsOf(await kit.http().rest('POST', '/orders/quote', unpicked));
    const refused = await create({ ...unpicked, expectedTotal: quoted['total'] });
    const total = Number(fieldsOf(await kit.http().rest('POST', '/orders/quote', picked))['total']);
    const placed = await create({ ...picked, expectedTotal: total });

    // Assert
    expect(quoted).toMatchObject({ lineProblems });
    expect(answerOf(refused)).toEqual([422, 'order-ops.pack-refused']);
    expect(fieldsOf(refused)['lineProblems']).toEqual(lineProblems);
    expect(placed.status).toBe(201);
    const id = String(fieldsOf(placed)['id']);
    expect((await goods.itemsOf(id)).map(({ components }) => components)).toMatchObject([
      [{ variantId: red, quantity: 1, listPrice: 2_000, shareTotal: 2_400 }],
    ]);
    await goods.expectStockMatchesUnits(id);
  });

  it('refuses a body that names contents as accepted, on the order and on a line (400)', async () => {
    // Arrange
    await kit.http().asOwner(a());
    const order = orderOf('1');
    const [line] = order.orderItems;
    const acceptedContents = [{ variantId: '1', contents: [{ variantId: '2', quantity: 1 }] }];

    // Act
    const answers = [
      await kit.http().rest('POST', '/orders/quote', { ...order, acceptedContents }),
      await kit.http().rest('POST', '/orders/quote', { ...order, orderItems: [{ ...line, acceptedContents }] }),
      await create({ ...order, expectedTotal: 1, acceptedContents }),
    ];

    // Assert
    expect(answers.map((answer) => answer.status)).toEqual([400, 400, 400]);
  });

  it('refuses the same pack twice when one does not fit, in both orders, and a body that names accepted contents', async () => {
    // Arrange
    const { pack, red, other } = await aPackOfShirts(suite, store(), 'Edited');
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    const before = await kit.rowOf(order.codOrderId);
    const linesOf = (...picked: readonly string[]) => packLines(pack, ...picked);
    const accepted = { acceptedContents: [{ variantId: pack, contents: [{ variantId: other, quantity: 1 }] }] };

    // Act
    const refused = [
      await kit.edit(order.codOrderId, await kit.bodyOf(order.codOrderId, linesOf(red, other))),
      await kit.edit(order.codOrderId, await kit.bodyOf(order.codOrderId, linesOf(other, red))),
    ];
    const forged = await kit.edit(order.codOrderId, await kit.bodyOf(order.codOrderId, linesOf(other), accepted));

    // Assert
    expect(refused.map(({ status }) => status)).toEqual([422, 422]);
    expect(refused.map(fieldsOf)).toMatchObject(
      [1, 0].map((line) => ({
        code: C.PACK_REFUSED,
        lineProblems: [{ variantId: pack, reason: 'pack-changed', line }],
      })),
    );
    expect(forged.status).toBe(400);
    expect(await kit.rowOf(order.codOrderId)).toEqual(before);
  });
});
