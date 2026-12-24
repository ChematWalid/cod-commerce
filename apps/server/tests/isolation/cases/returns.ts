import { RETURN_ROUTES, type ReturnableOrderView, TRACKING_ROUTES } from '@cod/shared';
import { asOwner, seedCarriers } from '../carriers-world';
import type { ReturnsRows } from '../returns-operations';
import type { BusinessWorld } from '../world';
import type { TrackingSeed } from './tracking';

/** The carriers rows, its dispatched order delivered, and an open return of one of that order's units. */
export async function seedReturns(seed: TrackingSeed, business: BusinessWorld): Promise<ReturnsRows> {
  const carriers = await seedCarriers(seed.app, seed.ports, seed.http, business);
  const { dispatchedOrderId } = carriers;
  const delivered = { path: TRACKING_ROUTES.deliver.replace(':id', dispatchedOrderId), body: {} };
  // The dispatch worker settles the parcel in its own time; a delivery before that answers busy.
  for (let attempt = 0; ; attempt += 1) {
    try {
      await asOwner(seed.http, business, 'POST', delivered);
      break;
    } catch (error: unknown) {
      if (attempt === 60) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
  const trackingNumber = `SWEEP-${business.businessId}`;
  await seed.sql('UPDATE cod_order SET "trackingNumber" = $1 WHERE "id" = $2', [trackingNumber, dispatchedOrderId]);
  const of = (route: string): string => route.replace(':id', dispatchedOrderId);
  const returnable = (await asOwner(seed.http, business, 'GET', {
    path: of(RETURN_ROUTES.returnable),
  })) as unknown as ReturnableOrderView;
  const [line] = returnable.items;
  if (line === undefined) throw new Error('the delivered order has no line');
  const { itemId, variantId } = line;
  const opened = await asOwner(seed.http, business, 'POST', {
    path: of(RETURN_ROUTES.open),
    body: { items: [{ itemId, quantity: 1 }] },
  });
  return { ...carriers, returnId: String(opened['id']), itemId, variantId: String(variantId), trackingNumber };
}
