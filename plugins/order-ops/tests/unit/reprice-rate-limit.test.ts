import { describe, expect, it } from 'vitest';
import { OrderEditController } from '../../api/edit/order-edit.controller';
import { OrderEditResolver } from '../../api/edit/order-edit.resolver';
import { OrderDuplicatesController } from '../../api/order-duplicates.controller';
import { OrderDuplicatesResolver } from '../../api/order-duplicates.resolver';
import { UpsellController } from '../../api/upsell/upsell.controller';
import { UpsellResolver } from '../../api/upsell/upsell.resolver';

/** `RATE_LIMIT_METADATA` of the rate-limit plugin, which it does not export. */
const POLICY_KEY = 'cod:rate-limit-policy';

/** Every staff handler that runs the pricing engine and writes nothing, as its class and method name. */
const REPRICING_HANDLERS: [string, { readonly prototype: object }, string][] = [
  ['POST /orders/:id/edit-preview', OrderEditController, 'preview'],
  ['codOrderEditPreview', OrderEditResolver, 'codOrderEditPreview'],
  ['POST /orders/quote', OrderDuplicatesController, 'quote'],
  ['codOrderQuote', OrderDuplicatesResolver, 'codOrderQuote'],
  ['GET /orders/:id/offer-options', UpsellController, 'offerOptions'],
  ['codOrderOfferOptions', UpsellResolver, 'codOrderOfferOptions'],
  ['POST /orders/:id/reprice-preview', UpsellController, 'repricePreview'],
  ['codOrderRepricePreview', UpsellResolver, 'codOrderRepricePreview'],
];

describe('the repricing routes are rate limited (issue 591)', () => {
  it.each(REPRICING_HANDLERS)('%s uses order-reprice-ip', (_route, owner, method) => {
    const handler = Object.getOwnPropertyDescriptor(owner.prototype, method)?.value as object;

    expect(Reflect.getMetadata(POLICY_KEY, handler)).toBe('order-reprice-ip');
  });
});
