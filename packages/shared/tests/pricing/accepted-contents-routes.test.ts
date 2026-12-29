import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import {
  abandonedCheckoutBodySchema,
  createOrderRequestSchema,
  duplicateOrderRequestSchema,
  exchangeOrderBodySchema,
  exchangeQuoteBodySchema,
  orderEditInputSchema,
  orderQuoteRequestSchema,
  publicOrderDraftSchema,
  repricePreviewInputSchema,
  storefrontCartQuoteBodySchema,
} from '../../src';

type Fields = Readonly<Record<string, unknown>>;

const contents = [{ variantId: '31', quantity: 1 }];
const LINE = { variantId: '90', quantity: 1, contents };
const FORGED = { acceptedContents: [{ variantId: '90', contents }] };

const deviceId = '0b9f3f5c-7c8e-4a43-9f0c-2f6b9f6a1c11';
const buyer = { name: 'Amina Buyer', phone: '0555123456', provinceCode: '16', townOns: '1601' };
const checkout = { deviceId, stopdesk: false, orderClient: buyer };
const submitted = { ...checkout, quoteToken: 'qt1.a.b', codes: [], pageMs: 1, formMs: 1, overweightFeeShown: 0 };
const orderClient = {
  name: 'Amina Buyer',
  phone: '0555123456',
  wilayaCode: '16',
  communeOns: '1601',
  deliveryType: 'home',
};
const returned = [{ itemId: '1', quantity: 1 }];

const ROUTES: readonly (readonly [route: string, schema: ZodType, bodyWith: (line: Fields) => Fields])[] = [
  ['POST /store/cart-quote', storefrontCartQuoteBodySchema, (line) => ({ lines: [line] })],
  ['POST /store/orders', publicOrderDraftSchema, (line) => ({ ...submitted, orderItems: [line] })],
  ['POST /store/abandoned-checkouts', abandonedCheckoutBodySchema, (line) => ({ ...checkout, orderItems: [line] })],
  ['POST /orders/quote', orderQuoteRequestSchema, (line) => ({ storeId: '1', orderClient, orderItems: [line] })],
  [
    'POST /orders',
    createOrderRequestSchema,
    (line) => ({ storeId: '1', orderClient, orderItems: [line], expectedTotal: 1 }),
  ],
  ['POST /orders/:id/duplicate', duplicateOrderRequestSchema, (line) => ({ orderClient, orderItems: [line] })],
  ['the edit and its preview', orderEditInputSchema, (line) => ({ lines: [line], expectedTotal: 1 })],
  ['POST /orders/:id/reprice-preview', repricePreviewInputSchema, (line) => ({ cart: { lines: [line] } })],
  ['the exchange quote', exchangeQuoteBodySchema, (line) => ({ orderClient, orderItems: [line], returned })],
  [
    'the exchange',
    exchangeOrderBodySchema,
    (line) => ({ orderClient, orderItems: [line], returned, total: 1, credit: 0 }),
  ],
];

describe('the contents an order already has never come from a request', () => {
  it.each(ROUTES)('%s keeps the contents and refuses or drops acceptedContents', (_route, schema, bodyWith) => {
    const kept = schema.parse(bodyWith(LINE));
    const forged = [{ ...bodyWith(LINE), ...FORGED }, bodyWith({ ...LINE, ...FORGED })].map((body) =>
      schema.safeParse(body),
    );

    expect(JSON.stringify(kept)).toContain(JSON.stringify(contents));
    for (const { data } of forged) expect(JSON.stringify(data ?? null)).not.toContain('acceptedContents');
  });
});
