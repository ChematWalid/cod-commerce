import { FakeCarrierSite, type Reply } from '../../../carriers/tests/fixtures/adapter-kit/fake-carrier-site';

/*
 * Every answer here is synthetic: written by hand from API-SOURCE.md, never recorded.
 */
export const TOKEN = 'synthetic-token';
export const STORE = '11111111-1111-4111-8111-111111111111';
export const ORDER = '22222222-2222-4222-8222-222222222222';
export const PRODUCT = '33333333-3333-4333-8333-333333333333';

export const WILAYAS = 'GET /api/shared/wilayas/';
export const COMMUNES = 'GET /api/shared/communes/';
export const DESK_PRICE = 'GET /api/stores/delivery_price/';
export const PRODUCT_LIST = 'GET /api/stores/product';
export const PRODUCT_CREATE = 'POST /api/stores/product/';
export const CREATE = 'POST /api/stores/orders/';
export const STATUS = `PATCH /api/shared/status/${ORDER}/`;
export const LABEL = 'POST /api/delivery/starter/v2/starter_bordureau/';
export const historyOf = (id: string): string => `GET /api/stores/history_order/${id}`;

export const commune = (id: number, wilaya: number, name: string) => ({ id, wilaya, name, postcode: 0, zone: 1 });
export const MADE: Reply = {
  status: 201,
  json: { id: ORDER, display_id: '000217543', status: 4, price: 600, product_price: 3900 },
};
export const productNumbered = (n: number): string => PRODUCT.replace(/^3/, String(n));

/** Maystro with three wilayas, their communes, a desk everywhere, and a new product id per product. */
export function siteWithPlaces(): FakeCarrierSite {
  const communes = [commune(29, 16, 'Alger-Centre'), commune(31, 16, 'Bab ezzouar'), commune(40, 6, 'Bejaia')];
  let made = 0;
  return new FakeCarrierSite()
    .on(WILAYAS, {
      json: [
        [6, 'Bejaia'],
        [16, 'Alger'],
        [28, 'MSila'],
      ],
    })
    .on(COMMUNES, ({ url }) => ({
      json: communes.filter(({ wilaya }) => String(wilaya) === url.searchParams.get('wilaya')),
    }))
    .on(DESK_PRICE, { json: { delivery_price: 700 } })
    .on(PRODUCT_CREATE, () => ({ status: 201, json: { id: productNumbered((made += 1)), store: STORE } }))
    .on(CREATE, MADE);
}
