import { manualFulfillmentHandler, type Order } from '@vendure/core';

const FULFILMENT_METHOD = 'carrier';

export const fulfilmentInputOf = (order: Order) => ({
  lines: order.lines
    .filter((line) => line.quantity > 0)
    .map((line) => ({ orderLineId: line.id, quantity: line.quantity })),
  handler: {
    code: manualFulfillmentHandler.code,
    arguments: [
      { name: 'method', value: FULFILMENT_METHOD },
      { name: 'trackingCode', value: '' },
    ],
  },
});
