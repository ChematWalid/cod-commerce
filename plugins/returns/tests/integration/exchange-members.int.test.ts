import { type PermissionKey, RETURN_ERROR_CODES as C } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { CodOrdersKit } from '../../../order-intake/tests/integration/cod-orders-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { exchangeKit, refusalOf } from './exchange-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(997);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const kit = { ...dispatching, ...returns, ...exchangeKit(suite, orders, dispatching, returns) };

const SEES_ALL: readonly PermissionKey[] = ['orders.view', 'orders.view-all'];
/** The form, the quote and the request, each as if the order did not exist. */
const NOT_FOUND = [
  [404, C.NOT_FOUND],
  [404, C.NOT_FOUND],
  [404, C.NOT_FOUND],
];

/** Both keys count on the order's own store, within what the member sees there (D5308). */
describe('who may exchange an order', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  beforeEach(() => kit.api().asOwner(a()));

  const anOrder = async () => {
    const { codOrderId } = await kit.aDelivered();
    const { body } = await kit.quotedBody(codOrderId, [await kit.firstLineOf(codOrderId)]);
    const { total, credit, ...draft } = body;
    const attempts = async () => [
      refusalOf(await kit.prefill(codOrderId)),
      refusalOf(await kit.quote(codOrderId, draft)),
      refusalOf(await kit.place(codOrderId, { ...draft, total, credit })),
    ];
    return { codOrderId, attempts };
  };

  it('hides the order of somebody else from a member who sees only their own', async () => {
    // Arrange
    const { codOrderId, attempts } = await anOrder();
    const member = await kit.api().member(a(), ['orders.view', 'orders.create', 'orders.returns.create']);
    await kit.api().team.signIn(member, a().stores[0]);

    // Act
    const somebodyElses = await attempts();
    await kit.set(codOrderId, `"assigneeId" = ${String(member.administratorId)}`);
    const form = await kit.prefill(codOrderId);
    const [, quoted, placed] = await attempts();

    // Assert
    expect(somebodyElses).toEqual(NOT_FOUND);
    expect(fieldsOf(form)).toMatchObject({ eligible: true });
    expect([quoted, placed]).toEqual([
      [200, undefined],
      [201, undefined],
    ]);
  });

  it('hides the order from a member who holds one key on its store and the other on another', async () => {
    // Arrange
    const { codOrderId, attempts } = await anOrder();
    const [onFirst, onSecond] = [
      [...SEES_ALL, 'orders.create'],
      [...SEES_ALL, 'orders.returns.create'],
    ] as const;

    // Act
    await new CodOrdersKit(suite.app, suite.environment.adminClient).signInAsSplitMember(a(), onFirst, onSecond);
    const answers = await attempts();

    // Assert
    expect(answers).toEqual(NOT_FOUND);
    expect(await kit.returnsOf(codOrderId)).toEqual([]);
  });
});
