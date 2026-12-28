import { INVENTORY_ROUTES, LOCATION_ROUTES, type StockItemView } from '@cod/shared';
import { RequestContextService } from '@vendure/core';
import { asOwner, seedCarriers } from '../carriers-world';
import { aVariant } from '../intake-world';
import { type InventoryRows, keyed, NEW_LOCATION } from '../inventory-operations';
import type { BusinessWorld } from '../world';
import type { TrackingSeed } from './tracking';

export async function seedInventory(seed: TrackingSeed, business: BusinessWorld): Promise<InventoryRows> {
  const carriers = await seedCarriers(seed.app, seed.ports, seed.http, business);
  const { channelToken, id: storeId } = business.stores[0];
  const ctx = await seed.app.get(RequestContextService).create({ apiType: 'admin', channelOrToken: channelToken });
  const variantId = await aVariant(seed.app, Number(ctx.channelId), `Counted${business.label}`, 3000);
  const answer = await asOwner(seed.http, business, 'POST', {
    path: INVENTORY_ROUTES.batch,
    body: { inventories: [{ variantId, quantity: 5, price: 900 }] },
    ...keyed(),
  });
  const [item] = answer['items'] as StockItemView[];
  if (item === undefined) throw new Error('the count answered no item');
  const location = await asOwner(seed.http, business, 'POST', {
    path: LOCATION_ROUTES.all,
    body: NEW_LOCATION,
    ...keyed(),
  });
  return { ...carriers, itemId: item.id, variantId, storeId, locationId: String(location['id']) };
}
