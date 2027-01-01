import { isGraphQlErrorResult, manualFulfillmentHandler, OrderService } from '@vendure/core';
import type { ConfirmedOrder } from '../../../carriers/tests/integration/dispatch-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { orderOf, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';

export const sentByHandKit = (suite: IntakeSuite) => ({
  oneUnitSentByHand: async ({ orderId }: ConfirmedOrder): Promise<void> => {
    const admin = await storeContext(suite.app, suite.fixtures.a.stores[0], 'admin');
    const { lines } = await orderOf(suite.app, admin, orderId);
    const made = await suite.app.get(OrderService).createFulfillment(admin, {
      lines: lines.map(({ id }) => ({ orderLineId: id, quantity: 1 })),
      handler: { code: manualFulfillmentHandler.code, arguments: [{ name: 'method', value: 'by hand' }] },
    });
    if (isGraphQlErrorResult(made)) throw new Error(made.message);
  },
});
