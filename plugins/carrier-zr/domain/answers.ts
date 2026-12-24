import { carrierIdSchema } from '@cod/shared';
import { z } from 'zod';

/** One page of a search. */
const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), totalCount: z.number().int(), hasNext: z.boolean() });

/** A search answered whole: one that has more would hide rows from us, so it is not accepted. */
const wholeListOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), totalCount: z.number().int(), hasNext: z.literal(false) });

/** `POST /territories/search`: wilayas, by their official number, and communes, by their wilaya's id. */
export const territoryPage = pageOf(
  z.object({
    id: z.guid(),
    code: z.number().int().nullish(),
    name: z.string().min(1),
    level: z.string(),
    parentId: z.guid().nullish(),
    delivery: z.object({ hasHomeDelivery: z.boolean(), hasPickupPoint: z.boolean() }).nullish(),
  }),
);
/** A wilaya or a commune as the carrier lists it. */
export type Territory = z.output<typeof territoryPage>['items'][number];

/** `POST /hubs/search`; a hub without a commune is never the buyer's desk. */
export const hubList = wholeListOf(
  z.object({
    id: z.guid(),
    isPickupPoint: z.boolean(),
    address: z.object({ districtTerritoryId: z.string().nullish() }).nullish(),
  }),
);

/** `POST /workflows/search`. */
export const workflowList = wholeListOf(
  z.object({
    isDefault: z.boolean().nullish(),
    states: z.array(z.object({ id: z.guid(), name: z.string().nullish() })),
  }),
);
/** The carrier's workflows with the ids of their states. */
export type Workflows = z.output<typeof workflowList>['items'];

/** `GET /parcels/{id}` of a parcel just made: all we need is how to follow it. */
export const madeParcel = z.object({ id: z.guid(), trackingNumber: carrierIdSchema });

/** `GET /parcels/{id or tracking number}`, and a row of `POST /parcels/search`. */
export const parcelRow = madeParcel.extend({
  externalId: z.string().nullish(),
  state: z.object({ name: z.string().min(1) }),
  amount: z.number().nullish(),
});
/** One parcel as the carrier lists it. */
export type CarrierParcelRow = z.output<typeof parcelRow>;

/** `POST /parcels/search`. */
export const parcelList = wholeListOf(parcelRow);
/** The same search for many parcels: each row is read by itself, so one bad row does not hide the others. */
export const rowList = wholeListOf(z.unknown());

/** `GET /delivery-pricing/rates`; each price is checked by itself, so one bad price does not hide the others. */
export const ratesAnswer = z.object({
  rates: z.array(
    z.object({
      toTerritoryId: z.guid(),
      deliveryPrices: z.array(z.object({ deliveryType: z.string(), price: z.unknown() })),
    }),
  ),
});
/** The prices of one territory. */
export type TerritoryRate = z.output<typeof ratesAnswer>['rates'][number];
