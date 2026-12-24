import { describe, expect, it } from 'vitest';
import { OrderEditController } from '../../api/edit/order-edit.controller';
import { OrderEditResolver } from '../../api/edit/order-edit.resolver';
import { OrderDuplicatesController } from '../../api/order-duplicates.controller';
import { OrderDuplicatesResolver } from '../../api/order-duplicates.resolver';
import { UpsellController } from '../../api/upsell/upsell.controller';
import { UpsellResolver } from '../../api/upsell/upsell.resolver';

/** `RATE_LIMIT_METADATA` of the rate-limit plugin, which it does not export. */
const POLICY_KEY = 'cod:rate-limit-policy';

/** Every staff handler that runs the pricing engine and writes nothing. */
const REPRICING_HANDLERS: [string, object][] = [
  ['POST /orders/:id/edit-preview', OrderEditController.prototype.preview],
  ['codOrderEditPreview', OrderEditResolver.prototype.codOrderEditPreview],
  ['POST /orders/quote', OrderDuplicatesController.prototype.quote],
  ['codOrderQuote', OrderDuplicatesResolver.prototype.codOrderQuote],
  ['GET /orders/:id/offer-options', UpsellController.prototype.offerOptions],
  ['codOrderOfferOptions', UpsellResolver.prototype.codOrderOfferOptions],
  ['POST /orders/:id/reprice-preview', UpsellController.prototype.repricePreview],
  ['codOrderRepricePreview', UpsellResolver.prototype.codOrderRepricePreview],
];

describe('the repricing routes are rate limited (issue 591)', () => {
  it.each(REPRICING_HANDLERS)('%s uses order-reprice-ip', (_name, handler) => {
    expect(Reflect.getMetadata(POLICY_KEY, handler)).toBe('order-reprice-ip');
  });
});
