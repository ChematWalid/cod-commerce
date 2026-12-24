import { asOperationContext as asOffersContext, OfferAdminService, OfferCodesService } from '@cod/plugin-offers';
import { type OfferInput, toBusinessId, toStoreId } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import type { INestApplication } from '@nestjs/common';
import { storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';

const CODE_USES = 50;

/** Publishes an offer on the first store of `business`, with its code when it has one; the offer's id. */
export async function aPublishedOffer(
  app: INestApplication,
  business: BusinessFixture,
  input: OfferInput,
  code?: string,
): Promise<string> {
  const store = business.stores[0];
  const scope = { businessId: toBusinessId(business.businessId), storeId: toStoreId(store.id) };
  const ctx = asOffersContext(await storeContext(app, store, 'admin'));
  const offers = app.get(OfferAdminService);
  const { id } = await offers.createDraft(ctx, scope, input);
  await offers.publish(ctx, scope, id);
  if (code !== undefined) await app.get(OfferCodesService).add(ctx, scope, id, [{ code, usageLimit: CODE_USES }]);
  return id;
}
