import { ORDER_PLACEMENT_CODES as P, type PermissionKey, RETURN_ERROR_CODES as C } from '@cod/shared';
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { consumerKit } from './consumer-kit';
import { exchangeKit, refusalOf } from './exchange-kit';
import { processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(990);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const kit = {
  ...{ ...dispatching, ...returns, ...consumerKit(suite, dispatching), ...processKit(dispatching) },
  ...exchangeKit(suite, orders, dispatching, returns),
};

const BOTH: readonly PermissionKey[] = ['orders.view', 'orders.view-all', 'orders.create', 'orders.returns.create'];
const NOT_FOUND = [404, C.NOT_FOUND];

describe('exchanging a delivered order (P5.S3)', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  beforeEach(() => kit.api().asOwner(a()));

  const countOrders = async (): Promise<number> =>
    (await kit.api().sql<{ n: number }>('SELECT count(*)::int AS n FROM cod_order'))[0]?.n ?? 0;

  it("offers the order's lines, what is left of each, and the new order's form", async () => {
    // Arrange
    const { codOrderId } = await kit.aDelivered(3);
    const itemId = await kit.lineOf(codOrderId);
    await kit.process(await kit.opened(codOrderId, { itemId, quantity: 1 }));

    // Act
    const answer = await kit.prefill(codOrderId);

    // Assert
    expect(fieldsOf(answer)).toMatchObject({
      eligible: true,
      returnable: [{ itemId, variantId: kit.variantId(), quantity: 2, unitPrice: 2_500 }],
      client: { phone: '+213555123456' },
      items: [{ variantId: kit.variantId(), quantity: 3 }],
    });
  });

  it('places the new order, links both, holds the goods and tells both timelines', async () => {
    // Arrange
    const original = await kit.aDelivered(2);
    const { codOrderId } = original;
    const itemId = await kit.lineOf(codOrderId);
    const { carrierAccountId } = await kit.orderRowOf(original);

    // Act
    const exchange = await kit.exchange(codOrderId, [{ itemId, quantity: 1 }]);

    // Assert
    expect(await kit.orderRowOf(exchange)).toMatchObject({
      ...{ status: 'Pending', exchangeOfOrderId: codOrderId, exchangeSiblingOrderId: null, exchangeCredit: 2_500 },
      ...{ carrierAccountId, discountTotal: 0, total: exchange.amounts.total },
    });
    expect(await kit.orderRowOf(original)).toMatchObject({
      ...{ status: 'Delivered', exchangeSiblingOrderId: exchange.codOrderId },
      ...{ exchangeOfOrderId: null, exchangeCredit: null },
    });
    expect(await kit.returnsOf(codOrderId)).toMatchObject([
      { kind: 'exchange', state: 'planned', exchangeOrderId: exchange.codOrderId, units: { [itemId]: 1 } },
    ]);
    expect(await kit.linksOf(codOrderId)).toEqual([{ linkedOrderId: exchange.codOrderId }]);
    expect(await kit.linksOf(exchange.codOrderId)).toEqual([{ linkedOrderId: codOrderId }]);
    expect(await kit.summariesOf(codOrderId)).toContain('Order exchanged');
    const timeline = fieldsOf(await kit.ask('GET', `/orders/${codOrderId}/timeline`, { expected: 200 }));
    expect(timeline['events']).toContainEqual(
      expect.objectContaining({ kind: 'exchange', exchangeWith: exchange.codOrderId, exchangeCode: null }),
    );
  });

  it('opens the return once on delivery; goods that never arrived are missing and the credit stays (cases 3c, 5)', async () => {
    // Arrange
    const { codOrderId } = await kit.aDelivered(2);
    const itemId = await kit.lineOf(codOrderId);
    const exchange = await kit.exchange(codOrderId, [{ itemId, quantity: 2 }]);
    const parcelId = await kit.sent(exchange);
    await kit.hear(parcelId, 'delivered');
    await kit.consume(exchange.codOrderId);
    await kit.consume(exchange.codOrderId);
    const goods = await kit.goodsOf(codOrderId);
    const body = { products: [{ ...goods, totalQuantity: 1, damageQuantity: 0 }] };

    // Act
    const ofOriginal = await kit.processReturn(codOrderId, body);
    const answer = await kit.processReturn(exchange.codOrderId, body);
    const again = await kit.processReturn(exchange.codOrderId, body);

    // Assert
    expect(refusalOf(ofOriginal)).toEqual(NOT_FOUND);
    expect([answer.status, answer.body]).toEqual([200, expect.any(Object)]);
    expect(refusalOf(again)).toEqual([409, C.ALREADY_PROCESSED]);
    expect(await kit.returnsOf(codOrderId)).toMatchObject([{ kind: 'exchange', state: 'processed', parcelId }]);
    expect(await kit.processedEventsOf(codOrderId)).toMatchObject([
      {
        ...{ kind: 'exchange', codOrderId, exchangeOrderId: exchange.codOrderId, parcelId },
        lines: [{ ...goods, restockQty: 1, damagedQty: 0, missingQty: 1 }],
      },
    ]);
    expect(await kit.orderRowOf(exchange)).toMatchObject({ exchangeCredit: 5_000 });
  });

  it('answers the same order to the same key, and refuses the key with other goods (R12)', async () => {
    // Arrange
    const { codOrderId } = await kit.aDelivered(2);
    const itemId = await kit.lineOf(codOrderId);
    const { body } = await kit.quotedBody(codOrderId, [{ itemId, quantity: 1 }]);
    const key = randomUUID();

    // Act
    const first = await kit.place(codOrderId, body, key);
    const again = await kit.place(codOrderId, body, key);
    const otherGoods = await kit.place(codOrderId, { ...body, returned: [{ itemId, quantity: 2 }] }, key);
    const otherOrder = await kit.place(codOrderId, body);
    const noKey = await kit.place(codOrderId, body, 'none');

    // Assert
    expect([first.status, again.status, fieldsOf(again)['id']]).toEqual([201, 201, fieldsOf(first)['id']]);
    expect(refusalOf(otherGoods)).toEqual([422, P.KEY_REUSED]);
    expect(refusalOf(otherOrder)).toEqual([409, 'returns.exchange-already-exchanged']);
    expect(refusalOf(noKey)).toEqual([400, P.KEY_REQUIRED]);
    expect(await kit.returnsOf(codOrderId)).toHaveLength(1);
    expect(await kit.linksOf(codOrderId)).toHaveLength(1);
  });

  it('writes nothing when the quoted total or credit is not what it comes to now (R13)', async () => {
    // Arrange
    const original = await kit.aDelivered(2);
    const { codOrderId } = original;
    const { body } = await kit.quotedBody(codOrderId, [{ itemId: await kit.lineOf(codOrderId), quantity: 1 }]);
    const before = {
      orders: await countOrders(),
      original: await kit.orderRowOf(original),
      stock: await kit.stockIn(),
    };

    // Act
    const answers = [
      await kit.place(codOrderId, { ...body, total: body.total + 1 }),
      await kit.place(codOrderId, { ...body, credit: body.credit + 1 }),
    ];

    // Assert
    expect(answers.map(refusalOf)).toEqual([
      [409, P.TOTAL_CHANGED],
      [409, P.TOTAL_CHANGED],
    ]);
    expect({
      orders: await countOrders(),
      original: await kit.orderRowOf(original),
      stock: await kit.stockIn(),
    }).toEqual(before);
    expect(await kit.returnsOf(codOrderId)).toEqual([]);
  });

  it('says why an order cannot be exchanged, in the form, the quote and the request alike', async () => {
    // Arrange
    const confirmed = await kit.confirmed();
    const byHand = await kit.delivered();
    const plain = await kit.confirmed();
    const plainParcel = await kit.parcel(plain, await kit.account('neither'));
    await kit.run(plainParcel);
    await kit.hear(plainParcel, 'delivered');
    const lost = await kit.aDelivered();
    await kit
      .api()
      .sql(
        `UPDATE carrier_account SET "deletedAt" = now() WHERE id = (SELECT "carrierAccountId" FROM parcel WHERE id = $1)`,
        [lost.parcelId],
      );
    const busy = await kit.aDelivered(2);
    await kit.opened(busy.codOrderId, { itemId: await kit.lineOf(busy.codOrderId), quantity: 1 });
    const empty = await kit.aDelivered();
    await kit.process(await kit.opened(empty.codOrderId, { itemId: await kit.lineOf(empty.codOrderId), quantity: 1 }));
    const cases = [
      [confirmed, 'not-delivered'],
      [byHand, 'no-parcel'],
      [plain, 'carrier-unsupported'],
      [lost, 'carrier-unsupported'],
      [busy, 'in-progress'],
      [empty, 'nothing-left'],
    ] as const;

    for (const [{ codOrderId }, reason] of cases) {
      const draft = await kit.draftOf(codOrderId, [await kit.firstLineOf(codOrderId)]);

      // Act
      const form = await kit.prefill(codOrderId);
      const quoted = await kit.quote(codOrderId, draft);
      const placed = await kit.place(codOrderId, { ...draft, total: 0, credit: 0 });

      // Assert
      const refused = [409, `returns.exchange-${reason}`];
      expect([form.body, refusalOf(quoted), refusalOf(placed)]).toEqual([
        { eligible: false, reason },
        refused,
        refused,
      ]);
    }
  });

  it("answers 404 for another business's order on every route, and to a member with one key only (D5308)", async () => {
    // Arrange
    const { codOrderId } = await kit.aDelivered();
    const exchange = await kit.exchange(codOrderId);
    const free = await kit.aDelivered();
    const { body } = await kit.quotedBody(free.codOrderId, [await kit.firstLineOf(free.codOrderId)]);
    const products = [{ ...(await kit.goodsOf(codOrderId)), totalQuantity: 1, damageQuantity: 0 }];
    const attempts = async () => [
      refusalOf(await kit.prefill(free.codOrderId)),
      refusalOf(await kit.quote(free.codOrderId, { ...body, total: undefined, credit: undefined })),
      refusalOf(await kit.place(free.codOrderId, body)),
    ];

    // Act
    await kit.api().asOwner(suite.fixtures.b);
    const foreign = [...(await attempts()), refusalOf(await kit.processReturn(exchange.codOrderId, { products }))];
    await kit.api().asMember(
      a(),
      BOTH.filter((key) => key !== 'orders.returns.create'),
    );
    const cannotReturn = await attempts();
    await kit.api().asMember(
      a(),
      BOTH.filter((key) => key !== 'orders.create'),
    );
    const cannotCreate = (await attempts()).map(([status]) => status);
    await kit.api().asMember(a(), BOTH);
    const allowed = await kit.prefill(free.codOrderId);

    // Assert
    expect(foreign).toEqual([NOT_FOUND, NOT_FOUND, NOT_FOUND, NOT_FOUND]);
    expect(cannotReturn).toEqual([NOT_FOUND, NOT_FOUND, NOT_FOUND]);
    // The guard refuses this one before the route: no store of theirs lets them create an order.
    expect(cannotCreate).toEqual([403, 403, 403]);
    expect(fieldsOf(allowed)).toMatchObject({ eligible: true });
    expect(await kit.returnsOf(free.codOrderId)).toEqual([]);
  });

  it('refuses goods the order does not have, or no goods at all (D5319)', async () => {
    // Arrange
    const { codOrderId } = await kit.aDelivered(2);
    const itemId = await kit.lineOf(codOrderId);
    const foreignLine = await kit.lineOf((await kit.confirmed()).codOrderId);
    const { body } = await kit.quotedBody(codOrderId, [{ itemId, quantity: 1 }]);

    // Act
    const answers = [];
    for (const returned of [[{ itemId, quantity: 3 }], [{ itemId: foreignLine, quantity: 1 }], []]) {
      answers.push(refusalOf(await kit.place(codOrderId, { ...body, returned })));
    }

    // Assert
    expect(answers).toEqual([
      [422, C.UNITS_EXCEEDED],
      [422, C.UNITS_EXCEEDED],
      [422, C.INVALID_INPUT],
    ]);
  });
});
